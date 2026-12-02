/**
 * A schema `grizzle generate` accepts is one every write of fills, and one it refuses is one no write could: the fill
 * order (analysis/theory/fill.ts) is decided when the schema compiles, and the host's filler (runtime/write/fill.ts)
 * fills by it.
 *
 * Over drawn schemas of relations, trees, ordered and counted families nested in each other, folds over them, copies
 * riding their owner, predecessor and last axes and reading entering columns, columns that wait on a sequence's
 * members, fold ends, counts and other copies (test/support/families/fill.ts):
 *
 * - **The schema compiles exactly where the reference model admits it** (fill.ts `verdictOf`, a second implementation of
 *   the fill order over the specification's own names), and a refusal is the one the model names: UnwritableRelation
 *   for sequences nesting each other (`nestingCycle`), or for families, ordered or counted, nesting relations in a cycle
 *   below a unit's root (`unitCycle`, at a root the model finds a cycle below); UnfillableField for a copy whose
 *   source its row fills after it, naming the copy's relation, field, family, axis and source as the specification
 *   states them, for a cause the model gives. A counted family's member that is also an ordered family's member, a
 *   tree's node or a sequence's owner is admitted. The schema compiles as `grizzle generate` compiles it: its artifacts
 *   and its installation.
 * - **Every write program of its full role compiles over an admitted schema**: one ChangeSet inserting an instance of
 *   every relation a caller inserts (a sequence's members nested under their owners, a counted family's members by
 *   their group keys), which also binds, its family reads finding nothing stored; and each relation's own insert, put
 *   and delete wherever the README's rules admit them (an immutable owner's family fixed when it is inserted, a tree
 *   written whole, a sequence's members nested, and a family's member that owns a sequence written only nested). A
 *   delete of a relation that owns a family and is no other family's member removes its rows whole with every row
 *   nested under them, so where a nested relation is a member of a family whose owner it does not remove, it is
 *   refused when it compiles (UnsupportedOperation), as `wholeDeleteRefused` names. Families that nest the relations
 *   below it in a cycle are refused earlier, when the schema compiles (UnwritableRelation `unitCycle`, the reference's
 *   `unitCycleRoots`), so no admitted schema holds one.
 * - **The nested write fills what the reference writer fills** (fill.ts `writtenRows`): every field of every nested row
 *   the insert writes, a tree's to any depth, its interval, index, counts, fold ends and copies among them, but the
 *   counts, ends and copies a counted family's own fill writes later, a nested counted member's among them.
 * - **A later write compiles wherever its refills can be written** (fill.ts `writesVerdict`, a second implementation
 *   of analysis/theory/refill.ts): each relation's own insert, put and delete the rules admit, and a drawn follow-up
 *   over the stored instance (an owner's put beside appends to its families), compile, every value they leave stale
 *   drawn again by a refill of its family; only a refill that would update an immutable relation's rows in place is
 *   refused, StaleDerivedRead naming one the reference names. A write the reference finds written may still be refused
 *   as UnorderableStratum, which no reference of refills models, where the cycle it names is the schema's own: each
 *   of its family statements ordered before the next by an immediate reference or an owner copy of a drawn column the
 *   schema states (fill-order.fixtures.ts orderedBySchema), a certificate read off the schema, never a second
 *   statement of the schedule's order. The stale box exhausts every path a change takes to a
 *   stale value: an owner's put through one copy or two, and an edit of a family whose owner is a member, a tree node
 *   or the owner a copy reads, to each kind of value drawn only when its row is written; each compiles, the same put
 *   from a query is refused (StaleDerivedRead, `query`, grizzle never seeing the query's rows), and a role that leaves
 *   out one relation a refill writes or reads is refused (OutsideRole) naming exactly it.
 */

