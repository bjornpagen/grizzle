import { dictionary } from "@bjornpagen/testing/dictionary"

/**
 * The ways a data step a person writes runs: a custom migration's transactional file that commits, one whose later
 * statement fails, and a no-transaction one, whose statements run alone (adapter/migrate/apply.ts runFile), whose
 * statement the server refuses for want of locks, or whose statements all run and its rows are recorded; a step
 * written at a draft's data-step slot (deploy/diff/diff.ts unguard), one written just before it, after the draft lifted
 * its guards and before its slot opens, which the runner brackets inside the draft's bracket, and one written into the
 * drafted file a refused
 * removal stopped at, which the runner brackets itself; a custom one before a roster shrink whose VALIDATE it clears
 * the way for, or before a draft that drops its level; and a custom one whose bracket the server refuses as it lifts
 * the guards, or as it sets them again. The migration's own kinds of step, never cases a person chose.
 */
export const dataSteps = dictionary([
	"commits",
	"fails",
	"alone",
	"alone out of locks",
	"alone recorded",
	"truncated",
	"truncated alone",
	"at a draft's slot",
	"just before a draft's slot",
	"truncating a table its draft adds",
	"in a stopped draft's file",
	"before a roster shrink",
	"before a level drop",
	"refused lifting its guards",
	"refused setting its guards again"
] as const)
