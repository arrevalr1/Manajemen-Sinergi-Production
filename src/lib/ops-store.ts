import "server-only"
import {
  APIError,
  commitTransaction,
  createPayloadRequest,
  initTransaction,
  killTransaction,
} from "payload"
import { appAuth } from "@/lib/app-auth"
import { getPayloadClient } from "@/lib/payload"
import {
  available,
  day,
  emptyState,
  type State,
  type User as ViewUser,
  type Version,
} from "@/ops/domain"
import { version } from "@/lib/ops-guards"

type Doc = Record<string, any>
const idOf = (v: any): string => (typeof v === "object" && v ? v.id : v)
const meta = (d: Doc) => ({ id: d.id, code: d.code, updatedAt: d.updatedAt })
const viewUser = (u: Doc): ViewUser => ({
  ...meta(u),
  name: u.name,
  email: u.email,
  role: u.role,
  active: !!u.active,
})
const safeVersion = (v: any) => (v ? version(v) : undefined)
const cleanPayments = (v: any) =>
  (v ?? []).map((p: Doc) => ({
    date: p.date,
    amount: p.amount,
    method: p.method,
    note: p.note || "",
  }))
const cleanLines = (v: any) =>
  (v ?? []).map((l: Doc) => ({ assetId: idOf(l.assetId), qty: l.qty }))

export async function readWorkspace() {
  const user = await appAuth.currentUser()
  if (!user) return { user: null, state: emptyState() }
  const payload = await getPayloadClient()
  const opts = {
    user,
    overrideAccess: false as const,
    depth: 0,
    pagination: false as const,
  }
  const [users, projects, assets, requests, organization, orders] =
    await Promise.all([
      payload.find({ collection: "users", ...opts, sort: "name" }),
      payload.find({ collection: "projects", ...opts, sort: "-createdAt" }),
      payload.find({ collection: "assets", ...opts, sort: "name" }),
      payload.find({
        collection: "asset-requests",
        ...opts,
        sort: "-createdAt",
      }),
      payload.findGlobal({ slug: "organization", user, overrideAccess: false }),
      user.role === "Koordinator"
        ? Promise.resolve({ docs: [] })
        : payload.find({ collection: "orders", ...opts, sort: "-createdAt" }),
    ])
  const state: State = {
    users: users.docs.map(viewUser),
    orders: orders.docs.map((o) => ({
      ...meta(o),
      data: version(o.data),
      effective: safeVersion(o.effective),
      pending: safeVersion(o.pending),
      status: o.status || "Draf",
      history: Array.isArray(o.history) ? o.history.map(String) : [],
      payments: cleanPayments(o.payments),
    })),
    projects: projects.docs.map((p) => ({
      ...meta(p),
      orderId: idOf(p.orderId),
      coordinator: idOf(p.coordinator),
      status: p.status,
      tasks: (p.tasks ?? []).map((t) => ({
        id: t.id!,
        title: t.title,
        done: !!t.done,
      })),
    })),
    assets: assets.docs.map((a) => ({
      ...meta(a),
      name: a.name,
      category: a.category,
      good: a.good,
      broken: a.broken,
      lost: a.lost,
      active: !!a.active,
    })),
    requests: requests.docs.map((r) => ({
      ...meta(r),
      projectId: idOf(r.projectId),
      start: r.start,
      end: r.end,
      status: r.status || "Menunggu",
      lines: cleanLines(r.lines),
      note: r.note || "",
      returned:
        r.returned as State["requests"][number]["returned"] || undefined,
    })),
    activities: [],
    organization: organization.name || "Sinergi Production",
    availability: {},
  }
  if (user.role === "Koordinator") {
    // Operational summaries are safe projections: no order value, payments,
    // customer contact, pending revision, or approval history crosses this boundary.
    state.orders = projects.docs.map((p) => {
      const v = p.summary as Omit<Version, "value" | "contact" | "notes"> | null
      const data: Version = {
        name: v?.name || p.code,
        client: v?.client || "",
        location: v?.location || "",
        start: v?.start || day(),
        end: v?.end || day(),
        value: 0,
        contact: "",
        notes: "",
      }
      return {
        id: idOf(p.orderId),
        data,
        effective: data,
        status: "Disetujui",
        history: [],
        payments: [],
      }
    })
  }
  // Capacity is an aggregate over ALL commitments, not just this user's rows.
  // The internal read is never returned; only non-identifying unit counts leave.
  const commitments = await payload.find({
    collection: "asset-requests",
    overrideAccess: true,
    depth: 0,
    pagination: false,
    where: { status: { in: ["Disetujui", "Dipinjam"] } },
  })
  const inventory: State = {
    ...state,
    availability: undefined,
    requests: commitments.docs.map((r) => ({
      ...r,
      lines: cleanLines(r.lines),
    })) as State["requests"],
  }
  for (const a of state.assets) {
    state.availability![`${a.id}:${day()}:${day()}:`] = available(
      inventory,
      a.id,
      day(),
      day(),
    )
  }
  for (const r of state.requests)
    for (const l of r.lines)
      state.availability![`${l.assetId}:${r.start}:${r.end}:${r.id}`] =
        available(inventory, l.assetId, r.start, r.end, r.id)
  state.activities = [
    ...state.projects.map((p) => ({
      date: p.updatedAt || "",
      message: `Proyek ${p.code} diperbarui`,
    })),
    ...state.requests.map((r) => ({
      date: r.updatedAt || "",
      message: `Peminjaman ${r.code}: ${r.status}`,
    })),
    ...state.orders
      .filter((o) => o.updatedAt)
      .map((o) => ({
        date: o.updatedAt!,
        message: `Order ${o.code} diperbarui`,
      })),
  ]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 8)
    .map((e) => e.message)
  return { user: viewUser(user), state }
}