import { defined } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property as propertyOf, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option } from "effect"
import { fullInstance, sourceClassOf, verdictOf } from "#test/support/families/fill.ts"
import {
	type BoxSituation,
	boxSituations,
	fillDraw,
	type FillSituation,
	fillSituations,
	generationDraw,
	generationReached,
	type GenerationSituation,
	generationSituations,
	guards,
	property,
	shapeGen,
	shapeSpec,
	siblingsGen,
	type SiblingSituation,
	siblingSituations,
	siblingsSpec,
	staleShapeGen,
	staleSituations,
	staleSpec
} from "#test/unit/write/fill-order.fixtures.ts"

/**
 * The fill order: a schema generate accepts is one every write of fills drawn schemas compile exactly where the
 * reference model admits them, and then write.
 *
 * Budget: 100 runs and 240 steered cases, what its suite stated before it became a property
 * (test/unit/write/fill-order.test.ts:1575 at 8cad5bce, its runs and its coverage's cases).
 */
export const theFillOrderASchemaGenerateAcceptsIsOneEveryWriteOfFillsDrawnSchemasCompileExactlyWhereTheReferenceModelAdmitsThemAndThenWrite =
	propertyOf.explore(fillDraw, {
		needs: {},
		budget: { floor: 25, steered: 240 },
		situations: fillSituations satisfies ReadonlyArray<Reached<FillSituation>>,
		check:
			(_, c: Case<FillSituation>) =>
			({ spec, rows, followUp }) =>
				property(spec, rows, followUp, (s) => c.note(s)),
		oracle: {
			kind: "second-implementation",
			name: "the reference model of the fill order and the reference writer (families/fill.ts)"
		},
		kept: [
			{
				token: ReplayToken(
					"test/unit/write/fill-order.test.ts#theFillOrderASchemaGenerateAcceptsIsOneEveryWriteOfFillsDrawnSchemasCompileExactlyWhereTheReferenceModelAdmitsThemAndThenWrite:-:0.2.0.2.1.1.0.0.0.1.0.3.0.2.0.0.0.3.1.0.1.0.0.2.1.2.0.2.3.1.0.0.1.0.1.1.1.0.1.0.1.0.0.1.0.0.1.0"
				),
				reason:
					"a follow-up the schedule refuses as UnorderableStratum, its cycle the schema's own: R1's put and R2's insert, R1 naming R2 by an immediate owner axis and R2 copying R1's drawn index and copy",
				since: "2026-11-18"
			},
			{
				token: ReplayToken(
					"test/unit/write/fill-order.test.ts#theFillOrderASchemaGenerateAcceptsIsOneEveryWriteOfFillsDrawnSchemasCompileExactlyWhereTheReferenceModelAdmitsThemAndThenWrite:-:0.0.0.1.1.1.0.0.0.3.1.0.0.1.0.0.4.1.0.2.0.1.0.0.1.1.0.2.0.0.0.0.1.0.0"
				),
				reason:
					"two counted families of one mutable owner R0 over one member R1, each at its own group, beside R1's tree: a lookup of R1 held under R0's unit at one family's group borrows R0's unit at the place of the first, whose key it does not bind, and the compile died on the internal error that a held site's lookup binds its unit's whole key",
				since: "2026-12-02"
			}
		],
		kills: [
			{
				file: "packages/engine/src/analysis/theory/fill.ts",
				original:
					'\t\t\t\t\ttarget === undefined ? { kind: "unreached" as const } : acrossLater(rule.family, target)',
				replacement:
					'\t\t\t\t\ttarget === undefined ? { kind: "unreached" as const } : rule.kind === "predecessor" && target.entry.rule.kind === "generated" ? { kind: "cycle" as const } : acrossLater(rule.family, target)',
				why: "A predecessor copy of a generated field is refused as reading itself back, as readsBack once refused a chain: the planted chain along a predecessor axis, which the reference admits and its writer folds, is refused."
			},
			{
				file: "packages/engine/src/analysis/theory/fill.ts",
				original: "\t\t\troot && base !== undefined",
				replacement: "\t\t\tfalse && base !== undefined",
				why: "A tree root's copy along its owner axis is its parent's, as if the root had one: the walk dies at the root, where the reference holds the copy's start."
			},
			{
				file: "packages/engine/src/write/frontend/compile.ts",
				original:
					"\t\t\tconst need = [...f.group.map((g) => columnKeyOf(g.owner.name)), ...heldBy(f.owner, to)]",
				replacement:
					"\t\t\tconst need = [...f.group.map((g) => columnKeyOf(g.owner.name)), columnKey(to)]",
				why: "An owner copy of a generated column of owners the stratum inserts is read from the table after their statement, never from the fields its generation reads, so the kept case of TEST_SEED=2002821052 is refused as UnorderableStratum."
			},
			{
				file: "packages/engine/src/analysis/theory/fill.ts",
				original: "\tfor (const root of roots) {",
				replacement: "\tfor (const root of new Set<string>()) {",
				why: "The schema admits families that nest relations in a cycle below a unit's root (analysis/theory/fill.ts `unwritable` looking at no root), so the reference's UnwritableRelation unitCycle compiles; the kept case of the swarm's shrink fails."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\t\tconst under = heldPlace(lookup, ofUnit) ?? ofUnit[0]\n",
				replacement: "\t\t\tconst under = ofUnit[0]\n",
				why: "A held lookup's shared borrow of the unit it is held under takes the first place of that unit its relation sits at, though two families of one owner put the owner's unit at two, each at its own group: the kept case of 2026-12-02 dies on the internal error that a held site's lookup binds its unit's whole key."
			}
		]
	})

