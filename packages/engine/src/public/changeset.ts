import { builder } from "#compiler/core/builder.ts"
import type { ChangeSetConstructor } from "#compiler/types/changeset/changeset.ts"
import { changeSets } from "#compiler/write/changeset/value.ts"

/**
 * Public barrel: ChangeSet, Delta, the rows a caller writes (HostRowOf, a host's row of an insert, and Addition, the
 * fields a fact states), outcomes, witnesses, the laws an
 * outcome names, what an insertion preview reads and gives (InsertAllRowsOf, InsertPreview, PreviewRows, PreviewRow and the
 * PreviewRefusal arms), and what a facts decoder gives (FactsDecoder, FactsRefused and RowPlace), whose functions,
 * insertPreview and factsDecoder, are the shell's (packages/grizzle/src/adapter/public/host.ts).
 * packages/grizzle/src/index.ts re-exports it.
 *
 * ChangeSet is the sealed canonical value of packages/engine/src/write/changeset, built under its public signature
 * (types/changeset ChangeSetConstructor): the runtime records the Description and the inputs and holds the builders'
 * brand and the decoder of its read-backs (reads), and the phantoms (params, paramsInvariant, writes and schema as an
 * invariant function) are optional members under core/phantom.ts's key, which no runtime value holds. ChangeSet is the
 * value alone, write/changeset/value.ts changeSets: a ChangeSet's type is its value's, `typeof` it, which keeps every
 * phantom it holds (its contexts, strata and array members, types/changeset ChangeSetOf), and AnyChangeSet bounds any;
 * no public type names a ChangeSet by fewer parameters, so no annotation widens a phantom away. WriteListOf, a role's write list, is the schema
 * barrel's; Compiled and ApplyOutcome, what db.compile and db.apply return, are the shell's
 * (packages/grizzle/src/adapter/public/db.ts).
 */
export const ChangeSet: ChangeSetConstructor = Object.freeze({
	empty: builder<ChangeSetConstructor["empty"]>("ChangeSet.empty", [1, 1], (schema) =>
		changeSets.empty(schema)
	),
	union: builder<ChangeSetConstructor["union"]>("ChangeSet.union", [2, 2], (a, b) =>
		changeSets.union(a, b)
	),
	over: builder<ChangeSetConstructor["over"]>("ChangeSet.over", [2, 2], (level, cs) =>
		changeSets.over(level, cs)
	),
	sequence: builder<ChangeSetConstructor["sequence"]>("ChangeSet.sequence", [2, 2], (a, b) =>
		changeSets.sequence(a, b)
	)
})

export type {
	AboveLaw,
	AboveRefusedLaw,
	Addition,
	AnyChangeSet,
	Delta,
	DeltaSource,
	HostRowOf,
	IdentifiedLaw,
	InsertableNameOf,
	InsertAllRowsOf,
	KeyHost,
	Law,
	LawEntry,
	LawSide,
	Member,
	OwnLaw,
	BrokenLaws,
	DrawnBy,
	RefusedLaw,
	RefusingObject,
	StatedLaw,
	Witness,
	WritableOf
} from "#compiler/types/changeset/changeset.ts"
export type { LawId } from "#compiler/core/ids.ts"
export type { FactsDecoder, FactsRefused, RowPlace } from "#compiler/types/changeset/decode.ts"
export type {
	InsertPreview,
	PreviewRefusal,
	PreviewRow,
	PreviewRows
} from "#compiler/types/changeset/preview.ts"
