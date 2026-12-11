/**
 * The schema agreement (test/support/agreement/schemas.ts), a program a batch checks disarmed, each case a module of
 * its own: over drawn schemas and probes, the types infer what the engine describes, each field's host, fact and keys,
 * and refuse exactly what it refuses, naming its refusal. Oracle: the engine's description of each drawn schema. The
 * witnesses reach every construct, every fault and every refusal it names. Beside it, the kept faults no drawn probe
 * plants, each alone on one base.
 */
import { ReplayToken, property } from "@bjornpagen/testing/property"
import { Array as Arr } from "effect"
import {
	keptFaultCase,
	schemaAimed,
	schemaProgram,
	schemaRequired
} from "#test/support/agreement/schemas.ts"
import { agreement, boxAgreement } from "#test/support/types/batch/agreement.ts"
import { schemaKeptBox } from "#test/types/schema/agreement.dictionary.ts"

/**
 * Over drawn schemas and probes, the types infer what the engine describes and refuse exactly what it refuses. Its
 * space is aimed (schemaAimed): a steered case whose turn aims at a pending situation is drawn aimed at it, so the
 * steered phase reaches every situation the floor left in at most as many cases as there are situations.
 *
 * @limitKind derived
 * @owner test/types/schema/agreement.test.ts's property, its search
 * @unit cases: the rotating stream's runs, and the steered phase's most
 * @scope one run of the property, on any run seed: its kept cases, its floor, its steered phase and its rotating stream
 * @derivation runs 48, the pre-conversion suite's rotating count, which cost no more than the runner's default
 *   (budgets/schemas.*.txt, ~/.cache/grizzle-release/TESTSYS/GZ-TYPES/measure/budgets, 2026-11-16); steered, one case
 *   per situation: each steered case reaches the situation its turn aims at by construction (schemas.ts drawnAt, every
 *   decision that reads a situation taking an option that leaves it reachable), and the runner's turns aim a window's
 *   cases at distinct pending situations (the toolchain's features.ts Turns), so no situation is pending after as many
 *   steered cases as there are situations, where the runner's 200 were spent to the cap: sixteen of the 232 situations
 *   are drawn by fewer than one case in ten and the rarest, unorderedMax, by one in 42 (a census of 1,000 cases on one
 *   stream: atSwapped one in 29, hasSwapped one in 24, treeIndexWritten one in 22)
 */
