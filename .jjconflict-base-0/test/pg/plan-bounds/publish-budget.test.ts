import { assert, defined } from "@bjornpagen/testing/assert"
/**
 * A publish's work held to its laws, in counts PostgreSQL states, never time: the insert of every member of a
 * qti-pie-shaped unit (planned-queries.fixtures.ts publishGen: members each a child of the first, wide, many facts each,
 * a stored or live join of them a rule checks), made on a brand-new backend and again on the same session.
 *
 * - **Statements at their written width.** The call sends at most one statement that writes for each relation it
 *   writes (statementsOf, steps write, single and familyWrite): a write of k relations is never cut into more.
 * - **Each statement states each thing once.** A writing statement raises each object's refusal in one arm, one
 *   arm for a unique object whether a pair within the input or a stored occupant meets it (write/insert/unique.ts
 *   probeObjects), and computes the first member's generated field `g`, a unique object's field, once, in the probe's
 *   requested facts (unique.ts requestedFacts), however many places the probe reads it: its text is counted, never
 *   timed, as PostgreSQL parses and plans each byte of it on a brand-new backend.
 * - **A wrapper renames nothing.** A query a level PostgreSQL names reads through one item (sql/bind.ts `wrapper`)
 *   by the query's own output names where they name each output once, so no statement renames an output `c<n>` and
 *   back: its text is parsed and planned on a brand-new backend, each rename two names more.
 * - **A warm call plans nothing.** A session plans each statement it runs once, every statement served under its
 *   generic plan and every PL/pgSQL statement's plan kept by its function for the backend's life, so a later call on
 *   the same session plans none of what its first planned: the hot path's planning is zero.
 *
 * Oracle: pg_stat_statements, track all and track_planning on: each entry's plans and calls, and the bytes of the texts
 * planned, for each call after its reset; statementsOf for the statements the call sends.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option, Record as Rec, String as Str } from "effect"
import { sqlstates } from "#compiler/core/sqlstate.ts"
import {
	generationCall,
	measured,
	type PlannedFeature,
	publishGen
} from "#test/pg/plan-bounds/planned-queries.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** The texts that end a literal and open the next in a refusal arm's targets, a text cast between them. */
const armGap = `'::"pg_catalog"."text", '`

/** The SQLSTATEs grizzle raises, any of which an arm's first literal spells. */
const raisedStates: ReadonlySet<string> = new Set(Rec.values(sqlstates))

/**
 * The refusal arms a statement's text states (write/refusal.ts sourcedRefusalGuard), each as its SQLSTATE's literal
 * and its constraint field's, the object it refuses: each pair of text literals one gap apart whose first is a
 * SQLSTATE grizzle raises.
 */
const armsOf = (sql: string): ReadonlyArray<string> => {
	const pieces = Str.split(armGap)(sql)
	return Arr.flatMap(Arr.drop(pieces, 1), (piece, at) => {
		const state = Str.slice(-5)(defined(pieces[at], "the text before an arm's gap"))
		return raisedStates.has(state)
			? [
					`${state} ${Str.slice(
						0,
						Option.getOrElse(Str.indexOf("'")(piece), () => piece.length)
					)(piece)}`
				]
			: []
	})
}

/** How many times `text` holds `part`, never overlapping. */
const occurrences = (text: string, part: string): number => Str.split(part)(text).length - 1

/**
 * The outputs a statement reads through a wrapper renamed back (sql/bind.ts `wrapper`): each `"<alias>"."c<n>" AS "`,
 * a column the wrapper named by its place read under another name.
 */
const wrapperRenames = (sql: string): number =>
	Arr.length(
		Arr.filter(Arr.dropRight(Str.split(`" AS "`)(sql), 1), (before) =>
			Option.match(Str.lastIndexOf(`"."c`)(before), {
				onNone: () => false,
				onSome: (at) => {
					const digits = Str.slice(at + 4)(before)
					return (
						Str.isNonEmpty(digits) && Arr.every(Str.split("")(digits), (d) => d >= "0" && d <= "9")
					)
				}
			})
		)
	)

/** The steps of a statement that writes a relation's facts (SentStep). */
const writing: ReadonlySet<string> = new Set(["write", "single", "familyWrite"])

