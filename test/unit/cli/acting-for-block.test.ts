/**
 * `parsePreFinalDdl` classifies an acting-for block (a file that grants the installer a role, works as it, and
 * revokes it) by all of its statements: the block's one CREATE or DROP of a function or view decides how a resumed
 * apply tells the block done, wherever a `REVOKE … ON TABLE` stands beside it; a block with no CREATE or DROP is told
 * done by its table revoke's table, and one with neither always runs.
 *
 * Oracle: the same block without its table revoke (a revoke names no object the block makes or drops).
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { parsePreFinalDdl } from "#cli/apply.ts"

/** The block's one CREATE or DROP, if it holds one. */
const works = ["none", "createFunction", "createView", "dropFunction", "dropView"] as const

type Work = (typeof works)[number]

/** Where the block's table revoke stands: nowhere, before its work, or after it. */
const revokes = ["absent", "before", "after"] as const

type Revoke = (typeof revokes)[number]

const workSql = (work: Work): ReadonlyArray<string> =>
	({
		none: [],
		createFunction: [`CREATE FUNCTION "S"."f"() RETURNS int8 LANGUAGE sql AS 'SELECT 1';`],
		createView: [`CREATE VIEW "S"."v" WITH (security_barrier = true) AS SELECT 1;`],
		dropFunction: [`DROP FUNCTION "S"."f"();`],
		dropView: [`DROP VIEW "S"."v";`]
	})[work]

const revokeSql = `REVOKE SELECT ("id") ON TABLE "S"."t" FROM "r__App__old";`

/** The block: the role granted, its table revoke where `revoke` puts it, its work done as the role, the role revoked. */
const blockSql = (work: Work, revoke: Revoke): string =>
	Arr.join(
		[
			`GRANT "r__App__owner" TO CURRENT_USER WITH INHERIT FALSE, SET TRUE;`,
			...(revoke === "before" ? [revokeSql] : []),
			`SET LOCAL ROLE "r__App__owner";`,
			...workSql(work),
			`RESET ROLE;`,
			...(revoke === "after" ? [revokeSql] : []),
			`REVOKE "r__App__owner" FROM CURRENT_USER;`
		],
		"\n"
	)

/** How a resumed apply tells a parsed block done: its check's kind, or what else the file parsed as. */
const checkOf = (sql: string): string => {
	const parsed = parsePreFinalDdl(sql)
	return parsed.kind === "actingForBlock" ? parsed.check.kind : `not a block: ${parsed.kind}`
}

type Drawn = Readonly<{ work: Work; revoke: Revoke }>

const box = finite<Drawn>((source) => ({
	work: source.draw(element(works)),
	revoke: source.draw(element(revokes))
}))

export const anActingForBlockIsClassifiedByAllItsStatements = property.exhaust(box, {
	needs: {},
	situations: [...revokes] satisfies ReadonlyArray<Reached<Revoke>>,
	check:
		(_, c: Case<Revoke>) =>
		({ work, revoke }) =>
			Effect.sync(() => {
				c.note(revoke)
				assert.equal(
					checkOf(blockSql(work, "absent")),
					work === "none" ? "alwaysRun" : work,
					`${work}: the block without a table revoke is told done by its work`
				)
				assert.equal(
					checkOf(blockSql(work, revoke)),
					work === "none" ? (revoke === "absent" ? "alwaysRun" : "revokeOnTable") : work,
					`${work}, table revoke ${revoke}: the block is told done by its work, else by its table revoke`
				)
				if (work !== "none") {
					assert.deepEqual(
						parsePreFinalDdl(blockSql(work, revoke)),
						parsePreFinalDdl(blockSql(work, "absent")),
						`${work}, table revoke ${revoke}: a table revoke beside the work changes nothing of the block's check`
					)
				}
			}),
	oracle: {
		kind: "specification",
		name: "An acting-for block is classified by all of its statements: its CREATE or DROP decides, wherever a table revoke stands"
	},
	box: "(the block's work: none | createFunction | createView | dropFunction | dropView) x (its table revoke: absent | before | after)",
	show: ({ work, revoke }) => `${work}, table revoke ${revoke}`,
	kept: [],
	kills: []
})

/** Accepted and rejected `ALTER VIEW` statements inside an acting-for block or standalone. */
const alterViewCases = [
	"resetBarrier",
	"setBarrierTrue",
	"setBarrierFalse",
	"setInvokerTrue",
	"renameView",
	"extraOption"
] as const

type AlterViewCase = (typeof alterViewCases)[number]

const alterViewSql = (kind: AlterViewCase): string =>
	({
		resetBarrier: `ALTER VIEW "__grizzle__Pub__published"."ps__v1" RESET (security_barrier);`,
		setBarrierTrue: `ALTER VIEW "__grizzle__Pub__published"."ps__v1" SET (security_barrier = true);`,
		setBarrierFalse: `ALTER VIEW "__grizzle__Pub__published"."ps__v1" SET (security_barrier = false);`,
		setInvokerTrue: `ALTER VIEW "__grizzle__Pub__published"."ps__v1" SET (security_invoker = true);`,
		renameView: `ALTER VIEW "__grizzle__Pub__published"."ps__v1" RENAME TO "ps__v2";`,
		extraOption: `ALTER VIEW "__grizzle__Pub__published"."ps__v1" SET (security_barrier = true, security_invoker = false);`
	})[kind]

const alterViewAllowed = (kind: AlterViewCase): boolean =>
	kind === "resetBarrier" || kind === "setBarrierTrue"

const alterViewActingForSql = (kind: AlterViewCase): string =>
	Arr.join(
		[
			`GRANT "r__Pub__publisher" TO CURRENT_USER WITH INHERIT FALSE, SET TRUE;`,
			`SET LOCAL ROLE "r__Pub__publisher";`,
			alterViewSql(kind),
			`RESET ROLE;`,
			`REVOKE "r__Pub__publisher" FROM CURRENT_USER;`
		],
		"\n"
	)

const alterViewBox = finite<AlterViewCase>((source) => source.draw(element(alterViewCases)))

export const alterViewSecurityBarrierIsAdmittedAndOtherAlterViewsRejected = property.exhaust(
	alterViewBox,
	{
		needs: {},
		situations: ["allowed", "rejected"] satisfies ReadonlyArray<Reached<"allowed" | "rejected">>,
		check: (_, c: Case<"allowed" | "rejected">) => (kind) =>
			Effect.sync(() => {
				const allowed = alterViewAllowed(kind)
				c.note(allowed ? "allowed" : "rejected")
				assert.deepEqual(
					parsePreFinalDdl(alterViewActingForSql(kind)),
					allowed ? { kind: "actingForBlock", check: { kind: "alwaysRun" } } : { kind: "other" },
					`${kind}: acting-for ALTER VIEW classification`
				)
				assert.deepEqual(
					parsePreFinalDdl(alterViewSql(kind)),
					allowed ? { kind: "createOrReplace" } : { kind: "other" },
					`${kind}: standalone ALTER VIEW classification`
				)
			}),
		oracle: {
			kind: "specification",
			name: "Only ALTER VIEW ... RESET (security_barrier) and SET (security_barrier = true) are admitted as alwaysRun acting-for blocks or standalone idempotent DDL"
		},
		box: "alterViewCases: resetBarrier | setBarrierTrue | setBarrierFalse | setInvokerTrue | renameView | extraOption",
		show: (kind) => kind,
		kept: [],
		kills: []
	}
)
