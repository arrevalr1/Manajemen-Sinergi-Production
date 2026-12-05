import type { State } from "./domain"

const entities = [
  [
    "orders",
    "orders",
    ["data", "status", "effective", "pending", "history", "payments"],
  ],
  ["projects", "projects", ["orderId", "coordinator", "status", "tasks"]],
  [
    "assets",
    "assets",
    ["name", "category", "good", "broken", "lost", "active"],
  ],
  [
    "requests",
    "asset-requests",
    ["projectId", "start", "end", "status", "lines", "note", "returned"],
  ],
  ["users", "users", ["name", "role", "active"]],
] as const

/** Convert one UI intent into one server-validated record operation. */
export function recordChange(before: State, after: State) {
  const changes: {
    collection: string
    operation?: string
    id?: string
    updatedAt?: string
    data?: Record<string, unknown>
    name?: string
  }[] = []
  for (const [key, collection, fields] of entities) {
    const oldRows = before[key]
    const newRows = after[key]
    for (const old of oldRows)
      if (!newRows.some((row) => row.id === old.id))
        changes.push({
          collection,
          operation: "delete",
          id: old.id,
          updatedAt: old.updatedAt,
        })
    for (const row of newRows) {
      const old = oldRows.find((old) => old.id === row.id)
      if (JSON.stringify(old) === JSON.stringify(row)) continue
      const data: Record<string, unknown> = {}
      for (const field of fields)
        data[field] = (row as unknown as Record<string, unknown>)[field] ?? null
      changes.push({ collection, id: old?.id, updatedAt: old?.updatedAt, data })
    }
  }
  if (before.organization !== after.organization)
    changes.push({ collection: "organization", name: after.organization })
  // The server performs return + stock changes in the same transaction.
  const returning = changes.find(
    (c) => c.collection === "asset-requests" && c.data?.status === "Ditutup",
  )
  const roots = returning
    ? changes.filter((c) => c.collection !== "assets")
    : changes
  if (roots.length !== 1)
    throw Error(
      roots.length
        ? "Simpan satu tindakan operasional pada satu waktu."
        : "Tidak ada perubahan untuk disimpan.",
    )
  return roots[0]
}
