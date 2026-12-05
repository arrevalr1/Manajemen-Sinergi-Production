import type { CollectionConfig } from "payload"
import { appWrite, projectRead } from "@/access/ops"
import { codeOnCreate, projectGuard } from "@/lib/ops-guards"

export const Projects: CollectionConfig = {
  slug: "projects",
  admin: { useAsTitle: "code", group: "Sinergi Ops" },
  access: {
    read: projectRead,
    create: appWrite,
    update: appWrite,
    delete: () => false,
  },
  hooks: {
    beforeValidate: [codeOnCreate("PRJ")],
    beforeChange: [projectGuard],
  },
  fields: [
    {
      name: "code",
      type: "text",
      required: true,
      unique: true,
      admin: { readOnly: true },
    },
    {
      name: "orderId",
      label: "Order",
      type: "relationship",
      relationTo: "orders",
      required: true,
      unique: true,
    },
    {
      name: "coordinator",
      label: "Koordinator",
      type: "relationship",
      relationTo: "users",
      required: true,
      filterOptions: {
        and: [
          { role: { equals: "Koordinator" } },
          { active: { equals: true } },
        ],
      },
    },
    {
      name: "status",
      type: "select",
      required: true,
      defaultValue: "Direncanakan",
      options: ["Direncanakan", "Berjalan", "Selesai"],
    },
    {
      name: "tasks",
      label: "Tugas",
      type: "array",
      fields: [
        { name: "title", type: "text", required: true, maxLength: 250 },
        { name: "done", type: "checkbox", defaultValue: false },
      ],
    },
    {
      name: "summary",
      type: "json",
      virtual: true,
      admin: { hidden: true },
      hooks: {
        afterRead: [
          async ({ siblingData, req }) => {
            if (!siblingData.orderId) return null
            // Internal lookup returns only operational fields, never finance/contact data.
            const order = await req.payload.findByID({
              collection: "orders",
              id:
                typeof siblingData.orderId === "object"
                  ? siblingData.orderId.id
                  : siblingData.orderId,
              overrideAccess: true,
              req,
              depth: 0,
            })
            const v = (order.effective || order.data) as {
              name: string
              client: string
              location: string
              start: string
              end: string
            }
            return {
              name: v.name,
              client: v.client,
              location: v.location,
              start: v.start,
              end: v.end,
            }
          },
        ],
      },
    },
  ],
}
