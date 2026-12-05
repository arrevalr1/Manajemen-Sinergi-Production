import "server-only"
import { APIError } from "payload"

export function assertSameOrigin(request: Request) {
  const origin = request.headers.get("origin")
  const allowed = [
    process.env.NEXT_PUBLIC_SITE_URL,
    process.env.FIGMA_PUBLIC_URL,
  ]
    .filter(Boolean)
    .map((value) => new URL(value!).origin)
  let localDevelopment = false
  try {
    const url = new URL(origin || "")
    localDevelopment =
      process.env.NODE_ENV === "development" &&
      ["localhost", "127.0.0.1"].includes(url.hostname) &&
      url.host === request.headers.get("host")
  } catch {
    /* Invalid/missing origins are rejected below. */
  }
  if (!origin || (!allowed.includes(origin) && !localDevelopment))
    throw new APIError("Asal permintaan tidak diizinkan.", 403)
}
export async function readBody(request: Request) {
  const raw = await request.text()
  if (raw.length > 100_000) throw new APIError("Permintaan terlalu besar.", 413)
  try {
    const value = JSON.parse(raw)
    if (!value || typeof value !== "object" || Array.isArray(value))
      throw new Error()
    return value as Record<string, unknown>
  } catch {
    throw new APIError("Format permintaan tidak valid.", 400)
  }
}
export function errorResponse(error: unknown) {
  if (!(error instanceof APIError))
    console.error(
      "[Sinergi Ops]",
      error instanceof Error ? error.message : "Unexpected server error",
    )
  const status = error instanceof APIError ? error.status : 500
  const message =
    error instanceof APIError && status < 500
      ? error.message
      : "Layanan belum dapat memproses perubahan. Muat ulang data lalu coba kembali."
  return Response.json({ ok: false, error: message }, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  })
}
