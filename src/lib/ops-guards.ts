import {
  APIError,
  type CollectionBeforeChangeHook,
  type CollectionBeforeValidateHook,
  type CollectionBeforeDeleteHook,
  type PayloadRequest,
} from "payload"
import { hasRole, isCMS, isStaff } from "@/access/ops"
import { available, day, paid, type State, type Version } from "@/ops/domain"

type Doc = Record<string, any>
export const codeOnCreate =
  (prefix: string): CollectionBeforeValidateHook =>
  ({ data, operation }) => {
    if (operation === "create" && data)
      data.code = `${prefix}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`
    return data
  }
function fail(message: string): never {
  throw new APIError(message, 400)
}
const same = (a: unknown, b: unknown) =>
  JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
const relation = (value: any): string =>
  typeof value === "object" && value ? value.id : value
const integer = (value: unknown, minimum = 0) =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= minimum
const text = (value: unknown, max = 5000) =>
  typeof value === "string" && value.trim().length > 0 && value.length <= max
export const validDay = (value: unknown): value is string =>
  typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(value + "T00:00:00Z")) &&
  new Date(value + "T00:00:00Z").toISOString().slice(0, 10) === value
export function version(value: unknown): Version {
  if (!value || typeof value !== "object") fail("Informasi order tidak valid.")
  const v = value as Doc
  if (
    !text(v.name, 180) ||
    !text(v.client, 180) ||
    !text(v.location, 250) ||
    !validDay(v.start) ||
    !validDay(v.end) ||
    v.end < v.start ||
    !integer(v.value, 1)
  )
    fail("Nama, pelanggan, lokasi, periode, dan nilai order wajib valid.")
  return {
    name: v.name.trim(),
    client: v.client.trim(),
    contact: String(v.contact || "").slice(0, 180),
    location: v.location.trim(),
    start: v.start,
    end: v.end,
    value: v.value,
    notes: String(v.notes || "").slice(0, 5000),
  }
}
const actor = (req: PayloadRequest) =>
  req.user?.collection === "users" ? req.user.name : "Pengelola CMS"
const isAdmin = (req: PayloadRequest) => isCMS(req) || hasRole(req, "Admin")
const isLeader = (req: PayloadRequest) => isCMS(req) || hasRole(req, "Pimpinan")
const ensureManager = (req: PayloadRequest) => {
  if (!isAdmin(req)) fail("Tindakan ini hanya diizinkan untuk Admin.")
}
const stamp = (message: string, req: PayloadRequest) =>
  `${message} · ${actor(req)} · ${new Date().toISOString()}`
const payments = (items: any) =>
  (Array.isArray(items) ? items : []).map((p) => ({
    date: p.date,
    amount: p.amount,
    method: p.method,
    note: String(p.note || ""),
  }))
const lines = (items: any) =>
  (Array.isArray(items) ? items : []).map((l) => ({
    assetId: relation(l.assetId),
    qty: l.qty,
  }))

// These internal lookups enforce cross-record invariants. Only sanitized DTOs
// from ops-store are returned to the browser; no privileged document is exposed.
async function projectForOrder(req: PayloadRequest, orderId: string) {
  const result = await req.payload.find({
    collection: "projects",
    req,
    overrideAccess: true,
    depth: 0,
    limit: 1,
    where: { orderId: { equals: orderId } },
  })
  return result.docs[0]
}
async function projectRequests(req: PayloadRequest, projectId: string) {
  return (
    await req.payload.find({
      collection: "asset-requests",
      req,
      overrideAccess: true,
      depth: 0,
      pagination: false,
      where: { projectId: { equals: projectId } },
    })
  ).docs
}
async function checkPeriod(req: PayloadRequest, order: Doc, v: Version) {
  const p = await projectForOrder(req, order.id)
  if (p?.status === "Selesai")
    fail("Order dengan proyek selesai tidak dapat direvisi.")
  if (!p || !order.effective) return
  const requests = await projectRequests(req, p.id)
  if (
    (v.start !== order.effective.start || v.end !== order.effective.end) &&
    requests.some((r) => ["Disetujui", "Dipinjam"].includes(r.status || ""))
  )
    fail("Periode terkunci oleh reservasi atau pinjaman aktif.")
  if (
    requests.some(
      (r) => r.status === "Menunggu" && (r.start < v.start || r.end > v.end),
    )
  )
    fail("Terdapat pengajuan aset menunggu di luar periode usulan.")
}

