import type { CollectionConfig } from "payload"
import { appWrite, requestRead, workflowField } from "@/access/ops"
import { codeOnCreate, requestGuard } from "@/lib/ops-guards"

export const AssetRequests: CollectionConfig = {
  slug: "asset-requests",
  admin: { useAsTitle: "code", group: "Sinergi Ops" },
  access: {
    read: requestRead,
    create: appWrite,
    update: appWrite,
    delete: () => false,
  },
  hooks: {
    beforeValidate: [codeOnCreate("REQ")],
    beforeChange: [requestGuard],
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
      name: "projectId",
      label: "Proyek",
      type: "relationship",
      relationTo: "projects",
      required: true,
    },
    { name: "start", type: "text", required: true },
    { name: "end", type: "text", required: true },
    {
      name: "status",
      type: "select",
      defaultValue: "Menunggu",
      options: [
        "Menunggu",
        "Disetujui",
        "Dipinjam",
        "Ditutup",
        "Ditolak",
        "Ditarik",
        "Dibatalkan",
      ],
      access: { create: workflowField, update: workflowField },
    },
    {
      name: "lines",
      label: "Kebutuhan aset",
      type: "array",
      required: true,
      minRows: 1,
      fields: [
        {
          name: "assetId",
          type: "relationship",
          relationTo: "assets",
          required: true,
        },
        { name: "qty", type: "number", required: true, min: 1 },
      ],
    },
    { name: "note", type: "textarea", maxLength: 5000 },
    {
      name: "returned",
      label: "Pengembalian",
      type: "json",
      access: { create: workflowField, update: workflowField },
    },
  ],
}
