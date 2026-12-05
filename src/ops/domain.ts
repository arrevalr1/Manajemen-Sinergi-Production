export type Role = "Admin" | "Pimpinan" | "Koordinator"
export type User = {
  id: string
  code?: string
  updatedAt?: string
  name: string
  email?: string
  role: Role
  active: boolean
}
export type Version = {
  name: string
  client: string
  contact: string
  location: string
  start: string
  end: string
  value: number
  notes: string
}
export type Order = {
  id: string
  code?: string
  updatedAt?: string
  data: Version
  status: string
  effective?: Version
  pending?: Version
  history: string[]
  payments: {
    date: string
    amount: number
    method: string
    note: string
  }[]
}
export type Project = {
  id: string
  code?: string
  updatedAt?: string
  orderId: string
  coordinator: string
  status: string
  tasks: {
    id: string
    title: string
    done: boolean
  }[]
}
export type Asset = {
  id: string
  code?: string
  updatedAt?: string
  name: string
  category: string
  good: number
  broken: number
  lost: number
  active: boolean
}
export type Request = {
  id: string
  code?: string
  updatedAt?: string
  projectId: string
  start: string
  end: string
  status: string
  lines: {
    assetId: string
    qty: number
  }[]
  note: string
  returned?: {
    date: string
    note: string
    conditions: ReturnCondition[]
  }
}
export interface ReturnCondition {
  assetId: string
  good: number
  broken: number
  lost: number
}
export type State = {
  users: User[]
  orders: Order[]
  projects: Project[]
  assets: Asset[]
  requests: Request[]
  activities: string[]
  organization: string
  availability?: Record<string, number>
}
export const day = (offset = 0) => {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}
export const money = (n: number) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(n)
export const date = (d: string) =>
  new Date(d + "T00:00:00").toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
  })
export const paid = (o: Order) => o.payments.reduce((n, p) => n + p.amount, 0)
export const paymentStatus = (o: Order) =>
  paid(o) === 0
    ? "Belum dibayar"
    : paid(o) >= (o.effective || o.data).value
      ? "Lunas"
      : "Sebagian"
export const progress = (p: Project) =>
  p.tasks.length
    ? Math.round((100 * p.tasks.filter((t) => t.done).length) / p.tasks.length)
    : 0
export const uid = (prefix: string) =>
  `${prefix}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`
export const emptyState = (): State => ({
  users: [],
  orders: [],
  projects: [],
  assets: [],
  requests: [],
  activities: [],
  organization: "Sinergi Production",
})
export const overlap = (a: string, b: string, c: string, d: string) =>
  a <= d && c <= b
export function available(
  s: State,
  assetId: string,
  start: string,
  end: string,
  exclude = "",
) {
  const cached = s.availability?.[`${assetId}:${start}:${end}:${exclude}`]
  if (cached !== undefined) return cached
  const a = s.assets.find((a) => a.id === assetId)!
  const rs = s.requests.filter(
    (r) => r.id !== exclude && ["Disetujui", "Dipinjam"].includes(r.status),
  )
  const points = new Set([
    start,
    ...rs
      .flatMap((r) => [r.start, r.end])
      .filter((d) => d >= start && d <= end),
  ])
  let peak = 0
  for (const d of points) {
    let n = 0
    for (const r of rs)
      if (
        r.start <= d &&
        (r.end >= d || (r.status === "Dipinjam" && r.end < day()))
      )
        n += r.lines.find((l) => l.assetId === assetId)?.qty || 0
    peak = Math.max(peak, n)
  }
  return Math.max(0, a.good - peak)
}
export function csvDownload(headers: string[], rows: (string | number)[][]) {
  const cell = (v: string | number) => {
    let s = String(v)
    if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = "'" + s
    return `"${s.replace(/"/g, '""')}"`
  }
  const blob = new Blob(
    [
      "\ufeff" +
        [headers, ...rows].map((row) => row.map(cell).join(",")).join("\r\n"),
    ],
    { type: "text/csv;charset=utf-8;" },
  )
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = "sinergi-ops-laporan.csv"
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