export const orderGuard: CollectionBeforeChangeHook = async ({
  data,
  originalDoc,
  operation,
  req,
}) => {
  if (req.context.lockOnly === true && (isStaff(req) || isCMS(req))) return data
  const old = originalDoc as Doc | undefined
  const v = version(data.data ?? old?.data)
  const nextPayments = payments(data.payments ?? old?.payments)
  for (const p of nextPayments)
    if (
      !validDay(p.date) ||
      !integer(p.amount, 1) ||
      !["Transfer bank", "Tunai"].includes(p.method)
    )
      fail("Pembayaran tidak valid.")
  data.data = v
  data.payments = nextPayments
  if (operation === "create") {
    ensureManager(req)
    if (
      data.effective ||
      data.pending ||
      nextPayments.length ||
      !["Draf", "Menunggu Persetujuan"].includes(data.status || "Draf")
    )
      fail("Order baru harus berupa draf atau pengajuan tanpa pembayaran.")
    data.history = [stamp("Order dibuat", req)]
    data.effective = null
    data.pending = null
    data.everSubmitted = data.status === "Menunggu Persetujuan"
    return data
  }
  if (!old) fail("Order tidak ditemukan.")
  const status = data.status ?? old.status
  const effective =
    data.effective === undefined ? old.effective : data.effective
  const pending = data.pending === undefined ? old.pending : data.pending
  const previousPayments = payments(old.payments)
  const previousEffective = old.effective ? version(old.effective) : null
  let event = "Order diperbarui"
  if (
    hasRole(req, "Pimpinan") ||
    (isCMS(req) && (!same(effective, old.effective) || status === "Ditolak"))
  ) {
    if (!old.pending && old.status !== "Menunggu Persetujuan")
      fail("Tidak ada pengajuan yang perlu diputuskan.")
    if (!same(nextPayments, previousPayments))
      fail("Pimpinan tidak dapat mengubah pembayaran.")
    const candidate = version(old.pending || old.data)
    if (
      status === "Disetujui" &&
      same(effective, candidate) &&
      same(v, candidate) &&
      !pending
    ) {
      if (
        candidate.value <
        paid({ payments: previousPayments } as State["orders"][number])
      )
        fail("Nilai lebih kecil dari pembayaran.")
      await checkPeriod(req, old, candidate)
      data.effective = candidate
      data.pending = null
      event = old.pending ? "Revisi disetujui" : "Order disetujui"
    } else {
      if (
        !same(effective, old.effective) ||
        !same(v, old.data) ||
        pending ||
        status !== (old.effective ? "Disetujui" : "Ditolak")
      )
        fail("Keputusan tidak valid.")
      const raw = Array.isArray(data.history)
        ? String(data.history[0] || "")
        : ""
      const reason = raw.split("ditolak:")[1]?.split(" · ")[0]?.trim()
      if (!text(reason, 1000)) fail("Alasan penolakan wajib diisi.")
      data.effective = old.effective
      data.pending = null
      event = `Pengajuan ditolak: ${reason}`
    }
  } else {
    ensureManager(req)
    if (!same(effective, old.effective))
      fail(
        "Admin tidak dapat mengubah versi efektif. Persetujuan Pimpinan diperlukan.",
      )
    if (previousEffective) {
      if (status !== "Disetujui" || !same(v, old.data))
        fail("Informasi disetujui harus direvisi melalui pengajuan ulang.")
      if (!same(pending, old.pending)) {
        if (old.pending && pending)
          fail("Tarik revisi tertunda sebelum mengedit.")
        if (pending) {
          const revision = version(pending)
          if (
            revision.value < previousPayments.reduce((n, p) => n + p.amount, 0)
          )
            fail("Nilai revisi tidak boleh di bawah pembayaran.")
          await checkPeriod(req, old, revision)
          data.pending = revision
          event = "Revisi diajukan"
        } else {
          data.pending = null
          event = "Revisi ditarik"
        }
      }
    } else {
      if (pending || !["Draf", "Menunggu Persetujuan"].includes(status))
        fail("Status order tidak valid.")
      data.pending = null
      event =
        status === "Menunggu Persetujuan" ? "Order diajukan" : "Draf diperbarui"
    }
    if (!same(nextPayments, previousPayments)) {
      if (
        !old.effective ||
        nextPayments.length !== previousPayments.length + 1 ||
        !same(nextPayments.slice(0, -1), previousPayments)
      )
        fail(
          "Pembayaran hanya boleh ditambahkan satu kali dan tidak dapat diedit/dihapus.",
        )
      const ceiling = Math.min(
        previousEffective!.value,
        pending ? version(pending).value : Infinity,
      )
      if (nextPayments.reduce((n, p) => n + p.amount, 0) > ceiling)
        fail("Pembayaran melebihi sisa yang diizinkan.")
      event = "Pembayaran dicatat"
    }
  }
  data.everSubmitted = !!old.everSubmitted || status !== "Draf"
  data.history = [
    stamp(event, req),
    ...(Array.isArray(old.history) ? old.history : []),
  ]
  return data
}

