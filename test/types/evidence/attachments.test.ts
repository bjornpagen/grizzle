/**
 * The attachment agreement (test/support/agreement/attachments.ts): every drawn attachment's stated delivery admitted
 * exactly where the engine proves it, each refusal under its directive at its argument; and each admitted attachment's
 * records, of a snapshot read and of a read-back alike, the engine's decoded heading under the delivery stated, a
 * nested attachment's within its child's
 * records. Each attachment is a block of one program a batch checks disarmed. A read-back's delivery is one the engine
 * proves in the transaction context. The witnesses reach every delivery, refusal, proof and shape, a derived parent's
 * and a nested attachment's among them, and a child over no level of its parent's schema, which both refuse.
 */
import { assert } from "@bjornpagen/testing/assert"
import { property, ReplayToken } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	attachAimed,
	attachCases,
	attachProgram,
	attachRequired,
	transactionFaults
} from "#test/support/agreement/attachments.ts"
import { agreement } from "#test/support/types/batch/agreement.ts"

/**
 * Over drawn attachments, the types admit a stated delivery exactly as the engine proves it, and infer the engine's
 * records under it. Its space is aimed (attachAimed): a steered case whose turn aims at a pending situation is an
 * attachment constructed to reach it, so the steered phase reaches every situation the floor left in at most as many
 * cases as there are situations.
 *
 * @limitKind derived
 * @owner test/types/evidence/attachments.test.ts's property, its search
 * @unit cases: the rotating stream's runs, and the steered phase's most
 * @scope one run of the property, on any run seed: its kept cases, its floor, its steered phase and its rotating stream
 * @derivation runs 150, the runner's default it ran at, which cost no more than the pre-conversion suite's rotating
 *   count (budgets/attachments.*.txt, ~/.cache/grizzle-release/TESTSYS/GZ-TYPES/measure/budgets, 2026-11-16);
 *   steered, one case per situation: each steered case reaches the situation its turn aims at by construction
 *   (attachments.ts attachAim, an attachment for every required situation), and the runner's turns aim a window's
 *   cases at distinct pending situations (the toolchain's features.ts Turns), so no situation is pending after as many
 *   steered cases as there are situations, where the runner's 200 left one window of 50 past the 150 the floor's misses
 *   needed, a composite containment's one child drawn by about one case in 75 (a census of 1,500 cases on one stream)
 */
