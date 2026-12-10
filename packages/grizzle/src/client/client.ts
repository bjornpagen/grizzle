import { type DocumentRefusal, documentWire } from "@bjornpagen/grizzle-openapi/document"
import type * as Arr from "effect/Array"
import * as Data from "effect/Data"
import type * as Effect from "effect/Effect"
import type * as HttpClient from "effect/http/HttpClient"
import * as Rec from "effect/Record"
import * as Result from "effect/Result"
import type * as Stream from "effect/Stream"
import * as Str from "effect/String"
import {
	anonymous,
	type Credential,
	memberCalls,
	type ShapedCalls,
	type Token
} from "#client/call.ts"
import {
	type CallArgs,
	type CallError,
	type ClientArrays,
	type ClientInput,
	type CompileError,
	type InputCheckOf,
	type KeyRead,
	routePath,
	type ServedArrays,
	type ServedInput,
	type ServedParams,
	type ShapeOf,
	trusted,
	type ValueEventOf,
	type ValueOf
} from "#compiler/plan/client.ts"
import type {
	AnyLogin,
	AnyLoginRole,
	LoginReadsToken,
	LoginWorkloadsOf,
	ProgramsOf
} from "#compiler/plan/common.ts"

/** clientOf's options with a token: where the login's programs are served, and the token every call sends. */
export interface TokenClientOptions<E> {
	/**
	 * The URL the login's handler is served under: each call posts to it with `/<login>/<role>/<program>` appended to
	 * its path.
	 */
	readonly url: URL
	readonly token: Token<E>
}

/** clientOf's options without a token: a login none of whose roles declares a context sends none. */
export interface UrlClientOptions {
	readonly url: URL
}

/** clientOf's options for login L: with a token, or, exactly when no role of L declares a context, without one. */
export type ClientOptions<L, E> =
	LoginReadsToken<L> extends true ? TokenClientOptions<E> : TokenClientOptions<E> | UrlClientOptions

/**
 * What a program X's watch yields: its value whole at one committed snapshot, a read's at each `ready` and a write's
 * at its outcome, with the events that made it since the value before, the one that made it whole last.
 */
export interface Watched<X> {
	readonly value: ValueOf<X>
	readonly events: Arr.NonEmptyReadonlyArray<ValueEventOf<X>>
}

/**
 * A served program X's operations over HTTP, each call one POST of its input (a ChangeSet's `{ params, facts }`, a
 * read's `{ params }`, a paged read's `{ params, window }`) answered by one event stream. Each fails with the server's CallError; with a cut of the exchange,
 * `transport` for a read, which changed nothing, and `commitUnknown` for a write before its outcome; or with the
 * token's own error E. Neither retries: a CallError's `retry` says whether the same call is safe to run again, and the
 * caller decides.
 *
 * - `watch`: every value, whole at a committed snapshot, with the events that made it. A read's stays open, a value
 *   per batch of changes, until the caller interrupts it, which aborts the request; a write's ends after its outcome.
 *   An answered read (workload Answered), a clocked one among them, has none: its answer is its value at its call's
 *   instant, then its end.
 * - `once`: the first value, a read's at `ready` and a write's outcome; the request is aborted once it came.
 */
export type ProgramClient<X, E> = [ShapeOf<X>] extends ["answeredList"]
	? OnceClient<X, E>
	: OnceClient<X, E> & WatchClient<X, E>

/**
 * A served program X's once over HTTP (ProgramClient): no argument for a program that takes no input (CallArgs), else
 * its input I inferred apart from X and checked after as the input the client sends (ClientArgs), each member refused
 * where the server refuses it, as a served handle's once checks its own.
 */
interface OnceClient<X, E> {
	readonly once: <const I>(
		...input: ClientArgs<I, X>
	) => Effect.Effect<ValueOf<X>, CallError | E, HttpClient.HttpClient>
}

/** A served program X's watch over HTTP (ProgramClient), its input checked as once checks it (OnceClient). */
interface WatchClient<X, E> {
	readonly watch: <const I>(
		...input: ClientArgs<I, X>
	) => Stream.Stream<Watched<X>, CallError | E, HttpClient.HttpClient>
}

/**
 * The arguments of a client's call of a served program X (CallArgs): X's input as the client sends it (ClientInput),
 * a domain's value at its base and a set over a roster a plain set of its handles, its facts' rows each so
 * (ClientArrays), checked as a Db handle checks its own (InputCheckOf).
 */
type ClientArgs<I, X> = CallArgs<
	I,
	ClientInput<ServedInput<X>>,
	InputCheckOf<
		I,
		ClientInput<ServedInput<X>>,
		ClientArrays<ServedArrays<X>>,
		ServedParams<X>,
		KeyRead<X>
	>
>

/** The programs a role reached through its login runs: those of its login's workloads over it (ProgramsOf). */
type ProgramsOfRole<R> = R extends AnyLoginRole ? ProgramsOf<R["role"], LoginWorkloadsOf<R>> : never

/** A role's programs by name, each a ProgramClient; a role whose login's workloads serve it none holds none. */
export type RoleClient<P, E> = { readonly [K in keyof P]: ProgramClient<P[K], E> }

/**
 * A login's client: each of its roles by name, each holding its programs by name, `client.<role>.<program>`, as the
 * route `/<login>/<role>/<program>` names them.
 */
export type Client<L, E> = L extends { readonly roles: infer Rs }
	? { readonly [K in keyof Rs]: RoleClient<ProgramsOfRole<Rs[K]>, E> }
	: never

/** A login's operations untyped by the login: each role's by name, each program's calls by name with its shape. */
export type ClientCalls<E> = {
	readonly [role: string]: { readonly [program: string]: ShapedCalls<E> }
}

