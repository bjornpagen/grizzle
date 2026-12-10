/**
 * nodeListener hands its handler a request whose URL is the Node request's target read in origin-form alone
 * (packages/grizzle/src/http/node.ts originForm): its path and query written after the listener's origin as they stand,
 * never resolved against it, so a target beginning `//` is a path whose first segment is empty, naming no authority,
 * and a route's path after it is no route's; and a target in any other form is never handed to the handler, its
 * connection ended.
 *
 * - **Property:** over drawn targets, each a POST through nodeListener to a handler that answers with the path and query
 *   of the URL it was handed: a path of one to four segments of declared-name characters, beginning with one slash or
 *   with two, the second an authority's spelling, with a query or none; or the same path in absolute-form, after a
 *   scheme and a host. An origin-form target reaches the handler as its own path and query, and an absolute-form one
 *   ends its connection.
 * - **Oracle:** specification: RFC 9112 section 3.2.1, the origin-form, a path and a query, read as written.
 * - **Features:** a path of one slash, a path of two, a query, and an absolute-form target.
 */

import { utf8Text } from "@bjornpagen/grizzle-text/decode"
import { assert } from "@bjornpagen/testing/assert"
import { word } from "@bjornpagen/testing/dictionary"
import type { Reached } from "@bjornpagen/testing/features"
import { array, type Gen, int, string } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { type NodeRequest, type NodeResponse, nodeListener } from "#http/node.ts"
import { segmentCharacters, targetForms } from "#test/unit/http/node-target.dictionary.ts"

type TargetFeature = "a path of one slash" | "a path of two" | "a query" | "an absolute-form target"

/** A drawn target: its form, its segments, and its query, empty for none. */
interface Target {
	readonly form: (typeof targetForms)[number]
	readonly segments: ReadonlyArray<string>
	readonly query: string
}

const segmentGen: Gen<string> = string(word(segmentCharacters), { min: 1, max: 6 })

const targetGen: Gen<Target> = (source) => ({
	form: source.draw(word(targetForms)),
	segments: source.draw(array(segmentGen, { min: 1, max: 4 })),
	query: source.draw(int(0, 1)) === 0 ? "" : `?${source.draw(segmentGen)}`
})

/** The text of a target, as a client writes it on its request line. */
const targetText = (target: Target): string => {
	const path = `/${Arr.join(target.segments, "/")}${target.query}`
	switch (target.form) {
		case "path":
			return path
		case "authority":
			return `/${path}`
		case "absolute":
			return `http://elsewhere.invalid${path}`
	}
}

/** A request a Node server reads, which holds its method and its target beside what nodeListener reads of every one. */
type ServerRequest = NodeRequest & { readonly method: string; readonly url: string }

/** A Node request of `target`, a POST with an empty body. */
const requestOf = (target: string): ServerRequest => ({
	method: "POST",
	url: target,
	rawHeaders: ["host", "localhost"],
	[Symbol.asyncIterator]: () => ({
		next: (): Promise<IteratorResult<Uint8Array, undefined>> =>
			Promise.resolve({ done: true, value: undefined })
	})
})

/** What a request's answer was: the text the handler answered, or its connection destroyed. */
const answered = (request: NodeRequest) =>
	Effect.callback<
		{ readonly kind: "ended"; readonly text: string } | { readonly kind: "destroyed" }
	>((resume) => {
		const bytes: Array<number> = []
		const response: NodeResponse = {
			writeHead: () => undefined,
			write: (chunk) => {
				for (const byte of chunk) {
					bytes.push(byte)
				}
				return true
			},
			end: () =>
				resume(
					Effect.succeed({ kind: "ended", text: utf8Text(Uint8Array.from(bytes)) ?? "no UTF-8" })
				),
			destroy: () => resume(Effect.succeed({ kind: "destroyed" })),
			once: () => undefined
		}
		nodeListener((r) => {
			const url = new URL(r.url)
			return Promise.resolve(new Response(`${url.pathname}${url.search}`))
		})(request, response)
	})

/** A Node request's target reaches its handler in origin-form alone, as written, never resolved as an authority. */
export const aNodeRequestsTargetReachesItsHandlerInOriginFormAloneAsWrittenNeverResolvedAsAnAuthority =
	property.explore(targetGen, {
		needs: {},
		situations: [
			"a path of one slash",
			"a path of two",
			"a query",
			"an absolute-form target"
		] satisfies ReadonlyArray<Reached<TargetFeature>>,
		check: (_, c: Case<TargetFeature>) => (target) =>
			Effect.gen(function* () {
				const text = targetText(target)
				if (target.query !== "") {
					c.note("a query")
				}
				const answer = yield* answered(requestOf(text))
				switch (target.form) {
					case "path":
					case "authority":
						c.note(target.form === "path" ? "a path of one slash" : "a path of two")
						assert.deepEqual(
							answer,
							{ kind: "ended", text },
							"an origin-form target reaches its handler as its own path and query"
						)
						return
					case "absolute":
						c.note("an absolute-form target")
						assert.deepEqual(
							answer,
							{ kind: "destroyed" },
							"a target in absolute-form ends its connection"
						)
				}
			}),
		oracle: {
			kind: "specification",
			name: "RFC 9112 section 3.2.1: the origin-form, a path and a query, read as written"
		},
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/http/node.ts",
				original: `Option.liftThrowable(() => new URL(\`\${origin}\${target}\`))()`,
				replacement: "Option.liftThrowable(() => new URL(target, origin))()",
				why: "A target is resolved against the origin: one beginning `//` as an authority, its host dropped and the path after it routed, so `//elsewhere/<login>/<role>/<program>` is served as that program's call; one in absolute-form as the URL it names."
			}
		]
	})
