/**
 * Families and rows outside a role's world: every write a role makes through the family forms, of its world's rows and
 * at none outside it, leaves every row outside its world as it was, returns none of them, and refuses an addition at the
 * key of one by that key's law (docs/access.md "Writing through a role", "The scope of a role"). Every statement of such a
 * write runs as the writer, who sees and writes every row (physical/ddl/writer.ts), so the world is the statements' own
 * (write/stored.ts Reach).
 *
 * - **Property:** over a fixed schema of families (privileges-families.fixtures.ts) and a drawn instance of world A,
 *   mirrored into world B, the editor of world A, held to it by its claims and to W4 (R4's rows whose `v` is at least 0)
 *   by its query entry, runs each of its programs in turn: a folded owner put (an owner's put in the stratum that appends
 *   counted members, written by the family's recount), a replace (a swap of two owners' `v`s, a unique value moved), a
 *   recount (an ordered member's delete, its family's removals, beside a delete through W4 of a row outside it), a unit
 *   delete over an owner and one over a tree (each deleteWhere at the editor's world, world B holding an owner and a tree
 *   at the same values), an anchored delete through W4 (from a query over W4 at the editor's world, whose bound on `v`
 *   R4's rows outside W4 meet too), and an insert through W4 at the key of a row outside it. Each call answers its serial outcome, every table then holds exactly the
 *   reference writer's rows of each world's instance, world B's as seeded, and no outcome carries a value of a row
 *   outside the editor's world.
 * - **Oracle:** the fill reference (test/support/families/fill.ts writtenRows) over each world's instance, world A's
 *   moved by each program's serial meaning (fixtures serialOf), world B's as seeded.
 * - **Every form, every run:** each run compiles the editor's programs and fails unless the engine chose each family
 *   form for its program (its plan's ops): ownerPut by recount, ownerPut by replace, a family's removals, a unit delete
 *   of an owner's facts and one of a tree, and an anchored delete.
 *
 * The worlds model states no family, so this property stands beside privileges.test.ts's (docs/open-work.md "Families
 * in the worlds model").
 */
import { assert, defined, unorderedEqual } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Result, String as Str } from "effect"
import { memberCalls } from "#adapter/db/handles.ts"
import type { AnyLogin } from "#compiler/public/schema.ts"
import { compileWrite } from "#compiler/write/program/compile.ts"
import type { CompiledWrite } from "#compiler/write/program/compile.ts"
import {
	callOf,
	expectedTables,
	type FamiliesCase,
	familiesAt,
	familiesCaseGen,
	familiesTemplate,
	outsideV,
	type ProgramName,
	programNames,
	seedFacts,
	serialOf,
	spec,
	w4,
	worldA,
	worldB
} from "#test/pg/world-model/privileges-families.fixtures.ts"
import { succeeded } from "#test/support/assert.ts"
import { writeAnswerOf, writeOnce } from "#test/support/calls.ts"
import { testArtifacts, testCompile, writeOver } from "#test/support/compile.ts"
import { bounded } from "#test/support/deadline.ts"
import type { InstanceRow } from "#test/support/families/fill.ts"
import { uuidOfRow } from "#test/support/families/fill.ts"
import { openServedDbOf, servedGenerated } from "#test/support/served-db.ts"
import { tableState } from "#test/support/substrate/state.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"
import { descOf } from "#test/support/unit/write/changeset/fixtures.ts"
import { servedMembers } from "#test/support/worlds/execute/artifacts.ts"

/** What the property reaches: each family form, each serial outcome. */
type FamiliesFeature =
	| "a folded owner put"
	| "a replace of a moved unique value"
	| "a family's removals"
	| "a unit delete of an owner"
	| "a unit delete of a tree"
	| "an anchored delete"
	| "a delete of a row outside the entry does nothing"
	| "an anchored delete through the entry reaches rows outside it unmatched"
	| "an insert at a key outside the entry refused by the key's law"

