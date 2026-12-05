import { APIError, type CollectionConfig } from "payload"
import { hasRole, isCMS, isStaff, managerField } from "@/access/ops"

export const Users: CollectionConfig = {
  slug: "users",
  admin: {
    useAsTitle: "name",
    group: "Sinergi Ops",
    defaultColumns: ["name", "email", "role", "active"],
  },
  auth: {
    tokenExpiration: 7200,
    useSessions: true,
    maxLoginAttempts: 5,
    lockTime: 15 * 60 * 1000,
  },
  access: {
    admin: () => false,
    create: ({ req }) => !req.user || isCMS(req) || hasRole(req, "Admin"),
    read: ({ req }) =>
      isCMS(req) ||
      hasRole(req, "Admin", "Pimpinan") ||
      (req.user?.collection === "users"
        ? { id: { equals: req.user.id } }
        : false),
    update: ({ req }) =>
      isCMS(req) ||
      hasRole(req, "Admin") ||
      (req.user?.collection === "users"
        ? { id: { equals: req.user.id } }
        : false),
    delete: () => false,
  },
  fields: [
    {
      name: "name",
      label: "Nama lengkap",
      type: "text",
      required: true,
      maxLength: 100,
    },
    {
      name: "role",
      label: "Peran",
      type: "select",
      required: true,
      defaultValue: "Koordinator",
      options: ["Admin", "Pimpinan", "Koordinator"],
      access: { create: managerField, update: managerField },
    },
    {
      name: "active",
      label: "Akun aktif",
      type: "checkbox",
      defaultValue: false,
      access: { create: managerField, update: managerField },
    },
  ],
  hooks: {
    beforeChange: [
      async ({ data, originalDoc, operation, req }) => {
        if (
          data.password !== undefined &&
          (typeof data.password !== "string" ||
            data.password.length < 10 ||
            data.password.length > 128)
        )
          throw new APIError("Kata sandi harus 10–128 karakter.", 400)
        if (typeof data.name === "string") data.name = data.name.trim()
        if (operation === "create" && !isCMS(req) && !hasRole(req, "Admin")) {
          data.role = "Koordinator"
          data.active = false
        }
        if (
          originalDoc?.active &&
          (data.active === false ||
            (data.role && data.role !== originalDoc.role))
        ) {
          if (
            req.user?.collection === "users" &&
            originalDoc.id === req.user.id
          )
            throw new APIError(
              "Anda tidak dapat menonaktifkan atau mengubah peran sendiri.",
              400,
            )
          if (originalDoc.role === "Admin") {
            const count = await req.payload.count({
              collection: "users",
              overrideAccess: true,
              req,
              where: {
                and: [
                  { role: { equals: "Admin" } },
                  { active: { equals: true } },
                ],
              },
            })
            if (count.totalDocs <= 1)
              throw new APIError(
                "Admin aktif terakhir tidak dapat dinonaktifkan.",
                400,
              )
          }
          const projects = await req.payload.count({
            collection: "projects",
            overrideAccess: true,
            req,
            where: {
              and: [
                { coordinator: { equals: originalDoc.id } },
                { status: { not_equals: "Selesai" } },
              ],
            },
          })
          if (projects.totalDocs)
            throw new APIError(
              "Alihkan proyek aktif pengguna terlebih dahulu.",
              400,
            )
        }
        return data
      },
    ],
    afterLogin: [
      ({ user }) => {
        if (!user.active)
          throw new APIError(
            "Akun menunggu aktivasi Admin. Hubungi pengelola organisasi.",
            403,
          )
      },
    ],
  },
}
