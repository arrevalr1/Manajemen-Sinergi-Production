"use client"

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react"
import AuthScreen from "./AuthScreen"
import { recordChange } from "./persistence"
import { Badge, Empty, FeedbackContext, Field, Icon, Modal } from "./components"
import {
  available,
  csvDownload,
  date,
  day,
  money,
  paid,
  paymentStatus,
  progress,
  emptyState,
  uid,
  type State,
  type User,
  type Version,
} from "./domain"

const nav = [
  ["dashboard", "Ringkasan", "grid"],
  ["orders", "Order", "order"],
  ["approvals", "Persetujuan", "check"],
  ["projects", "Proyek", "project"],
  ["calendar", "Kalender", "calendar"],
  ["assets", "Inventaris", "box"],
  ["requests", "Peminjaman Aset", "swap"],
  ["reports", "Laporan", "chart"],
  ["users", "Pengguna", "users"],
  ["settings", "Pengaturan", "settings"],
]
const go = (path: string) => {
  window.location.hash = path
}
function Form({
  onSubmit,
  children,
}: {
  onSubmit: (d: FormData) => void | Promise<unknown>
  children: ReactNode
}) {
  return (
    <form
      onSubmit={async (e: FormEvent<HTMLFormElement>) => {
        e.preventDefault()
        await onSubmit(
          new FormData(
            e.currentTarget,
            (e.nativeEvent as SubmitEvent).submitter,
          ),
        )
      }}
    >
      {children}
    </form>
  )
}
export default function App() {
  const [s, setS] = useState<State>(emptyState)
  const [user, setUser] = useState<User | null>(null)
  const [route, setRoute] = useState("dashboard")
  const [mobile, setMobile] = useState(false)
  const [search, setSearch] = useState("")
  const [filter, setFilter] = useState("Semua status")
  const [notice, setNotice] = useState("")
  const [modal, setModalContent] = useState<ReactNode>(null)
  const setModal = (node: ReactNode) => {
    if (node) setNotice("")
    setModalContent(node)
  }
  const [report, setReport] = useState("Operasional")
  const [from, setFrom] = useState(day(-30))
  const [to, setTo] = useState(day(30))
  const [calMonth, setCalMonth] = useState(day().slice(0, 7))
  const [checking, setChecking] = useState(true)
  const [connectionError, setConnectionError] = useState("")
  const [saving, setSaving] = useState(false)
  const writeLock = useRef(false)
  const loadWorkspace = async (throwOnFailure = false) => {
    try {
      const response = await fetch("/ops-api/workspace", {
        cache: "no-store",
        credentials: "same-origin",
      })
      const result = await response.json()
      if (!response.ok || !result.ok)
        throw Error(result.error || "Database belum dapat dihubungi.")
      setS(result.state)
      setUser(result.user)
      setConnectionError("")
    } catch (error) {
      setConnectionError((error as Error).message)
      if (throwOnFailure) throw error
    } finally {
      setChecking(false)
    }
  }
  useEffect(() => {
    setRoute(location.hash.slice(1) || "dashboard")
    void loadWorkspace()
    const focus = () => {
      if (!writeLock.current) void loadWorkspace()
    }
    window.addEventListener("focus", focus)
    return () => window.removeEventListener("focus", focus)
  }, [])
  useEffect(() => {
    document.title = "Sinergi Ops — Wireframe"
    document.documentElement.lang = "id"
    const h = () => {
      setRoute(location.hash.slice(1) || "dashboard")
      setSearch("")
      setFilter("Semua status")
      setMobile(false)
      setModal(null)
    }
    window.addEventListener("hashchange", h)
    return () => window.removeEventListener("hashchange", h)
  }, [])
  useEffect(() => {
    if (notice) {
      const t = setTimeout(() => setNotice(""), 6000)
      return () => clearTimeout(t)
    }
  }, [notice])
  const admin = user?.role === "Admin",
    leader = user?.role === "Pimpinan",
    coord = user?.role === "Koordinator"
  const [section, id, action] = route.split("/")
  const ownProjects = s.projects.filter(
    (p) => !coord || p.coordinator === user?.id,
  )
  const ownRequests = s.requests.filter((r) =>
    ownProjects.some((p) => p.id === r.projectId),
  )
  const orderName = (orderId: string) =>
    s.orders.find((o) => o.id === orderId)?.data.name || orderId
  const projectName = (projectId: string) =>
    orderName(s.projects.find((p) => p.id === projectId)?.orderId || "")
  const close = () => setModal(null)
  const mutate = async (
    fn: (next: State) => void,
    message = "Perubahan berhasil disimpan.",
  ) => {
    if (writeLock.current) {
      setNotice("Tunggu hingga penyimpanan selesai.")
      return false
    }
    writeLock.current = true
    setSaving(true)
    try {
      const n = structuredClone(s)
      fn(n)
      const change = recordChange(s, n)
      const response = await fetch("/ops-api/workspace", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(change),
      })
      const result = await response.json()
      if (!response.ok || !result.ok) {
        if (response.status === 401) {
          setUser(null)
          setS(emptyState())
        }
        throw Error(result.error || "Perubahan belum tersimpan.")
      }
      setS(result.state)
      setUser(result.user)
      setNotice(message)
      close()
      return true
    } catch (e) {
      setNotice((e as Error).message)
      return false
    } finally {
      writeLock.current = false
      setSaving(false)
    }
  }
  const requireAdmin = () => {
    if (!admin)
      throw Error(
        "Akses ditolak. Hanya Admin yang dapat melakukan tindakan ini.",
      )
  }
  const projectAccess = (p: State["projects"][number]) => {
    if (!admin && (!coord || p.coordinator !== user?.id))
      throw Error("Anda tidak dapat mengelola proyek ini.")
  }
  const confirm = (
    title: string,
    fn: () => void,
    text = "Tindakan ini akan memperbarui data permanen.",
  ) =>
    setModal(
      <Modal title={title} close={close}>
        <p className="muted">{text}</p>
        <div className="form-actions">
          <button onClick={close}>Batal</button>
          <button className="primary" onClick={fn}>
            Konfirmasi
          </button>
        </div>
      </Modal>,
    )
  const approveOrder = async (oid: string, accept: boolean, reason = "") =>
    await mutate(
      (n) => {
        if (!leader) throw Error("Hanya Pimpinan yang dapat memutuskan order.")
        const o = n.orders.find((o) => o.id === oid)!
        if (!o.pending && o.status !== "Menunggu Persetujuan")
          throw Error("Tidak ada pengajuan yang perlu diputuskan.")
        if (!accept && !reason.trim())
          throw Error("Alasan penolakan wajib diisi.")
        if (accept) {
          const v = o.pending || o.data
          if (v.value < paid(o))
            throw Error("Nilai lebih kecil dari pembayaran.")
          const p = n.projects.find((p) => p.orderId === oid)
          if (
            p &&
            o.effective &&
            (v.start !== o.effective.start || v.end !== o.effective.end) &&
            n.requests.some(
              (r) =>
                r.projectId === p.id &&
                ["Disetujui", "Dipinjam"].includes(r.status),
            )
          )
            throw Error("Periode terkunci oleh reservasi/pinjaman aktif.")
          if (
            p &&
            n.requests.some(
              (r) =>
                r.projectId === p.id &&
                r.status === "Menunggu" &&
                (r.start < v.start || r.end > v.end),
            )
          )
            throw Error(
              "Pengajuan aset menunggu berada di luar periode usulan. Tarik atau tolak terlebih dahulu.",
            )
          o.effective = { ...v }
          o.data = { ...v }
          o.status = "Disetujui"
        } else if (!o.effective) o.status = "Ditolak"
        o.history.unshift(
          `${o.pending ? "Revisi" : "Order"} ${
            accept ? "disetujui" : "ditolak: " + reason
          } · ${user?.name}`,
        )
        o.pending = undefined
      },
      accept ? "Order disetujui." : "Order ditolak.",
    )
  const decision = (oid: string, accept: boolean) =>
    setModal(
      <Modal title={accept ? "Setujui order?" : "Tolak order"} close={close}>
        <Form
          onSubmit={async (d) =>
            approveOrder(oid, accept, String(d.get("reason") || ""))
          }
        >
          <p className="muted">Keputusan dicatat dalam riwayat persetujuan.</p>
          {!accept && (
            <Field label="Alasan penolakan">
              <textarea name="reason" required autoFocus />
            </Field>
          )}
          <div className="form-actions">
            <button type="button" onClick={close}>
              Batal
            </button>
            <button className="primary">
              {accept ? "Setujui order" : "Tolak order"}
            </button>
          </div>
        </Form>
      </Modal>,
    )
  const createProject = (oid: string) =>
    setModal(
      <Modal title="Buat proyek dari order" close={close}>
        <Form
          onSubmit={async (d) => {
            if (
              await mutate((n) => {
                requireAdmin()
                const o = n.orders.find((o) => o.id === oid)!
                if (
                  !o.effective ||
                  o.pending ||
                  n.projects.some((p) => p.orderId === oid)
                )
                  throw Error(
                    "Order belum memenuhi syarat atau sudah memiliki proyek.",
                  )
                n.projects.push({
                  id: uid("PRJ"),
                  orderId: oid,
                  coordinator: String(d.get("coordinator")),
                  status: "Direncanakan",
                  tasks: [],
                })
              }, "Proyek berhasil dibuat.")
            )
              go("projects")
          }}
        >
          <p className="muted">Satu order hanya dapat memiliki satu proyek.</p>
          <Field label="Koordinator">
            <select name="coordinator">
              {s.users
                .filter((u) => u.role === "Koordinator" && u.active)
                .map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
            </select>
          </Field>
          <div className="form-actions">
            <button className="primary">Buat proyek</button>
          </div>
        </Form>
      </Modal>,
    )
  const orderForm = (oid?: string) => {
    const o = s.orders.find((o) => o.id === oid)
    if (oid && !o) return <Empty text="Order tidak ditemukan." />
    const v = o?.effective || o?.data
    return (
      <>
        <PageTitle
          title={o ? "Revisi order" : "Buat order baru"}
          subtitle="Lengkapi kebutuhan kegiatan untuk proses persetujuan."
        />
        <div className="panel form-panel">
          <Form
            onSubmit={async (d) => {
              if (
                await mutate((n) => {
                  requireAdmin()
                  const v: Version = {
                    name: String(d.get("name")).trim(),
                    client: String(d.get("client")).trim(),
                    contact: String(d.get("contact")),
                    location: String(d.get("location")),
                    start: String(d.get("start")),
                    end: String(d.get("end")),
                    value: Number(d.get("value")),
                    notes: String(d.get("notes")),
                  }
                  if (
                    v.end < v.start ||
                    !Number.isSafeInteger(v.value) ||
                    v.value <= 0
                  )
                    throw Error(
                      "Periode tidak valid atau nilai harus berupa rupiah positif.",
                    )
                  if (!v.name || !v.client)
                    throw Error("Nama kegiatan dan pelanggan wajib diisi.")
                  if (o) {
                    const target = n.orders.find((x) => x.id === oid)!
                    if (target.pending)
                      throw Error("Tarik revisi tertunda terlebih dahulu.")
                    const p = n.projects.find((p) => p.orderId === oid)
                    if (p?.status === "Selesai")
                      throw Error("Proyek selesai tidak dapat direvisi.")
                    if (v.value < paid(target))
                      throw Error("Nilai tidak boleh kurang dari pembayaran.")
                    if (
                      p &&
                      target.effective &&
                      (v.start !== target.effective.start ||
                        v.end !== target.effective.end)
                    ) {
                      const rs = n.requests.filter((r) => r.projectId === p.id)
                      if (
                        rs.some((r) =>
                          ["Disetujui", "Dipinjam"].includes(r.status),
                        )
                      )
                        throw Error(
                          "Periode tidak dapat diubah saat ada reservasi/pinjaman aktif.",
                        )
                      if (
                        rs.some(
                          (r) =>
                            r.status === "Menunggu" &&
                            (r.start < v.start || r.end > v.end),
                        )
                      )
                        throw Error(
                          "Pengajuan menunggu berada di luar periode baru.",
                        )
                    }
                    if (target.effective) {
                      target.pending = v
                      target.history.unshift(
                        "Revisi diajukan untuk persetujuan ulang.",
                      )
                    } else {
                      target.data = v
                      target.status =
                        d.get("submit") === "send"
                          ? "Menunggu Persetujuan"
                          : "Draf"
                      target.history.unshift("Order diperbarui.")
                    }
                  } else
                    n.orders.push({
                      id: uid("ORD"),
                      data: v,
                      status:
                        d.get("submit") === "send"
                          ? "Menunggu Persetujuan"
                          : "Draf",
                      history: ["Order dibuat oleh Admin."],
                      payments: [],
                    })
                }, "Order berhasil disimpan.")
              )
                go("orders")
            }}
          >
            <h3>Informasi kegiatan</h3>
            <div className="form-grid">
              <Field label="Nama kegiatan">
                <input name="name" defaultValue={v?.name} required />
              </Field>
              <Field label="Nama pelanggan">
                <input name="client" defaultValue={v?.client} required />
              </Field>
              <Field label="Kontak pelanggan">
                <input name="contact" defaultValue={v?.contact} required />
              </Field>
              <Field label="Lokasi kegiatan">
                <input name="location" defaultValue={v?.location} required />
              </Field>
              <Field label="Tanggal mulai">
                <input
                  type="date"
                  name="start"
                  defaultValue={v?.start || day()}
                  required
                />
              </Field>
              <Field label="Tanggal selesai">
                <input
                  type="date"
                  name="end"
                  defaultValue={v?.end || day(1)}
                  required
                />
              </Field>
              <Field label="Nilai order (Rp)">
                <input
                  type="number"
                  name="value"
                  min="1"
                  step="1"
                  defaultValue={v?.value}
                  required
                />
              </Field>
            </div>
            <Field label="Catatan kebutuhan">
              <textarea name="notes" defaultValue={v?.notes} />
            </Field>
            {o?.effective && (
              <p className="callout">
                Versi yang telah disetujui tetap berlaku hingga revisi disetujui
                Pimpinan.
              </p>
            )}
            <div className="form-actions">
              <button type="button" onClick={async () => go("orders")}>
                Batal
              </button>
              {!o?.effective && (
                <button name="submit" value="draft">
                  Simpan draf
                </button>
              )}
              <button className="primary" name="submit" value="send">
                {o?.effective ? "Ajukan revisi" : "Ajukan persetujuan"}
              </button>
            </div>
          </Form>
        </div>
      </>
    )
  }
  function PageTitle({
    title,
    subtitle,
    children,
  }: {
    title: string
    subtitle: string
    children?: ReactNode
  }) {
    return (
      <div className="page-title">
        <div>
          <h1>{title}</h1>
          <p>{subtitle}</p>
        </div>
        <div className="actions">{children}</div>
      </div>
    )
  }
  const toolbar = (placeholder: string, statuses: string[]) => (
    <div className="toolbar">
      <div className="search">
        <Icon name="search" size={17} />
        <input
          aria-label="Cari data"
          value={search}
          placeholder={placeholder}
          onChange={async (e) => setSearch(e.target.value)}
        />
      </div>
      <select
        aria-label="Filter status"
        value={filter}
        onChange={async (e) => setFilter(e.target.value)}
      >
        <option>Semua status</option>
        {statuses.map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
      <span className="toolbar-note">Database terhubung · data tersimpan</span>
    </div>
  )
  const matches = (text: string, status: string) =>
    text.toLowerCase().includes(search.toLowerCase()) &&
    (filter === "Semua status" || filter === status)
  const table = (headers: string[], rows: ReactNode[]) =>
    rows.length ? (
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              {headers.map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>{rows}</tbody>
        </table>
      </div>
    ) : (
      <Empty />
    )
  const orderRows = (orders: State["orders"]) =>
    orders.map((o) => (
      <tr key={o.id}>
        <td>
          <a href={`#orders/${o.id}`} className="strong">
            {o.data.name}
          </a>
          <small>{o.code || o.id}</small>
        </td>
        <td>{o.data.client}</td>
        <td>{date((o.effective || o.data).start)}</td>
        <td>{money((o.effective || o.data).value)}</td>
        <td>
          <Badge>{o.pending ? "Revisi menunggu" : o.status}</Badge>
        </td>
        <td>
          <a
            className="row-arrow"
            aria-label={`Detail ${o.data.name}`}
            href={`#orders/${o.id}`}
          >
            <Icon name="arrow" size={17} />
          </a>
        </td>
      </tr>
    ))
  const requestTransition = async (rid: string, status: string, reason = "") =>
    await mutate((n) => {
      requireAdmin()
      const r = n.requests.find((r) => r.id === rid)!
      const p = n.projects.find((p) => p.id === r.projectId)!
      const o = n.orders.find((o) => o.id === p.orderId)!
      if (status === "Disetujui") {
        if (r.status !== "Menunggu") throw Error("Pengajuan sudah diproses.")
        if (
          o.pending &&
          (o.pending.start !== o.effective?.start ||
            o.pending.end !== o.effective?.end)
        )
          throw Error("Revisi periode masih menunggu keputusan.")
        for (const l of r.lines) {
          const a = n.assets.find((a) => a.id === l.assetId)!
          if (
            !a.active ||
            available(n, l.assetId, r.start, r.end, r.id) < l.qty
          )
            throw Error(`Stok ${a.name} tidak cukup pada periode ini.`)
        }
      } else if (status === "Dipinjam") {
        if (r.status !== "Disetujui")
          throw Error("Hanya reservasi disetujui yang dapat diserahkan.")
        for (const l of r.lines) {
          const a = n.assets.find((a) => a.id === l.assetId)!
          const out = n.requests
            .filter((x) => x.id !== r.id && x.status === "Dipinjam")
            .reduce(
              (v, x) =>
                v + (x.lines.find((y) => y.assetId === l.assetId)?.qty || 0),
              0,
            )
          if (a.good - out < l.qty)
            throw Error(
              `Stok fisik ${a.name} kurang. Ada pinjaman belum kembali.`,
            )
        }
      } else if (!reason.trim()) throw Error("Alasan wajib diisi.")
      r.status = status
      r.note = reason || r.note
    }, `Pengajuan ${rid}: ${status}.`)
  const requestForm = (pid?: string) => {
    if (!ownProjects.some((p) => p.status !== "Selesai"))
      return (
        <>
          <PageTitle
            title="Ajukan peminjaman aset"
            subtitle="Pilih peralatan untuk proyek yang ditugaskan kepada Anda."
          />
          <Empty text="Belum ada proyek aktif. Admin perlu membuat dan menugaskan proyek terlebih dahulu." />
        </>
      )
    return (
      <>
        <PageTitle
          title="Ajukan peminjaman aset"
          subtitle="Pilih peralatan dan periode pemakaian untuk proyek Anda."
        />
        <div className="panel form-panel">
          <Form
            onSubmit={async (d) => {
              if (
                await mutate((n) => {
                  const p = n.projects.find((p) => p.id === d.get("project"))!
                  projectAccess(p)
                  if (p.status === "Selesai")
                    throw Error("Proyek telah selesai.")
                  const v = n.orders.find((o) => o.id === p.orderId)!.effective!
                  const start = String(d.get("start")),
                    end = String(d.get("end"))
                  if (start > end || start < v.start || end > v.end)
                    throw Error(
                      "Periode pemakaian harus berada dalam periode proyek.",
                    )
                  const lines = n.assets
                    .filter((a) => a.active)
                    .map((a) => ({ assetId: a.id, qty: Number(d.get(a.id)) }))
                    .filter((l) => l.qty > 0)
                  if (
                    !lines.length ||
                    lines.some((l) => !Number.isInteger(l.qty))
                  )
                    throw Error(
                      "Pilih minimal satu aset dengan jumlah unit bulat.",
                    )
                  n.requests.push({
                    id: uid("REQ"),
                    projectId: p.id,
                    start,
                    end,
                    status: "Menunggu",
                    lines,
                    note: String(d.get("note")),
                  })
                }, "Pengajuan dikirim. Stok belum direservasi hingga Admin menyetujui.")
              )
                go("requests")
            }}
          >
            <Field label="Proyek">
              <select name="project" defaultValue={pid}>
                {ownProjects
                  .filter((p) => p.status !== "Selesai")
                  .map((p) => (
                    <option value={p.id} key={p.id}>
                      {projectName(p.id)}
                    </option>
                  ))}
              </select>
            </Field>
            <div className="form-grid">
              <Field label="Mulai pemakaian">
                <input
                  name="start"
                  type="date"
                  required
                  defaultValue={
                    pid
                      ? s.orders.find(
                          (o) =>
                            o.id ===
                            s.projects.find((p) => p.id === pid)?.orderId,
                        )?.effective?.start
                      : day()
                  }
                />
              </Field>
              <Field label="Selesai pemakaian">
                <input
                  name="end"
                  type="date"
                  required
                  defaultValue={
                    pid
                      ? s.orders.find(
                          (o) =>
                            o.id ===
                            s.projects.find((p) => p.id === pid)?.orderId,
                        )?.effective?.end
                      : day(1)
                  }
                />
              </Field>
            </div>
            <h3>Daftar kebutuhan aset</h3>
            {s.assets
              .filter((a) => a.active)
              .map((a) => (
                <div className="asset-input" key={a.id}>
                  <div>
                    <strong>{a.name}</strong>
                    <small>
                      {a.id} · {a.good} unit kondisi baik
                    </small>
                  </div>
                  <input
                    type="number"
                    aria-label={`Jumlah ${a.name}`}
                    name={a.id}
                    min="0"
                    step="1"
                    defaultValue="0"
                  />
                </div>
              ))}
            <Field label="Catatan">
              <textarea name="note" />
            </Field>
            <p className="callout">
              Ketersediaan diperiksa ulang saat persetujuan. Pengajuan menunggu
              tidak mengurangi stok.
            </p>
            <div className="form-actions">
              <button className="primary">Kirim pengajuan</button>
            </div>
          </Form>
        </div>
      </>
    )
  }
  const noAccess = <Empty text="Akses ditolak untuk peran Anda." />
  let content: ReactNode
  if (section === "dashboard") {
    const pending = s.orders.filter(
      (o) => o.status === "Menunggu Persetujuan" || o.pending,
    )
    content = (
      <>
        <PageTitle
          title={coord ? "Ringkasan proyek Anda" : "Dashboard"}
          subtitle={`Selamat datang kembali, ${user?.name.split(" ")[0]}. Berikut ringkasan operasional hari ini.`}
        >
          <span className="date-chip">
            <Icon name="calendar" size={16} />
            {date(day())}
          </span>
        </PageTitle>
        <div className="overview-label">
          <span>RINGKASAN OPERASIONAL</span>
          <span className="live">
            <span /> Data operasional
          </span>
        </div>
        <div className="stats">
          {[
            [
              coord ? "Proyek Anda" : "Order bulan ini",
              coord ? ownProjects.length : s.orders.length,
              coord ? "Proyek yang ditugaskan" : "Seluruh order yang tercatat",
              "order",
            ],
            [
              "Proyek aktif",
              ownProjects.filter((p) => p.status !== "Selesai").length,
              "Direncanakan & berjalan",
              "project",
            ],
            [
              "Menunggu persetujuan",
              coord
                ? ownRequests.filter((r) => r.status === "Menunggu").length
                : pending.length,
              coord ? "Pengajuan aset Anda" : "Order & revisi perlu ditinjau",
              "clock",
            ],
            [
              "Aset dipinjam",
              ownRequests
                .filter((r) => r.status === "Dipinjam")
                .reduce(
                  (n, r) => n + r.lines.reduce((v, l) => v + l.qty, 0),
                  0,
                ),
              "Unit belum dikembalikan",
              "box",
            ],
          ].map(([label, value, caption, icon]) => (
            <div className="stat" key={label}>
              <div className="stat-top">
                <span>{label}</span>
                <Icon name={String(icon)} size={19} />
              </div>
              <strong>{String(value).padStart(2, "0")}</strong>
              <small>{caption}</small>
            </div>
          ))}
        </div>
        <div className="dashboard-grid">
          <section className="panel">
            <div className="panel-heading">
              <div>
                <h2>Proyek berjalan</h2>
                <p>Pantau progres kegiatan tim produksi.</p>
              </div>
              <a href="#projects">
                Lihat semua <Icon name="arrow" size={15} />
              </a>
            </div>
            {ownProjects
              .filter((p) => p.status !== "Selesai")
              .map((p) => (
                <a
                  className="project-row"
                  href={`#projects/${p.id}`}
                  key={p.id}
                >
                  <div className="project-initial">
                    <Icon name="project" size={22} />
                  </div>
                  <div className="project-row-main">
                    <strong>{projectName(p.id)}</strong>
                    <small>
                      {s.orders.find((o) => o.id === p.orderId)?.data.client}
                    </small>
                    <div className="progress-line">
                      <div className="progress-track">
                        <i style={{ width: `${progress(p)}%` }} />
                      </div>
                      <span>{progress(p)}%</span>
                    </div>
                  </div>
                  <div className="project-row-end">
                    <Badge>{p.status}</Badge>
                    <small>
                      {date(
                        s.orders.find((o) => o.id === p.orderId)!.effective!
                          .start,
                      )}
                    </small>
                  </div>
                </a>
              ))}
            {!ownProjects.length && <Empty />}
            <div className="panel-foot">
              <span>
                <span className="dot" />{" "}
                {ownProjects.filter((p) => p.status !== "Selesai").length}{" "}
                proyek membutuhkan pemantauan
              </span>
              <Icon name="arrow" size={16} />
            </div>
          </section>
          <section className="panel attention">
            <div className="panel-heading">
              <div>
                <h2>Perlu perhatian</h2>
                <p>Prioritas untuk ditindaklanjuti.</p>
              </div>
              <span className="counter">
                {(coord ? 0 : pending.length) +
                  ownRequests.filter(
                    (r) => r.status === "Dipinjam" && r.end < day(),
                  ).length}
              </span>
            </div>
            {!coord && (
              <a
                href={leader ? "#approvals" : "#orders"}
                className="attention-item"
              >
                <div className="mini-icon">
                  <Icon name="order" size={18} />
                </div>
                <div>
                  <strong>{pending.length} order menunggu persetujuan</strong>
                  <p>Termasuk revisi nilai order</p>
                  <span>
                    Tinjau order <Icon name="arrow" size={13} />
                  </span>
                </div>
              </a>
            )}
            {ownRequests
              .filter((r) => r.status === "Dipinjam" && r.end < day())
              .map((r) => (
                <a
                  href={`#requests/${r.id}`}
                  className="attention-item"
                  key={r.id}
                >
                  <div className="mini-icon">
                    <Icon name="clock" size={18} />
                  </div>
                  <div>
                    <strong>Pengembalian aset terlambat</strong>
                    <p>{projectName(r.projectId)}</p>
                    <span>
                      Lihat peminjaman <Icon name="arrow" size={13} />
                    </span>
                  </div>
                </a>
              ))}
            <div className="help-note">
              <Icon name="check" size={16} />
              <span>
                Periksa antrean secara berkala agar operasional tetap lancar.
              </span>
            </div>
          </section>
        </div>
        <section className="panel recent">
          <div className="panel-heading">
            <div>
              <h2>{coord ? "Pengajuan aset terbaru" : "Order terbaru"}</h2>
              <p>
                {coord
                  ? "Status kebutuhan peralatan proyek Anda."
                  : "Kelola kebutuhan acara dari satu tempat."}
              </p>
            </div>
            <a href={coord ? "#requests" : "#orders"}>
              Lihat semua <Icon name="arrow" size={15} />
            </a>
          </div>
          {coord
            ? table(
                ["Pengajuan", "Proyek", "Status", ""],
                ownRequests.map((r) => (
                  <tr key={r.id}>
                    <td>{r.code || r.id}</td>
                    <td>{projectName(r.projectId)}</td>
                    <td>
                      <Badge>{r.status}</Badge>
                    </td>
                    <td>
                      <a href={`#requests/${r.id}`}>Detail</a>
                    </td>
                  </tr>
                )),
              )
            : table(
                [
                  "KEGIATAN / ORDER",
                  "PELANGGAN",
                  "TANGGAL MULAI",
                  "NILAI ORDER",
                  "STATUS",
                  "",
                ],
                orderRows(s.orders.slice(0, 4)),
              )}
        </section>
        <div className="bottom-grid">
          <section className="panel">
            <div className="panel-heading">
              <h2>Aktivitas terbaru</h2>
              <span className="muted">Aktivitas tersimpan</span>
            </div>
            {s.activities.slice(0, 3).map((a, i) => (
              <div className="activity" key={i}>
                <span className="activity-dot" />
                <span>{a}</span>
                <small>{i === 0 ? "Terbaru" : "Tersimpan"}</small>
              </div>
            ))}
          </section>
          <section className="quick panel">
            <h2>Akses cepat</h2>
            <p>Mulai aktivitas operasional Anda.</p>
            <div>
              {(admin
                ? [
                    ["Buat order", "orders/new", "plus"],
                    ["Tambah aset", "assets/new", "box"],
                  ]
                : leader
                  ? [
                      ["Tinjau order", "approvals", "check"],
                      ["Lihat laporan", "reports", "chart"],
                    ]
                  : [
                      ["Ajukan aset", "requests/new", "plus"],
                      ["Proyek saya", "projects", "project"],
                    ]
              ).map(([label, path, icon]) => (
                <button key={path} onClick={async () => go(path)}>
                  <Icon name={icon} size={17} />
                  {label}
                  <Icon name="arrow" size={15} />
                </button>
              ))}
            </div>
          </section>
        </div>
      </>
    )
  } else if (section === "orders" || section === "approvals") {
    if (coord || (section === "approvals" && !leader)) content = noAccess
    else if (id === "new" || action === "edit")
      content = admin ? orderForm(id === "new" ? undefined : id) : noAccess
    else if (id) {
      const o = s.orders.find((o) => o.id === id)
      if (!o) content = <Empty text="Order tidak ditemukan." />
      else {
        const v = o.effective || o.data
        const p = s.projects.find((p) => p.orderId === id)
        content = (
          <>
            <PageTitle
              title={v.name}
              subtitle={`${o.code || o.id} · ${v.client}`}
            >
              <Badge>{o.pending ? "Revisi menunggu" : o.status}</Badge>
              {admin && !o.pending && p?.status !== "Selesai" && (
                <button onClick={async () => go(`orders/${id}/edit`)}>
                  Revisi order
                </button>
              )}
            </PageTitle>
            <div className="detail-grid">
              <section className="panel padded">
                <h2>Informasi order</h2>
                <dl>
                  <dt>Pelanggan</dt>
                  <dd>{v.client}</dd>
                  <dt>Kontak</dt>
                  <dd>{v.contact}</dd>
                  <dt>Lokasi</dt>
                  <dd>{v.location}</dd>
                  <dt>Periode efektif</dt>
                  <dd>
                    {date(v.start)} – {date(v.end)}
                  </dd>
                  <dt>Nilai order</dt>
                  <dd>{money(v.value)}</dd>
                  <dt>Catatan</dt>
                  <dd>{v.notes || "—"}</dd>
                </dl>
                {p ? (
                  <button onClick={async () => go(`projects/${p.id}`)}>
                    Lihat proyek terkait <Icon name="arrow" size={15} />
                  </button>
                ) : (
                  admin &&
                  o.effective &&
                  !o.pending && (
                    <button
                      className="primary"
                      onClick={async () => createProject(id)}
                    >
                      Buat proyek
                    </button>
                  )
                )}
                {admin && ["Draf", "Ditolak"].includes(o.status) && (
                  <button
                    className="primary"
                    onClick={async () =>
                      await mutate((n) => {
                        requireAdmin()
                        n.orders.find((x) => x.id === id)!.status =
                          "Menunggu Persetujuan"
                      }, "Order diajukan.")
                    }
                  >
                    Ajukan persetujuan
                  </button>
                )}
                {admin && o.status === "Draf" && o.history.length === 1 && (
                  <button
                    onClick={async () =>
                      confirm("Hapus draf?", async () => {
                        await mutate((n) => {
                          requireAdmin()
                          n.orders = n.orders.filter((x) => x.id !== id)
                        }, "Draf dihapus.")
                        go("orders")
                      })
                    }
                  >
                    Hapus draf
                  </button>
                )}
              </section>
              <section className="panel padded">
                <h2>Persetujuan & riwayat</h2>
                {o.pending && (
                  <div className="callout">
                    <strong>Revisi menunggu persetujuan</strong>
                    <p>Nilai usulan: {money(o.pending.value)}</p>
                    <p>
                      Periode: {date(o.pending.start)} – {date(o.pending.end)}
                    </p>
                    <p>Versi efektif lama tetap berlaku.</p>
                    {admin && (
                      <button
                        onClick={async () =>
                          await mutate((n) => {
                            requireAdmin()
                            const o = n.orders.find((x) => x.id === id)!
                            o.pending = undefined
                            o.history.unshift("Revisi ditarik oleh Admin.")
                          }, "Revisi ditarik.")
                        }
                      >
                        Tarik revisi
                      </button>
                    )}
                  </div>
                )}
                {leader &&
                  (o.pending || o.status === "Menunggu Persetujuan") && (
                    <div className="actions">
                      <button onClick={async () => decision(id, false)}>
                        Tolak
                      </button>
                      <button
                        className="primary"
                        onClick={async () => decision(id, true)}
                      >
                        Setujui
                      </button>
                    </div>
                  )}
                {o.history.map((h, i) => (
                  <div className="history" key={i}>
                    <span className="dot" />
                    {h}
                  </div>
                ))}
              </section>
            </div>
            <section className="panel">
              <div className="panel-heading">
                <div>
                  <h2>Pembayaran</h2>
                  <p>
                    {paymentStatus(o)} · Terbayar {money(paid(o))} · Sisa{" "}
                    {money(v.value - paid(o))}
                  </p>
                </div>
                {admin && o.effective && paid(o) < v.value && (
                  <button
                    className="primary"
                    onClick={async () =>
                      setModal(
                        <Modal title="Catat pembayaran" close={close}>
                          <Form
                            onSubmit={async (d) =>
                              await mutate((n) => {
                                requireAdmin()
                                const o = n.orders.find((o) => o.id === id)!
                                const amount = Number(d.get("amount"))
                                const limit = Math.min(
                                  o.effective!.value,
                                  o.pending?.value ?? Infinity,
                                )
                                if (
                                  !Number.isSafeInteger(amount) ||
                                  amount <= 0 ||
                                  amount > limit - paid(o)
                                )
                                  throw Error(
                                    "Nominal melebihi sisa yang diizinkan atau tidak valid.",
                                  )
                                o.payments.push({
                                  amount,
                                  date: String(d.get("date")),
                                  method: String(d.get("method")),
                                  note: String(d.get("note")),
                                })
                              })
                            }
                          >
                            <Field label="Tanggal pembayaran">
                              <input
                                type="date"
                                name="date"
                                required
                                defaultValue={day()}
                              />
                            </Field>
                            <Field label="Nominal (Rp)">
                              <input
                                autoFocus
                                name="amount"
                                type="number"
                                min="1"
                                step="1"
                                required
                              />
                            </Field>
                            <Field label="Metode">
                              <select name="method">
                                <option>Transfer bank</option>
                                <option>Tunai</option>
                              </select>
                            </Field>
                            <Field label="Referensi / catatan">
                              <input name="note" />
                            </Field>
                            <p className="callout">
                              Pembayaran tidak dapat diedit atau dihapus.
                              Koreksi dan refund di luar cakupan prototype.
                            </p>
                            <div className="form-actions">
                              <button className="primary">
                                Konfirmasi pembayaran
                              </button>
                            </div>
                          </Form>
                        </Modal>,
                      )
                    }
                  >
                    Catat pembayaran
                  </button>
                )}
              </div>
              {table(
                ["Tanggal", "Nominal", "Metode", "Referensi / catatan"],
                o.payments.map((p, i) => (
                  <tr key={i}>
                    <td>{date(p.date)}</td>
                    <td>{money(p.amount)}</td>
                    <td>{p.method}</td>
                    <td>{p.note || "—"}</td>
                  </tr>
                )),
              )}
            </section>
          </>
        )
      }
    } else {
      const os = s.orders.filter(
        (o) =>
          (section !== "approvals" ||
            o.status === "Menunggu Persetujuan" ||
            o.pending) &&
          matches(
            `${o.data.name} ${o.id} ${o.data.client}`,
            filter === "Lunas" ||
              filter === "Sebagian" ||
              filter === "Belum dibayar"
              ? paymentStatus(o)
              : o.pending
                ? "Revisi menunggu"
                : o.status,
          ),
      )
      content = (
        <>
          <PageTitle
            title={section === "approvals" ? "Persetujuan order" : "Order"}
            subtitle="Kelola order kegiatan, persetujuan, dan pembayaran pelanggan."
          >
            {admin && (
              <button
                className="primary"
                onClick={async () => go("orders/new")}
              >
                <Icon name="plus" size={17} />
                Buat order
              </button>
            )}
          </PageTitle>
          <div className="panel">
            {toolbar("Cari kegiatan, pelanggan, atau ID order…", [
              "Draf",
              "Menunggu Persetujuan",
              "Revisi menunggu",
              "Disetujui",
              "Ditolak",
              "Belum dibayar",
              "Sebagian",
              "Lunas",
            ])}
            {table(
              [
                "KEGIATAN / ORDER",
                "PELANGGAN",
                "TANGGAL MULAI",
                "NILAI ORDER",
                "STATUS",
                "",
              ],
              orderRows(os),
            )}
            <div className="panel-foot">{os.length} order ditampilkan</div>
          </div>
        </>
      )
    }
  } else if (section === "projects") {
    const p = ownProjects.find((p) => p.id === id)
    if (id && !p)
      content = (
        <Empty text="Proyek tidak ditemukan atau tidak dapat diakses." />
      )
    else if (p) {
      const o = s.orders.find((o) => o.id === p.orderId)!
      content = (
        <>
          <PageTitle
            title={o.data.name}
            subtitle={`${p.code || p.id} · ${o.data.location}`}
          >
            <Badge>{p.status}</Badge>
            {(admin || coord) && p.status !== "Selesai" && (
              <button
                className="primary"
                onClick={async () => go(`requests/new/${p.id}`)}
              >
                Ajukan aset
              </button>
            )}
          </PageTitle>
          <div className="detail-grid">
            <section className="panel padded">
              <h2>Ringkasan proyek</h2>
              <dl>
                <dt>Periode</dt>
                <dd>
                  {date(o.effective!.start)} – {date(o.effective!.end)}
                </dd>
                <dt>Koordinator</dt>
                <dd>{s.users.find((u) => u.id === p.coordinator)?.name}</dd>
                <dt>Progres</dt>
                <dd>
                  {progress(p)}% ({p.tasks.filter((t) => t.done).length}/
                  {p.tasks.length} tugas)
                </dd>
              </dl>
              {admin && p.status !== "Selesai" && (
                <>
                  <Field label="Alihkan koordinator">
                    <select
                      value={p.coordinator}
                      onChange={async (e) =>
                        await mutate((n) => {
                          requireAdmin()
                          n.projects.find((x) => x.id === id)!.coordinator =
                            e.target.value
                        })
                      }
                    >
                      {s.users
                        .filter((u) => u.active && u.role === "Koordinator")
                        .map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.name}
                          </option>
                        ))}
                    </select>
                  </Field>
                  <button
                    onClick={async () =>
                      await mutate((n) => {
                        requireAdmin()
                        const p = n.projects.find((x) => x.id === id)!
                        if (p.status === "Direncanakan") p.status = "Berjalan"
                        else {
                          if (
                            !p.tasks.length ||
                            p.tasks.some((t) => !t.done) ||
                            n.requests.some(
                              (r) =>
                                r.projectId === id &&
                                ["Menunggu", "Disetujui", "Dipinjam"].includes(
                                  r.status,
                                ),
                            )
                          )
                            throw Error(
                              "Selesaikan semua tugas dan tutup seluruh pengajuan/pinjaman terlebih dahulu.",
                            )
                          p.status = "Selesai"
                        }
                      })
                    }
                  >
                    {p.status === "Direncanakan"
                      ? "Mulai proyek"
                      : "Selesaikan proyek"}
                  </button>
                </>
              )}
            </section>
            <section className="panel padded">
              <h2>Tugas produksi</h2>
              {p.tasks.map((t) => (
                <label className="task" key={t.id}>
                  <input
                    type="checkbox"
                    checked={t.done}
                    disabled={leader || p.status === "Selesai"}
                    onChange={async () =>
                      await mutate((n) => {
                        const p = n.projects.find((x) => x.id === id)!
                        projectAccess(p)
                        if (p.status === "Selesai")
                          throw Error("Proyek selesai.")
                        const task = p.tasks.find((x) => x.id === t.id)!
                        task.done = !task.done
                      })
                    }
                  />
                  <span className={t.done ? "done" : ""}>{t.title}</span>
                </label>
              ))}
              {!leader && p.status !== "Selesai" && (
                <Form
                  onSubmit={async (d) =>
                    await mutate((n) => {
                      const p = n.projects.find((x) => x.id === id)!
                      projectAccess(p)
                      const title = String(d.get("title")).trim()
                      if (!title) throw Error("Nama tugas wajib diisi.")
                      p.tasks.push({ id: uid("TASK"), title, done: false })
                    })
                  }
                >
                  <div className="inline-form">
                    <input
                      aria-label="Tugas baru"
                      name="title"
                      placeholder="Tambah tugas produksi…"
                      required
                    />
                    <button>
                      <Icon name="plus" size={18} />
                    </button>
                  </div>
                </Form>
              )}
            </section>
          </div>
          <section className="panel">
            <div className="panel-heading">
              <h2>Peminjaman terkait</h2>
            </div>
            {table(
              ["Pengajuan", "Periode", "Status", ""],
              ownRequests
                .filter((r) => r.projectId === id)
                .map((r) => (
                  <tr key={r.id}>
                    <td>{r.code || r.id}</td>
                    <td>
                      {date(r.start)} – {date(r.end)}
                    </td>
                    <td>
                      <Badge>{r.status}</Badge>
                    </td>
                    <td>
                      <a href={`#requests/${r.id}`}>Lihat detail</a>
                    </td>
                  </tr>
                )),
            )}
          </section>
        </>
      )
    } else
      content = (
        <>
          <PageTitle
            title="Proyek"
            subtitle="Pantau pelaksanaan, tugas tim, dan kebutuhan produksi."
          />
          {toolbar("Cari nama proyek…", [
            "Direncanakan",
            "Berjalan",
            "Selesai",
          ])}
          <div className="project-cards">
            {ownProjects
              .filter((p) => matches(projectName(p.id), p.status))
              .map((p) => (
                <a
                  href={`#projects/${p.id}`}
                  className="panel project-card"
                  key={p.id}
                >
                  <div className="card-top">
                    <span className="mini-icon">
                      <Icon name="project" />
                    </span>
                    <Badge>{p.status}</Badge>
                  </div>
                  <small>{p.code || p.id}</small>
                  <h2>{projectName(p.id)}</h2>
                  <p>
                    {s.orders.find((o) => o.id === p.orderId)?.data.location}
                  </p>
                  <div className="progress-label">
                    <span>Progres tugas</span>
                    <strong>{progress(p)}%</strong>
                  </div>
                  <div className="progress-track">
                    <i style={{ width: `${progress(p)}%` }} />
                  </div>
                  <div className="card-footer">
                    <span>
                      {s.users.find((u) => u.id === p.coordinator)?.name}
                    </span>
                    <Icon name="arrow" size={18} />
                  </div>
                </a>
              ))}
          </div>
        </>
      )
  } else if (section === "calendar") {
    const y = Number(calMonth.slice(0, 4)),
      m = Number(calMonth.slice(5)) - 1
    const count = new Date(y, m + 1, 0).getDate(),
      offset = (new Date(y, m, 1).getDay() + 6) % 7
    content = (
      <>
        <PageTitle
          title="Kalender operasional"
          subtitle="Jadwal proyek dan penggunaan aset dalam satu tampilan."
        >
          <input
            aria-label="Bulan kalender"
            type="month"
            value={calMonth}
            onChange={async (e) => setCalMonth(e.target.value)}
          />
        </PageTitle>
        <div className="panel calendar">
          <div className="calendar-head">
            {["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"].map((d) => (
              <span key={d}>{d}</span>
            ))}
          </div>
          <div className="calendar-grid">
            {Array.from({ length: offset }, (_, i) => (
              <div className="calendar-cell blank" key={`b${i}`} />
            ))}
            {Array.from({ length: count }, (_, i) => {
              const d = `${calMonth}-${String(i + 1).padStart(2, "0")}`
              return (
                <div
                  className={`calendar-cell ${d === day() ? "today" : ""}`}
                  key={d}
                >
                  <span>{i + 1}</span>
                  {ownProjects
                    .filter((p) => {
                      const v = s.orders.find((o) => o.id === p.orderId)!
                        .effective!
                      return v.start <= d && v.end >= d
                    })
                    .map((p) => (
                      <a
                        key={p.id}
                        href={`#projects/${p.id}`}
                        className="calendar-event"
                      >
                        {projectName(p.id)}
                      </a>
                    ))}
                  {ownRequests
                    .filter(
                      (r) =>
                        ["Disetujui", "Dipinjam"].includes(r.status) &&
                        r.start <= d &&
                        r.end >= d,
                    )
                    .map((r) => (
                      <a
                        className="calendar-loan"
                        key={r.id}
                        href={`#requests/${r.id}`}
                      >
                        {r.id} · Aset
                      </a>
                    ))}
                </div>
              )
            })}
          </div>
        </div>
        <p className="muted">
          Blok penuh: proyek · Garis putus-putus: pemakaian aset. Pinjaman
          terlambat tetap memblokir stok hingga dikembalikan.
        </p>
      </>
    )
  } else if (section === "assets") {
    const a = s.assets.find((a) => a.id === id)
    if (id === "new" || action === "edit")
      content = admin ? (
        <>
          <PageTitle
            title={a ? "Edit aset" : "Tambah aset"}
            subtitle="Inventaris dihitung per jenis aset dan jumlah unit."
          />
          <div className="panel form-panel">
            <Form
              onSubmit={async (d) => {
                if (
                  await mutate((n) => {
                    requireAdmin()
                    const name = String(d.get("name")).trim(),
                      good = Number(d.get("good")),
                      broken = Number(d.get("broken")),
                      lost = Number(d.get("lost"))
                    if (
                      !name ||
                      [good, broken, lost].some(
                        (x) => !Number.isInteger(x) || x < 0,
                      )
                    )
                      throw Error("Nama dan jumlah kondisi tidak valid.")
                    if (a) {
                      const target = n.assets.find((x) => x.id === id)!
                      if (
                        good < target.good ||
                        broken < target.broken ||
                        lost < target.lost
                      )
                        throw Error(
                          "Form ini hanya menambah stok. Gunakan perbaikan untuk memindahkan kondisi rusak ke baik.",
                        )
                      Object.assign(target, {
                        name,
                        category: String(d.get("category")),
                        good,
                        broken,
                        lost,
                      })
                    } else
                      n.assets.push({
                        id: uid("AST"),
                        name,
                        category: String(d.get("category")),
                        good,
                        broken,
                        lost,
                        active: true,
                      })
                  })
                )
                  go("assets")
              }}
            >
              <div className="form-grid">
                <Field label="Nama aset">
                  <input name="name" defaultValue={a?.name} required />
                </Field>
                <Field label="Kategori">
                  <select name="category" defaultValue={a?.category}>
                    {["Audio", "Lighting", "Visual", "Rigging", "Lainnya"].map(
                      (c) => (
                        <option key={c}>{c}</option>
                      ),
                    )}
                  </select>
                </Field>
                {["good", "broken", "lost"].map((k, i) => (
                  <Field
                    key={k}
                    label={["Unit baik", "Unit rusak", "Unit hilang"][i]}
                  >
                    <input
                      type="number"
                      name={k}
                      min={a ? a[(k as "good" | "broken" | "lost")] : 0}
                      step="1"
                      defaultValue={
                        a ? a[(k as "good" | "broken" | "lost")] : 0
                      }
                      required
                    />
                  </Field>
                ))}
              </div>
              <div className="form-actions">
                <button className="primary">Simpan aset</button>
              </div>
            </Form>
          </div>
        </>
      ) : (
        noAccess
      )
    else if (id)
      content = a ? (
        <>
          <PageTitle title={a.name} subtitle={`${a.id} · ${a.category}`}>
            <Badge>{a.active ? "Aktif" : "Nonaktif"}</Badge>
            {admin && (
              <button onClick={async () => go(`assets/${id}/edit`)}>
                Edit / tambah stok
              </button>
            )}
          </PageTitle>
          <div className="stats">
            {[
              ["Total unit", a.good + a.broken + a.lost],
              ["Kondisi baik", a.good],
              ["Rusak", a.broken],
              ["Hilang", a.lost],
            ].map(([l, v]) => (
              <div className="stat" key={l}>
                <span>{l}</span>
                <strong>{v}</strong>
              </div>
            ))}
          </div>
          <section className="panel padded">
            <h2>Ketersediaan & kondisi</h2>
            <p>
              Tersedia hari ini:{" "}
              <strong>{available(s, a.id, day(), day())} unit</strong>. Unit
              rusak/hilang tidak dapat dipesan.
            </p>
            {admin && (
              <div className="actions">
                <button
                  onClick={async () =>
                    await mutate((n) => {
                      requireAdmin()
                      n.assets.find((x) => x.id === id)!.active = !a.active
                    })
                  }
                >
                  {a.active ? "Nonaktifkan aset" : "Aktifkan aset"}
                </button>
                {a.broken > 0 && (
                  <button
                    onClick={async () =>
                      confirm(
                        "Perbaiki seluruh unit rusak?",
                        async () =>
                          await mutate((n) => {
                            requireAdmin()
                            const a = n.assets.find((x) => x.id === id)!
                            a.good += a.broken
                            a.broken = 0
                          }, "Kondisi aset diperbarui setelah perbaikan."),
                      )
                    }
                  >
                    Catat perbaikan ({a.broken} unit)
                  </button>
                )}
              </div>
            )}
          </section>
          <section className="panel">
            <div className="panel-heading">
              <h2>Riwayat pemakaian sesuai akses</h2>
            </div>
            {table(
              ["Pengajuan", "Proyek", "Jumlah", "Status"],
              ownRequests
                .filter((r) => r.lines.some((l) => l.assetId === id))
                .map((r) => (
                  <tr key={r.id}>
                    <td>
                      <a href={`#requests/${r.id}`}>{r.id}</a>
                    </td>
                    <td>{projectName(r.projectId)}</td>
                    <td>{r.lines.find((l) => l.assetId === id)?.qty}</td>
                    <td>
                      <Badge>{r.status}</Badge>
                    </td>
                  </tr>
                )),
            )}
          </section>
        </>
      ) : (
        <Empty text="Aset tidak ditemukan." />
      )
    else
      content = (
        <>
          <PageTitle
            title="Inventaris aset"
            subtitle="Katalog peralatan dan ketersediaan produksi."
          >
            {admin && (
              <button
                className="primary"
                onClick={async () => go("assets/new")}
              >
                <Icon name="plus" size={17} />
                Tambah aset
              </button>
            )}
          </PageTitle>
          <div className="panel">
            {toolbar("Cari nama atau kode aset…", ["Aktif", "Nonaktif"])}
            {table(
              [
                "ASET",
                "KATEGORI",
                "TOTAL",
                "BAIK",
                "RUSAK / HILANG",
                "TERSEDIA HARI INI",
                "",
              ],
              s.assets
                .filter((a) =>
                  matches(`${a.id} ${a.name}`, a.active ? "Aktif" : "Nonaktif"),
                )
                .map((a) => (
                  <tr key={a.id}>
                    <td>
                      <a className="strong" href={`#assets/${a.id}`}>
                        {a.name}
                      </a>
                      <small>
                        {a.id} · {a.active ? "Aktif" : "Nonaktif"}
                      </small>
                    </td>
                    <td>{a.category}</td>
                    <td>{a.good + a.broken + a.lost}</td>
                    <td>{a.good}</td>
                    <td>
                      {a.broken} / {a.lost}
                    </td>
                    <td>
                      <Badge>{available(s, a.id, day(), day())} unit</Badge>
                    </td>
                    <td>
                      <a href={`#assets/${a.id}`}>
                        <Icon name="arrow" size={17} />
                      </a>
                    </td>
                  </tr>
                )),
            )}
          </div>
        </>
      )
  } else if (section === "requests") {
    const r = ownRequests.find((r) => r.id === id)
    if (id === "new") content = leader ? noAccess : requestForm(action)
    else if (id && !r)
      content = (
        <Empty text="Peminjaman tidak ditemukan atau tidak dapat diakses." />
      )
    else if (r && action === "return")
      content =
        admin && r.status === "Dipinjam" ? (
          <>
            <PageTitle
              title="Pengembalian aset"
              subtitle={`${r.id} · Seluruh unit wajib dikembalikan sekaligus.`}
            />
            <div className="panel form-panel">
              <Form
                onSubmit={async (d) => {
                  if (
                    await mutate((n) => {
                      requireAdmin()
                      const r = n.requests.find((x) => x.id === id)!
                      if (r.status !== "Dipinjam")
                        throw Error("Pengembalian sudah diproses.")
                      r.returned = {
                        date: day(),
                        note: String(d.get("note")),
                        conditions: [],
                      }
                      for (const l of r.lines) {
                        const good = Number(d.get(l.assetId + "good")),
                          broken = Number(d.get(l.assetId + "broken")),
                          lost = Number(d.get(l.assetId + "lost"))
                        if (
                          [good, broken, lost].some(
                            (x) => !Number.isInteger(x) || x < 0,
                          ) ||
                          good + broken + lost !== l.qty
                        )
                          throw Error(
                            "Total kondisi harus sama dengan jumlah dipinjam.",
                          )
                        if ((broken || lost) && !String(d.get("note")).trim())
                          throw Error(
                            "Catatan kerusakan/kehilangan wajib diisi.",
                          )
                        const a = n.assets.find((a) => a.id === l.assetId)!
                        a.good -= broken + lost
                        a.broken += broken
                        a.lost += lost
                        r.returned.conditions.push({
                          assetId: l.assetId,
                          good,
                          broken,
                          lost,
                        })
                      }
                      r.status = "Ditutup"
                      r.note = `Pengembalian ${day()}: ${String(d.get("note")) || "Seluruh unit baik."}`
                    }, "Pengembalian dicatat. Kondisi dan ketersediaan aset diperbarui.")
                  )
                    go(`requests/${id}`)
                }}
              >
                {r.lines.map((l) => (
                  <div key={l.assetId} className="return-item">
                    <h3>
                      {s.assets.find((a) => a.id === l.assetId)?.name} · {l.qty}{" "}
                      unit
                    </h3>
                    <div className="form-grid three">
                      {["good", "broken", "lost"].map((k, i) => (
                        <Field key={k} label={["Baik", "Rusak", "Hilang"][i]}>
                          <input
                            name={l.assetId + k}
                            type="number"
                            min="0"
                            step="1"
                            defaultValue={i === 0 ? l.qty : 0}
                            required
                          />
                        </Field>
                      ))}
                    </div>
                  </div>
                ))}
                <Field label="Catatan kondisi / kehilangan">
                  <textarea name="note" />
                </Field>
                <div className="form-actions">
                  <button className="primary">
                    Konfirmasi seluruh pengembalian
                  </button>
                </div>
              </Form>
            </div>
          </>
        ) : (
          noAccess
        )
    else if (r)
      content = (
        <>
          <PageTitle
            title={`Peminjaman ${r.code || r.id}`}
            subtitle={projectName(r.projectId)}
          >
            <Badge>{r.status}</Badge>
          </PageTitle>
          {r.status === "Dipinjam" && r.end < day() && (
            <p className="callout">
              <strong>Terlambat dikembalikan.</strong> Pinjaman tetap memblokir
              unit sampai seluruh pengembalian dicatat.
            </p>
          )}
          <section className="panel padded">
            <h2>Detail pengajuan</h2>
            <p>
              {date(r.start)} – {date(r.end)} · Batas tanggal inklusif
            </p>
            <p className="muted">{r.note || "Tidak ada catatan."}</p>
            {table(
              ["Aset", "Jumlah diminta", "Tersedia pada periode"],
              r.lines.map((l) => (
                <tr key={l.assetId}>
                  <td>{s.assets.find((a) => a.id === l.assetId)?.name}</td>
                  <td>{l.qty} unit</td>
                  <td>{available(s, l.assetId, r.start, r.end, r.id)} unit</td>
                </tr>
              )),
            )}
            {r.returned && (
              <div className="callout">
                <strong>
                  Rincian kondisi saat pengembalian · {date(r.returned.date)}
                </strong>
                {r.returned.conditions.map((c) => (
                  <p key={c.assetId}>
                    {s.assets.find((a) => a.id === c.assetId)?.name}: {c.good}{" "}
                    baik · {c.broken} rusak · {c.lost} hilang
                  </p>
                ))}
                <p>
                  {r.returned.note ||
                    "Seluruh unit kembali dalam kondisi baik."}
                </p>
              </div>
            )}
            <div className="form-actions">
              {admin && r.status === "Menunggu" && (
                <button
                  className="primary"
                  onClick={async () => requestTransition(r.id, "Disetujui")}
                >
                  Setujui & reservasi
                </button>
              )}
              {admin && r.status === "Disetujui" && (
                <>
                  {r.lines.some(
                    (l) =>
                      available(s, l.assetId, r.start, r.end, r.id) < l.qty,
                  ) && (
                    <p className="callout">
                      Konflik reservasi: stok baik tidak mencukupi komitmen ini.
                      Periksa pinjaman terlambat, perbaiki aset, atau batalkan
                      reservasi dengan alasan.
                    </p>
                  )}
                  <button
                    className="primary"
                    onClick={async () => requestTransition(r.id, "Dipinjam")}
                  >
                    Catat penyerahan
                  </button>
                </>
              )}
              {admin && r.status === "Dipinjam" && (
                <button
                  className="primary"
                  onClick={async () => go(`requests/${r.id}/return`)}
                >
                  Catat pengembalian
                </button>
              )}
              {((admin && ["Menunggu", "Disetujui"].includes(r.status)) ||
                (coord && r.status === "Menunggu")) && (
                <button
                  onClick={async () =>
                    setModal(
                      <Modal
                        title={
                          admin
                            ? "Tolak / batalkan pengajuan"
                            : "Tarik pengajuan"
                        }
                        close={close}
                      >
                        <Form
                          onSubmit={async (d) => {
                            if (admin)
                              requestTransition(
                                r.id,
                                r.status === "Disetujui"
                                  ? "Dibatalkan"
                                  : "Ditolak",
                                String(d.get("reason")),
                              )
                            else
                              await mutate((n) => {
                                const target = n.requests.find(
                                  (x) => x.id === r.id,
                                )!
                                projectAccess(
                                  n.projects.find(
                                    (p) => p.id === target.projectId,
                                  )!,
                                )
                                if (target.status !== "Menunggu")
                                  throw Error("Pengajuan sudah diproses.")
                                target.status = "Ditarik"
                                target.note = String(d.get("reason"))
                              })
                          }}
                        >
                          <Field label="Alasan">
                            <textarea name="reason" required />
                          </Field>
                          <div className="form-actions">
                            <button className="primary">Konfirmasi</button>
                          </div>
                        </Form>
                      </Modal>,
                    )
                  }
                >
                  {admin ? "Tolak / batalkan" : "Tarik pengajuan"}
                </button>
              )}
            </div>
          </section>
        </>
      )
    else
      content = (
        <>
          <PageTitle
            title="Peminjaman aset"
            subtitle="Kelola pengajuan, reservasi, penyerahan, dan pengembalian."
          >
            {!leader && (
              <button
                className="primary"
                onClick={async () => go("requests/new")}
              >
                <Icon name="plus" size={17} />
                Ajukan aset
              </button>
            )}
          </PageTitle>
          <div className="panel">
            {toolbar("Cari proyek atau ID pengajuan…", [
              "Menunggu",
              "Disetujui",
              "Dipinjam",
              "Ditutup",
              "Ditolak",
              "Ditarik",
              "Dibatalkan",
            ])}
            {table(
              [
                "PENGAJUAN",
                "PROYEK",
                "PERIODE PEMAKAIAN",
                "JUMLAH UNIT",
                "STATUS",
                "",
              ],
              ownRequests
                .filter((r) =>
                  matches(`${r.id} ${projectName(r.projectId)}`, r.status),
                )
                .map((r) => (
                  <tr key={r.id}>
                    <td>
                      <a className="strong" href={`#requests/${r.id}`}>
                        {r.id}
                      </a>
                      {r.status === "Dipinjam" && r.end < day() && (
                        <small className="overdue">
                          Terlambat dikembalikan
                        </small>
                      )}
                    </td>
                    <td>{projectName(r.projectId)}</td>
                    <td>
                      {date(r.start)} – {date(r.end)}
                    </td>
                    <td>{r.lines.reduce((n, l) => n + l.qty, 0)}</td>
                    <td>
                      <Badge>{r.status}</Badge>
                    </td>
                    <td>
                      <a href={`#requests/${r.id}`}>
                        <Icon name="arrow" size={17} />
                      </a>
                    </td>
                  </tr>
                )),
            )}
          </div>
        </>
      )
  } else if (section === "reports") {
    const ps = ownProjects.filter((p) => {
      const v = s.orders.find((o) => o.id === p.orderId)!.effective!
      return (
        v.start >= from &&
        v.start <= to &&
        (filter === "Semua status" || p.status === filter) &&
        (!search || p.id === search)
      )
    })
    const rs = ownRequests.filter(
      (r) =>
        r.start >= from &&
        r.start <= to &&
        (filter === "Semua status" || r.status === filter) &&
        (!search || r.projectId === search),
    )
    const os = s.orders.filter(
      (o) =>
        o.effective &&
        o.effective.start >= from &&
        o.effective.start <= to &&
        (!search || s.projects.find((p) => p.orderId === o.id)?.id === search),
    )
    const pays = s.orders.flatMap((o) =>
      o.payments
        .filter(
          (p) =>
            p.date >= from &&
            p.date <= to &&
            (!search ||
              s.projects.find((pr) => pr.orderId === o.id)?.id === search),
        )
        .map((p) => ({ o, p })),
    )
    const isFinance = report === "Keuangan" && !coord
    const headers = isFinance
      ? ["Order", "Tanggal pembayaran", "Nominal", "Metode"]
      : report === "Inventaris & peminjaman"
        ? ["Pengajuan", "Proyek", "Periode mulai", "Status", "Jumlah unit"]
        : ["Proyek", "Nama kegiatan", "Koordinator", "Status", "Progres"]
    const rows: (string | number)[][] = isFinance
      ? pays.map(({ o, p }) => [o.id, p.date, p.amount, p.method])
      : report === "Inventaris & peminjaman"
        ? rs.map((r) => [
            r.id,
            projectName(r.projectId),
            r.start,
            r.status,
            r.lines.reduce((n, l) => n + l.qty, 0),
          ])
        : ps.map((p) => [
            p.id,
            projectName(p.id),
            s.users.find((u) => u.id === p.coordinator)?.name || "",
            p.status,
            `${progress(p)}%`,
          ])
    content = (
      <>
        <PageTitle
          title="Laporan"
          subtitle="Ringkasan terfilter untuk evaluasi dan dokumentasi operasional."
        >
          <button onClick={async () => window.print()}>
            <Icon name="order" size={17} />
            Cetak
          </button>
          <button
            className="primary"
            onClick={async () => csvDownload(headers, rows)}
          >
            <Icon name="download" size={17} />
            Unduh CSV
          </button>
        </PageTitle>
        <div className="tabs">
          {[
            "Operasional",
            "Inventaris & peminjaman",
            ...(!coord ? ["Keuangan"] : []),
          ].map((t) => (
            <button
              key={t}
              className={report === t ? "active" : ""}
              onClick={async () => {
                setReport(t)
                setFilter("Semua status")
              }}
            >
              {t}
            </button>
          ))}
        </div>
        <div className="panel padded report-filters">
          <Field label="Dari tanggal">
            <input
              type="date"
              value={from}
              onChange={async (e) => setFrom(e.target.value)}
            />
          </Field>
          <Field label="Sampai tanggal">
            <input
              type="date"
              value={to}
              min={from}
              onChange={async (e) => setTo(e.target.value)}
            />
          </Field>
          <Field label="Proyek">
            <select
              value={search}
              onChange={async (e) => setSearch(e.target.value)}
            >
              <option value="">Semua proyek</option>
              {ownProjects.map((p) => (
                <option key={p.id} value={p.id}>
                  {projectName(p.id)}
                </option>
              ))}
            </select>
          </Field>
          {!isFinance && (
            <Field label="Status">
              <select
                value={filter}
                onChange={async (e) => setFilter(e.target.value)}
              >
                <option>Semua status</option>
                {(report === "Operasional"
                  ? ["Direncanakan", "Berjalan", "Selesai"]
                  : ["Menunggu", "Disetujui", "Dipinjam", "Ditutup", "Ditolak"]
                ).map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </Field>
          )}
        </div>
        <p className="print-meta">
          Periode {date(from)} – {date(to)} · {user?.role} · Dicetak{" "}
          {date(day())}
        </p>
        {isFinance && (
          <div className="stats">
            <div className="stat">
              <span>Nilai order</span>
              <strong className="money-stat">
                {money(os.reduce((n, o) => n + o.effective!.value, 0))}
              </strong>
              <small>Berdasarkan tanggal mulai order</small>
            </div>
            <div className="stat">
              <span>Penerimaan pembayaran</span>
              <strong className="money-stat">
                {money(pays.reduce((n, x) => n + x.p.amount, 0))}
              </strong>
              <small>Berdasarkan tanggal pembayaran</small>
            </div>
            <div className="stat">
              <span>Saldo order terpilih</span>
              <strong className="money-stat">
                {money(
                  os.reduce((n, o) => n + o.effective!.value - paid(o), 0),
                )}
              </strong>
              <small>Seluruh pembayaran untuk order terpilih</small>
            </div>
          </div>
        )}
        <section className="panel">
          <div className="panel-heading">
            <h2>Detail laporan {report.toLowerCase()}</h2>
            <span className="muted">{rows.length} data</span>
          </div>
          {table(
            headers,
            rows.map((row, i) => (
              <tr key={i}>
                {row.map((v, j) => (
                  <td key={j}>{isFinance && j === 2 ? money(Number(v)) : v}</td>
                ))}
              </tr>
            )),
          )}
        </section>
        <p className="muted">
          CSV mengikuti filter dan akses peran. Cetak menggunakan dialog
          browser, bukan ekspor PDF langsung.
        </p>
      </>
    )
  } else if (section === "users") {
    content = !admin ? (
      noAccess
    ) : (
      <>
        <PageTitle
          title="Pengguna"
          subtitle="Aktifkan akun terdaftar dan tetapkan hak akses organisasi."
        >
          <a
            className="date-chip"
            href="/admin/collections/users"
            target="_blank"
            rel="noreferrer"
          >
            Kelola di CMS <Icon name="arrow" size={15} />
          </a>
        </PageTitle>
        <section className="panel">
          {table(
            ["Nama", "Peran", "Status", "Tindakan"],
            s.users.map((u) => (
              <tr key={u.id}>
                <td className="strong">
                  {u.name}
                  <small>{u.email}</small>
                  {u.id === user?.id && <small>Akun Anda</small>}
                </td>
                <td>
                  <select
                    aria-label={`Peran ${u.name}`}
                    value={u.role}
                    disabled={u.id === user?.id || saving}
                    onChange={async (e) => {
                      const role = e.target.value as User["role"]
                      await mutate((n) => {
                        requireAdmin()
                        n.users.find((x) => x.id === u.id)!.role = role
                      }, "Peran pengguna diperbarui.")
                    }}
                  >
                    <option>Koordinator</option>
                    <option>Pimpinan</option>
                    <option>Admin</option>
                  </select>
                </td>
                <td>
                  <Badge>{u.active ? "Aktif" : "Nonaktif"}</Badge>
                </td>
                <td>
                  <button
                    onClick={async () =>
                      await mutate((n) => {
                        requireAdmin()
                        const target = n.users.find((x) => x.id === u.id)!
                        if (target.active) {
                          if (target.id === user?.id)
                            throw Error(
                              "Anda tidak dapat menonaktifkan akun sendiri.",
                            )
                          if (
                            target.role === "Admin" &&
                            n.users.filter(
                              (x) => x.role === "Admin" && x.active,
                            ).length <= 1
                          )
                            throw Error(
                              "Admin aktif terakhir tidak dapat dinonaktifkan.",
                            )
                          if (
                            n.projects.some(
                              (p) =>
                                p.coordinator === u.id &&
                                p.status !== "Selesai",
                            )
                          )
                            throw Error(
                              "Alihkan proyek aktif koordinator terlebih dahulu.",
                            )
                        }
                        target.active = !target.active
                      })
                    }
                  >
                    {u.active ? "Nonaktifkan" : "Aktifkan"}
                  </button>
                </td>
              </tr>
            )),
          )}
        </section>
      </>
    )
  } else if (section === "settings") {
    content = !admin ? (
      noAccess
    ) : (
      <>
        <PageTitle
          title="Pengaturan organisasi"
          subtitle="Identitas organisasi dan informasi prototype akademik."
        />
        <section className="panel form-panel">
          <Form
            onSubmit={async (d) =>
              await mutate((n) => {
                requireAdmin()
                n.organization = String(d.get("organization")).trim()
              })
            }
          >
            <h2>Identitas organisasi</h2>
            <Field label="Nama organisasi">
              <input
                name="organization"
                defaultValue={s.organization}
                required
              />
            </Field>
            <button className="primary">Simpan perubahan</button>
          </Form>
        </section>
        <section className="panel padded">
          <h2>Tentang prototype</h2>
          <p>
            Sinergi Ops merupakan usulan akademik APSI. Aturan bisnis masih
            merupakan usulan yang belum dikonfirmasi melalui wawancara
            perusahaan.
          </p>
          <p>
            Wireframe grayscale · Autentikasi email/kata sandi · Database
            Payload. Data tersimpan permanen dan diakses sesuai peran.
          </p>
          <h3>Data permanen</h3>
          <p className="muted">
            Refresh dan keluar tidak menghapus data. Penghapusan massal database
            tidak tersedia dari aplikasi.
          </p>
        </section>
      </>
    )
  } else content = <Empty text="Halaman tidak ditemukan." />

  if (!user)
    return (
      <AuthScreen
        checking={checking}
        connectionError={connectionError}
        retry={() => void loadWorkspace()}
        onLogin={async () => {
          await loadWorkspace(true)
          setReport("Operasional")
          setSearch("")
          setFilter("Semua status")
          setMobile(false)
          setNotice("")
          go("dashboard")
          setRoute("dashboard")
        }}
      />
    )
  const allowedNav = nav.filter(
    ([key]) =>
      !(coord && ["orders", "approvals", "users", "settings"].includes(key)) &&
      !(key === "approvals" && !leader) &&
      !(["users", "settings"].includes(key) && !admin),
  )
  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobile ? "open" : ""}`}>
        <a href="#dashboard" className="brand">
          <div className="brand-mark">
            s<span>.</span>
          </div>
          <div>
            sinergi<span>OPERATIONS MANAGEMENT</span>
          </div>
        </a>
        <div className="workspace">
          <span className="workspace-icon">
            <Icon name="project" size={17} />
          </span>
          <div>
            <strong>{s.organization}</strong>
            <small>Ruang kerja internal</small>
          </div>
          <Icon name="down" size={15} />
        </div>
        <div className="nav-label">RUANG KERJA</div>
        <nav>
          {allowedNav
            .filter(([key]) => !["users", "settings"].includes(key))
            .map(([key, label, icon]) => (
              <a
                key={key}
                className={section === key ? "selected" : ""}
                href={`#${key}`}
              >
                <Icon name={icon} size={19} />
                <span>{label}</span>
                {key === "approvals" && (
                  <span className="nav-count">
                    {
                      s.orders.filter(
                        (o) => o.pending || o.status === "Menunggu Persetujuan",
                      ).length
                    }
                  </span>
                )}
              </a>
            ))}
        </nav>
        {admin && (
          <>
            <div className="nav-label management">MANAJEMEN</div>
            <nav>
              {allowedNav
                .filter(([key]) => ["users", "settings"].includes(key))
                .map(([key, label, icon]) => (
                  <a
                    key={key}
                    className={section === key ? "selected" : ""}
                    href={`#${key}`}
                  >
                    <Icon name={icon} size={19} />
                    <span>{label}</span>
                  </a>
                ))}
            </nav>
          </>
        )}
        <div className="sidebar-bottom">
          <div className="prototype-note">
            <span className="dot" />
            Database terhubung
            <p>
              Akses berdasarkan peran.
              <br />
              Perubahan tersimpan permanen.
            </p>
          </div>
          <div className="sidebar-user">
            <span className="avatar">
              {user.name
                .split(" ")
                .map((x) => x[0])
                .slice(0, 2)
                .join("")}
            </span>
            <div>
              <strong>{user.name}</strong>
              <small>{user.role}</small>
            </div>
            <button
              title="Keluar"
              aria-label="Keluar dari akun"
              onClick={async () => {
                try {
                  const response = await fetch("/ops-api/auth", {
                    method: "POST",
                    credentials: "same-origin",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ action: "logout" }),
                  })
                  if (!response.ok)
                    throw Error("Belum dapat keluar. Coba kembali.")
                  setUser(null)
                  setS(emptyState())
                  setModal(null)
                  setNotice("")
                } catch (error) {
                  setNotice((error as Error).message)
                }
              }}
            >
              <Icon name="exit" size={18} />
            </button>
          </div>
        </div>
      </aside>
      {mobile && (
        <button
          className="scrim"
          aria-label="Tutup navigasi"
          onClick={async () => setMobile(false)}
        />
      )}
      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="mobile-toggle"
              aria-label="Buka navigasi"
              onClick={async () => setMobile(!mobile)}
            >
              <Icon name="menu" />
            </button>
            <span>Ruang kerja</span>
            <span className="slash">/</span>
            <strong>
              {nav.find((n) => n[0] === section)?.[1] || "Halaman"}
            </strong>
            {id && (
              <>
                <span className="slash">/</span>
                <span>Detail</span>
              </>
            )}
          </div>
          <div className="topbar-right">
            <span className="wire-label">
              WIREFRAME <span>· TERHUBUNG</span>
            </span>
            <span className="topbar-divider" />
            <button
              aria-label="Lihat aktivitas dan prioritas"
              className="bell"
              onClick={async () => {
                go("dashboard")
                setNotice(
                  "Prioritas dan aktivitas terbaru ditampilkan di Dashboard.",
                )
              }}
            >
              <Icon name="bell" size={20} />
              <i />
            </button>
            <span className="avatar small">
              {user.name
                .split(" ")
                .map((x) => x[0])
                .slice(0, 2)
                .join("")}
            </span>
          </div>
        </header>
        <main key={route} aria-busy={saving}>
          {saving && (
            <p className="callout" role="status">
              Menyimpan perubahan ke database…
            </p>
          )}
          {connectionError && (
            <p className="callout" role="alert">
              {connectionError}{" "}
              <button onClick={() => void loadWorkspace()}>
                Muat ulang data
              </button>
            </p>
          )}
          {id && (
            <a href={`#${section}`} className="back-link">
              ← Kembali ke {nav.find((n) => n[0] === section)?.[1]}
            </a>
          )}
          {content}
          <footer className="page-footer">
            <span>
              © {new Date().getFullYear()} {s.organization}
            </span>
            <span>
              Sinergi Ops <span className="footer-dot">·</span> Prototype APSI{" "}
              <span className="footer-dot">·</span> v0.1 Wireframe
            </span>
          </footer>
        </main>
      </div>
      {notice && (
        <div className="toast" role="status">
          <Icon name="bell" size={18} />
          <span>{notice}</span>
          <button aria-label="Tutup pesan" onClick={async () => setNotice("")}>
            ×
          </button>
        </div>
      )}
      <FeedbackContext.Provider value={notice}>
        {modal}
      </FeedbackContext.Provider>
    </div>
  )
}