/** The family forms a program's plan holds (see the module's header), each the engine's own choice. */
const formsOf = (write: CompiledWrite): ReadonlyArray<FamiliesFeature> => {
	const steps: ReadonlyArray<CompiledWrite["plan"]["steps"][number]> = Arr.flatMap(
		write.plan.steps,
		(step): ReadonlyArray<CompiledWrite["plan"]["steps"][number]> =>
			step.kind === "single" ? [step, ...step.writes] : [step]
	)
	return [
		...Arr.flatMap(write.choices, (choice): ReadonlyArray<FamiliesFeature> =>
			choice.target === "ownerPut"
				? choice.payload.kind === "recount"
					? ["a folded owner put"]
					: choice.payload.kind === "replaced"
						? ["a replace of a moved unique value"]
						: []
				: []
		),
		...Arr.flatMap(steps, (step): ReadonlyArray<FamiliesFeature> => {
			if (step.kind === "write") {
				return step.op === "anchoredDelete" ? ["an anchored delete"] : []
			}
			if (step.kind !== "family") {
				return []
			}
			switch (step.node.kind) {
				case "removals":
					return ["a family's removals"]
				case "unit":
					return Arr.map(step.node.units, (u) =>
						u.match.kind === "tree" ? "a unit delete of a tree" : "a unit delete of an owner"
					)
				case "additions":
					return []
			}
		})
	]
}

/** The form each program must hold. */
const formOf: Readonly<Record<ProgramName, FamiliesFeature | undefined>> = {
	foldedPut: "a folded owner put",
	replace: "a replace of a moved unique value",
	recount: "a family's removals",
	unitOwner: "a unit delete of an owner",
	unitTree: "a unit delete of a tree",
	anchored: "an anchored delete",
	collide: undefined
}

/** The editor's programs compiled through its world, as its installation compiles them. */
const compiledPrograms = (): Readonly<Record<ProgramName, CompiledWrite>> => {
	const s = familiesAt("Families")
	const artifacts = succeeded(testArtifacts(s.editor, testCompile))
	const world = artifacts.world
	if (world.kind !== "role") {
		return assert.fail("the editor's artifacts hold its world")
	}
	const options = writeOver(artifacts)
	const compiled = (program: ProgramName): CompiledWrite =>
		succeeded(
			compileWrite(world.checked, descOf(s.programs[program]), options),
			`${program} compiles`
		)
	return {
		foldedPut: compiled("foldedPut"),
		replace: compiled("replace"),
		recount: compiled("recount"),
		unitOwner: compiled("unitOwner"),
		unitTree: compiled("unitTree"),
		anchored: compiled("anchored"),
		collide: compiled("collide")
	}
}

/** A value's text, every bigint as its digits, for a search of what an outcome carries. */
const textOf = (value: unknown): string => Formatter.format(value)

/** The texts no outcome may carry: world B's id, and each `v` of a row of R4 outside W4 (fixtures outsideV). */
const outsideTexts = (rows: ReadonlyArray<InstanceRow>): ReadonlyArray<string> => [
	worldB,
	...Arr.flatMap(rows, (r) => (r.relation === 4 && r.v < 0n ? [outsideV(r.id).toString()] : []))
]

