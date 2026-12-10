/**
 * The one child over a child of rules at the parent's key (test/types/evidence/partition-arms.ts): the types admit it
 * exactly where the engine proves the child exactly one per parent, at most one by its rules excluding each other
 * (types/evidence/evidence.ts ArmsExcluded; logical/props.ts unionProps) and at least one by their partition of the
 * parent (evidence.ts ArmsCover; logical/attach.ts partitionCover), and refuse it under its directive otherwise; a
 * query beside a negation, of itself or of the relation its head is read from, which the engine proves and the types
 * cannot name, refused. edullm's coding and qti-pie's openness, over derived relations, are cells. Each cell is a block
 * of one program a batch checks disarmed. Oracle: the engine's delivery of each child.
 */
import { word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { boxAgreement } from "#test/support/types/batch/agreement.ts"
import { partitionBox } from "#test/types/evidence/partition-arms.dictionary.ts"
import { partitionProgram } from "#test/types/evidence/partition-arms.ts"

/** Over children of rules at the parent's key, the types admit the one child exactly where the engine proves it. */
export const partitionArms = boxAgreement(finite(word(partitionBox)), {
	box: "a child at the parent's key: R's own row, alone or where S holds none; S beside Code where S holds none; R keyed apart, alike, by handles, or apart at a field that is no key; S beside R where S holds none, fixing a field alike or apart; a derived relation beside its negation; a query of S's keys beside S's negation; a query beside its own negation; a gap; a chain of three; Code joined with S beside R where Code holds none; edullm's coding; qti-pie's openness over derived relations; R twice",
	situations: [],
	notes: () => [],
	program: partitionProgram,
	oracle: {
		kind: "second-implementation",
		name: "the engine's delivery of each child (logical/attach.ts delivery)"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/types/evidence/evidence.ts",
			original: "\t\t: ArmsExcluded<Arms> extends true\n",
			replacement: "\t\t: false extends true\n",
			why: "A union is at most one only where its arms fix every field alike: edullm's coding and qti-pie's openness, children whose rules partition their parents, are refused, and their directives are unused; the program fails."
		},
		{
			file: "packages/engine/src/types/evidence/evidence.ts",
			original: "\t\t\t\t\t? SameValue<N, N2> extends true\n",
			replacement: "\t\t\t\t\t? true extends true\n",
			why: "A negation drawn by a row of any source: the gap, R where neither S nor D holds a row beside S's row, admitted as the one child the engine proves an array; the program fails."
		},
		{
			file: "packages/engine/src/types/evidence/evidence.ts",
			original: "\tAs extends CoverArm<true, unknown, infer Ab> ? AllDrawn<Ab, D> : never\n",
			replacement: "\tAs extends CoverArm<boolean, unknown, infer Ab> ? AllDrawn<Ab, D> : never\n",
			why: "An arm whose read need not hold a row covers the parent: Code's row where S holds none, beside S's row, admitted as the one child the engine proves an array; the program fails."
		},
		{
			file: "packages/engine/src/types/evidence/evidence.ts",
			original: "type ArmsCover<As> = CoveredBy<As, Drawing<As, never>>\n",
			replacement: "type ArmsCover<As> = CoveredBy<As, DrawnRound<As, never>>\n",
			why: "Drawn negations read in one round: the chain of three, whose third rule negates Code, drawn only once S is, refused, and its directive unused; the program fails."
		},
		{
			file: "packages/engine/src/types/evidence/evidence.ts",
			original: "type Witnessed<C, M, H> = C | ReflexiveRead<M, H>\n",
			replacement: "type Witnessed<C, M, H> = C\n",
			why: "The parent's own fact witnesses no read: R's own row under R's keys, and every partition over it, refused; the program fails."
		},
		{
			file: "packages/engine/src/types/evidence/evidence.ts",
			original: "\tAs extends CoverArm<true, unknown, infer Ab> ? AllDrawn<Ab, D> : never\n",
			replacement: "\tAs extends CoverArm<true, unknown, infer Ab> ? true : never\n",
			why: "A witnessed read beside a negation is one: R's own row where S holds none, alone, admitted as the one child the engine proves an array; the program fails."
		},
		{
			file: "packages/engine/src/types/query/rule.ts",
			original: "\t\t\t: [Ps[number]] extends [Shaped<Negation>]\n",
			replacement: "\t\t\t: [Ps[number]] extends [never]\n",
			why: "A rule's negations end its sole match: every arm beside a negation is no plain read, so edullm's coding is refused; the program fails."
		},
		{
			file: "packages/engine/src/types/evidence/evidence.ts",
			original: "type SoleOf<So> = So extends Negated<infer M> ? SoleOf<M> : So\n",
			replacement:
				"type SoleOf<So> = So extends Negated<infer M> ? SoleOf<M> : So extends SoleMatch<unknown, unknown> ? So : never\n",
			why: "A rule of no sole match read as a plain read, never proving PlainRead false: Code joined with S, beside R where Code holds none, admitted as the one child the engine proves an array; the program fails."
		}
	]
})