export const entityFields = {
  orders: ["data", "status", "effective", "pending", "history", "payments"],
  projects: ["orderId", "coordinator", "status", "tasks"],
  assets: ["name", "category", "good", "broken", "lost", "active"],
  "asset-requests": [
    "projectId",
    "start",
    "end",
    "status",
    "lines",
    "note",
    "returned",
  ],
  users: ["name", "role", "active"],
} as const
type Entity = keyof typeof entityFields

export async function writeRecord(input: Record<string, unknown>) {
  const user = await appAuth.currentUser()
  if (!user) throw new APIError("Sesi berakhir. Silakan masuk kembali.", 401)
  const payload = await getPayloadClient()
  const req = await createPayloadRequest({
    payload,
    user,
    context: { opsWrite: true },
  })
  const started = await initTransaction(req)
  try {
    if (input.collection === "organization") {
      if (
        typeof input.name !== "string" ||
        !input.name.trim() ||
        input.name.length > 120
      )
        throw new APIError("Nama organisasi tidak valid.", 400)
      await payload.updateGlobal({
        slug: "organization",
        user,
        overrideAccess: false,
        req,
        data: { name: input.name.trim() },
      })
    } else {
      if (
        typeof input.collection !== "string" ||
        !Object.hasOwn(entityFields, input.collection)
      )
        throw new APIError("Jenis record tidak dikenal.", 400)
      const collection = input.collection as Entity
      const submitted = input.data as Doc
      if (
        input.operation !== "delete" &&
        (!submitted ||
          typeof submitted !== "object" ||
          Array.isArray(submitted))
      )
        throw new APIError("Data record tidak valid.", 400)
      if (input.id !== undefined && typeof input.id !== "string")
        throw new APIError("ID record tidak valid.", 400)
      const data: Doc = {}
      for (const field of entityFields[collection])
        if (submitted && field in submitted) data[field] = submitted[field]
      if (collection === "projects" && Array.isArray(data.tasks))
        data.tasks = data.tasks.map((t: Doc) => ({
          ...(typeof t.id === "string" && !t.id.startsWith("TASK-")
            ? { id: t.id }
            : {}),
          title: t.title,
          done: t.done,
        }))
      if (input.id) {
        const current = await payload.findByID({
          collection,
          id: input.id as string,
          user,
          overrideAccess: false,
          req,
          depth: 0,
        })
        if (
          typeof input.updatedAt !== "string" ||
          current.updatedAt !== input.updatedAt
        )
          throw new APIError(
            "Data telah berubah pada sesi lain. Muat ulang sebelum menyimpan.",
            409,
          )
        if (input.operation === "delete") {
          if (collection !== "orders")
            throw new APIError("Record ini tidak dapat dihapus.", 403)
          await payload.delete({
            collection: "orders",
            id: input.id as string,
            user,
            overrideAccess: false,
            req,
          })
        } else {
          await payload.update({
            collection,
            id: input.id as string,
            data,
            user,
            overrideAccess: false,
            req,
            depth: 0,
          })
        }
      } else {
        if (collection === "users")
          throw new APIError(
            "Akun baru harus dibuat melalui registrasi email dan kata sandi.",
            400,
          )
        // Codes are server generated; schema validates required fields in hooks.
        await payload.create({
          collection,
          data: { ...data, code: "PENDING" } as never,
          user,
          overrideAccess: false,
          req,
          depth: 0,
        })
      }
    }
    if (started) await commitTransaction(req)
  } catch (error) {
    if (started) await killTransaction(req)
    throw error
  }
  return readWorkspace()
}
