/**
 * The names the name brands program reads (test/types/schema/name-brands.ts), its prelude (test/support/prelude.ts):
 * the program imports these alone, each through this module.
 */
export { LoginName, ProgramName, RoleName } from "#compiler/core/ids.ts"
export type { RoleOfLogin, ServedProgram } from "#compiler/physical/install/extension.ts"
export type { RoleWorldViews } from "#compiler/physical/access/world-views.ts"
