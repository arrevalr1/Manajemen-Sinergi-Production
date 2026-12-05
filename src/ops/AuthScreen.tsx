"use client"

import { useState } from "react"
import { Field, Icon } from "./components"

export default function AuthScreen({
  checking,
  connectionError,
  onLogin,
  retry,
}: {
  checking: boolean
  connectionError: string
  onLogin: () => Promise<void>
  retry: () => void
}) {
  const [mode, setMode] = useState<"login" | "register">("login")
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState("")
  const [showPassword, setShowPassword] = useState(false)
  return (
    <div className="login-page">
      <div className="login-story">
        <div className="brand">
          <div className="brand-mark">
            s<span>.</span>
          </div>
          <div>
            sinergi<span>OPERATIONS MANAGEMENT</span>
          </div>
        </div>
        <div>
          <span className="eyebrow">SINERGI PRODUCTION</span>
          <h1>
            Operasional terarah.
            <br />
            Produksi bersinergi.
          </h1>
          <p>
            Satu ruang kerja untuk menghubungkan order, tim produksi, dan
            seluruh kebutuhan acara.
          </p>
          <div className="login-features">
            <span>
              <Icon name="order" />
              Order & persetujuan
            </span>
            <span>
              <Icon name="project" />
              Proyek & kolaborasi tim
            </span>
            <span>
              <Icon name="box" />
              Inventaris & peminjaman
            </span>
          </div>
        </div>
        <small>WIREFRAME APSI · DATABASE TERHUBUNG</small>
      </div>
      <div className="login-main">
        <div className="login-card">
          <span className="wire-label">SINERGI OPS · AKUN ORGANISASI</span>
          <h2>
            {mode === "login" ? "Masuk ke ruang kerja" : "Buat akun Anda"}
          </h2>
          <p className="muted">
            {mode === "login"
              ? "Gunakan email dan kata sandi akun Anda. Data tersimpan permanen di backend organisasi."
              : "Daftarkan email Anda. Pengelola organisasi akan mengaktifkan akun dan menetapkan hak akses."}
          </p>
          {checking ? (
            <p className="callout" role="status">
              Memeriksa sesi Anda…
            </p>
          ) : (
            <>
              {connectionError && (
                <div className="callout" role="alert">
                  <p>{connectionError}</p>
                  <button onClick={retry}>Coba hubungkan kembali</button>
                </div>
              )}
              <form
                className="mt-7"
                onSubmit={async (e) => {
                  e.preventDefault()
                  if (busy) return
                  const data = new FormData(e.currentTarget)
                  const password = String(data.get("password"))
                  if (mode === "register" && password !== data.get("confirm")) {
                    setFeedback("Konfirmasi kata sandi tidak sama.")
                    return
                  }
                  setBusy(true)
                  setFeedback("")
                  try {
                    const response = await fetch("/ops-api/auth", {
                      method: "POST",
                      credentials: "same-origin",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        action: mode,
                        name: data.get("name"),
                        email: data.get("email"),
                        password,
                      }),
                    })
                    const result = await response.json()
                    if (!response.ok || !result.ok)
                      throw Error(result.error || "Permintaan belum berhasil.")
                    if (mode === "register") {
                      setMode("login")
                      setFeedback(result.message)
                    } else await onLogin()
                  } catch (error) {
                    setFeedback(
                      error instanceof Error
                        ? error.message
                        : "Koneksi gagal. Coba kembali.",
                    )
                  } finally {
                    setBusy(false)
                  }
                }}
              >
                <fieldset disabled={busy} className="border-0 p-0">
                  {mode === "register" && (
                    <Field label="Nama lengkap">
                      <input
                        name="name"
                        autoComplete="name"
                        required
                        maxLength={100}
                        placeholder="Nama sesuai identitas Anda"
                      />
                    </Field>
                  )}
                  <Field label="Email">
                    <input
                      name="email"
                      type="email"
                      autoComplete="email"
                      required
                      maxLength={254}
                      placeholder="nama@perusahaan.com"
                    />
                  </Field>
                  <Field label="Kata sandi">
                    <div className="flex gap-2">
                      <input
                        aria-label="Kata sandi"
                        className="min-w-0 flex-1"
                        name="password"
                        type={showPassword ? "text" : "password"}
                        autoComplete={
                          mode === "register"
                            ? "new-password"
                            : "current-password"
                        }
                        minLength={10}
                        maxLength={128}
                        required
                        placeholder="Minimal 10 karakter"
                      />
                      <button
                        type="button"
                        aria-pressed={showPassword}
                        onClick={() => setShowPassword(!showPassword)}
                      >
                        {showPassword ? "Sembunyikan" : "Lihat"}
                      </button>
                    </div>
                  </Field>
                  {mode === "register" && (
                    <Field label="Konfirmasi kata sandi">
                      <input
                        name="confirm"
                        type="password"
                        autoComplete="new-password"
                        minLength={10}
                        maxLength={128}
                        required
                      />
                    </Field>
                  )}
                  {feedback && (
                    <p className="callout" role="status">
                      {feedback}
                    </p>
                  )}
                  <button
                    className="primary w-full"
                    disabled={!!connectionError}
                  >
                    {busy
                      ? "Memproses…"
                      : mode === "login"
                        ? "Masuk"
                        : "Daftar akun"}
                    <Icon name="arrow" size={17} />
                  </button>
                </fieldset>
              </form>
              <div className="mt-5 flex items-center justify-center gap-2 text-xs text-zinc-500">
                <span>
                  {mode === "login"
                    ? "Belum memiliki akun?"
                    : "Sudah memiliki akun?"}
                </span>
                <button
                  className="border-0 bg-transparent px-1 underline"
                  disabled={busy}
                  onClick={() => {
                    setMode(mode === "login" ? "register" : "login")
                    setFeedback("")
                  }}
                >
                  {mode === "login" ? "Daftar akun" : "Masuk"}
                </button>
              </div>
            </>
          )}
          <div className="callout">
            <strong>Akses internal yang terkontrol.</strong>
            <p>
              Pendaftaran tidak memberikan hak Admin/Pimpinan. Akun menunggu
              aktivasi sebelum dapat masuk. Akun aplikasi terpisah dari akses
              CMS Figma.
            </p>
          </div>
          <p className="muted">
            Penyiapan awal: editor Figma mengaktifkan akun pertama dan
            menetapkan peran Admin melalui{" "}
            <a
              className="underline"
              href="/admin/collections/users"
              target="_blank"
              rel="noreferrer"
            >
              Pengguna di CMS
            </a>
            . Setelah itu Admin aplikasi dapat mengelola akun berikutnya.
          </p>
        </div>
        <small className="login-copyright">
          © {new Date().getFullYear()} Sinergi Production · Wireframe APSI
        </small>
      </div>
    </div>
  )
}
