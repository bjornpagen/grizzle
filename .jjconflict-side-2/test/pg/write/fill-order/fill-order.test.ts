/**
 * The fill order on the cluster an admitted schema whose generated fields read fields grizzle draws or accumulates stores each as the reference writer, rowEvaluator and insertPreview give it, through every write.
 *
 * Its pre-conversion budget: runs 16, coverage cases 60 (test/pg/write/fill-order/fill-order.test.ts at d8eed1786).
 */
import { type Reached } from "@bjornpagen/testing/features"
import { recorded, steered } from "@bjornpagen/testing/gen"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	aims,
	caseGen,
	checkCase,
	type ClusterSituation,
	generationAims,
	generationCaseGen,
	generationSituations,
	situations,
	steeredBy,
	type ClusterCase,
	recordedFirstInserts
} from "#test/pg/write/fill-order/fill-order.fixtures.ts"
import { bounded } from "#test/support/deadline.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"
export const theFillOrderOnTheClusterAnAdmittedSchemaWhoseGeneratedFieldsReadFieldsGrizzleDrawsOrAccumulatesStoresEachAsTheReferenceWriterRowEvaluatorAndInsertPreviewGiveItThroughEveryWrite =
	property.explore(steered(steeredBy(generationAims, generationCaseGen)), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: generationSituations satisfies ReadonlyArray<Reached<ClusterSituation>>,
		check:
			({ substrate }, c: Case<ClusterSituation>) =>
			(value) =>
				Effect.provideServiceEffect(
					checkCase(value, c),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				).pipe(bounded),
		oracle: {
			kind: "second-implementation",
			name: "the reference writer (test/support/families/fill.ts writtenRows), rowEvaluator and insertPreview"
		},
		budget: { floor: 4, steered: 60 },
		kept: [
			{
				token: ReplayToken(
					"test/pg/write/fill-order/fill-order.test.ts#theFillOrderOnTheClusterAnAdmittedSchemaWhoseGeneratedFieldsReadFieldsGrizzleDrawsOrAccumulatesStoresEachAsTheReferenceWriterRowEvaluatorAndInsertPreviewGiveItThroughEveryWrite:10.4:1.0.1.1.0.1.5.1.0.0"
				),
				reason:
					"an owner's put refilling its counted members' fold of their copy of its g, the greater of its v and its ordered family's sum, which the put keeps",
				since: "2026-11-19"
			},
			{
				token: ReplayToken(
					"test/pg/write/fill-order/fill-order.test.ts#theFillOrderOnTheClusterAnAdmittedSchemaWhoseGeneratedFieldsReadFieldsGrizzleDrawsOrAccumulatesStoresEachAsTheReferenceWriterRowEvaluatorAndInsertPreviewGiveItThroughEveryWrite:-:2.0.0.0.0.0.0.0.0.1.1.0.2.1.0.1.0.0.0.2.1.1.1.0.1.1.0.1.0.0.0"
				),
				reason:
					"two counted families of one owner whose g counts the first, whose members copy it: an append draws the first's groups whole, redrawing its stored members' copy, and the second's from their kept counts, setting its seams, two writes of the member relation one merged write sets",
				since: "2026-12-03"
			},
			{
				token: ReplayToken(
					"test/pg/write/fill-order/fill-order.test.ts#theFillOrderOnTheClusterAnAdmittedSchemaWhoseGeneratedFieldsReadFieldsGrizzleDrawsOrAccumulatesStoresEachAsTheReferenceWriterRowEvaluatorAndInsertPreviewGiveItThroughEveryWrite:-:0.0.0.1.0.0.1.0.1.3.1.0.3.0.0.0.0.1.0.2.2.0.0.0.1.0.0.1.1.0.1.0.0.1.0.0.0.0.1.0"
				),
				reason:
					"an ordered family of a mutable owner whose g counts it, whose members copy g along its owner axis: an append draws its group whole at the new count, as a counted family's, so the appended member copies the new g, which its containment in the owner holds",
				since: "2026-12-03"
			},
			{
				token: ReplayToken(
					"test/pg/write/fill-order/fill-order.test.ts#theFillOrderOnTheClusterAnAdmittedSchemaWhoseGeneratedFieldsReadFieldsGrizzleDrawsOrAccumulatesStoresEachAsTheReferenceWriterRowEvaluatorAndInsertPreviewGiveItThroughEveryWrite:-:0.0.0.1.1.1.0.0.0.3.0.0.2.4.1.0.1.0.0.0.1.0.0.0.0.0.0.1.3.0.0.0.0.1.0.0.0.1.0.1.0.2.0.0.2.0.0.0.1.0.0.0"
				),
				reason:
					"a tree family's owner whose g counts its counted family, whose member copies g: the first insert's fill of the owner draws g again over the count it draws, where the walk evaluated it over the count before",
				since: "2026-12-05"
			},
			{
				token: ReplayToken(
					"test/pg/write/fill-order/fill-order.test.ts#theFillOrderOnTheClusterAnAdmittedSchemaWhoseGeneratedFieldsReadFieldsGrizzleDrawsOrAccumulatesStoresEachAsTheReferenceWriterRowEvaluatorAndInsertPreviewGiveItThroughEveryWrite:-:7.0.1.0.1.1.0.0.0.2.0.0.1.3.1.0.0.0.0.1.0.0.3.1.0.1.0.0.0.0.1.1.1.0.1.0.0.1.0"
				),
				reason:
					"ordered members, each the owner of a counted family its g counts, whose member copies g: the first insert's fill of each nested owner draws g again over the count it draws, where the walk evaluated it over the count before",
				since: "2026-12-05"
			},
			{
				token: ReplayToken(
					"test/pg/write/fill-order/fill-order.test.ts#theFillOrderOnTheClusterAnAdmittedSchemaWhoseGeneratedFieldsReadFieldsGrizzleDrawsOrAccumulatesStoresEachAsTheReferenceWriterRowEvaluatorAndInsertPreviewGiveItThroughEveryWrite:-:9.0.0.1.1.1.1.0.1.0.0.2.1.4.1.0.1.1.0.0.0.1.1.1.2.2.0.3.1.1.1.0.2.0.0.0.1.0.0.0.0.0"
				),
				reason:
					"the census's witness from be09640b's run (seed 0x7fce5718, case 499): a put of a mutable owner whose counted members' sum folds their copy of its ordered family's count, two more counted families beside: the refill draws the copy from the count the put keeps, not the start its slot carries",
				since: "2026-12-05"
			},
			{
				token: ReplayToken(
					"test/pg/write/fill-order/fill-order.test.ts#theFillOrderOnTheClusterAnAdmittedSchemaWhoseGeneratedFieldsReadFieldsGrizzleDrawsOrAccumulatesStoresEachAsTheReferenceWriterRowEvaluatorAndInsertPreviewGiveItThroughEveryWrite:-:7.0.0.0.0.0.0.0.0.2.0.0.3.4.0.2.2.1.0.1.0.2.0.0.0.1.1.0.0.1.0.1.0.2.0.0.0.0.1.2.1.1.1.0.6"
				),
				reason:
					"the census's witness from 1e8e3e61's run (seed 0x7c306a39, case 877): a put of an owner's v beside a removal from and an append to its ordered family, whose members copy its v and its g, the greater of v and the family's count: the append draws the group whole at the new count, its copy of g over the put's v, which the additions statement writes over the stored owner",
				since: "2026-12-06"
			},
			{
				token: ReplayToken(
					"test/pg/write/fill-order/fill-order.test.ts#theFillOrderOnTheClusterAnAdmittedSchemaWhoseGeneratedFieldsReadFieldsGrizzleDrawsOrAccumulatesStoresEachAsTheReferenceWriterRowEvaluatorAndInsertPreviewGiveItThroughEveryWrite:-:0.0.0.1.1.3.0.0.0.3.1.3.2.0.0.0.1.1.1.1.2.1.0.1.0.1.1.0.1.0.1.3.2.0.0.1.0.1.0"
				),
				reason:
					"S-WRITE's fuzz red at grizzle 54f225d3: R2, the members of R1's counted family, copy R1's g, the greater of its v and that family's count, into c0, a settled copy a sum folds, and R1's v into c1; a put of R1's v from 2 to 3 refills R2's groups from slot 0, drawing c0 over the put's v, where the redraw read the stored v and the fold law refused statement 3",
				since: "2026-12-07"
			},
			{
				token: ReplayToken(
					"test/pg/write/fill-order/fill-order.test.ts#theFillOrderOnTheClusterAnAdmittedSchemaWhoseGeneratedFieldsReadFieldsGrizzleDrawsOrAccumulatesStoresEachAsTheReferenceWriterRowEvaluatorAndInsertPreviewGiveItThroughEveryWrite:-:0.0.0.1.1.1.1.0.1.1.1.0.3.1.1.0.0.0.0.0.0.4.0.0.2.2.1.0.3.0.1.0.0.0.1.0.1.0.2.2.1.1.0.1.0.1.2.0.1.0.0.1.0.0.0.0.0.0.0.0.1"
				),
				reason:
					"S-WRITE's fuzz red at grizzle 572fa732: R1, the members of R0's ordered family with a count fold, own R2's counted family, whose members copy R1's index; a follow-up moves R1#4 from R0#3 into R0#1's group, whose scan draws R1's groups whole, and R2's refill joins the scan's rows at R1's world, which the scan's arm of stored members stated as the stored row's: a UNION column no binding the call holds carries, so the borrow rules refused statement 3 on R2's unit",
				since: "2026-12-07"
			},
			{
				token: ReplayToken(
					"test/pg/write/fill-order/fill-order.test.ts#theFillOrderOnTheClusterAnAdmittedSchemaWhoseGeneratedFieldsReadFieldsGrizzleDrawsOrAccumulatesStoresEachAsTheReferenceWriterRowEvaluatorAndInsertPreviewGiveItThroughEveryWrite:-:0.0.0.1.1.1.0.0.0.0.0.0.3.3.1.0.1.1.0.1.0.1.0.1.1.0.2.2.0.0.0.0.1.0.2.0.2.0.0.0.1.0.0.0.0.0.0.2.0.0.0.0.1.1.0.3"
				),
				reason:
					"N-LAWS-REPR-IDX's run red (seed 0xf54670aa, case 365), the fixture's, replayed red at grizzle 18396020: R2, the members of R1's ordered family, own R3's counted family fin(R2, \"n2\"); a follow-up inserting two R3 rows under R2#2 removed R2#2 from R1#1's group, since followUpGen's removal read only the stored rows' owners, and the counted family's law refused it at COMMIT. The removal passes over a row the follow-up's new rows name, so it removes R2#3",
				since: "2026-12-09"
			}
		],
		kills: [
			{
				file: "packages/engine/src/ir/fill.ts",
				original: '\tif (!family.owner.mutable) {\n\t\treturn { kind: "kept" }\n\t}\n',
				replacement:
					'\tif (isSequence(family) || !family.owner.mutable) {\n\t\treturn { kind: "kept" }\n\t}\n',
				why: "A sequence's groups are drawn from their kept counts whatever its members copy: an append to an ordered family whose members copy the owner's g over its count copies the stored g, the count before the append, so the containment of the copy in the owner (R3(world, o0, c1) in R2(world, id, g)) refuses the follow-up of the kept `:-:0.0.0.1…`."
			},
			{
				file: "packages/engine/src/ir/fill.ts",
				original: '\t\t\t(c.rule.kind === "count" || c.rule.kind === "last") && own(c.rule)\n',
				replacement: '\t\t\tc.writer.kind === "counted" && own(c.rule)\n',
				why: "The owner columns an edit of a group changes are those a counted family's own fill writes, none of a sequence's, whose count the walk fills: an ordered family whose members copy the owner's g over its count has no settled copy, so its append copies the stored g and the containment of the copy in the owner refuses the follow-up of the kept `:-:0.0.0.1…`."
			},
			{
				file: "packages/engine/src/write/family/additions.ts",
				original: "\t\t\t\t\t\tmemberRedraws.push({ family, scan, columns: redrawing })",
				replacement: "\t\t\t\t\t\tredrawn.push(redrawnUpdate(w, ctes, member, redrawing, scan))",
				why: "A merging append's redraw of the stored members its family draws whole, written by its own update in place beside the merged write that sets the member relation's seams: two updates of one relation in one statement, which PostgreSQL leaves one of unapplied, so the compile refuses the statement."
			},
			{
				file: "packages/engine/src/write/family/additions.ts",
				original: "\t\tconst puts = payload(f)\n",
				replacement: "\t\tconst puts: ReadonlyArray<Shaped> = []\n",
				why: "A settled copy's generation over the stored owner's other fields: the follow-up of the kept `:-:7.0.0.0…`, a put of R0's v beside an append to its ordered family whose members copy g, the greater of v and the count, copies g over the stored v, not the put's payload the additions statement writes over the owner, and the containment of the copy in the owner (R3(world, o0, c1) in R0(world, id, g)) refuses it at COMMIT."
			},
			{
				file: "packages/engine/src/write/program/compile.ts",
				original: "\t\t\t\t\t\tstart: groupStartOf(frontend.laws.theory.fill, family),",
				replacement: '\t\t\t\t\t\tstart: { kind: "kept" as const },',
				why: "The old incremental recount: an append draws a stored group whose sum steps its members' copy of the owner's g over its count from its kept count, the appended members copying the owner's g at the stored count and continuing the stored members' planes, which the new count's g leaves stale, so the owner's sum misses it on every member; the follow-up aimed at it stores rows unlike the reference writer's, or the members' fold CHECK refuses the copy write that carries the new g into them."
			},
			{
				file: "packages/engine/src/write/program/decide.ts",
				original: "\tdrawn: [...groupWritten(fill, family)],\n",
				replacement:
					"\tdrawn: [fieldColumnKey(family.count), ...endColumns(family).map((f) => fieldColumnKey(f))],\n",
				why: "A fresh owner's fill draws again its families' counts and ends alone, keeping the walk's generated fields over them: the first insert of the kept `:-:7.0.1…`, ordered members each owning a counted family its g counts, whose member copies g, copies the walk's g, evaluated over the count before the fill drew it, and the containment of the copy in the owner (R2(world, o0, c0, c1) in R1(world, id, v, g)), whose g PostgreSQL generates over the drawn count, refuses it."
			},
			{
				file: "packages/engine/src/write/family/removals.ts",
				original: "\t\tif (facts === undefined) {\n",
				replacement: '\t\tif (facts === undefined || start.kind === "whole") {\n',
				why: "A redraw of a family with a settled copy reads its owner's fields as stored, as its settled copies once did: the follow-up of the kept `:-:0.0.0.1.1.3…`, a put of R1's v from 2 to 3 that refills R2's groups from slot 0, draws R2's copy c0 of R1's g over the stored v, and the fold law of the sum over c0 refuses statement 3."
			},
			{
				file: "packages/engine/src/write/family/additions.ts",
				original:
					'\t\t\t\t[fieldColumnKey(g.member), col(g1, defined(whole.group[i], "a group column"))] as const\n',
				replacement:
					"\t\t\t\t[fieldColumnKey(g.member), stored.at(installed(w, name, columnOf(fieldColumnKey(g.member))))] as const\n",
				why: "A whole scan's stored members state their group's fields as the stored row's, which a UNION with the appended rows' carries no binding of: the follow-up of the kept `:-:0.0.0.1.1.1.1…`, a move of R1#4 into R0#1's group, refills R2 at the scan's world, and the borrow rules refuse statement 3 on R2's unit, its world unbound."
			}
		]
	})