/**
 * The fill order: a schema whose generated fields read fields grizzle draws or accumulates on their own row (a count, an
 * index, a tree's start or end, a fold's end, a copy) compiles exactly where the reference model admits it, a copy of
 * such a field waiting on what its generation reads (analysis/theory/fill.ts generatedAt), and then writes as the
 * reference writer fills it. Its budget is the drawn schemas' property's.
 */
export const theFillOrderASchemaGenerateAcceptsIsOneEveryWriteOfFillsGeneratedFieldsReadingDrawnOrAccumulatedFieldsCompileExactlyWhereTheReferenceModelAdmitsThem =
	propertyOf.explore(generationDraw, {
		needs: {},
		budget: { floor: 25, steered: 240 },
		situations: generationSituations satisfies ReadonlyArray<Reached<GenerationSituation>>,
		check:
			(_, c: Case<GenerationSituation>) =>
			({ spec, rows, followUp }) =>
				Effect.gen(function* () {
					for (const situation of generationReached(spec)) {
						c.note(situation)
					}
					yield* property(spec, rows, followUp, () => undefined)
				}),
		oracle: {
			kind: "second-implementation",
			name: "the reference model of the fill order and the reference writer (families/fill.ts)"
		},
		kept: [
			{
				token: ReplayToken(
					"test/unit/write/fill-order.test.ts#theFillOrderASchemaGenerateAcceptsIsOneEveryWriteOfFillsGeneratedFieldsReadingDrawnOrAccumulatedFieldsCompileExactlyWhereTheReferenceModelAdmitsThem:-:2.1.0.0.0.2.0.0.0.3.1.0.3.3.0.0.0.0.2.0.2.1.1.0.0.2.0.0.1.1.0.1.0.0.0.0.0.0.0.0"
				),
				reason:
					"an immutable owner's family read through a generated field: R0, immutable, generates g from its count of R1's counted family, R1, immutable, copies g along the owner axis and the family's sum steps that copy; the instance's insert of R0 and R1 together compiles, and R1's put refills nothing, an immutable owner's family being fixed when its owner is inserted, where both were refused as a refill of R1's rows (StaleDerivedRead, immutable)",
				since: "2026-11-19"
			},
			{
				token: ReplayToken(
					"test/unit/write/fill-order.test.ts#theFillOrderASchemaGenerateAcceptsIsOneEveryWriteOfFillsGeneratedFieldsReadingDrawnOrAccumulatedFieldsCompileExactlyWhereTheReferenceModelAdmitsThem:-:0.2.0.0.1.3.0.0.0.3.1.0.1.2.0.0.0.4.0.0.0.0.0.0.0.0.1.0.0.0.1.1.1.3.1.1.1.0.1.0.0.0.0.0"
				),
				reason:
					"a mutable owner's family read through a generated field: R1, mutable, generates g from its count n3 of R2's counted family F3, R2 copies g along F3's owner axis into c0 and F3's sum s3 steps c0; an append to F3 changes c0 on every member, which F3's additions draw whole from slot 0 at the new count (ir/fill.ts GroupStart), so the instance's insert of R0, R1 and R2 together compiles, where it was refused as a recount reaching F3's own fold (StaleDerivedRead, edit)",
				since: "2026-11-20"
			},
			{
				token: ReplayToken(
					"test/unit/write/fill-order.test.ts#theFillOrderASchemaGenerateAcceptsIsOneEveryWriteOfFillsGeneratedFieldsReadingDrawnOrAccumulatedFieldsCompileExactlyWhereTheReferenceModelAdmitsThem:-:0.0.0.1.1.1.0.0.0.1.1.1.0.3.0.0.1.0.0.0.1.0.3.0.0.1.0.3.1.0.2.0.1.0.1.0.2.1.0.0.1.0.1.0.2.0.2.0.0.2.0.0.0.1.0.0.2.0.0.0.0.0.1.1.1.0.0.0.1.0"
				),
				reason:
					"a re-placed owner's recount: R2, a member of R0's ordered family F2, owns R3's counted family F1; the follow-up deletes R3's row 7 under R2's row 4 and moves row 4 to the other R0's group, re-placing it, and compiles and writes, the reference having refused it as a stale copy of the count n1 on R3's members (StaleDerivedRead, edit), a copy no member holds since each holds its successor",
				since: "2026-12-02"
			}
		],
		kills: [
			{
				file: "packages/engine/src/analysis/theory/refill.ts",
				original:
					'\t\t\t\tif (j.owner.name !== at.name || j.shape.kind === "tree") {\n\t\t\t\t\tcontinue\n\t\t\t\t}\n',
				replacement:
					'\t\t\t\tif (j.owner.name !== at.name || j.shape.kind === "tree") {\n\t\t\t\t\tcontinue\n\t\t\t\t}\n\t\t\t\tif (replaced.has(at.name) && column.kind === "field" && column.field.name === j.count.name) {\n\t\t\t\t\tpaths.push({ change, changed, copies, reader: { kind: "owner", family: j, column }, hops: [...carriedBy, j] })\n\t\t\t\t}\n',
				why: "A re-placed owner's members are taken to copy its count, as each did before it held its successor: the kept case of 2026-12-02, a delete of a counted member beside the move that re-places its owner, is refused (StaleDerivedRead, edit) where it writes."
			},
			{
				file: "packages/engine/src/write/frontend/refill.ts",
				original: '\t\t\tgroupStartOf(fill, f.member.name, f).kind === "whole"',
				replacement: "\t\t\tfalse",
				why: "An append's recount of a mutable owner, carried along its own family's owner axis into a copy that family's own fold steps, is refused as before (StaleDerivedRead, edit), though the family's additions draw it whole: the kept case of 2026-11-20, the instance's insert of R1 beside its counted members R2, is refused."
			},
			{
				file: "packages/engine/src/analysis/theory/refill.ts",
				original: '\th.member.name === relation.name && h.shape.kind !== "tree" && h.owner.mutable',
				replacement: '\th.member.name === relation.name && h.shape.kind !== "tree"',
				why: "An edit of an immutable owner's family is taken for a change of its stored rows, its owner's count among them, so the kept case's insert of the owner and its members together is refused as a refill of the immutable members' rows (StaleDerivedRead, immutable)."
			},
			{
				file: "packages/engine/src/analysis/theory/fill.ts",
				original: '\t\t\t\twriter: [...counted.values()][0] ?? { kind: "walk" },',
				replacement: '\t\t\t\twriter: { kind: "walk" },',
				why: "A generated field that reads a column a counted family fills is the walk's: a copy of it by another family is admitted where the reference refuses it, or the field itself is refused at the counted family's column as a defect."
			},
			{
				file: "packages/engine/src/analysis/theory/fill.ts",
				original:
					'\t\tcase "generated":\n\t\t\treturn fieldReads([rule.expr]).map((name) => readColumn(relation, name))',
				replacement: '\t\tcase "generated":\n\t\t\treturn []',
				why: "The fill order inverted: a generated field is filled on entering its row whatever it reads, so a copy of one that reads a fold's end or a counted family's column is admitted where the reference refuses it."
			}
		]
	})

