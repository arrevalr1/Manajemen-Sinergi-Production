import type { CollectionConfig } from "payload"
import { appWrite, staffRead } from "@/access/ops"
import { codeOnCreate, assetGuard } from "@/lib/ops-guards"

export const Assets: CollectionConfig = {
  slug: "assets",
  admin: { useAsTitle: "name", group: "Sinergi Ops" },
  access: {
    read: staffRead,
    create: appWrite,
    update: appWrite,
    delete: () => false,
  },
  hooks: { beforeValidate: [codeOnCreate("AST")], beforeChange: [assetGuard] },
  fields: [
    {
      name: "code",
      type: "text",
      required: true,
      unique: true,
      admin: { readOnly: true },
    },
    { name: "name", type: "text", required: true, maxLength: 180 },
    {
      name: "category",
      type: "select",
      options: ["Audio", "Lighting", "Visual", "Rigging", "Lainnya"],
      required: true,
    },
    {
      name: "good",
      label: "Unit baik",
      type: "number",
      required: true,
      min: 0,
    },
    {
      name: "broken",
      label: "Unit rusak",
      type: "number",
      required: true,
      min: 0,
    },
    {
      name: "lost",
      label: "Unit hilang",
      type: "number",
      required: true,
      min: 0,
    },
    { name: "active", type: "checkbox", defaultValue: true },
    {
      name: "stockVersion",
      type: "number",
      defaultValue: 0,
      admin: { hidden: true },
      access: { read: () => false, create: () => false, update: () => false },
    },
  ],
}
