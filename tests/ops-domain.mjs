import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import ts from "typescript"

const compiled = (path) =>
  ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.ES2022,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText
const uri = (source) =>
  `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`
const domainURI = uri(compiled("src/ops/domain.ts"))
const accessURI = uri(compiled("src/access/ops.ts"))
const guardsURI = uri(
  compiled("src/lib/ops-guards.ts")
    .replaceAll('"payload"', JSON.stringify(import.meta.resolve("payload")))
    .replaceAll("'payload'", JSON.stringify(import.meta.resolve("payload")))
    .replaceAll('"@/access/ops"', JSON.stringify(accessURI))
    .replaceAll("'@/access/ops'", JSON.stringify(accessURI))
    .replaceAll('"@/ops/domain"', JSON.stringify(domainURI))
    .replaceAll("'@/ops/domain'", JSON.stringify(domainURI)),
)
const { available, emptyState, day, paid, paymentStatus, overlap } =
  await import(domainURI)
const {
  version,
  validDay,
  orderGuard,
  projectGuard,
  requestGuard,
  assetGuard,
} = await import(guardsURI)
const { recordChange } = await import(uri(compiled("src/ops/persistence.ts")))
const { projectRead, financeRead, manager } = await import(accessURI)
const reqFor = (role) => ({
  user: {
    collection: "users",
    id: "member",
    role,
    active: true,
    name: "Penguji",
  },
  context: { opsWrite: true },
  payload: {},
})
let assertions = 0
const check = (fn) => {
  fn()
  assertions++
}
const rejected = async (fn, pattern) => {
  await assert.rejects(fn, pattern)
  assertions++
}
check(() => assert.equal(validDay("2026-02-30"), false))
check(() => assert.equal(validDay("2026-02-28"), true))
check(() => assert.throws(() => version({ name: "Missing fields" })))
const v = {
  name: "Kegiatan uji",
  client: "Pelanggan uji",
  contact: "",
  location: "Jakarta",
  start: day(1),
  end: day(3),
  value: 1000000,
  notes: "",
}
const order = {
  id: "order",
  data: v,
  effective: v,
  status: "Disetujui",
  payments: [
    { date: day(), amount: 200000, method: "Transfer bank", note: "" },
  ],
  history: [],
  everSubmitted: true,
}
check(() => assert.equal(paid(order), 200000))
check(() => assert.equal(paymentStatus(order), "Sebagian"))
check(() => assert.equal(overlap(day(1), day(2), day(2), day(3)), true))
const inventory = emptyState()
inventory.assets = [
  {
    id: "asset",
    name: "Speaker",
    category: "Audio",
    good: 10,
    broken: 2,
    lost: 0,
    active: true,
  },
]
inventory.requests = [
  {
    id: "a",
    status: "Disetujui",
    start: day(1),
    end: day(2),
    lines: [{ assetId: "asset", qty: 6 }],
  },
  {
    id: "b",
    status: "Disetujui",
    start: day(3),
    end: day(4),
    lines: [{ assetId: "asset", qty: 7 }],
  },
]
check(() => assert.equal(available(inventory, "asset", day(1), day(4)), 3))
inventory.requests[0].end = day(3)
check(() => assert.equal(available(inventory, "asset", day(1), day(4)), 0))
inventory.requests = [
  {
    id: "late",
    status: "Dipinjam",
    start: day(-3),
    end: day(-1),
    lines: [{ assetId: "asset", qty: 4 }],
  },
]
check(() => assert.equal(available(inventory, "asset", day(), day()), 6))
inventory.requests[0].status = "Menunggu"
check(() => assert.equal(available(inventory, "asset", day(), day()), 10))
check(() => assert.equal(financeRead({ req: reqFor("Koordinator") }), false))
check(() =>
  assert.deepEqual(projectRead({ req: reqFor("Koordinator") }), {
    coordinator: { equals: "member" },
  }),
)
check(() => assert.equal(manager({ req: { user: null } }), false))
await rejected(
  () =>
    orderGuard({
      operation: "update",
      req: reqFor("Admin"),
      originalDoc: order,
      data: { effective: { ...v, value: 2000000 } },
    }),
  /persetujuan|efektif/i,
)
await rejected(
  () =>
    orderGuard({
      operation: "update",
      req: reqFor("Admin"),
      originalDoc: order,
      data: { payments: [] },
    }),
  /pembayaran/i,
)
await rejected(
  () =>
    orderGuard({
      operation: "update",
      req: reqFor("Admin"),
      originalDoc: order,
      data: {
        payments: [
          ...order.payments,
          { date: day(), amount: 900000, method: "Tunai", note: "" },
        ],
      },
    }),
  /melebihi/i,
)
const result = await orderGuard({
  operation: "update",
  req: reqFor("Admin"),
  originalDoc: order,
  data: {
    payments: [
      ...order.payments,
      { date: day(), amount: 300000, method: "Tunai", note: "" },
    ],
  },
})
check(() => assert.equal(result.payments.length, 2))
await rejected(
  () =>
    orderGuard({
      operation: "update",
      req: reqFor("Koordinator"),
      originalDoc: order,
      data: {},
    }),
  /Admin/i,
)
const admin = reqFor("Admin")
admin.payload.find = async () => ({ docs: [] })
await rejected(
  () =>
    orderGuard({
      operation: "update",
      req: admin,
      originalDoc: order,
      data: { pending: { ...v, value: 100000 } },
    }),
  /pembayaran/i,
)
await rejected(
  () =>
    assetGuard({
      operation: "update",
      req: reqFor("Admin"),
      originalDoc: inventory.assets[0],
      data: { good: 1 },
    }),
  /stok/i,
)
const repair = await assetGuard({
  operation: "update",
  req: reqFor("Admin"),
  originalDoc: inventory.assets[0],
  data: { good: 12, broken: 0 },
})
check(() => assert.equal(repair.good, 12))
await rejected(
  () =>
    assetGuard({
      operation: "create",
      req: reqFor("Koordinator"),
      data: inventory.assets[0],
    }),
  /Admin/i,
)
const leader = reqFor("Pimpinan")
leader.payload.find = async () => ({ docs: [] })
const approved = await orderGuard({
  operation: "update",
  req: leader,
  originalDoc: {
    ...order,
    effective: null,
    payments: [],
    status: "Menunggu Persetujuan",
  },
  data: { effective: v, pending: null, status: "Disetujui", data: v },
})
check(() => assert.equal(approved.effective.value, 1000000))
const projectReq = reqFor("Koordinator")
projectReq.payload.findByID = async () => ({
  id: "member",
  active: true,
  role: "Koordinator",
})
await rejected(
  () =>
    projectGuard({
      operation: "update",
      req: projectReq,
      originalDoc: {
        id: "project",
        orderId: "order",
        coordinator: "member",
        status: "Berjalan",
        tasks: [],
      },
      data: { status: "Selesai" },
    }),
  /tugas|sendiri/i,
)
const requestReq = reqFor("Admin")
requestReq.payload.findByID = async () => ({
  id: "project",
  orderId: "order",
  coordinator: "member",
  status: "Berjalan",
})
await rejected(
  () =>
    requestGuard({
      operation: "update",
      req: requestReq,
      originalDoc: {
        id: "r",
        projectId: "project",
        start: day(),
        end: day(1),
        status: "Dipinjam",
        lines: [{ assetId: "asset", qty: 4 }],
      },
      data: { status: "Ditutup", returned: { conditions: [] } },
    }),
  /transaksi/i,
)
const before = emptyState(),
  after = structuredClone(before)
after.assets.push(inventory.assets[0])
check(() => assert.equal(recordChange(before, after).collection, "assets"))
after.users.push({ id: "u", name: "Other", role: "Admin", active: true })
check(() => assert.throws(() => recordChange(before, after), /satu/i))
console.log(
  `PASS: ${assertions} domain, server guard, role, and persistence assertions`,
)
