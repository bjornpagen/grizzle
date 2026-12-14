/**
 * @bjornpagen/grizzle/runtime, read as gRuntime: what a running application loads. A login's served workload (servedLogin, the call its generated served module makes), the wait for its ledger's head (waitForHead),
 * its layer (DbLayer), Db.open and the outcome constructors, every public error and the laws a refusal names
 * (namedLaws, derivedLaw), the login's PostgreSQL role (roleNameOf, under its connection's role space, its prefix
 * by the rule rolePrefixOf states), a served file's reader (readServedFile) and its types, and the public types; a
 * consumer's domain's checked mint is the domain entry's (@bjornpagen/grizzle/domain). The schema, laws
 * and programs are `grizzle generate`'s, which commits each login's served file and served module; an application
 * imports the module, which imports the configuration's type alone (`import type`), so no schema module is evaluated.
 */
export * from "#adapter/public/db.ts"
export * from "#adapter/public/errors.ts"
export * from "#adapter/public/head.ts"
export * from "#adapter/public/layer.ts"
export * from "#adapter/public/records.ts"
export { roleNameOf } from "#adapter/served/served.ts"
