import "server-only"
import { cookies } from "next/headers"
import {
  createPayloadRequest,
  logoutOperation,
  refreshOperation,
} from "payload"
import { getPayloadClient } from "@/lib/payload"

const COOKIE = "app-session"
const MAX_AGE = 7200
const options = {
  httpOnly: true,
  secure: true,
  sameSite: "none" as const,
  partitioned: true,
  path: "/",
}

/** Payload-native auth, isolated from Figma/CMS cookies and identities. */
export function createAppAuth(appUserCollection: "users") {
  async function currentUser() {
    const token = (await cookies()).get(COOKIE)?.value
    if (!token) return null
    const payload = await getPayloadClient()
    const { user } = await payload.auth({
      headers: new Headers({ Authorization: `JWT ${token}` }),
    })
    return user?.collection === appUserCollection && user.active ? user : null
  }
  return {
    currentUser,
    async login(email: string, password: string) {
      const payload = await getPayloadClient()
      const result = await payload.login({
        collection: appUserCollection,
        data: { email, password },
        overrideAccess: false,
      })
      if (!result.token || !result.user?.active)
        throw new Error("Akun belum aktif.")
      ;(await cookies()).set(COOKIE, result.token, {
        ...options,
        maxAge: MAX_AGE,
      })
    },
    async logout() {
      const user = await currentUser()
      if (user) {
        const payload = await getPayloadClient()
        const req = await createPayloadRequest({ payload, user })
        await logoutOperation({
          collection: payload.collections[appUserCollection],
          req,
        })
      }
      ;(await cookies()).set(COOKIE, "", { ...options, maxAge: 0 })
    },
    async refresh() {
      const user = await currentUser()
      if (!user) throw new Error("Sesi telah berakhir. Silakan masuk kembali.")
      const payload = await getPayloadClient()
      const req = await createPayloadRequest({ payload, user })
      const result = await refreshOperation({
        collection: payload.collections[appUserCollection],
        req,
      })
      ;(await cookies()).set(COOKIE, result.refreshedToken, {
        ...options,
        maxAge: MAX_AGE,
      })
    },
  }
}
export const appAuth = createAppAuth("users")