export const orderDeleteGuard: CollectionBeforeDeleteHook = async ({
  id,
  req,
}) => {
  ensureManager(req)
  const order = await req.payload.findByID({
    collection: "orders",
    id,
    req,
    overrideAccess: false,
    user: req.user,
    depth: 0,
  })
  if (order.status !== "Draf" || order.everSubmitted)
    fail("Hanya draf yang belum pernah diajukan dapat dihapus.")
}

export const projectGuard: CollectionBeforeChangeHook = async ({
  data,
  originalDoc,
  operation,
  req,
}) => {
  if (req.context.projectTouch === true && (isStaff(req) || isCMS(req)))
    return data
  const old = originalDoc as Doc | undefined
  const orderId = relation(data.orderId ?? old?.orderId)
  const coordinator = relation(data.coordinator ?? old?.coordinator)
  if (!orderId || !coordinator) fail("Order dan Koordinator wajib dipilih.")
  const person = await req.payload.findByID({
    collection: "users",
    id: coordinator,
    req,
    overrideAccess: true,
    depth: 0,
  })
  if (!person.active || person.role !== "Koordinator")
    fail("Koordinator harus aktif dan memiliki peran Koordinator.")
  if (operation === "create") {
    ensureManager(req)
    const order = await lockOrder(req, orderId)
    if (
      !order.effective ||
      order.pending ||
      (await projectForOrder(req, orderId))
    )
      fail(
        "Order belum disetujui, revisi masih tertunda, atau sudah memiliki proyek.",
      )
    data.status = "Direncanakan"
  } else {
    if (orderId !== relation(old!.orderId))
      fail("Relasi order proyek tidak dapat diubah.")
    if (!isAdmin(req)) {
      if (
        !hasRole(req, "Koordinator") ||
        coordinator !== req.user!.id ||
        coordinator !== relation(old!.coordinator) ||
        (data.status && data.status !== old!.status)
      )
        fail("Anda hanya dapat mengelola tugas proyek sendiri.")
    }
    if (old!.status === "Selesai") fail("Proyek selesai hanya dapat dibaca.")
    const status = data.status ?? old!.status
    if (
      status !== old!.status &&
      !(old!.status === "Direncanakan" && status === "Berjalan") &&
      !(old!.status === "Berjalan" && status === "Selesai")
    )
      fail("Transisi status proyek tidak valid.")
    if (status === "Selesai") {
      const tasks = data.tasks ?? old!.tasks ?? []
      if (!tasks.length || tasks.some((t: Doc) => !t.done))
        fail("Selesaikan minimal satu tugas dan seluruh tugas proyek.")
      if (
        (await projectRequests(req, old!.id)).some((r) =>
          ["Menunggu", "Disetujui", "Dipinjam"].includes(r.status || ""),
        )
      )
        fail("Tutup semua pengajuan, reservasi, dan pinjaman terlebih dahulu.")
    }
  }
  const tasks = data.tasks ?? old?.tasks ?? []
  if (
    !Array.isArray(tasks) ||
    tasks.length > 500 ||
    tasks.some((t: Doc) => !text(t.title, 250) || typeof t.done !== "boolean")
  )
    fail("Daftar tugas tidak valid.")
  return data
}