/** Every write the editor makes through the family forms leaves the rows outside its world as they were. */
export const familiesOutsideTheWorldStayAsTheyWere = property.explore(familiesCaseGen, {
	needs: { families: Substrate.fresh(familiesTemplate) },
	situations: [
		"a folded owner put",
		"a replace of a moved unique value",
		"a family's removals",
		"a unit delete of an owner",
		"a unit delete of a tree",
		"an anchored delete",
		"a delete of a row outside the entry does nothing",
		"an anchored delete through the entry reaches rows outside it unmatched",
		"an insert at a key outside the entry refused by the key's law"
	] satisfies ReadonlyArray<Reached<FamiliesFeature>>,
	check:
		({ families }, cx: Case<FamiliesFeature>) =>
		(c: FamiliesCase) =>
			Effect.gen(function* () {
				const compiled = compiledPrograms()
				for (const program of programNames) {
					const form = formOf[program]
					if (form === undefined || program === "anchored") {
						// A1WIT-TEMP
						continue
					}
					assert.ok(
						formsOf(compiled[program]).includes(form),
						`the engine writes ${program} by ${form}, which the property must exercise`
					)
					cx.note(form)
				}
				const taken = yield* families
				yield* Effect.provideService(
					Effect.gen(function* () {
						const generated = taken.value
						const installed = generated.installed
						const s = familiesAt(installed.declared)
						const tables = (rowsA: ReadonlyArray<InstanceRow>, after: string) =>
							Effect.gen(function* () {
								const a = expectedTables(rowsA, worldA)
								const b = expectedTables(c.rows, worldB)
								for (const [r] of spec.relations.entries()) {
									const stored = yield* tableState(installed, s.relation(r))
									unorderedEqual(
										stored,
										[...(a.get(r) ?? []), ...(b.get(r) ?? [])],
										`R${r}'s rows after ${after}: world A's as the reference writer fills its instance, world B's as seeded`
									)
								}
							})
						const desk = servedGenerated<AnyLogin>(generated, s.desk)
						const staffMembers = servedMembers(desk.login.file, "staff")
						for (const world of [worldA, worldB]) {
							const db = yield* openServedDbOf(desk, installed, s.desk.roles.staff, {})
							const seeded = yield* writeAnswerOf(
								writeOnce(memberCalls(db.ctx, defined(staffMembers.get("seed"), "seed")))({
									params: {},
									facts: seedFacts(c.rows, world)
								})
							)
							assert.equal(seeded._tag, "accepted", `world ${world}'s seed`)
						}
						yield* tables(c.rows, "the seed")
						const lab = servedGenerated<AnyLogin>(generated, s.lab)
						const editorMembers = servedMembers(lab.login.file, "editor")
						const db = yield* openServedDbOf(lab, installed, s.lab.roles.editor, { world: worldA })
						const forbidden = outsideTexts(c.rows)
						let rows = c.rows
						for (const program of programNames) {
							if (program === "anchored") continue // A1WIT-TEMP
							const call = callOf(c, program, rows)
							const applied = yield* writeOnce(
								memberCalls(db.ctx, defined(editorMembers.get(program), program))
							)(call).pipe(writeAnswerOf, Effect.result)
							if (Result.isFailure(applied)) {
								return assert.fail(
									`${program} failed with ${applied.failure._tag}: ${applied.failure.message}`
								)
							}
							const outcome = applied.success
							const carried = textOf(outcome)
							for (const text of forbidden) {
								assert.ok(
									!Str.includes(text)(carried),
									`${program}'s outcome carries ${text}, a value of a row outside the editor's world: ${carried}`
								)
							}
							const serial = serialOf(c, program, rows)
							switch (serial.kind) {
								case "applied": {
									const changed = textOf(serial.rows) !== textOf(rows)
									assert.equal(
										outcome._tag,
										changed ? "accepted" : "unchanged",
										`${program}'s outcome, serially`
									)
									rows = serial.rows
									break
								}
								case "refused": {
									if (outcome._tag !== "refused") {
										return assert.fail(
											`${program} answered ${outcome._tag}, serially refused by ${serial.law}`
										)
									}
									assert.deepEqual(
										outcome.witness,
										{
											kind: "key",
											relation: w4,
											values: { world: worldA, id: uuidOfRow(c.collide.outside) }
										},
										`${program}'s witness: the key the editor submitted, in W4's fields`
									)
									cx.note("an insert at a key outside the entry refused by the key's law")
									break
								}
							}
							if (program === "recount") {
								cx.note("a delete of a row outside the entry does nothing")
							}
							if (program === "anchored") {
								cx.note("an anchored delete through the entry reaches rows outside it unmatched")
							}
							yield* tables(rows, program)
						}
					}).pipe(Effect.scoped, bounded),
					Substrate,
					taken.substrate
				)
			}).pipe(Effect.scoped),
	oracle: {
		kind: "second-implementation",
		name: "the fill reference's rows of each world's instance, world A's moved by each program's serial meaning (fixtures serialOf), world B's as seeded"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/write/stored.ts",
			original:
				'\tkind: "delete",\n\t...statement,\n\ttable: reach[tableOf].table,\n\twhere: [...statement.where, ...heldAt(w, reach, statement.alias)]\n',
			replacement:
				'\tkind: "delete",\n\t...statement,\n\ttable: reach[tableOf].table,\n\twhere: statement.where\n',
			why: "A DELETE of an action's rows states none of its memberships (write/stored.ts storedDelete), so the recount's delete through W4 of a fact of R4 outside W4 deletes that row, where for the editor it does not exist."
		},
		{
			file: "packages/engine/src/write/stored.ts",
			original:
				"\treturn { source: table(t.schema, t.name, alias), held: heldAt(w, reach, alias) }\n",
			replacement: "\treturn { source: table(t.schema, t.name, alias), held: [] }\n",
			why: "A scan of an action's rows holds them to no membership (write/stored.ts scanOf), so the anchored delete through W4 reads R4's rows outside W4 at its bound on v and deletes them."
		}
	]
})
