import * as R from "@bjornpagen/grizzle-run"
import { jsonObject } from "@bjornpagen/grizzle-text/json"
import { Effect } from "effect"
import { RequestRefused } from "#edge/errors.ts"
import { type Answer, plain, refusalAnswer } from "#edge/mcp.ts"

/**
 * The Worker's one deploy route: `POST /.well-known/grizzle/cache-probe`, which runs the runtime's Hyperdrive cache
 * probe (R.probeCache: read, bump, read in one pipeline, refused as Unavailable `cache` when the reads agree) and is
 * answered 204 when the binding is fresh. Only a request bearing the Worker's deploy token reaches it; deploy.ts
 * checkHyperdrive calls it right after the Cloudflare API check, so a caching configuration fails the deploy, not a
 * student's first request.
 */
export const probePath = "/.well-known/grizzle/cache-probe"

const utf8 = new TextEncoder()

/** Whether two texts are equal, in time that depends on their lengths alone. */
const sameText = (a: string, b: string): boolean => {
	const x = utf8.encode(a)
	const y = utf8.encode(b)
	let differs = x.length === y.length ? 0 : 1
	for (let i = 0; i < Math.max(x.length, y.length); i += 1) {
		differs |= (x[i] ?? 0) ^ (y[i] ?? 0)
	}
	return differs === 0
}

/**
 * Whether a request bears the Worker's deploy token. A token that is no non-empty text (an unset secret reads as
 * undefined at run time, whatever its type says) admits no one.
 */
export const deployAdmitted = (request: Request, token: unknown): boolean =>
	typeof token === "string" &&
	token !== "" &&
	sameText(request.headers.get("authorization") ?? "", `Bearer ${token}`)

/** The refusal of a probe request without the deploy token, whatever its method: one uniform 401. */
export const probeRefused: Answer = refusalAnswer(plain)(
	new RequestRefused({ kind: "unauthenticated", detail: "no deploy token" })
)

/**
 * The probe route's answer, for a request that bears the deploy token: 405 for another method; else the probe, 200
 * with `{ _tag: "CacheFresh", login }` when the binding is fresh (a marker checkHyperdrive reads, so no redirect or
 * other route's empty answer passes for it), or the probe's Unavailable.
 */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
export const answerProbe = (
	request: Request,
	login: string
): Effect.Effect<Answer, never, R.QueryDb | R.Deadline> => {
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export const answerProbe = <L extends string>(
	request: Request,
	login: L
): Effect.Effect<Answer, never, R.QueryDb<L> | R.Deadline> => {
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	if (request.method !== "POST") {
		return new RequestRefused({ kind: "method", detail: `${probePath} answers POST alone` }).pipe(
			refusalAnswer(plain),
			Effect.succeed
		)
	}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	return R.probeCache.pipe(
=======
	return R.probeCache(login).pipe(
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	return R.probeCache(login).pipe(
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	return R.probeCache(login).pipe(
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	return R.probeCache(login).pipe(
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		Effect.map((): Answer => ({
			status: 200,
			headers: [],
			body: {
				kind: "json",
				json: jsonObject([
					["_tag", "CacheFresh"],
					["login", login]
				])
			}
		})),
		Effect.catch((unavailable) => unavailable.pipe(refusalAnswer(plain), Effect.succeed))
	)
}
