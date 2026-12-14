import { Array as Arr, Effect, Option, Order, String as Str } from "effect"
import { choices } from "#oracle/choice.ts"
import { canonical, type Json } from "#oracle/json.ts"
import type { Hosted } from "#oracle/serve.ts"
import { type Answer, type Call, send } from "#oracle/workload/call.ts"
import { draw } from "#oracle/workload/draw.ts"
import type { Route } from "#oracle/workload/routes.ts"

/**
 * How many calls a workload draws for each route: enough that each route is called with several drawn inputs and
 * claims, interleaved with the others' writes.
 *
 * @limitKind provisional
 * @owner oracle
 * @unit calls per route
 * @scope one configuration's tier-2 workload
 */
const callsPerRoute = 8

/**
 * A workload: every route called `callsPerRoute` times, each call's claims drawn from the entry's claims and its body
 * drawn for its route's schema, all in an order the choice stream shuffles, the same calls for both sides.
 */
export const workload = (
	routes: ReadonlyArray<Route>,
	claims: readonly [Json, ...ReadonlyArray<Json>],
	seed: number
): ReadonlyArray<Call> => {
	const stream = choices(seed)
	const calls = Arr.flatMap(routes, (route) =>
		Arr.makeBy(callsPerRoute, (): Call => ({
			route,
			claims: stream.pick(claims),
			body: draw(route.document, route.body, stream, 0, stream.chance(3, 4) ? "valid" : "probe")
		}))
	)
	const shuffled = [...calls]
	for (let i = shuffled.length - 1; i > 0; i--) {
		const j = stream.below(i + 1)
		const a = shuffled[i]
		const b = shuffled[j]
		if (a !== undefined && b !== undefined) {
			shuffled[i] = b
			shuffled[j] = a
		}
	}
	return shuffled
}

/** What differs between the sides' answers to one call, a line each; none where they agree. */
export const answerDiffs = (
	index: number,
	what: string,
	r: Answer,
	c: Answer
): ReadonlyArray<string> => {
	const at = `call ${String(index)} ${what}`
	const lines: Array<string> = []
	if (r.status !== c.status) {
		lines.push(`${at}: status ${String(r.status)} against ${String(c.status)}`)
	}
	if (r.contentType !== c.contentType) {
		lines.push(`${at}: content type ${r.contentType} against ${c.contentType}`)
	}
	const longest = Math.max(r.events.length, c.events.length)
	for (let i = 0; i < longest; i++) {
		const a = Option.fromNullishOr(r.events[i])
		const b = Option.fromNullishOr(c.events[i])
		if (Option.getOrElse(a, () => "\u0000none") !== Option.getOrElse(b, () => "\u0000none")) {
			lines.push(
				`${at}: event ${String(i)} ${Option.getOrElse(a, () => "(none)")} against ${Option.getOrElse(b, () => "(none)")}`
			)
		}
	}
	if (r.timestamps.length !== c.timestamps.length) {
		lines.push(
			`${at}: ${String(r.timestamps.length)} timestamps against ${String(c.timestamps.length)}`
		)
	}
	return lines
}

/** A workload's verdict: how many calls both sides answered, and every difference between their answers. */
interface WorkloadVerdict {
	readonly calls: number
	readonly differences: ReadonlyArray<string>
	/** How the reference answered, by status and first event, a line each with its count: what the workload reached. */
	readonly reached: ReadonlyArray<string>
	/** Every call and the reference's answer to it, a line each, for reading a run back. */
	readonly log: ReadonlyArray<string>
}

/**
 * Runs a workload on both sides, call by call in the same order (the reference's call, then the candidate's), and
 * compares each pair of answers: status, content type, and every event, refusals' tags, constraints, counterexamples and
 * retry flags among them.
 */
export const runWorkload = Effect.fn("runWorkload")(function* (
	calls: ReadonlyArray<Call>,
	reference: Hosted,
	candidate: Hosted
) {
	const differences: Array<string> = []
	const reached = new Map<string, number>()
	const log: Array<string> = []
	for (const [index, call] of calls.entries()) {
		const r = yield* send(reference, call)
		const c = yield* send(candidate, call)
		for (const line of answerDiffs(index, call.route.operation, r, c)) {
			differences.push(line)
		}
		const first = Option.getOrElse(Arr.head(r.events), () => "(no event)")
		const kind = `${String(r.status)} ${Option.getOrElse(Arr.head(Str.split(first, " ")), () => first)}`
		reached.set(kind, (reached.get(kind) ?? 0) + 1)
		log.push(
			`${String(index)} ${call.route.path} claims ${canonical(call.claims)} body ${canonical(call.body)} -> ${String(r.status)} ${Arr.join(r.events, " | ")}`
		)
	}
	const verdict: WorkloadVerdict = {
		calls: calls.length,
		differences,
		log,
		reached: Arr.map(
			Arr.sort(
				[...reached.entries()],
				Order.mapInput(Order.String, ([kind]: readonly [string, number]) => kind)
			),
			([kind, count]) =>
				`workload: ${String(count)} of ${String(calls.length)} calls answered ${kind}`
		)
	}
	return verdict
})