/** The fill order: a schema generate accepts is one every write of fills every copy kind along every axis, under owners of every standing, compiles exactly where the model admits it. */
export const theFillOrderASchemaGenerateAcceptsIsOneEveryWriteOfFillsEveryCopyKindAlongEveryAxisUnderOwnersOfEveryStandingCompilesExactlyWhereTheModelAdmitsIt =
	propertyOf.exhaust(finite(shapeGen), {
		needs: {},
		situations: boxSituations satisfies ReadonlyArray<Reached<BoxSituation>>,
		check: (_, c: Case<BoxSituation>) => (shape) =>
			Effect.gen(function* () {
				const spec = shapeSpec(shape)
				if (spec === undefined) {
					return
				}
				const j = spec.copies.length - 1
				const copy = defined(spec.copies[j])
				const verdict = verdictOf(spec)
				const refused =
					verdict.kind === "unfillable" && Arr.some(verdict.copies, (x) => x.copy === j)
				const counted = defined(spec.families[copy.family]).kind === "counted"
				const situation: BoxSituation = `${copy.axis} copy along ${counted ? "a counted family" : "a sequence"} of ${sourceClassOf(spec, j)}: ${refused ? "refused" : "filled"}`
				c.note(situation)
				yield* property(spec, fullInstance(spec), Option.none(), () => undefined)
			}),
		oracle: {
			kind: "second-implementation",
			name: "the reference model of the fill order and the reference writer (families/fill.ts)"
		},
		box: "one family of each kind under a top, a nested or a tree-node owner, one copy along each axis of each column kind its target row holds, and the instance of every count at its most",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/frontend/compile.ts",
				original: '\t\t\tif (sequence !== undefined && member.op === "insert") {',
				replacement: '\t\t\tif (sequence !== undefined && member.op !== "insert") {',
				why: "Operator mutant (comparison) at packages/engine/src/write/frontend/compile.ts:1321 in compile: `===` becomes `!==`; the property fails (lane CATCH, grizzle 0baff5d6)."
			},
			{
				file: "packages/engine/src/write/frontend/compile.ts",
				original: '\t\t\tif (sequence !== undefined && member.op === "insert") {',
				replacement: '\t\t\tif (sequence !== undefined && member.op !== "insert") {',
				why: "Operator mutant (comparison) at packages/engine/src/write/frontend/compile.ts:1321 in compile: `===` becomes `!==`; the property fails (lane CATCH, grizzle 0baff5d6)."
			}
		]
	})

