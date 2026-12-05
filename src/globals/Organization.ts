import type { GlobalConfig } from "payload"
import { manager, staffRead } from "@/access/ops"

export const Organization: GlobalConfig = {
  slug: "organization",
  label: "Organisasi",
  access: { read: staffRead, update: manager },
  fields: [
    {
      name: "name",
      label: "Nama organisasi",
      type: "text",
      required: true,
      defaultValue: "Sinergi Production",
      maxLength: 120,
    },
  ],
}
