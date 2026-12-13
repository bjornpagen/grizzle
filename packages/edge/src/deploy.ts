import { isObject, type Json, readJson } from "@bjornpagen/grizzle-text/json"
import { Data, Effect } from "effect"
import { HttpClient } from "effect/http"

/**
 * Why a Hyperdrive configuration may not serve an endpoints module: the Cloudflare API did not answer it, its caching
 * is on (Hyperdrive caches reads and does not invalidate them on writes, developers.cloudflare.com/hyperdrive/concepts/
 * query-caching, so a read after a write could answer the state before it, and the fence's read could pass a stale
 * installation), or it connects as another database role than the module's login.
 */
export class HyperdriveRefused extends Data.TaggedError("HyperdriveRefused")<{
	readonly reason: "unanswered" | "caching" | "login" | "probe"
	readonly detail: string
}> {
	override get message(): string {
		return this.detail
	}
}

/** What the check reads of a Hyperdrive configuration (Cloudflare API, hyperdrive configs get). */
interface ConfigFacts {
	readonly cachingDisabled: boolean
	readonly user: string
}

const path = (json: Json, ...keys: ReadonlyArray<string>): Json | undefined => {
	let at = json
	for (const key of keys) {
		const next = isObject(at) ? at.members.get(key) : undefined
		if (next === undefined) {
			return undefined
		}
		at = next
	}
	return at
}

/** The configuration's facts from the API's answer, read by their paths, or none where the answer holds no such. */
const factsOf = (text: string): ConfigFacts | undefined => {
	const read = readJson(text)
	if (read.tag !== "Read" || path(read.value, "success") !== true) {
		return undefined
	}
	const disabled = path(read.value, "result", "caching", "disabled")
	const user = path(read.value, "result", "origin", "user")
	return typeof disabled === "boolean" && typeof user === "string"
		? { cachingDisabled: disabled, user }
		: undefined
}

/** The deployed Worker's cache probe (probe.ts): its origin and the deploy token its secret holds. */
export interface ProbeRef {
	readonly origin: string
	readonly deployToken: string
}

/** Where the check reads a configuration, with a token holding Hyperdrive Read (or Write). */
export interface HyperdriveConfigRef {
	readonly accountId: string
	readonly configId: string
	readonly apiToken: string
}

/**
 * Checks at deploy that a Hyperdrive configuration may serve a module whose login is `login`: its caching disabled
 * (created or updated `--caching-disabled`) and its origin's user the login, as the Cloudflare API states them; then,
 * through the deployed Worker, that it is fresh: its cache probe (probe.ts, R.probeCache: read, bump, read) answers
 * its fresh marker for this login (a configuration whose caching the API leaves unstated is taken as caching). GET
 * https://api.cloudflare.com/client/v4/accounts/{account_id}/hyperdrive/configs/{hyperdrive_id}, over the HttpClient
 * the deploy command provides.
 */
export const checkHyperdrive = (
	ref: HyperdriveConfigRef,
	login: string,
	probe: ProbeRef
): Effect.Effect<void, HyperdriveRefused, HttpClient.HttpClient> =>
	Effect.gen(function* () {
		const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(ref.accountId)}/hyperdrive/configs/${encodeURIComponent(ref.configId)}`
		const text = yield* HttpClient.get(url, {
			headers: { authorization: `Bearer ${ref.apiToken}` }
		}).pipe(
			Effect.flatMap((response) => response.text),
			Effect.mapError(
				(error) =>
					new HyperdriveRefused({
						reason: "unanswered",
						detail: `the Cloudflare API did not answer: ${error.message}`
					})
			)
		)
		const config = factsOf(text)
		if (config === undefined) {
			return yield* new HyperdriveRefused({
				reason: "unanswered",
				detail: "the Cloudflare API answered no Hyperdrive configuration"
			})
		}
		if (!config.cachingDisabled) {
			return yield* new HyperdriveRefused({
				reason: "caching",
				detail: `Hyperdrive configuration ${ref.configId} caches reads; run wrangler hyperdrive update ${ref.configId} --caching-disabled`
			})
		}
		if (config.user !== login) {
			return yield* new HyperdriveRefused({
				reason: "login",
				detail: `Hyperdrive configuration ${ref.configId} connects as ${config.user}, not as the module's login ${login}`
			})
		}
		const probed = yield* HttpClient.post(`${probe.origin}/.well-known/grizzle/cache-probe`, {
			headers: { authorization: `Bearer ${probe.deployToken}` }
		}).pipe(
			Effect.mapError(
				(error) =>
					new HyperdriveRefused({
						reason: "probe",
						detail: `the cache probe did not answer: ${error.message}`
					})
			)
		)
		const answer = yield* probed.text.pipe(Effect.orElseSucceed(() => ""))
		const read = readJson(answer)
		const fresh =
			probed.status === 200 &&
			read.tag === "Read" &&
			path(read.value, "_tag") === "CacheFresh" &&
			path(read.value, "login") === login
		if (!fresh) {
			return yield* new HyperdriveRefused({
				reason: "probe",
				detail: `the deployed Worker's cache probe answered ${probed.status}: ${answer}`
			})
		}
	})