/** The fill order: a schema generate accepts is one every write of fills every path a change takes to a value drawn only when its row is written is refilled, refused only from a query or for a role that does not hold it. */
export const theFillOrderASchemaGenerateAcceptsIsOneEveryWriteOfFillsEveryPathAChangeTakesToAValueDrawnOnlyWhenItsRowIsWrittenIsRefilledRefusedOnlyFromAQueryOrForARoleThatDoesNotHoldIt =
	propertyOf.exhaust(finite(staleShapeGen), {
		needs: {},
		situations: staleSituations satisfies ReadonlyArray<Reached<FillSituation>>,
		check: (_, c: Case<FillSituation>) => (shape) =>
			Effect.gen(function* () {
				const spec = staleSpec(shape)
				if (spec === undefined) {
					return
				}
				yield* property(spec, fullInstance(spec), Option.none(), (s) => c.note(s))
				if (shape.path === "put beneath a fixed owner") {
					c.note("compiled: a put beneath an immutable owner, which re-places nothing")
				}
				guards(spec, (s) => c.note(s))
			}),
		oracle: {
			kind: "second-implementation",
			name: "the reference's refills (families/fill.ts writesVerdict, refillsOf)"
		},
		box: "an owner's put through one copy or two, and an edit of a family of a member owner, of a tree node or of the owner a copy reads, to a predecessor copy, a last copy, a tree's copy or a sum fold stepping the copy, and a put or a delete re-placing an ordered family's member whose counted members copy its v, g or index, over mutable relations holding g; a put of an immutable owner's member whose immutable counted members copy its v, which re-places nothing; a refill's refill of an immutable relation's rows, and of a mutable one's, which reads what the first refill changes, each write named after a plain put; each put from a query too, and each write under a role leaving out each relation in turn",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/frontend/compile.ts",
				original: '\t\t\tif (sequence !== undefined && member.op === "insert") {',
				replacement: '\t\t\tif (sequence !== undefined && member.op !== "insert") {',
				why: "Operator mutant (comparison) at packages/engine/src/write/frontend/compile.ts:1321 in compile: `===` becomes `!==`; the property fails (lane CATCH, grizzle 0baff5d6)."
			},
			{
				file: "packages/engine/src/write/frontend/compile.ts",
				original: '\t\t\tif (sequence !== undefined && member.op === "insert") {',
				replacement: '\t\t\tif (sequence !== undefined && member.op !== "insert") {',
				why: "Operator mutant (comparison) at packages/engine/src/write/frontend/compile.ts:1321 in compile: `===` becomes `!==`; the property fails (lane CATCH, grizzle 0baff5d6)."
			}
		]
	})

