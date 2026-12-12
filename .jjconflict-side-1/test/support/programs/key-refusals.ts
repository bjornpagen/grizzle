/**
 * The names the key-refusals program reads (test/types/api/key-refusals.ts), its prelude (test/support/prelude.ts): the
 * program imports these alone, each through this module.
 */
export type { DerivedRefusal, FoldFault } from "#compiler/core/causes.ts"
export type { KeyRefusal } from "#compiler/core/errors.ts"
export type { SourceLoc } from "#compiler/core/loc.ts"
