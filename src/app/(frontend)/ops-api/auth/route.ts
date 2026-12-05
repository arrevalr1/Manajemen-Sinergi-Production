import { APIError } from "payload"
import { appAuth } from "@/lib/app-auth"
import { getPayloadClient } from "@/lib/payload"
import { assertSameOrigin, errorResponse, readBody } from "@/lib/ops-http"

export async function POST(request: Request) {
  try {
    assertSameOrigin(request)
    const body = await readBody(request)
    if (body.action === "logout") {
      await appAuth.logout()
      return Response.json({ ok: true })
    }
    if (body.action === "refresh") {
      await appAuth.refresh()
      return Response.json({ ok: true })
    }
    const email =
      typeof body.email === "string" ? body.email.trim().toLowerCase() : ""
    const password = typeof body.password === "string" ? body.password : ""
    if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      email.length > 254 ||
      password.length < 10 ||
      password.length > 128
    )
      throw new APIError(
        "Masukkan email valid dan kata sandi 10–128 karakter.",
        400,
      )
    if (body.action === "register") {
      const name = typeof body.name === "string" ? body.name.trim() : ""
      if (!name || name.length > 100)
        throw new APIError(
          "Nama lengkap wajib diisi (maksimal 100 karakter).",
          400,
        )
      const payload = await getPayloadClient()
      try {
        // Deliberately no user, role or active from the caller.
        await payload.create({
          collection: "users",
          overrideAccess: false,
          data: { email, password, name, role: "Koordinator", active: false },
        })
      } catch {
        throw new APIError(
          "Registrasi belum berhasil. Email mungkin sudah terdaftar; coba masuk atau hubungi pengelola.",
          400,
        )
      }
      return Response.json({
        ok: true,
        message:
          "Akun berhasil didaftarkan. Tunggu aktivasi dan penetapan peran oleh Admin organisasi.",
      })
    }
    if (body.action !== "login")
      throw new APIError("Tindakan autentikasi tidak dikenal.", 400)
    try {
      await appAuth.login(email, password)
    } catch (error) {
      if (
        error instanceof APIError &&
        error.status === 403 &&
        error.message.includes("aktivasi")
      )
        throw error
      throw new APIError(
        "Email/kata sandi tidak cocok, akun belum aktif, atau login dikunci sementara. Hubungi Admin bila perlu.",
        401,
      )
    }
    return Response.json({ ok: true })
  } catch (error) {
    return errorResponse(error)
  }
}
