/**
 * The names the fold-parts program reads (test/types/schema/fold-parts.ts), its prelude (test/support/prelude.ts):
 * the program imports these alone, each through this module.
 */
export { accumulated, drawn, int4, int8, natural } from "#compiler/public/fields.ts"
export { counted, fin, fold, Monoid, on, ordered, relation, tree } from "#compiler/public/schema.ts"
export { str } from "#compiler/public/text.ts"
