/**
 * The names the fold-carriers program reads (test/types/schema/fold-carriers.ts), its prelude (test/support/prelude.ts):
 * the program imports these alone, each through this module.
 */
export { accumulated, drawn, int4, int8, Money, money, natural } from "#compiler/public/fields.ts"
export { counted, fin, fold, Monoid, on, relation } from "#compiler/public/schema.ts"