/** A publish's insert of every member meets its laws, cold and warm (see the header). */
export const aPublishWritesAtItsWidthAndPlansNothingWarm = property.explore(publishGen, {
	needs: { substrate: Substrate.fresh(baseSubstrate) },
	situations: ["a rule over a query judged", "a stored join kept"] satisfies ReadonlyArray<
		Reached<PlannedFeature>
	>,
	check:
		({ substrate }, c: Case<PlannedFeature>) =>
		(s) =>
			Effect.gen(function* () {
				const calls = yield* measured(s, c.note)
				for (const call of calls) {
					if (call.program !== "insertAll" || call.first.outcome !== "succeeds") {
						continue
					}
					for (const { way } of call.ways) {
						const writes = Arr.filter(way.statements, (st) => writing.has(st.step))
						assert.ok(
							writes.length <= s.members.length,
							`the publish sends ${String(writes.length)} writing statements for ${String(s.members.length)} relations`
						)
						for (const st of writes) {
							const arms = armsOf(st.sql)
							assert.ok(
								Arr.dedupe(arms).length === arms.length,
								`a ${st.step} statement raises one object's refusal in more than one arm: ${Arr.join(arms, "; ")}`
							)
							const renamed = wrapperRenames(st.sql)
							assert.ok(
								renamed === 0,
								`a ${st.step} statement renames ${String(renamed)} outputs a wrapper reads by their own names`
							)
							const computed = occurrences(st.sql, generationCall)
							assert.ok(
								computed <= 1,
								`a ${st.step} statement computes the generated field g ${String(computed)} times`
							)
						}
					}
					assert.ok(
						call.warm.planned.plans === 0,
						`a warm publish planned ${String(call.warm.planned.plans)} times (${String(call.warm.planned.bytes)} bytes): ${Arr.join(call.warm.planned.texts, "; ")}`
					)
				}
			}).pipe(
				Effect.scoped,
				Effect.provideServiceEffect(
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				)
			),
	oracle: {
		kind: "postgresql",
		name: "pg_stat_statements, track all and track_planning on, each entry's plans and planned text of one publish on a brand-new backend and a later one on the same session, each after its reset; statementsOf"
	},
	show: Formatter.format,
	kept: [
		{
			token: ReplayToken(
				"test/pg/plan-bounds/publish-budget.test.ts#aPublishWritesAtItsWidthAndPlansNothingWarm:3.0:1.0.0.0"
			),
			reason:
				'a publish of two members joined and checked: each materialized CTE that lists its columns, a UNION ALL of the inserted, the stored and the refused rows, printed its arms by name, `"r40"."c4" AS "c8"`, aliases PostgreSQL reads nowhere, 10 in one statement (floor seed 0xe17d5688)',
			since: "2026-12-13"
		}
	],
	kills: [
		{
			file: "packages/engine/src/sql/print.ts",
			original: '\tplaced: "placed"\n',
			replacement: '\tplaced: "named"\n',
			why: "A set operation read by place prints its arms by name: a publish's CTE of a column list names every arm's outputs again, 10 aliases in one statement."
		},
		{
			file: "packages/engine/src/sql/bind.ts",
			original: "\tconst own = named ? ownNames(outputs) : undefined\n",
			replacement: "\tconst own = undefined\n",
			why: "A wrapper names every output it reads by its place, c1 to ck, and renames each back to its own name: a publish's single statement renames 28 outputs (floor seed 0xe17d5688, case 0)."
		},
		{
			file: "packages/engine/src/write/insert/unique.ts",
			original:
				"\tconst objects = probeObjects(mapNonEmpty(branches, (b) => b.branch))\n\t/** The fields the refusal is ordered by after its branch and rank, so its witness never depends on the plan: a complete\n\t * fact's primary key, which tells it from every other; else every field an object's refusal reads (`refusedFields`),\n\t * so two rows a branch could report alike are reported alike. */\n\tconst apart: ReadonlyArray<LawField> =\n\t\trequested.kind === \"complete\"\n\t\t\t? relation.primary.fields\n\t\t\t: refusedFields(spec.refusing, objects, fields)\n\t/** A branch's object's number among the objects (`probeObjects`), counting from 1: what its refusal row names. */\n\tconst objectOf = (b: Branch): Target =>\n\t\ttarget(lit.int(objects.indexOf(b.branch.object) + 1, types.integer))\n",
			replacement:
				"\tconst objects = mapNonEmpty(branches, (b) => b.branch.object)\n\t/** The fields the refusal is ordered by after its branch and rank, so its witness never depends on the plan: a complete\n\t * fact's primary key, which tells it from every other; else every field an object's refusal reads (`refusedFields`),\n\t * so two rows a branch could report alike are reported alike. */\n\tconst apart: ReadonlyArray<LawField> =\n\t\trequested.kind === \"complete\"\n\t\t\t? relation.primary.fields\n\t\t\t: refusedFields(spec.refusing, objects, fields)\n\t/** A branch's object's number among the objects (`probeObjects`), counting from 1: what its refusal row names. */\n\tconst objectOf = (b: Branch): Target =>\n\t\ttarget(lit.int(branches.indexOf(b) + 1, types.integer))\n",
			why: "A probe raises one refusal arm for each branch, its refusal row naming the branch, so a pair's and an occupant's of one object are two arms: the statement raises the key over (doc, g)'s refusal in both."
		},
		{
			file: "packages/engine/src/write/insert/unique.ts",
			original: "\tconst fact = (f: LawField): Expr => col(facts.name, facts.columns.of(f))\n",
			replacement:
				"\tconst fact = requestedValue(w, relation, carried, (f) => col(facts.name, facts.columns.of(f)))\n",
			why: "A stored occupant's probe computes the generated field afresh from the written fields rather than reading the requested facts' column: the statement computes g twice."
		},
		{
			file: "packages/engine/src/physical/ddl/startup.ts",
			original: '\tvalue: "force_generic_plan"\n',
			replacement: '\tvalue: "auto"\n',
			why: "Sessions plan each prepared statement afresh for its first five executions: a warm publish plans its statements again, the hot path's planning no longer zero."
		}
	]
})