export const assetGuard: CollectionBeforeChangeHook = async ({
  data,
  originalDoc,
  operation,
  req,
}) => {
  ensureManager(req)
  const old = originalDoc as Doc | undefined
  if (req.context.stockTouch === true) {
    data.stockVersion = (old?.stockVersion || 0) + 1
    return data
  }
  const next = { ...old, ...data }
  if (
    !text(next.name, 180) ||
    ![next.good, next.broken, next.lost].every((n) => integer(n))
  )
    fail("Nama aset dan jumlah unit bulat non-negatif wajib diisi.")
  if (old && !req.context.returnStock) {
    const addition =
      next.good >= old.good &&
      next.broken >= old.broken &&
      next.lost >= old.lost
    const repair =
      next.good === old.good + old.broken &&
      next.broken === 0 &&
      next.lost === old.lost
    if (!addition && !repair)
      fail(
        "Stok hanya dapat ditambah atau dipulihkan melalui perbaikan. Pengurangan harus melalui pengembalian tercatat.",
      )
  }
  data.stockVersion = (old?.stockVersion || 0) + 1
  return data
}

async function withContext<T>(
  req: PayloadRequest,
  key: string,
  fn: () => Promise<T>,
) {
  const previous = req.context[key]
  req.context[key] = true
  try {
    return await fn()
  } finally {
    req.context[key] = previous
  }
}
async function lockOrder(req: PayloadRequest, orderId: string) {
  // Trusted invariant-only write, never caller-provided fields or returned data.
  // It serializes period/revision changes with project/request creation.
  return withContext(req, "lockOnly", () =>
    req.payload.update({
      collection: "orders",
      id: orderId,
      data: {},
      req,
      overrideAccess: true,
      depth: 0,
    }),
  )
}
async function inventoryState(req: PayloadRequest): Promise<State> {
  const [assets, requests] = await Promise.all([
    req.payload.find({
      collection: "assets",
      req,
      overrideAccess: true,
      depth: 0,
      pagination: false,
    }),
    req.payload.find({
      collection: "asset-requests",
      req,
      overrideAccess: true,
      depth: 0,
      pagination: false,
      where: { status: { in: ["Disetujui", "Dipinjam"] } },
    }),
  ])
  return {
    users: [],
    orders: [],
    projects: [],
    activities: [],
    organization: "",
    assets: assets.docs as State["assets"],
    requests: requests.docs.map((r) => ({
      ...r,
      status: r.status!,
      lines: lines(r.lines),
    })) as State["requests"],
  }
}

