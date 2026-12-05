import { readWorkspace, writeRecord } from "@/lib/ops-store"
import { assertSameOrigin, errorResponse, readBody } from "@/lib/ops-http"

const privateHeaders = { "Cache-Control": "private, no-store" }
export async function GET() {
  try {
    return Response.json({ ok: true, ...(await readWorkspace()) }, {
      headers: privateHeaders,
    })
  } catch (error) {
    return errorResponse(error)
  }
}
export async function POST(request: Request) {
  try {
    assertSameOrigin(request)
    return Response.json(
      { ok: true, ...(await writeRecord(await readBody(request))) },
      { headers: privateHeaders },
    )
  } catch (error) {
    return errorResponse(error)
  }
}
