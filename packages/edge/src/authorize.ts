import * as R from "@bjornpagen/grizzle-run"
import type { Json, JsonObject } from "@bjornpagen/grizzle-text/json"
import { Effect, Result } from "effect"
import type { CallError } from "#edge/errors.ts"
import type { EndpointCall } from "#edge/generated.ts"

/** What a generated endpoint of login `L` needs: that login's QueryDb and the call's Deadline. */
export type Query<L extends string> = R.QueryDb<L> | R.Deadline

/**
 * An endpoint's authorization: a verified session's payload to its call as the endpoint's role of login `L`, or the
 * role's AccessRefused naming the claim it refused.
 */
export type Authorize<L extends string> = (
	payload: JsonObject
) => Result.Result<EndpointCall<Query<L>>, R.AccessRefused>

/**
 * The one typed path every generated endpoint's `authorize` takes, so a generated module prints data and these calls,
 * no Effect of its own: the payload admitted as the role (R.admit fixing who calls), then the body's JSON decoded by
 * the endpoint's `input` codec, then `run` on the runtime, its output encoded by `output`.
 */
const authorizeWith =
	<L extends string, Name extends string, C, I, O>(
		role: R.Role<L, Name, C>,
		input: (json: Json) => R.Encoded<I>,
		output: (output: O) => Json,
		run: (input: I, who: R.Principal<L, Name>) => Effect.Effect<O, CallError, Query<L>>
	): Authorize<L> =>
	(payload) =>
		Result.map(R.admit(role, payload), (who) => ({
			input: (json) => {
				const decoded = input(json)
				return decoded.tag === "InputRefused"
					? decoded
					: { tag: "Encoded", value: { run: Effect.map(run(decoded.value, who), output) } }
			}
		}))

/**
 * The `authorize` of a generated endpoint, by its program's case (Grizzle.Emit.Http prints these calls): a read
 * (R.read), a page (R.page, its input a PageRequest) or a write (R.write), each with the role of its login it runs as,
 * one the program serves (the runtime's types refuse any other), and its JSON codecs.
 */
export const authorize = Object.freeze({
	read: <I, O, Rs extends string, Ls extends string, L extends Ls, Name extends Rs, C>(
		program: R.Read<I, O, Rs, Ls>,
		role: R.Role<L, Name, C>,
		input: (json: Json) => R.Encoded<I>,
		output: (output: O) => Json
	): Authorize<L> =>
		authorizeWith(role, input, output, (decoded, who) => R.read(program, decoded, who)),
	page: <I, Row, F extends R.PageFormTag, Rs extends string, Ls extends string, L extends Ls, Name extends Rs, C>(
		program: R.Page<I, Row, F, Rs, Ls>,
		role: R.Role<L, Name, C>,
		input: (json: Json) => R.Encoded<R.PageRequest<I, F>>,
		output: (output: R.PageOf<Row>) => Json
	): Authorize<L> =>
		authorizeWith(role, input, output, (decoded, who) => R.page(program, decoded, who)),
	write: <I, O, K extends string, Rs extends string, Ls extends string, L extends Ls, Name extends Rs, C>(
		program: R.Write<I, O, K, Rs, Ls>,
		role: R.Role<L, Name, C>,
		input: (json: Json) => R.Encoded<I>,
		output: (output: O) => Json
	): Authorize<L> =>
		authorizeWith(role, input, output, (decoded, who) => R.write(program, decoded, who))
})
