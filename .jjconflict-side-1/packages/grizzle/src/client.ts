/**
 * @bjornpagen/grizzle/client, read as gClient: a login's served programs over HTTP, for a browser or any runtime with
 * fetch. It loads no Node module, no compiler and no served layer: the login's type alone (`import type`), its OpenAPI
 * document as data, Effect, the exact values its answers decode into (Numeric, Money, Vector, keyed values), and the
 * constructors of every value an input holds (Numeric, Money, Vector, Sha256, Uuid, Inet, Cidr).
 *
 * `clientOf<typeof Web>(document, "web", { url, token })` is a Result: the client, which holds each role's programs,
 * `client.<role>.<program>`, each with `watch` and `once`, or ClientDocumentRefused where the document is another
 * login's, of another format, or none grizzle generate wrote. The HttpClient its calls require is the caller's:
 * FetchHttpClient.layer in a browser, or handlerClient(handler) in the handler's own process.
 */
export {
	type Client,
	type ClientCalls,
	type ClientDocumentFault,
	ClientDocumentRefused,
	type ClientOptions,
	clientCalls,
	clientOf,
	DocumentMalformed,
	DocumentOfAnotherFormat,
	DocumentOfAnotherLogin,
	type ProgramClient,
	type RoleClient,
	type TokenClientOptions,
	type UrlClientOptions,
	type Watched
} from "#client/client.ts"
export type { Answered, ProgramCalls, ShapedCalls, Token } from "#client/call.ts"
export { handlerClient } from "#client/handler.ts"
export {
	type Anchor,
	type CallError,
	type CallErrorKind,
	Cidr,
	type CredentialCause,
	type CredentialReason,
	type Ends,
	type Entry,
	type EntryAt,
	Inet,
	Numeric,
	KeyedList,
	type KeyedRow,
	Money,
	type RelationCounts,
	type Retry,
	RowKey,
	Sha256,
	type StaleCause,
	type UnavailableCause,
	type UnavailableReason,
	type Unheld,
	Uuid,
	type ValueEventOf,
	Vector,
	type Window,
	type WriteOutcome,
	type WrittenCounts
} from "#compiler/plan/client.ts"
