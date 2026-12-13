/**
 * A served upkeep removes a stored relation's rows only through its deleter, and the deleter's plans hold their shape in
 * every advice mode: over each installed deleter of a served installation (physical/ddl/tid-delete.ts
 * tidDeleterFunction, served-plans.ts deleterPlans), planned with advice absent, as stock PostgreSQL without
 * pg_plan_advice runs it, and under the advice it carries, its DELETE WHERE CURRENT OF reads its target by a Tid Scan
 * alone (deleteTargetReadsOf) and its cursor reads its relation by an index directly under a LockRows (cursorBreaksOf),
 * so a removal reads the stored relation only at the rows a key reaches, never whole and never materialized first; and
 * the installation installs at least one, so the law is never held of nothing.
 *
 * Oracle: PostgreSQL 19's generic plans of each deleter's statements (EXPLAIN (GENERIC_PLAN, FORMAT JSON)), against the
 * shape the deleter's construction states (a CurrentOfExpr's TidPath alone, allpaths.c set_plain_rel_pathlist).
 *
 * @module
 */
import { assert } from "@bjornpagen/testing/assert"
import { word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import { marksTemplate } from "#test/pg/reads/exists-marks.fixtures.ts"
import { deleterInstallations } from "#test/pg/served/deleter-plans.dictionary.ts"
import { bounded } from "#test/support/deadline.ts"
import { cursorBreaksOf, deleterPlans, deleteTargetReadsOf } from "#test/support/served-plans.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"

/** A served installation the law is held over (deleter-plans.dictionary.ts). */
type Situation = (typeof deleterInstallations)[number]

export const aServedUpkeepRemovesStoredRowsOnlyByItsDeletersTidScanUnderAKeyedCursor =
	property.exhaust(finite(word(deleterInstallations)), {
		needs: { marks: Substrate.fresh(marksTemplate) },
		box: "every installed deleter of each served installation, its cursor and its DELETE, with advice absent and under its own",
		situations: [...deleterInstallations],
		check:
			({ marks }, c: Case<Situation>) =>
			(situation) =>
				Effect.gen(function* () {
					c.note(situation)
					const side = yield* marks
					const plans = yield* Effect.gen(function* () {
						const s = yield* Substrate
						const explainer = yield* s.session({ ...ownerSession(), label: "the explainer" })
						yield* explainer.begin
						const planned = yield* deleterPlans(explainer, side.value.installation)
						yield* explainer.rollback
						return planned
					}).pipe(Effect.provideService(Substrate, side.substrate), Effect.scoped, bounded)
					const deletes = Arr.flatMap(plans, ({ plan }) => deleteTargetReadsOf(plan))
					assert.ok(
						Arr.isReadonlyArrayNonEmpty(deletes),
						"the installation installs a deleter, whose DELETE the law reads"
					)
					assert.deepEqual(
						Arr.filter(deletes, (read) => !Str.startsWith("Tid Scan of ")(read)),
						[],
						"every deleter's DELETE reads its target by tuple id"
					)
					assert.deepEqual(
						Arr.flatMap(plans, (p) =>
							p.kind === "cursor"
								? Arr.map(
										cursorBreaksOf(p.plan, p.table),
										(b) => `${b} in ${Str.slice(0, 240)(p.text)}`
									)
								: []
						),
						[],
						"every deleter's cursor locks each row of its relation an index read reaches, the LockRows directly over the read"
					)
				}),
		oracle: {
			kind: "specification",
			name: "EXPLAIN (GENERIC_PLAN, FORMAT JSON) of each installed deleter's cursor and DELETE, in each advice mode"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/tid-delete.ts",
				original: "\t\t\t\t[and(mapNonEmpty(key, (k) => eq(col(stored, k), col(given, k))))]\n",
				replacement: "\t\t\t\t[]\n",
				why: "A deleter whose probe reads S apart from the row handed it, the fenced read taking no parameter of it, is planned once and kept across the cursor's join, a Materialize over a scan of S between the LockRows and S: the rows it locks are no index read's at the row the cursor stands on."
			},
			{
				file: "test/support/served-plans.ts",
				original:
					'const scans = (node: PlanNode): boolean => Str.endsWith(" Scan")(node["Node Type"])',
				replacement:
					'const scans = (node: PlanNode): boolean => Str.startsWith("Index")(node["Node Type"])',
				why: "A law that takes an index's scan alone for a read of a relation reads no deleter's DELETE, whose target a Tid Scan reads, and no cursor's read of its relation by any other scan: it holds over nothing, which its reach refuses."
			}
		]
	})