export const requestGuard: CollectionBeforeChangeHook = async ({
  data,
  originalDoc,
  operation,
  req,
}) => {
  const old = originalDoc as Doc | undefined
  const next = { ...old, ...data }
  const projectId = relation(next.projectId)
  let project = await req.payload.findByID({
    collection: "projects",
    id: projectId,
    req,
    overrideAccess: false,
    user: req.user,
    depth: 0,
  })
  if (
    !isAdmin(req) &&
    (!hasRole(req, "Koordinator") ||
      relation(project.coordinator) !== req.user!.id)
  )
    fail("Pengajuan hanya diizinkan untuk proyek sendiri.")
  const requested = lines(next.lines)
  if (
    !validDay(next.start) ||
    !validDay(next.end) ||
    next.end < next.start ||
    !requested.length ||
    requested.some((l) => !l.assetId || !integer(l.qty, 1)) ||
    new Set(requested.map((l) => l.assetId)).size !== requested.length
  )
    fail("Periode dan daftar kebutuhan aset tidak valid.")
  if (operation === "create") {
    if (!(await req.transactionID))
      fail(
        "Pengajuan aset memerlukan transaksi database. Tidak ada pengajuan yang disimpan.",
      )
    project = await withContext(req, "projectTouch", () =>
      req.payload.update({
        collection: "projects",
        id: project.id,
        data: {},
        req,
        overrideAccess: true,
        depth: 0,
      }),
    )
    if (project.status === "Selesai") fail("Proyek sudah selesai.")
    const order = await lockOrder(req, relation(project.orderId))
    const period = version(order.effective)
    if (next.start < period.start || next.end > period.end)
      fail("Periode aset harus berada dalam periode proyek.")
    for (const l of requested) {
      const asset = await req.payload.findByID({
        collection: "assets",
        id: l.assetId,
        req,
        user: req.user,
        overrideAccess: false,
      })
      if (!asset.active) fail("Aset nonaktif tidak dapat diajukan.")
    }
    data.status = "Menunggu"
    data.returned = null
    return data
  }
  if (
    next.start !== old!.start ||
    next.end !== old!.end ||
    projectId !== relation(old!.projectId) ||
    !same(requested, lines(old!.lines))
  )
    fail("Rincian pengajuan yang sudah dikirim tidak dapat diubah.")
  if (!isAdmin(req)) {
    if (
      old!.status !== "Menunggu" ||
      next.status !== "Ditarik" ||
      !text(next.note)
    )
      fail("Koordinator hanya dapat menarik pengajuan menunggu dengan alasan.")
    data.returned = null
    return data
  }
  const pair = `${old!.status}:${next.status}`
  if (
    ![
      "Menunggu:Disetujui",
      "Menunggu:Ditolak",
      "Disetujui:Dipinjam",
      "Disetujui:Dibatalkan",
      "Dipinjam:Ditutup",
    ].includes(pair)
  )
    fail("Transisi peminjaman tidak valid atau sudah diproses.")
  if (["Ditolak", "Dibatalkan"].includes(next.status) && !text(next.note))
    fail("Alasan penolakan/pembatalan wajib diisi.")
  if (["Disetujui", "Dipinjam", "Ditutup"].includes(next.status)) {
    if (!(await req.transactionID))
      fail(
        "Operasi stok memerlukan transaksi database. Tidak ada stok yang diubah.",
      )
    // Touch in stable order so concurrent decisions serialize on shared assets.
    for (const assetId of requested.map((l) => l.assetId).sort())
      await withContext(req, "stockTouch", () =>
        req.payload.update({
          collection: "assets",
          id: assetId,
          data: {},
          user: req.user,
          overrideAccess: false,
          req,
        }),
      )
    const state = await inventoryState(req)
    if (next.status === "Disetujui") {
      const order = await lockOrder(req, relation(project.orderId))
      if (
        order.pending &&
        (version(order.pending).start !== version(order.effective).start ||
          version(order.pending).end !== version(order.effective).end)
      )
        fail("Revisi periode harus diputuskan sebelum reservasi.")
      for (const l of requested) {
        if (
          !state.assets.find((a) => a.id === l.assetId)?.active ||
          available(state, l.assetId, next.start, next.end, old!.id) < l.qty
        )
          fail("Stok baik tidak mencukupi pada periode pemakaian.")
      }
    }
    if (next.status === "Dipinjam") {
      for (const l of requested) {
        const out = state.requests
          .filter((r) => r.id !== old!.id && r.status === "Dipinjam")
          .reduce(
            (n, r) =>
              n + (r.lines.find((x) => x.assetId === l.assetId)?.qty || 0),
            0,
          )
        if (state.assets.find((a) => a.id === l.assetId)!.good - out < l.qty)
          fail("Stok fisik kurang. Periksa pinjaman yang belum kembali.")
      }
    }
    if (next.status === "Ditutup") {
      const conditions = next.returned?.conditions
      if (
        !Array.isArray(conditions) ||
        conditions.length !== requested.length ||
        new Set(conditions.map((c: Doc) => c.assetId)).size !== requested.length
      )
        fail("Seluruh jenis aset harus dikembalikan sekaligus.")
      for (const l of requested) {
        const condition = conditions.find((c: Doc) => c.assetId === l.assetId)
        if (
          !condition ||
          ![condition.good, condition.broken, condition.lost].every((n) =>
            integer(n),
          ) ||
          condition.good + condition.broken + condition.lost !== l.qty
        )
          fail(
            "Jumlah baik + rusak + hilang harus sama dengan jumlah dipinjam.",
          )
        if ((condition.broken || condition.lost) && !text(next.returned.note))
          fail("Catatan kerusakan/kehilangan wajib diisi.")
        const asset = state.assets.find((a) => a.id === l.assetId)!
        await withContext(req, "returnStock", () =>
          req.payload.update({
            collection: "assets",
            id: asset.id,
            user: req.user,
            overrideAccess: false,
            req,
            data: {
              good: asset.good - condition.broken - condition.lost,
              broken: asset.broken + condition.broken,
              lost: asset.lost + condition.lost,
            },
          }),
        )
      }
      data.returned = {
        date: day(),
        note: String(next.returned.note || "").slice(0, 5000),
        conditions: conditions.map((c: Doc) => ({
          assetId: c.assetId,
          good: c.good,
          broken: c.broken,
          lost: c.lost,
        })),
      }
    } else data.returned = null
  } else data.returned = null
  return data
}
