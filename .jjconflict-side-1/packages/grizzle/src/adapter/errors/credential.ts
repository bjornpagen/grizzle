import * as Data from "effect/Data"

/**
 * A connection's credential Effect, its password or its bearer token, judged no credential for the role: its provider
 * answered and refused (the role holds no secret, the caller may not read it, the secret is no credential), its
 * `cause` the provider's own. The application fails the Effect with it where an answer about the credential came,
 * never where none did (CredentialUnavailable). The same attempt meets the same refusal until the connection's
 * configuration changes, so it is never retried.
 *
 * grizzle never fails with it, or with CredentialUnavailable, on its own: each is a refusal of a session (failures.ts
 * AcquireRefusal), the reason of a ReadFailure or a TransportFailure at stage `acquire` and the refusal of grizzle
 * migrate's ConnectRefused; Db.open connects nowhere, so no OpenError holds either. A configuration's connection fails
 * its credential Effect with them as a login's does, so they are the authoring entry's (packages/grizzle/src/index.ts)
 * as well as the runtime's, and their module holds them alone, so the configuration loads none of the runtime's
 * failures.
 */
export class CredentialRefused extends Data.TaggedError("CredentialRefused")<{
	readonly cause: unknown
}> {
	override get message(): string {
		return "the credential Effect refused the role a credential"
	}
}

/**
 * A connection's credential Effect could not have its credential now: its provider is unavailable (its service down,
 * unreachable or timing out, an AWS provider that could not resolve credentials), its `cause` the provider's own. The
 * application fails the Effect with it where no answer about the credential came, never where one refused it
 * (CredentialRefused), since a credential refused is no outage. Nothing was sent, so the same attempt may pass once
 * the provider answers: it is retried safely.
 */
export class CredentialUnavailable extends Data.TaggedError("CredentialUnavailable")<{
	readonly cause: unknown
}> {
	override get message(): string {
		return "the credential Effect could not have the credential now: its provider is unavailable"
	}
}

/** What a connection's credential Effect fails with: its provider's refusal, or its provider's outage. */
export type CredentialFailure = CredentialRefused | CredentialUnavailable
