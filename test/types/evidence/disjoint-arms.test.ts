/**
 * An Option over a child of two rules (test/types/evidence/disjoint-arms.ts): the types admit it exactly where the
 * engine proves the child at most one per parent, the two rules excluding each other by a key fixing a field apart or
 * by a negation of the source the other reads (types/evidence/evidence.ts ArmsExcluded; logical/props.ts unionProps),
 * and refuse it under its directive otherwise; a query beside a negation, of itself or of the relation its head is read
 * from, which the engine proves and the types cannot name, refused. qti-pie's FX-LEDGER: ledger's endedBy and left. Each cell is a block of one program a batch
 * checks disarmed. Oracle: the engine's delivery of each child.
 */
import { word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { boxAgreement } from "#test/support/types/batch/agreement.ts"
import { disjointBox } from "#test/types/evidence/disjoint-arms.dictionary.ts"
import { disjointProgram } from "#test/types/evidence/disjoint-arms.ts"

/** Over children of two rules at the parent's k, the types admit an Option exactly where the engine proves it. */
export const disjointArms = boxAgreement(finite(word(disjointBox)), {
	box: "a child of two rules at the parent's k: R keyed apart, alike, by handles, or apart at a field that is no key; S beside its negation, fixing a field alike or apart; a derived relation beside its negation; a query of S's keys beside S's negation; a query beside its own negation; R twice",
	situations: [],
	notes: () => [],
	program: disjointProgram,
	oracle: {
		kind: "second-implementation",
		name: "the engine's delivery of each child (logical/props.ts unionProps)"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/types/evidence/evidence.ts",
			original: "\t\t: ArmsExcluded<Arms> extends true\n",
			replacement: "\t\t: false extends true\n",
			why: "A union is at most one only where its arms fix every field alike: ledger's endedBy and left, Options of children of two rules that exclude each other, are refused (qti-pie FX-LEDGER), and their directives are unused; the program fails."
		},
		{
			file: "packages/engine/src/types/evidence/evidence.ts",
			original: "\t\t\t\t\t? LiteralsApart<Fx, Fy>\n",
			replacement: "\t\t\t\t\t? true\n",
			why: "Two keyed rows of one relation at one key taken apart whatever they fix: R's row at the parent's k twice, fixing flag alike, admitted as an Option the engine proves an array; the program fails."
		},
		{
			file: "packages/engine/src/types/evidence/evidence.ts",
			original: "\t\t\t\t\t? Within<Fx, Fy>\n",
			replacement: "\t\t\t\t\t? true\n",
			why: "A negation of some of a relation's rows taken to exclude a read of any of them: S's row fixing flag false beside the negation of S's rows fixing it true, admitted as an Option the engine proves an array; the program fails."
		}
	]
})