export const attachments = agreement(
	attachAimed,
	{
		budget: { floor: 38, steered: attachRequired.length },
		situations: attachRequired,
		notes: (c) => c.notes,
		program: attachProgram,
		oracle: {
			kind: "second-implementation",
			name: "the engine's proof of each drawn attachment's delivery"
		},
		kept: [
			{
				token: ReplayToken(
					"test/types/evidence/attachments.test.ts#attachments:-:4.1.0.0.0.0.1.0.0.1.0.1.0.0.0.0.0.0.0.2.0.1.0.1.1.1.1.2"
				),
				reason:
					"a self-join parent, peer's match binding `id: own.id`, and a child stated one that counts Task at `id: p.id` under `Logic.le(child.account, p.peerAccount)`: the engine proves it from peer's scan, whose fact holds both p.id and p.peerAccount, where the types gave p.id an origin in own's scope alone and found the child's parent variables of two scopes (a full test/types run at 463e57274; its tape restated without the arm coin a stated delivery drew, which 271ffecf2's deletion of arm(field, handle) took out)",
				since: "2026-11-19"
			},
			{
				token: ReplayToken(
					"test/types/evidence/attachments.test.ts#attachments:-:6.1.0.1.0.1.0.0.1.0.1.1.1.1.1.1"
				),
				reason:
					"a parent over AccountTally, Tallies' live derived relation of each account's task count, its child the Account its account keys, stated one: no law touches a derived relation, so Account's key proves at most one child per tally and the stated one is refused by the engine as by the types, where the engine read a live derived relation as an import of its definition and proved the child one from Task.account's containment into Account through it, a proof a stored AccountTally never gave (TEST_SEED=2219874524, trunk red since e1b52df00 made AccountTally live; its token restated at 271ffecf2, which deleted the arm intent, the arm coin a stated delivery drew and the arm requirements, so derived is intent 6, and unsteered once every requirement had an aim of its own, its pending one into a closed relation now drawn by that aim; restated again where the option's cutover left the stated delivery drawn among an array and the one child)",
				since: "2026-11-24"
			},
			{
				token: ReplayToken("test/types/evidence/attachments.test.ts#attachments:3ffff.11:"),
				reason:
					"a child written over DeliverApart, a root schema built apart over Deliver's relations, refused by the types (TS2322, no level of Deliver by LevelsOf) and by the engine as CrossInstallation, another installation's; the engine admitted it while schema/levels.ts isLevelOf took a root holding its relations whole for a level (the floor stream's case 19 at seed 0x30145f48, red at 2de99778, green at 2ae7fb85)",
				since: "2026-12-09"
			}
		],
		kills: [
			{
				file: "packages/engine/src/types/query/terms.ts",
				original: "\t> extends true\n\t\t? Held<W[K], W, Os>\n\t\t: W[K]\n}",
				replacement: "\t> extends true\n\t\t? W[K]\n\t\t: Held<W[K], W, Os>\n}",
				why: "A self-joined head's variable records no scope but its own (terms.ts OneFactScopes, HeldAt), never the other scope whose fact binds it at its own field; the kept self-join's reflexive child is refused."
			},
			{
				file: "packages/engine/src/types/evidence/evidence.ts",
				original: "\t\t\t\t\t? HoldsOne<CommonScopes<ScopeBoxesRead<B, H, Filters>>> extends true",
				replacement:
					'\t\t\t\t\t? HoldsOne<IsOneLiteral<ScopeBoxesRead<B, H, Filters>["scopes"]> extends true ? CommonScopes<ScopeBoxesRead<B, H, Filters>> : never> extends true',
				why: "The reflexive proof asks that every parent variable the child reads be of one scope (ReflexiveOf), not that one scope hold an origin of each; the kept self-join's reflexive child is refused."
			},
			{
				file: "packages/engine/src/types/evidence/evidence.ts",
				original: '\treadonly one: ChildEv extends { readonly card: "one" }',
				replacement: '\treadonly one: ChildEv extends { readonly card: "atMostOne" | "one" }',
				why: "The one child is admitted where the evidence proves at most one per parent (types/evidence/evidence.ts Claims' one); the agreement's program fails."
			},
			{
				file: "packages/engine/src/query/build/state.ts",
				original: '\t\t\tdesc: { kind: "relation", name: derived.name },',
				replacement: '\t\t\tdesc: { kind: "query", query: derived.query, bind: {} },',
				why: "A rule reads a derived relation as an import of its definition (query/build/state.ts sourceInfo), so the engine proves the kept AccountTally parent's Account child one through Task.account's containment, where the types read AccountTally as a relation no law touches and refuse the stated one; the agreement's program fails."
			}
		]
	},
	property.batched
)

/** A read-back's delivery of every admitted attachment is one the engine proves in the transaction context. */
export const readBackDelivery = property.explore(attachCases, {
	situations: [],
	needs: {},
	check: () => (c) =>
		Effect.sync(() => {
			assert.deepEqual(
				transactionFaults(c),
				[],
				"read-backs the transaction context does not prove"
			)
		}),
	oracle: {
		kind: "specification",
		name: "a read-back reads only what the engine proves in the transaction context"
	},
	kept: [
		{
			token: ReplayToken(
				"test/types/evidence/attachments.test.ts#readBackDelivery:0:4.4.2.0.0.0.0.0.0.0.0.0.2.0.1.0.1.0.1.0.0.0.0.1.1.1.0"
			),
			reason:
				"a count of TaskLabel, an attachment's total fold, whose region's key slot no match binds, so it is correlated to the parent's value and its input reads that value as its group's key and under a filter comparing the task to it: the policy derived it whole (cte-policy wholeTotal, which took the input's read of the parent for its keys' own), its groups a MATERIALIZED CTE lowered in the parent keys' scope, reading their alias from inside the CTE, which sql/scope.ts refused (the floor stream's case 28 at seed 0xd19d00d3, main's full suite at 8f926915; first bad 87ca3b10)",
			since: "2026-12-10"
		}
	],
	kills: [
		{
			file: "packages/engine/src/scalar/compute/evaluate.ts",
			original: "\tif (!member.value) {",
			replacement: "\tif (member.value) {",
			why: "Operator mutant bc066f6b77 at packages/engine/src/scalar/compute/evaluate.ts:1357 in refined: `!member.value` becomes `member.value`; the property fails (the census, lane TESTPOLICY2)."
		},
		{
			file: "packages/engine/src/lower/optimize/cte-policy/index.ts",
			original: "\t\touterOf(fold.input).length === 0\n",
			replacement: "\t\ttrue\n",
			why: "A total fold whose input reads a parent value is derived whole (cte-policy wholeTotal), its groups lowered in their CTE's own scope (lower/shapes/attach filledGroups, emptyEnv), where the parent's column is in no reach: the kept count of TaskLabel is refused at its lowering (scopeColumn)."
		}
	]
})