export const schemas = agreement(
	schemaAimed,
	{
		budget: { floor: 12, steered: schemaRequired.length },
		situations: schemaRequired,
		notes: (c) => c.notes,
		program: schemaProgram,
		oracle: {
			kind: "second-implementation",
			name: "the engine's description of each drawn schema"
		},
		kept: [
			{
				token: ReplayToken(
					"test/types/schema/agreement.test.ts#schemas:80000010030000000d2400000001000000c0607400004000000000000.32:0.0.0.3.0.0.1.0.0.0.0.0.1.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"a derived relation over a parameterized definition, planted as parameterizedDefinition: since 8cedfbaf (R3-DERIVED, neon-r3 pub-derived#11) the types refuse it by the named Refusal \"a derived definition reads no parameter: its rows are one relation's, the same at every read\", where the oracle still planted the bare refusal of no Refusal (`refused: a derived definition is parameterless`), so the case's directive at its derived(...) line named no rule and the program failed (steered seed 0x1c94138a, case 0, at main 68ac6cca); the engine refuses it as MalformedDescription still, so the fault is typed: the types' Refusal beside the engine's tag",
				since: "2026-12-09"
			},
			{
				token: ReplayToken(
					"test/types/schema/agreement.test.ts#schemas:-:1.0.1.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.2.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"a domain over a numeric(7, 2) field, whose descriptor is NumericTypmodField<Numeric> since numeric's host follows its scale (4da9792ba), where the model wrote the bare NumericTypmodField, Numeric | bigint (TEST_SEED=655968417; its token drawn again at the merged tree, whose schemas agreement declares 231 requirements where the token's steering named 243, VALUECELL's deletion of the alternatives pack and probe (271ffecf2) among the twelve gone: the floor's first failure under the kill that forgets numeric's scale; restated unsteered once every requirement had an aim of its own, its tape drawn by the unaimed space as its steered case drew it)",
				since: "2026-11-19"
			},
			{
				token: ReplayToken(
					"test/types/schema/agreement.test.ts#schemas:-:5.0.0.1.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.2.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"a domain over another, Code over Cents, both under the program's one Key: BRAND's KeyApart (97c8891645) refuses it in the types while the engine admits it, TypesDisagreed at case-0.ts:31 (floor 0x70a719f7, case 0, on the merged tree); each pool domain is under a key of its own since; restated unsteered once every requirement had an aim of its own",
				since: "2026-11-27"
			},
			{
				token: ReplayToken(
					"test/types/schema/agreement.test.ts#schemas:-:0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.1.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.1.0.0.0.0.1.0.0.0.1.0.0.1.2.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"a containment of Counts(owner) in Account(owner), Account in the declared unit over its id: NOSETTINGS refuses a probed law over an aggregate whose groups range the units (UnsupportedLawFamily), which no type tracks, and the generator drew it as admitted (floor 0x70a719f7, case 1, behind case 0); now the declared class aggregateAcrossUnits; restated unsteered once every requirement had an aim of its own",
				since: "2026-11-27"
			},
			{
				token: ReplayToken(
					"test/types/schema/agreement.test.ts#schemas:fffffffffffffffffffffffffffffffffffffffffffffffffffffffffff.6:1.0.0.0.0.0.0.0.0.1.0.1.0.0.1.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.2.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.1.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.1.0.0.0.0.0.0.4.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					'a relation whose primary key lists a set, relation("Probe", { …, set: Fi.bit(Kind) }, ["set"]), planted as setPrimaryKey: the types refuse it (KeyFieldOf) and ownership meets it as UnrepresentableKey (a set\'s bit string can reach 4,104 bytes), but since 010977a9 the test\'s artifacts were planned over installBasis, whose basisOf carried the key to its readers unrefused (metFirst), so the engine admitted it, TypesDisagreed at its relation line (floor 0x70a719f7, case 6, at main 3483e9ab)',
				since: "2026-12-11"
			}
		],
		kills: [
			{
				file: "packages/engine/src/physical/install/plan.ts",
				original: "\tsettled(\n\t\tmodel.unrepresentable,\n\t\tcatchRefusal((): InstallBasis => {",
				replacement: "\tsettled(\n\t\t[],\n\t\tcatchRefusal((): InstallBasis => {",
				why: "A basis refuses none of the unrepresentable keys its model met and carries them to its readers (physical/install/plan.ts basisOf), so artifacts planned over installBasis admit a relation keyed by a set: the kept setPrimaryKey case fails."
			},
			{
				file: "test/support/agreement/schemas.ts",
				original:
					'\tparameterizedDefinition: typed(\n\t\t"a derived definition reads no parameter: its rows are one relation\'s, the same at every read",\n\t\t{ tag: "MalformedDescription" }\n\t),',
				replacement:
					'\tparameterizedDefinition: structural(\n\t\t{ tag: "MalformedDescription" },\n\t\t"a derived definition is parameterless"\n\t),',
				why: "A parameterized definition planted as refused by no Refusal again, where the types name one: its case's directive names no rule and the kept case fails."
			},
			{
				file: "test/support/agreement/schemas.ts",
				original: '\tv === "boolean"\n\t\t? "booleanLiteral"\n',
				replacement: '\tfalse\n\t\t? "booleanLiteral"\n',
				why: "A literal probe takes a boolean literal for a literal of a bool field again, where every comparison refuses it (a boolean term is a predicate itself): the oracle refuses a probe planting literalKind, or none, for the boolean's own refusal, and the case dies."
			},
			{
				file: "packages/engine/src/schema/own.ts",
				original: '\t\tif (st.kind === "mutable" && !unitOf.has(st.relation)) {',
				replacement: '\t\tif (st.kind === "mutable" && unitOf.size < 0) {',
				why: "Ownership admits mutable(R) over a relation in no unit (schema/own.ts ownUnits), which the types refuse: the mutableOutsideUnit fault's schema is admitted by the engine and the agreement's program fails."
			},
			{
				file: "packages/engine/src/types/schema/schema.ts",
				original: "\tMutable<unknown> extends Statements[number]\n\t\t? unknown",
				replacement: "\tStatements extends Statements\n\t\t? unknown",
				why: "The types admit mutable(R) over a relation in no unit (MutablesUnder refuses nothing), which the engine refuses: the mutableOutsideUnit fault typechecks under its directive and the agreement's program fails."
			},
			{
				file: "packages/engine/src/scalar/values/convert.ts",
				original: "\t\t? bigint\n\t\t: Numeric\n",
				replacement: "\t\t? bigint & {}\n\t\t: Numeric\n",
				why: "numeric(p, 0)'s host is another type than the bigint the engine reads (types/fields NumericHostOf), one every bigint a caller writes or reads still meets, so every other program types: the numericAtScaleZero situation's case fails."
			},
			{
				file: "packages/engine/src/scalar/values/convert.ts",
				original: "\t\t? bigint\n\t\t: Numeric\n",
				replacement: "\t\t? bigint\n\t\t: Numeric & { readonly scaleForgotten?: never }\n",
				why: "numeric(p, s)'s host at a literal scale other than 0 is another type than the Numeric the engine reads (types/fields NumericHostOf), one every Numeric a caller writes or reads still meets, so every other program types: the kept numeric(7, 2) case fails."
			},
			{
				file: "packages/engine/src/types/schema/schema.ts",
				original: "\t\t\t: true extends SameAs<UnderName<Relations, NameStated<R>>, R>",
				replacement: "\t\t\t: NameStated<R> extends keyof Relations",
				why: "A statement's relation is admitted wherever the schema holds a relation of its name, the relation held under another name among them (types/schema/schema.ts Undeclared); the agreement's program fails."
			},
			{
				file: "packages/engine/src/types/schema/schema.ts",
				original:
					"\treadonly statements: readonly [...Below, ...StatementsFromNames<Named, SpelledOver>]",
				replacement:
					'\treadonly statements: readonly [\n\t\t...Below,\n\t\t...StatementsFromNames<Named, SpelledOver>,\n\t\t...ReadonlyArray<Fragments["statements"][number]>\n\t]',
				why: "A level's statements are an open tuple again, its fragments' statements spread as ReadonlyArray after its own (types/schema/schema.ts), so every drawn schema's StatementsOf is no longer the tuple its calls wrote; the agreement's program fails."
			},
			{
				file: "packages/engine/src/analysis/theory/families.ts",
				original:
					'\tconst parent = drawnOfTree(fieldTerm(t, parentTerm, "a tree\'s side", loc))\n\tconst at = drawnOfTree(fieldTerm(t, atTerm, "a tree\'s side", loc))',
				replacement:
					'\tconst parent = drawnField(t, fieldTerm(t, parentTerm, "a tree\'s side", loc), "parent", loc)\n\tconst at = drawnField(t, fieldTerm(t, atTerm, "a tree\'s side", loc), "index", loc)',
				why: "A tree's parent and index go back on the generic family check (analysis/theory/families.ts treeShape), so the engine refuses a caller's parent or index as MalformedDescription where the types name the tree's shape; the treeSideWritten probe fails placement."
			},
			{
				file: "packages/engine/src/ir/monoid.ts",
				original:
					'\t\t\treturn base.carrier === "code" && base.caps.includes("minMax") && first !== undefined',
				replacement: '\t\t\treturn base.carrier === "code" && first !== undefined',
				why: "max admits a closed id of an unordered roster (ir/monoid.ts bounded), which has no least value and no order, so the engine admits the planted fold where the types refuse it; the unorderedMax probe fails."
			},
			{
				file: "packages/engine/src/types/schema/statements.ts",
				original: "\t\t\t: [D] extends [Unordered]\n\t\t\t\t? false\n\t\t\t\t: true",
				replacement: "\t\t\t: [D] extends [Unordered]\n\t\t\t\t? true\n\t\t\t\t: true",
				why: "A fold's max over a closed id of an unordered roster is typed admitted (types/schema/statements.ts MonoidAdmits), where the engine refuses it; the unorderedMax probe fails."
			},
			{
				file: "packages/engine/src/scalar/registry.ts",
				original:
					'\treturn t.carrier === "uuid" && t.domain === undefined ? unnamedIdRefusal : undefined\n',
				replacement: "\treturn undefined\n",
				why: "A variant arm's field is a bare uuid again in the engine (scalar/registry.ts armFieldRefusal), where the types refuse it as no column holds one: the unnamedIdProbe's arm is admitted by the engine and the agreement's program fails."
			},
			{
				file: "packages/engine/src/types/fields/constructors.ts",
				original: '? PositionAdmits<Sql, "armField"> & NamedId<Arms[H][F]>\n',
				replacement: '? PositionAdmits<Sql, "armField">\n',
				why: "The types admit a variant arm's field of a bare uuid (types/fields/constructors.ts ArmsAdmitted), where the engine refuses it: the unnamedIdProbe's arm typechecks under its directive and the agreement's program fails."
			}
		]
	},
	property.batched
)

/**
 * Each kept fault, a side over a selection by counted, ordered and tree, on the base the agreement's floor first drew:
 * the types refuse exactly what the engine refuses.
 */
export const keptFaults = boxAgreement(schemaKeptBox, {
	box: "every kept fault, each alone on one base",
	situations: [],
	notes: (fault) => keptFaultCase(fault).notes,
	program: (faults, entry) => schemaProgram(Arr.map(faults, keptFaultCase), entry),
	oracle: { kind: "second-implementation", name: "the engine's description of the kept base" },
	kept: [],
	kills: []
})