/**
 * The fill order on the cluster an admitted schema installs, and its instance's first insert stores the reference writer's rows.
 *
 * Its pre-conversion budget: runs 16, coverage cases 60 (test/pg/write/fill-order/fill-order.test.ts at d8eed1786).
 */
export const theFillOrderOnTheClusterAnAdmittedSchemaInstallsAndItsInstancesFirstInsertStoresTheReferenceWritersRows =
	property.explore(
		steered<ClusterCase, ClusterSituation>((steering) =>
			recorded(steeredBy(aims, caseGen)(steering), recordedFirstInserts)
		),
		{
			needs: { substrate: Substrate.fresh(baseSubstrate) },
			situations: situations satisfies ReadonlyArray<Reached<ClusterSituation>>,
			check:
				({ substrate }, c: Case<ClusterSituation>) =>
				(value) =>
					Effect.provideServiceEffect(
						checkCase(value, c),
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					).pipe(bounded),
			oracle: {
				kind: "second-implementation",
				name: "the reference writer (test/support/families/fill.ts writtenRows)"
			},
			budget: { floor: 4, steered: 60 },
			kept: [
				{
					token: ReplayToken(
						"test/pg/write/fill-order/fill-order.test.ts#theFillOrderOnTheClusterAnAdmittedSchemaInstallsAndItsInstancesFirstInsertStoresTheReferenceWritersRows:-:1"
					),
					reason:
						"a delete of an ordered family's member re-places the next, which owns a counted member copying its index",
					since: "2026-11-19"
				},
				{
					token: ReplayToken(
						"test/pg/write/fill-order/fill-order.test.ts#theFillOrderOnTheClusterAnAdmittedSchemaInstallsAndItsInstancesFirstInsertStoresTheReferenceWritersRows:-:2"
					),
					reason:
						"a delete of an ordered family's member re-places the next, which owns a counted member copying its index, beside an append under it, which recounts it",
					since: "2026-11-19"
				},
				{
					token: ReplayToken(
						"test/pg/write/fill-order/fill-order.test.ts#theFillOrderOnTheClusterAnAdmittedSchemaInstallsAndItsInstancesFirstInsertStoresTheReferenceWritersRows:-:3"
					),
					reason:
						"a delete of an ordered family's member re-places the next, which owns a counted member and nothing copies",
					since: "2026-11-19"
				},
				{
					token: ReplayToken(
						"test/pg/write/fill-order/fill-order.test.ts#theFillOrderOnTheClusterAnAdmittedSchemaInstallsAndItsInstancesFirstInsertStoresTheReferenceWritersRows:-:4"
					),
					reason:
						"a delete and a move re-placing ordered members that are a counted family's, whose count falls",
					since: "2026-11-19"
				},
				{
					token: ReplayToken(
						"test/pg/write/fill-order/fill-order.test.ts#theFillOrderOnTheClusterAnAdmittedSchemaInstallsAndItsInstancesFirstInsertStoresTheReferenceWritersRows:-:5"
					),
					reason:
						"an owner's put refilling its counted members' fold of its copy, beside an insert of two more under it",
					since: "2026-11-19"
				},
				{
					token: ReplayToken(
						"test/pg/write/fill-order/fill-order.test.ts#theFillOrderOnTheClusterAnAdmittedSchemaInstallsAndItsInstancesFirstInsertStoresTheReferenceWritersRows:-:6"
					),
					reason:
						"a delete of an ordered family's first member redraws the rest, each copying its predecessor's generated field, and its owner the last one's",
					since: "2026-11-19"
				},
				{
					token: ReplayToken(
						"test/pg/write/fill-order/fill-order.test.ts#theFillOrderOnTheClusterAnAdmittedSchemaInstallsAndItsInstancesFirstInsertStoresTheReferenceWritersRows:-:7"
					),
					reason:
						"an owner's put beside a delete of its ordered family's first member, which appends nothing",
					since: "2026-11-19"
				},
				{
					token: ReplayToken(
						"test/pg/write/fill-order/fill-order.test.ts#theFillOrderOnTheClusterAnAdmittedSchemaInstallsAndItsInstancesFirstInsertStoresTheReferenceWritersRows:-:8"
					),
					reason:
						"a counted fold stepping its member's copy along an ordered family's owner axis, the member moved to another owner",
					since: "2026-11-19"
				},
				{
					token: ReplayToken(
						"test/pg/write/fill-order/fill-order.test.ts#theFillOrderOnTheClusterAnAdmittedSchemaInstallsAndItsInstancesFirstInsertStoresTheReferenceWritersRows:-:9"
					),
					reason:
						"an owner's put beside a delete of its ordered member, re-placing another, whose copy of the owner's v along a counted family the put leaves stale",
					since: "2026-11-19"
				},
				{
					token: ReplayToken(
						"test/pg/write/fill-order/fill-order.test.ts#theFillOrderOnTheClusterAnAdmittedSchemaInstallsAndItsInstancesFirstInsertStoresTheReferenceWritersRows:-:a"
					),
					reason:
						"an ordered member moved to another owner, re-placing its successor, beside a delete of the successor's counted member, which recounts it in the statement that re-places it",
					since: "2026-12-02"
				},
				{
					token: ReplayToken(
						"test/pg/write/fill-order/fill-order.test.ts#theFillOrderOnTheClusterAnAdmittedSchemaInstallsAndItsInstancesFirstInsertStoresTheReferenceWritersRows:-:b"
					),
					reason:
						"an ordered member moved to another owner beside an insert of its own counted member, re-placed by the move and recounted by the insert",
					since: "2026-12-02"
				},
				{
					token: ReplayToken(
						"test/pg/write/fill-order/fill-order.test.ts#theFillOrderOnTheClusterAnAdmittedSchemaInstallsAndItsInstancesFirstInsertStoresTheReferenceWritersRows:-:c"
					),
					reason:
						"the move and delete of -:a, the deleted member's re-placed successor copying its owner's count the move changes",
					since: "2026-12-02"
				},
				{
					token: ReplayToken(
						"test/pg/write/fill-order/fill-order.test.ts#theFillOrderOnTheClusterAnAdmittedSchemaInstallsAndItsInstancesFirstInsertStoresTheReferenceWritersRows:-:d"
					),
					reason:
						"the fill order's case 76 at af095ed4, reduced: a put of an owner whose immutable counted members copy nothing of it, once refused as OutsideRole for an update of them in place",
					since: "2026-12-03"
				},
				{
					token: ReplayToken(
						"test/pg/write/fill-order/fill-order.test.ts#theFillOrderOnTheClusterAnAdmittedSchemaInstallsAndItsInstancesFirstInsertStoresTheReferenceWritersRows:-:e"
					),
					reason:
						"a put of an owner whose members copy its v along two counted families' owner axes, R1 rows owned by the put row along one, the other or both: one UPDATE of R1 at every member either axis reaches, where at 373337da each axis's copies were their own UPDATE of R1 and the two met (sql/regions.ts disjointUpdates)",
					since: "2026-12-03"
				},
				{
					token: ReplayToken(
						"test/pg/write/fill-order/fill-order.test.ts#theFillOrderOnTheClusterAnAdmittedSchemaInstallsAndItsInstancesFirstInsertStoresTheReferenceWritersRows:-:f"
					),
					reason:
						"a put of an owner whose copies reach R2 from it and through R1, its ordered member, which R2's counted family over R1 copies again, the hop into R2 first in the schema's order: one UPDATE of R2, after R1's, at every member either reaches",
					since: "2026-12-03"
				},
				{
					token: ReplayToken(
						"test/pg/write/fill-order/fill-order.test.ts#theFillOrderOnTheClusterAnAdmittedSchemaInstallsAndItsInstancesFirstInsertStoresTheReferenceWritersRows:-:0.0.0.0.1.1.3.0.0.0.0.3.1.3.2.1.1.2.0.1.2.2.0.1.1.1.0.0.2.0.0.2.0.0.1.0.2.0.0.0.1.0.0.0.0.0"
					),
					reason:
						"a put of a mutable owner whose counted members copy its ordered family's count, their fold stepping their copy of v: the refill draws the copy from the count the put keeps, not from the start its slot carries",
					since: "2026-12-05"
				}
			],
			kills: [
				{
					file: "packages/engine/src/runtime/write/fill.ts",
					original:
						'\t\t\treturn drawnValue(column, row.place.kind === "member" ? row.place.at : 0)',
					replacement:
						'\t\t\treturn drawnValue(column, row.place.kind === "member" ? row.place.at + 1 : 0)',
					why: "The walk draws an ordered member's index one past its slot: the first insert stores each member at the slot after the reference writer's, and the family's bound CHECK (i < n) refuses its last member (23514)."
				},
				{
					file: "packages/engine/src/write/family/removals.ts",
					original: "\tif (!merges) {",
					replacement: "\tif (merges || !merges) {",
					why: "No family statement merges its writes of a relation: the follow-up of -:1 dies on the internal error of two updates of R1 that may meet at a row (sql/regions.ts disjointUpdates), the seams of R0's ordered family over R1 and R1's recount, each its own UPDATE."
				},
				{
					file: "packages/engine/src/write/frontend/compile.ts",
					original:
						'\t\t\t\t\t\t\t!isSequence(f) &&\n\t\t\t\t\t\t\tfamilyDrawn(laws.theory.fill, f.member.name, f).some(\n\t\t\t\t\t\t\t\t(c) => c.rule.kind === "ownerCopy"\n\t\t\t\t\t\t\t)\n',
					replacement: "\t\t\t\t\t\t\t!isSequence(f)\n",
					why: "A put's additions take the member of every counted family the put relation owns as a rider whose copies follow the put row, whether or not it copies anything of the row, and write its family columns in place: the follow-up of the kept `:-:d`, a put of R1, whose immutable counted members R2 copy nothing of it, is refused as OutsideRole, role app holding no UPDATE on R2, which the program updates."
				},
				{
					file: "packages/engine/src/write/family/copies.ts",
					original: "? sourcesHeld(w, ctes, relation, into) :",
					replacement: "? changedHeld(w, relation, first) :",
					why: "A relation the owner write's copies reach along two hops is updated at the rows the first hop changed only: the follow-up of the kept `:-:e`, a put of R0 row 1's v, leaves the R1 row owned by row 1 along the other family alone copying the old v, and stores rows unlike the reference writer's or is refused at COMMIT by the copy's containment in its owner."
				},
				{
					file: "packages/engine/src/write/family/removals.ts",
					original:
						"\t\tcolumns: new Map([...slotFacts.columns].filter(([key]) => states.has(key)))\n",
					replacement: "\t\tcolumns: slotFacts.columns\n",
					why: "A put root's rows carry its slot's every fact, its family part's counts at their starts among them: the follow-up of the kept `:-:0.0.0.0.1…`, a put of R2, refills its counted members' copy of its ordered family's count from the slot's 0, not the count the put keeps, and the containment of the copy in the owner (R3(world, o0, c0) in R2(world, id, n1)) refuses it at COMMIT."
				}
			]
		}
	)
