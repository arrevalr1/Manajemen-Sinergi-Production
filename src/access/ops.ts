import type { Access, FieldAccess, PayloadRequest } from "payload"

export const isCMS = (req: Pick<PayloadRequest, "user">) =>
  req.user?.collection === "admins"
export const isStaff = (req: Pick<PayloadRequest, "user">) =>
  req.user?.collection === "users" && req.user.active === true
export const hasRole = (
  req: Pick<PayloadRequest, "user">,
  ...roles: string[]
) =>
  req.user?.collection === "users" &&
  req.user.active === true &&
  roles.includes(req.user.role)
export const manager: Access = ({ req }) => isCMS(req) || hasRole(req, "Admin")
export const staffRead: Access = ({ req }) => isCMS(req) || isStaff(req)
export const financeRead: Access = ({ req }) =>
  isCMS(req) || hasRole(req, "Admin", "Pimpinan")
export const workflowField: FieldAccess = ({ req }) =>
  isCMS(req) || (isStaff(req) && req.context.opsWrite === true)
export const managerField: FieldAccess = ({ req }) =>
  isCMS(req) || hasRole(req, "Admin")
export const appWrite: Access = ({ req }) =>
  isCMS(req) || (isStaff(req) && req.context.opsWrite === true)
export const projectRead: Access = ({ req }) => {
  if (isCMS(req) || hasRole(req, "Admin", "Pimpinan")) return true
  if (hasRole(req, "Koordinator"))
    return { coordinator: { equals: req.user!.id } }
  return false
}
export const requestRead: Access = async ({ req }) => {
  if (isCMS(req) || hasRole(req, "Admin", "Pimpinan")) return true
  if (!hasRole(req, "Koordinator")) return false
  const projects = await req.payload.find({
    collection: "projects",
    user: req.user,
    overrideAccess: false,
    req,
    depth: 0,
    pagination: false,
    select: { coordinator: true },
    where: { coordinator: { equals: req.user!.id } },
  })
  return { projectId: { in: projects.docs.map((p) => p.id) } }
}
