/**
 * Key refusals (test/types/api/key-refusals.ts): each producer's arm of KeyRefusal takes the faults that producer
 * meets and refuses another's, a fault's arm holds exactly its fields, and a subject is structure, never prose; a
 * derived relation's inherited key takes a B-tree key's faults alone. A batch's cells are one program, checked
 * disarmed. Oracle: the producers themselves (schema/own.ts ownKey, laws/model/plan.ts, physical/indexes/engine.ts,
 * physical/ddl/tables.ts, analysis/derived/keys.ts), each the faults its checks return.
 */
import { word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { boxAgreement } from "#test/support/types/batch/agreement.ts"
import { keyRefusalsBox } from "#test/types/api/key-refusals.dictionary.ts"
import { keyRefusalsProgram } from "#test/types/api/key-refusals.ts"

/** Each key refusal's arm takes its producer's faults alone, its fault's fields exactly, and its subject as structure. */
export const keyRefusals = boxAgreement(finite(word(keyRefusalsBox)), {
	box: "each producer's arm of KeyRefusal, a fault's arm of FoldFault and DigestFault, and a planned index's subject",
	situations: [],
	notes: () => [],
	program: keyRefusalsProgram,
	oracle: {
		kind: "specification",
		name: "core/errors.ts KeyRefusal and core/causes.ts's fault unions, by the checks that return each"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/core/errors.ts",
			original:
				'\t\t\treadonly kind: "declaredKey"\n\t\t\treadonly at: SourceLoc\n\t\t\treadonly relation: string\n\t\t\treadonly key: NonEmptyReadonlyArray<string>\n\t\t\treadonly fault: DeclaredKeyFault',
			replacement:
				'\t\t\treadonly kind: "declaredKey"\n\t\t\treadonly at: SourceLoc\n\t\t\treadonly relation: string\n\t\t\treadonly key: NonEmptyReadonlyArray<string>\n\t\t\treadonly fault: DeclaredKeyFault | LookupFault',
			why: "One fault union for every key: a declared key's refusal admits a lookup's ordered columns, a fault no ownership check returns."
		},
		{
			file: "packages/engine/src/core/causes.ts",
			original:
				"export type InheritedKeyFault = Exclude<\n\tKeyFault,\n\tRangesFault | GistOperatorClassFault | GistEntryFault\n>",
			replacement: "export type InheritedKeyFault = KeyFault",
			why: "A derived relation's refusal carries every key fault, a GiST entry's among them, which no inherited key's B-tree check meets."
		}
	]
})