/** The URL a route's path is posted to: the path appended to the base URL's own. */
const urlOf = (base: URL, path: string): URL => {
	const url = new URL(base.href)
	const prefix = Str.endsWith("/")(url.pathname) ? Str.slice(0, -1)(url.pathname) : url.pathname
	url.pathname = `${prefix}${path}`
	return url
}

/**
 * The document is another login's: the document `grizzle generate` wrote for the login `document` names, read as the
 * login `login`. generate writes each login's document under its own name, so the import named the wrong file.
 */
export class DocumentOfAnotherLogin extends Data.TaggedError("DocumentOfAnotherLogin")<{
	readonly login: string
	readonly document: string
}> {
	override get message(): string {
		return `the OpenAPI document is login ${this.document}'s, read as login ${this.login}: import the document generate wrote for login ${this.login}`
	}
}

/**
 * The document's wire records another format than this grizzle's, or none: a document another grizzle wrote, refused
 * by the envelope every formatted file is read through (`refused`, its ArtifactFormat, which names what the document
 * records and the remedy).
 */
export class DocumentOfAnotherFormat extends Data.TaggedError("DocumentOfAnotherFormat")<{
	readonly refused: CompileError
}> {
	override get message(): string {
		return this.refused.message
	}
}

/** The document holds no frame grizzle's writer writes: no OpenAPI document `grizzle generate` wrote. */
export class DocumentMalformed extends Data.TaggedError("DocumentMalformed")<{
	readonly expected: string
}> {
	override get message(): string {
		return `the OpenAPI document is none grizzle generate wrote: it holds no ${this.expected}`
	}
}

/** Why a document was refused (ClientDocumentRefused). */
export type ClientDocumentFault =
	| DocumentOfAnotherLogin
	| DocumentOfAnotherFormat
	| DocumentMalformed

/**
 * clientOf or clientCalls was handed a document they do not read, before any call: another login's, one of another
 * format, or none grizzle wrote (ClientDocumentFault).
 */
export class ClientDocumentRefused extends Data.TaggedError("ClientDocumentRefused")<{
	readonly reason: ClientDocumentFault
}> {
	override get message(): string {
		return this.reason.message
	}
}

/** The reader's refusal of a document's wire, as the client's fault. */
const documentFault = (refusal: DocumentRefusal): ClientDocumentFault => {
	switch (refusal.kind) {
		case "malformed":
			return new DocumentMalformed({ expected: refusal.expected })
		case "format":
			return new DocumentOfAnotherFormat({ refused: refusal.refused })
	}
}

/** The credential clientOf's options carry: their token's, or none for options that give none. */
const credentialOf = <E>(options: TokenClientOptions<E> | UrlClientOptions): Credential<Token<E>> =>
	"token" in options ? { kind: "bearer", token: options.token } : anonymous

/**
 * clientCalls(document, name, options): the client's untyped door, each program of each role of a login's document by
 * role and by program, every role an entry, with the shape its wire form reads it by, for a caller whose login has no
 * type: one generated at run time. clientOf types the same calls by the login's type.
 *
 * `document` is the login's OpenAPI document as `grizzle generate` wrote it, read once at this boundary
 * (packages/openapi document.ts documentWire): one of another format, or none generate wrote, is refused, and so is one
 * of another login than `name`, the caller's import of the wrong file, each ClientDocumentRefused before any call. Each
 * program posts to its route's path (live/document.ts routePath) under the options' URL, and sends the options' token
 * exactly where its role reads a context of a token's claims, as the document's wire states it.
 */
export const clientCalls = <E = never>(
	document: unknown,
	name: string,
	options: TokenClientOptions<E> | UrlClientOptions
): Result.Result<ClientCalls<E>, ClientDocumentRefused> => {
	const read = documentWire(document)
	if (!read.ok) {
		return Result.fail(new ClientDocumentRefused({ reason: documentFault(read.error) }))
	}
	const { login, roles } = read.value
	if (login !== name) {
		return Result.fail(
			new ClientDocumentRefused({
				reason: new DocumentOfAnotherLogin({ login: name, document: login })
			})
		)
	}
	const credential = credentialOf(options)
	return Result.succeed(
		Object.freeze(
			Rec.map(roles, (role, roleName) =>
				Object.freeze(
					Rec.map(role.programs, (wire, program) =>
						memberCalls(
							{
								route: urlOf(options.url, routePath({ login, role: roleName, program })),
								digest: wire.digest,
								wire: wire.member,
								witness: role.witness
							},
							role.bearer ? credential : anonymous
						)
					)
				)
			)
		)
	)
}

/**
 * clientOf<typeof Login>(document, name, options): the client of a login's served programs over HTTP, typed from the
 * login's type alone, as a served module types its served login, so no schema module is evaluated:
 * `client.<role>.<program>.watch(input)` and `.once(input)`. Its calls are clientCalls' over the same document, each
 * typed as the login's type states its program: the document is L's, the one site of that trust. A document clientCalls
 * refuses, ClientDocumentRefused, it refuses.
 */
export const clientOf = <L extends AnyLogin, E = never>(
	document: unknown,
	name: NoInfer<L["name"]>,
	options: ClientOptions<L, E>
): Result.Result<Client<L, E>, ClientDocumentRefused> =>
	Result.map(clientCalls(document, name, options), (calls) => {
		const roles: Record<string, Record<string, ShapedCalls<E>["calls"]>> = {}
		for (const [role, programs] of Rec.toEntries(calls)) {
			const typed: Record<string, ShapedCalls<E>["calls"]> = {}
			for (const [program, shaped] of Rec.toEntries(programs)) {
				typed[program] = shaped.calls
			}
			roles[role] = Object.freeze(typed)
		}
		return trusted<Client<L, E>>(Object.freeze(roles))
	})
