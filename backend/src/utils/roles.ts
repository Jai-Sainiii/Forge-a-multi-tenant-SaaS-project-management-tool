/** Roles that can be given to a workspace member. Ownership is not assignable. */
export const ASSIGNABLE_ROLES = ["admin", "member", "viewer", "tester"];

export const isAssignableRole = (role: unknown): role is string =>
    typeof role === "string" && ASSIGNABLE_ROLES.includes(role);
