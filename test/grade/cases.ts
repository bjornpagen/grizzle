/**
 * GRADE's cases and their context: each case a phase of the e2e harness's runner (test/e2e/harness.ts Phase) with the
 * lane that owns making it pass, so a red names who turns it green. A case owned by GRADE tests what PostgreSQL 19 and
 * the sealed v1 catalog already decide; every other owner's case drives that lane's component (the crossing, the
 * public command line, the clock) and is red, with the component's own answer, until the component holds.
 */

import { String as Str } from "effect"
import { type Phase, type Run } from "#test/e2e/harness.ts"
import { type Server } from "#test/grade/pg.ts"
import { type V1 } from "#test/grade/v1.ts"

/** The lanes a GRADE case may name as its owner (CUTOVER-3's dispatch). */
export type Owner =
	| "GRADE"
	| "CUTOVER-CONVERT"
	| "C-MAIN+NEXT-TOOLS"
	| "MIGRATE-GATE"
	| "GENERATIONS"
	| "CLOCK"
	| "NEXT-RUN"
	| "INSTALL-KEY"

/** One case: a phase and the lane that owns it. */
export interface GradeCase extends Phase {
	readonly owner: Owner
}

/** Where a GRADE run works: the harness's run, the server, the sealed v1 tree and the crossing's main worktree. */
export interface Context {
	readonly run: Run
	readonly server: Server
	/** The sealed migrations/qti of PS-1280's timeback history (HEADS.md). */
	readonly sealed: string
	/** A worktree of grizzle main holding CUTOVER-CONVERT's crossing/ (crossing/cross.sh). */
	readonly crossing: string
}

/** The case `tag`'s own v1 installation: database grizzle_grade_<run key>_<tag>, roles under g<key>_<tag>_. */
export const v1Of = (ctx: Context, tag: string): V1 => ({
	database: `grizzle_grade_${ctx.run.key}_${tag}`,
	prefix: `g${Str.slice(0, 6)(ctx.run.key)}${tag}_`
})
