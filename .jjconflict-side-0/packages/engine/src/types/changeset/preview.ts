/**
 * What an insertion preview reads and gives (program/preview.ts insertPreview), typed off the schema: the rows
 * `ChangeSet.empty(S).insertAll(rows)` stores as the first write of an installation holding no row, every writable
 * relation's, each row whole but for the fields PostgreSQL generates from it and those its insert stamps, or the refusal
 * that write meets before any SQL.
 */
import type { Result } from "effect"
import type { CompileError, EncodingFailure } from "#compiler/core/errors.ts"
import type { FactsBound, LiteralBound, MessageBound } from "#compiler/ir/products.ts"
import type {
	IdentifiedLaw,
	InsertAllRowsOf,
	InstantFieldsOf,
	OwnLaw,
	Witness
} from "#compiler/types/changeset/changeset.ts"
import type { PlaceField } from "#compiler/types/fields/field.ts"
import type { EvaluatedRow } from "#compiler/types/schema/evaluation.ts"
import type { AnySchema, RelationsOf, UnderName } from "#compiler/types/schema/schema.ts"
import type { WritableNameOf } from "#compiler/types/schema/world.ts"

/** The place fields of R (types/fields PlaceField), each one its insert stamps as it adds the row. */
type PlaceFieldsOf<R> = R extends { readonly fields: infer Fields }
	? { [K in keyof Fields]-?: Fields[K] extends PlaceField ? K : never }[keyof Fields]
	: never

/**
 * A row of R as a preview gives it: every field R stores but those PostgreSQL generates and those its insert stamps,
 * each instant of a clock (InstantFieldsOf) and each place (PlaceFieldsOf), which no preview knows, each its codec's
 * host value, a closed id its handle, a stored instant the bigint it is (EvaluatedRow). So `rowEvaluator(S)`'s admit,
 * which reads a row of R whole, takes a preview's row as it is only where R's insert stamps nothing; a row of R with a
 * clock or a place is admitted once its caller states them.
 */
export type PreviewRow<R> = Omit<EvaluatedRow<R>, InstantFieldsOf<R> | PlaceFieldsOf<R>>

/**
 * Every writable relation of S (WritableNameOf), an empty array where the write stores none of it, and under each its
 * rows as the write stores them, each a PreviewRow. A relation's rows are a set: each once, in no order that means
 * anything.
 */
export type PreviewRows<S extends AnySchema> = {
	readonly [N in WritableNameOf<S>]: ReadonlyArray<PreviewRow<UnderName<RelationsOf<S>, N>>>
}

/**
 * The call's input refused as the write's own binding refuses it: a value outside its field's type, a fact of another
 * shape than its relation's addition (`factShape`), or an input past a bound of the transport (MessageBound, LiteralBound), which the write meets as InputTooLarge.
 */
interface InputRefused {
	readonly _tag: "InputRefused"
	readonly failure: EncodingFailure | MessageBound | LiteralBound | FactsBound
}

/**
 * Two rows of one relation at one key that differ, refused by the key's law, witnessed by the key's values: the law with
 * its identity (IdentifiedLaw), the `id` the write's own refusal (RefusedLaw) and lawsOf(S) name it by.
 */
interface KeyConflict extends IdentifiedLaw<OwnLaw> {
	readonly _tag: "KeyConflict"
	readonly witness: Witness
}

/**
 * A counted family's member whose owner the call does not insert, which no installation holding no row stores: the
 * family's law, its member's containment in its owner, with its identity (IdentifiedLaw), the `id` lawsOf(S) lists
 * beside it.
 */
interface OwnerAbsent extends IdentifiedLaw<Extract<OwnLaw, { readonly kind: "family" }>> {
	readonly _tag: "OwnerAbsent"
}

/**
 * The insert of the families the call's rows write refused as it compiled, `error` its CompileError: a preview compiles
 * the insert of the families a call writes where a call first writes them (program/preview.ts), so a refusal of their
 * insert is the preview's, of each call that writes them.
 */
interface Uncompiled {
	readonly _tag: "Uncompiled"
	readonly error: CompileError
}

/**
 * What refuses a preview, as it refuses the write before any SQL. A law PostgreSQL judges once the statements run, a
 * check, a containment or a rule over a query, is none of these: the preview gives the rows, which rowEvaluator and
 * the laws judge.
 */
export type PreviewRefusal = InputRefused | KeyConflict | OwnerAbsent | Uncompiled

/**
 * The preview of an insertion into S (program/preview.ts insertPreviewOver): the rows its write stores, or its refusal,
 * as Effect's Result.
 */
export type InsertPreview<S extends AnySchema> = (
	rows: InsertAllRowsOf<S>
) => Result.Result<PreviewRows<S>, PreviewRefusal>
