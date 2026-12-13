/**
 * One document of a load bound on the host as its call would be (engine load/ingest.ts bindDocument): the one binding
 * path of a load, which each ingest worker runs (ingest-worker.ts) over the form the apply sends (LoadForm). Its
 * caller's text of the document is read into its call's input by the caller's facts module (FactsOf), its parameters
 * read by their declared names and bound beside the ChangeSet's own (apply/run.ts declaredParams), its facts read by
 * the ChangeSet's array members (memberFactsOf), and its rows of every stage written. A document its binding refuses
 * answers why as plain data (LoadBindRefusal), which crosses a thread whole: a key law the host judged among its own
 * facts, or an input of it its declaration or its types refuse.
 *
 * @module
 */
import { Array as Arr, Cause, Effect, Exit, Result } from "effect"
import { declaredParams, wireTransport } from "#adapter/apply/run.ts"
import { toResult } from "#adapter/engine.ts"
import { readParams } from "#adapter/reader/params.ts"
import {
	type BoundDocument,
	bindDocument,
	creditMapMostBytes,
	type StageKeys,
	type DocOrdinal,
	loadWrite,
	type ServedLoad,
	type ServedLoadForm,
	type Witness
} from "#compiler/plan/load.ts"
import type { EncodingFailure, FactsBound, LawId, StoredRelationName } from "#compiler/plan/common.ts"
import {
	type CallInputFault,
	closedTableOf,
	defined,
	MatcherTable,
	memberFactsOf,
	rosterCodebook,
	variantOn
} from "#compiler/plan/runtime.ts"

/**
 * What each ingest worker of a load is started with (ingest-pool.ts, ingest-worker.ts): the load file, the contexts the
 * apply's claims hold (which pick its form, loadForm), and the caller's facts module (`facts`, a module specifier a
 * worker imports, whose `facts` export reads one document's text into its call's input, FactsOf).
 */
export interface IngestStart {
	readonly load: ServedLoad
	readonly present: ReadonlyArray<string>
	readonly facts: string
}

/** A facts module's export (IngestStart `facts`): one document's text read into its call's input. */
export type FactsOf = (document: string) => { readonly params: unknown; readonly facts: unknown }

/**
 * Why a document's binding refused it, as plain data: `rejected`, a same-key conflict among its facts, by the key's law
 * and the host's witness; `undeclared`, a parameter or a fact its call's declaration refuses (CallInputRefused's
 * fault); `encoding`, a value its types refuse (EncodingFailure's reason and place); `facts`, more facts than a call
 * holds (FactsBound); `keys`, a document whose keys alone would pass the bytes one jsonb object holds in its apply's
 * credit maps (engine load/ingest.ts BoundDocument `mapBytes`, past creditMapMostBytes), which no apply could carry.
 */
export type LoadBindRefusal =
	| {
			readonly kind: "rejected"
			readonly relation: StoredRelationName
			readonly law: LawId
			readonly witness: Witness
	  }
	| { readonly kind: "undeclared"; readonly fault: CallInputFault }
	| {
			readonly kind: "encoding"
			readonly reason: EncodingFailure["reason"]
			readonly place: EncodingFailure["place"]
	  }
	| { readonly kind: "facts"; readonly count: FactsBound["count"]; readonly limit: FactsBound["limit"] }
	| { readonly kind: "keys"; readonly document: DocOrdinal; readonly bytes: number; readonly bound: number }

/** A load's form for one apply's claims (ServedLoad `variants`, picked as a call picks its leaf), with its write
 * loaded under the file's codes once. */
export interface LoadForm {
	readonly load: ServedLoad
	readonly form: ServedLoadForm
	readonly write: ReturnType<typeof loadWrite>
	/** How each stage's rows are read for their keys (ServedLoadStage `keys`, `cutKeys`), by the stage's name. */
	readonly keys: (stage: string) => StageKeys
}

/** The form of `load` an apply whose claims hold the contexts `present` sends (served/variants.ts variantOn). */
export const loadForm = (load: ServedLoad, present: ReadonlySet<string>): LoadForm => {
	const form = variantOn(load.variants, (context) => present.has(context))
	const keys = new Map(
		Arr.map(form.stages, (s) => [s.stage, { keys: s.keys, cutKeys: s.cutKeys }] as const)
	)
	return {
		load,
		form,
		keys: (stage) => defined(keys.get(stage), `the stage ${stage} of the load's form`),
		write: loadWrite(
			form.write,
			rosterCodebook(load.rosters),
			closedTableOf(load.closed),
			MatcherTable.ofServed(load.matchers)
		)
	}
}

/** An EncodingFailure as plain data. */
const encoding = (failure: EncodingFailure): LoadBindRefusal => ({
	kind: "encoding",
	reason: failure.reason,
	place: failure.place
})

/**
 * `bound`, or its refusal (`keys`) where its keys would take more than `limit` bytes of its apply's credit maps
 * (BoundDocument `mapBytes`): its one caller, bindLoadDocument, passes creditMapMostBytes, the bytes one jsonb object
 * holds.
 */
export const keysWithin = (
	bound: BoundDocument,
	limit: number
): Result.Result<BoundDocument, LoadBindRefusal> =>
	bound.mapBytes > limit
		? Result.fail({ kind: "keys", document: bound.document, bytes: bound.mapBytes, bound: limit })
		: Result.succeed(bound)

/** The document `text` at `document` bound under `loaded` (the module's doc), or why its binding refused it. */
export const bindLoadDocument = (
	loaded: LoadForm,
	factsOf: FactsOf,
	text: string,
	document: DocOrdinal
): Result.Result<BoundDocument, LoadBindRefusal> => {
	const { load, form, write, keys } = loaded
	const input = factsOf(text)
	const read = readParams(load.member, form.write.params, input.params)
	if (Result.isFailure(read)) {
		return Result.fail({ kind: "undeclared", fault: read.failure.fault })
	}
	const members = toResult(memberFactsOf(input.facts, form.members))
	if (Result.isFailure(members)) {
		return Result.fail(encoding(members.failure))
	}
	const params = Effect.runSyncExit(declaredParams(form.write.params, read.success, form.bound))
	if (Exit.isFailure(params)) {
		const failure = params.cause.pipe(Cause.findErrorOption)
		return failure._tag === "Some"
			? Result.fail(encoding(failure.value))
			: params.cause.pipe(Effect.failCause, Effect.runSync)
	}
	const bound = toResult(
		bindDocument(
			write,
			{ params: params.value, members: members.success, transport: wireTransport },
			document,
			keys
		)
	)
	if (Result.isSuccess(bound)) {
		return keysWithin(bound.success, creditMapMostBytes)
	}
	const refusal = bound.failure
	return Result.fail(
		"_tag" in refusal
			? refusal._tag === "FactsBound"
				? { kind: "facts", count: refusal.count, limit: refusal.limit }
				: encoding(refusal)
			: { kind: "rejected", relation: refusal.relation, law: refusal.law, witness: refusal.witness }
	)
}