/** The fill order: a schema generate accepts is one every write of fills a copy of a sibling sequence's end is filled after that sibling, and two that read each other's are refused. */
export const theFillOrderASchemaGenerateAcceptsIsOneEveryWriteOfFillsACopyOfASiblingSequencesEndIsFilledAfterThatSiblingAndTwoThatReadEachOthersAreRefused =
	propertyOf.exhaust(finite(siblingsGen), {
		needs: {},
		situations: siblingSituations satisfies ReadonlyArray<Reached<SiblingSituation>>,
		check: (_, c: Case<SiblingSituation>) => (shape) =>
			Effect.gen(function* () {
				const spec = siblingsSpec(shape)
				const refused = verdictOf(spec).kind !== "admitted"
				c.note(`${shape.reads}: ${refused ? "refused" : "filled"}`)
				yield* property(spec, fullInstance(spec), Option.none(), () => undefined)
			}),
		oracle: {
			kind: "second-implementation",
			name: "the reference model of the fill order and the reference writer (families/fill.ts)"
		},
		box: "an owner of a tree or an ordered family and an ordered family, each ending in a fold or a last copy, with a copy along one's owner axis of the other's end, or along each one's",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/frontend/compile.ts",
				original: '\t\t\tif (sequence !== undefined && member.op === "insert") {',
				replacement: '\t\t\tif (sequence !== undefined && member.op !== "insert") {',
				why: "Operator mutant (comparison) at packages/engine/src/write/frontend/compile.ts:1321 in compile: `===` becomes `!==`; the property fails (lane CATCH, grizzle 0baff5d6)."
			},
			{
				file: "packages/engine/src/write/frontend/compile.ts",
				original: '\t\t\tif (sequence !== undefined && member.op === "insert") {',
				replacement: '\t\t\tif (sequence !== undefined && member.op !== "insert") {',
				why: "Operator mutant (comparison) at packages/engine/src/write/frontend/compile.ts:1321 in compile: `===` becomes `!==`; the property fails (lane CATCH, grizzle 0baff5d6)."
			}
		]
	})
