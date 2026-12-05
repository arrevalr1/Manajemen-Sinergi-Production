import type { CollectionConfig, Field } from "payload"
import { appWrite, financeRead, manager, workflowField } from "@/access/ops"
import { codeOnCreate, orderGuard, orderDeleteGuard } from "@/lib/ops-guards"

const versionFields: Field[] = [
  {
    name: "name",
    label: "Nama kegiatan",
    type: "text",
    required: true,
    maxLength: 180,
  },
  {
    name: "client",
    label: "Pelanggan",
    type: "text",
    required: true,
    maxLength: 180,
  },
  { name: "contact", label: "Kontak", type: "text", maxLength: 180 },
  {
    name: "location",
    label: "Lokasi",
    type: "text",
    required: true,
    maxLength: 250,
  },
  { name: "start", label: "Mulai (YYYY-MM-DD)", type: "text", required: true },
  { name: "end", label: "Selesai (YYYY-MM-DD)", type: "text", required: true },
  {
    name: "value",
    label: "Nilai rupiah",
    type: "number",
    required: true,
    min: 1,
  },
  { name: "notes", label: "Catatan", type: "textarea", maxLength: 5000 },
]
export const Orders: CollectionConfig = {
  slug: "orders",
  admin: { useAsTitle: "code", group: "Sinergi Ops" },
  access: {
    read: financeRead,
    create: appWrite,
    update: appWrite,
    delete: manager,
  },
  hooks: {
    beforeValidate: [codeOnCreate("ORD")],
    beforeChange: [orderGuard],
    beforeDelete: [orderDeleteGuard],
  },
  fields: [
    {
      name: "code",
      label: "Kode order",
      type: "text",
      required: true,
      unique: true,
      access: { create: workflowField, update: () => false },
    },
    {
      name: "data",
      label: "Informasi order",
      type: "group",
      fields: versionFields,
    },
    {
      name: "status",
      type: "select",
      defaultValue: "Draf",
      options: ["Draf", "Menunggu Persetujuan", "Disetujui", "Ditolak"],
      access: { create: workflowField, update: workflowField },
    },
    {
      name: "effective",
      label: "Versi efektif disetujui",
      type: "json",
      access: { create: workflowField, update: workflowField },
    },
    {
      name: "pending",
      label: "Usulan revisi",
      type: "json",
      access: { create: workflowField, update: workflowField },
    },
    {
      name: "history",
      label: "Riwayat keputusan",
      type: "json",
      access: { create: workflowField, update: workflowField },
    },
    {
      name: "everSubmitted",
      type: "checkbox",
      defaultValue: false,
      admin: { readOnly: true },
      access: { create: workflowField, update: workflowField },
    },
    {
      name: "payments",
      label: "Pembayaran",
      type: "array",
      access: { create: workflowField, update: workflowField },
      fields: [
        { name: "date", type: "text", required: true },
        { name: "amount", type: "number", required: true, min: 1 },
        {
          name: "method",
          type: "select",
          options: ["Transfer bank", "Tunai"],
          required: true,
        },
        { name: "note", type: "text", maxLength: 1000 },
      ],
    },
  ],
}
