/**
 * resolve_reference, the helper whose body is Scalar.Helpers.Uri's resolveReferenceBody, as the gate's build of
 * grizzle-uri-probes prints it (compiler/test/tests.list: built), installed on stock PostgreSQL 19 as
 * `LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE`, resolves a reference against a base as RFC 3986 does: strict
 * resolution (§5.2.2), merge (§5.2.3), remove_dot_segments (§5.2.4), recomposition (§5.3), every `..` that climbs past
 * its path's root dropped.
 *
 * - Property: over generated bases and references (schemes, authorities, empty, absolute and relative paths, dot
 *   segments, `..` past the root, queries, fragments, every Unicode scalar but U+0000), the installed function's target
 *   is the oracle's. Oracle: a second implementation, the RFC's pseudocode by its own names (v1's packages/text
 *   uri.ts resolution, ported here), over its own scan of Appendix B's split and the RFC's loop of steps A to E.
 * - Every case also resolves RFC 3986 §5.4's normal and abnormal examples against its base `http://a/b/c/d;p?q`, each
 *   held to the RFC's own target.
 *
 * Features: a reference with a scheme (the base's own included, strict), with an authority, with an empty path and
 * a query or none, an absolute path, a relative path merged against a base with an authority and an empty path, `.`
 * and `..` leading, inner and last, `..` past the root, an empty segment, `;` parameters, `?` and `#` holding `/` and
 * dot segments, a multi-byte character in every component.
 */

import { isArray, isObject, type Json, readJson } from "@bjornpagen/grizzle-text/json"
import { assert } from "@bjornpagen/testing/assert"
import { array, constant, type Gen, string, unicodeScalar, weighted } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { type Need, property } from "@bjornpagen/testing/property"
import {
	Database,
	type PgMember,
	Template,
	type TemplateDatabase
} from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, Option, Stream, String as Str } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import * as Pg from "pg"

/** The printer the Idris gate builds, run from the checkout under test. */
const printer = new URL("../../../compiler/test/build/tools/grizzle-uri-probes", import.meta.url)
	.pathname

const textOf = (value: Json, key: string): string => {
	const found = isObject(value) ? value.members.get(key) : undefined
	assert.ok(typeof found === "string", `the uri printer wrote ${key} as no text`)
	return found
}

const textsOf = (value: Json, key: string): ReadonlyArray<string> => {
	const found = isObject(value) ? value.members.get(key) : undefined
	assert.ok(found !== undefined && isArray(found), `the uri printer wrote ${key} as no list`)
	return Arr.map(found.items, (item) => {
		assert.ok(typeof item === "string", `the uri printer wrote an item of ${key} as no text`)
		return item
	})
}

/** The probe as the printer of the checkout under test prints it: its setup, then the SELECT over $1 and $2. */
const printed: Effect.Effect<
	{ readonly setup: ReadonlyArray<string>; readonly sql: string },
	never,
	ChildProcessSpawner.ChildProcessSpawner
> = Effect.scoped(
	Effect.gen(function* () {
		const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
		const handle = yield* Effect.orDie(spawner.spawn(ChildProcess.make(printer, [], { env: {} })))
		const [stdout, status] = yield* Effect.orDie(
			Effect.all([handle.stdout.pipe(Stream.decodeText, Stream.mkString), handle.exitCode], {
				concurrency: "unbounded"
			})
		)
		assert.equal(Number(status), 0, `${printer} ended with status ${String(status)}`)
		const read = readJson(stdout)
		assert.ok(read.tag === "Read", `${printer} printed no JSON`)
		return { setup: textsOf(read.value, "setup"), sql: textOf(read.value, "sql") }
	})
)

/** A component a reference may leave out (§5.2.1): stated, its text, or unstated, told apart from one stated empty. */
type Part = { readonly kind: "stated"; readonly text: string } | { readonly kind: "unstated" }

const unstated: Part = { kind: "unstated" }

const stated = (text: string): Part => ({ kind: "stated", text })

/** A part as recomposition writes it (§5.3): its text between `before` and `after`, or nothing where it is unstated. */
const written = (part: Part, before: string, after: string): string =>
	part.kind === "stated" ? `${before}${part.text}${after}` : ""

/** A reference's five components (§3, as Appendix B splits them), its path always stated. */
interface Components {
	readonly scheme: Part
	readonly authority: Part
	readonly path: string
	readonly query: Part
	readonly fragment: Part
}

/** `text` from `start` on, or from `start` up to `end`. */
const from =
	(start: number) =>
	(text: string): string =>
		Str.slice(start)(text)
const between =
	(start: number, end: number) =>
	(text: string): string =>
		Str.slice(start, end)(text)

/** `text` split at its first `x`: what is before it and what is after it, where it holds one. */
const splitAt = (text: string, x: string): Option.Option<readonly [string, string]> =>
	Option.map(Str.indexOf(x)(text), (i) => [between(0, i)(text), from(i + 1)(text)] as const)

/** A text and the component its delimiter `x` states after it (Appendix B), unstated where it holds no `x`. */
const splitPart = (text: string, x: string): readonly [string, Part] =>
	Option.match(splitAt(text, x), {
		onNone: () => [text, unstated] as const,
		onSome: ([before, after]) => [before, stated(after)] as const
	})

/** The components of a reference, as `^(([^:/?#]+):)?(//([^/?#]*))?([^?#]*)(\?([^#]*))?(#(.*))?` splits it. */
const componentsOf = (reference: string): Components => {
	const [beforeFragment, fragment] = splitPart(reference, "#")
	const [hierarchical, query] = splitPart(beforeFragment, "?")
	const [scheme, afterScheme] = Option.match(splitAt(hierarchical, ":"), {
		onNone: () => [unstated, hierarchical] as const,
		onSome: ([head, rest]) =>
			head !== "" && !Str.includes("/")(head)
				? ([stated(head), rest] as const)
				: ([unstated, hierarchical] as const)
	})
	if (!Str.startsWith("//")(afterScheme)) {
		return { scheme, authority: unstated, path: afterScheme, query, fragment }
	}
	const rest = from(2)(afterScheme)
	return Option.match(Str.indexOf("/")(rest), {
		onNone: () => ({ scheme, authority: stated(rest), path: "", query, fragment }),
		onSome: (end) => ({
			scheme,
			authority: stated(between(0, end)(rest)),
			path: from(end)(rest),
			query,
			fragment
		})
	})
}

/** The output with its last segment and the `/` before it removed (§5.2.4 step C), or none where it holds no `/`. */
const up = (output: string): string =>
	Option.match(Str.lastIndexOf("/")(output), {
		onNone: () => "",
		onSome: (i) => between(0, i)(output)
	})

/** remove_dot_segments (§5.2.4): the RFC's loop over an input and an output buffer, steps A to E. */
const removeDotSegments = (path: string): string => {
	let input = path
	let output = ""
	while (input.length > 0) {
		if (Str.startsWith("../")(input)) {
			input = from(3)(input)
		} else if (Str.startsWith("./")(input)) {
			input = from(2)(input)
		} else if (Str.startsWith("/./")(input)) {
			input = from(2)(input)
		} else if (input === "/.") {
			input = "/"
		} else if (Str.startsWith("/../")(input)) {
			input = from(3)(input)
			output = up(output)
		} else if (input === "/..") {
			input = "/"
			output = up(output)
		} else if (input === ".." || input === ".") {
			input = ""
		} else {
			const lead = Str.startsWith("/")(input) ? 1 : 0
			const end = Option.match(Str.indexOf("/")(from(lead)(input)), {
				onNone: () => input.length,
				onSome: (i) => i + lead
			})
			output += between(0, end)(input)
			input = from(end)(input)
		}
	}
	return output
}

/** merge (§5.2.3): a relative path against the base's, after the base's last `/`, or after `/` for an empty one. */
const merge = (base: Components, path: string): string => {
	if (base.authority.kind === "stated" && base.path === "") {
		return `/${path}`
	}
	return Option.match(Str.lastIndexOf("/")(base.path), {
		onNone: () => path,
		onSome: (slash) => `${between(0, slash + 1)(base.path)}${path}`
	})
}

/** Component recomposition (§5.3). */
const recomposed = (t: Components): string =>
	`${written(t.scheme, "", ":")}${written(t.authority, "//", "")}${t.path}${written(t.query, "?", "")}${written(t.fragment, "#", "")}`

/** The target of `reference` resolved against `base` (§5.2.2, Transform References, strict), recomposed. */
const resolveReference = (base: string, reference: string): string => {
	const b = componentsOf(base)
	const r = componentsOf(reference)
	if (r.scheme.kind === "stated") {
		return recomposed({ ...r, path: removeDotSegments(r.path) })
	}
	if (r.authority.kind === "stated") {
		return recomposed({ ...r, scheme: b.scheme, path: removeDotSegments(r.path) })
	}
	if (r.path === "") {
		return recomposed({
			scheme: b.scheme,
			authority: b.authority,
			path: b.path,
			query: r.query.kind === "stated" ? r.query : b.query,
			fragment: r.fragment
		})
	}
	return recomposed({
		scheme: b.scheme,
		authority: b.authority,
		path: removeDotSegments(Str.startsWith("/")(r.path) ? r.path : merge(b, r.path)),
		query: r.query,
		fragment: r.fragment
	})
}

/** RFC 3986 §5.4.1 and §5.4.2: each reference and its target against the base `http://a/b/c/d;p?q`. */
const rfcBase = "http://a/b/c/d;p?q"

const rfcExamples: ReadonlyArray<readonly [string, string]> = [
	["g:h", "g:h"],
	["g", "http://a/b/c/g"],
	["./g", "http://a/b/c/g"],
	["g/", "http://a/b/c/g/"],
	["/g", "http://a/g"],
	["//g", "http://g"],
	["?y", "http://a/b/c/d;p?y"],
	["g?y", "http://a/b/c/g?y"],
	["#s", "http://a/b/c/d;p?q#s"],
	["g#s", "http://a/b/c/g#s"],
	["g?y#s", "http://a/b/c/g?y#s"],
	[";x", "http://a/b/c/;x"],
	["g;x", "http://a/b/c/g;x"],
	["g;x?y#s", "http://a/b/c/g;x?y#s"],
	["", "http://a/b/c/d;p?q"],
	[".", "http://a/b/c/"],
	["./", "http://a/b/c/"],
	["..", "http://a/b/"],
	["../", "http://a/b/"],
	["../g", "http://a/b/g"],
	["../..", "http://a/"],
	["../../", "http://a/"],
	["../../g", "http://a/g"],
	["../../../g", "http://a/g"],
	["../../../../g", "http://a/g"],
	["/./g", "http://a/g"],
	["/../g", "http://a/g"],
	["g.", "http://a/b/c/g."],
	[".g", "http://a/b/c/.g"],
	["g..", "http://a/b/c/g.."],
	["..g", "http://a/b/c/..g"],
	["./../g", "http://a/b/g"],
	["./g/.", "http://a/b/c/g/"],
	["g/./h", "http://a/b/c/g/h"],
	["g/../h", "http://a/b/c/h"],
	["g;x=1/./y", "http://a/b/c/g;x=1/y"],
	["g;x=1/../y", "http://a/b/c/y"],
	["g?y/./x", "http://a/b/c/g?y/./x"],
	["g?y/../x", "http://a/b/c/g?y/../x"],
	["g#s/./x", "http://a/b/c/g#s/./x"],
	["g#s/../x", "http://a/b/c/g#s/../x"],
	["http:g", "http:g"]
]

/** Any Unicode scalar but U+0000, which no PostgreSQL text holds. */
const scalar: Gen<string> = (s) => Str.replaceAll("\u0000", "a")(s.draw(unicodeScalar))

/** A reference's pieces: the delimiters and dot segments resolution reads, plain letters, and any character. */
const piece: Gen<string> = weighted([
	[3, scalar],
	[3, constant("a")],
	[1, constant("é")],
	[3, constant("/")],
	[2, constant(".")],
	[2, constant("..")],
	[2, constant("../")],
	[1, constant("./")],
	[1, constant("/..")],
	[1, constant("//")],
	[1, constant(":")],
	[1, constant("http:")],
	[1, constant("?")],
	[1, constant("#")],
	[1, constant(";")]
])

const reference: Gen<string> = (s) => Arr.join(s.draw(array(piece, { min: 0, max: 14 })), "")

/** A batch of base and reference pairs, each case one database. */
const pairs: Gen<ReadonlyArray<readonly [string, string]>> = array(
	(s) => [s.draw(reference), s.draw(reference)] as const,
	{ min: 1, max: 64 }
)

/** A text of any characters alone, no delimiter favoured: every case resolves one pair of them besides its batch. */
const scalars: Gen<string> = string(scalar, { min: 0, max: 6 })

const templateBudgetMillis = 30_000

/**
 * The CPU a worker may spend running the URI probe printer once per worker.
 *
 * @limitKind measured
 * @owner the URI resolution probe test (test/pg/frame/resolve-reference.test.ts)
 * @unit milliseconds of CPU
 * @scope one `grizzle-uri-probes` invocation per worker
 * @evidence cold Chez Scheme probe binary run takes ~230 ms CPU on metis-box; 10_000 ms leaves >40x headroom
 * @observed 2026-12-26
 * @environment metis-box, arm64 Linux, stock Idris 2 on Chez Scheme
 * @decision 10_000 ms bounds a hung printer while never tripping under load
 * @revalidate if the probe binary startup cost changes materially
 */
const probeNeedBudgetMillis = 10_000

/** Worker-scoped cached output of `grizzle-uri-probes` so the binary runs once per worker, not once per case. */
const uriProbes: Need<{
	readonly setup: ReadonlyArray<string>
	readonly sql: string
}> = {
	key: "grizzle.test.frame.uri-probes",
	budget: probeNeedBudgetMillis,
	runNeeds: [],
	open: Effect.map(printed, (probe) => Effect.succeed(probe))
}

const superuser = (member: PgMember, database: string): Pg.ClientConfig => ({
	host: member.socket,
	port: member.port,
	user: bootstrapSuperuser(),
	database
})

/** A database with the URI probe's setup DDL already installed once per cluster member. */
const installed = Template.database({
	declaredIn: import.meta,
	name: "resolve-reference",
	content: "uri probes setup installed",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: (target: TemplateDatabase) =>
		Effect.gen(function* () {
			const { setup } = yield* printed
			yield* Effect.acquireUseRelease(
				Effect.promise(() => {
					const c = new Pg.Client(superuser(target.member, target.name))
					return c.connect().then(() => c)
				}),
				(client) =>
					Effect.forEach(setup, (sql) => Effect.promise(() => client.query(sql)), {
						discard: true
					}),
				(client) => Effect.promise(() => client.end())
			)
		})
})

export const resolveReferenceIsRfc3986sResolution = property.explore(
	(s) => [...s.draw(pairs), [s.draw(scalars), s.draw(scalars)] as const],
	{
		needs: { db: Database.fresh(installed), probe: uriProbes },
		situations: [],
		check:
			({ db, probe: probeNeed }) =>
			(generated: ReadonlyArray<readonly [string, string]>) =>
				Effect.scoped(
					Effect.gen(function* () {
						const clone = yield* db
						const probe = yield* probeNeed
						const client = yield* Effect.acquireRelease(
							Effect.promise(() => {
								const c = new Pg.Client(superuser(clone.member, clone.name))
								return c.connect().then(() => c)
							}),
							(c) => Effect.promise(() => c.end())
						)
						const resolved = (base: string, ref: string) =>
							Effect.promise(() =>
								client.query<[string]>({ text: probe.sql, values: [base, ref], rowMode: "array" })
							).pipe(Effect.map((result) => result.rows[0]?.[0]))
						for (const [ref, target] of rfcExamples) {
							assert.equal(resolveReference(rfcBase, ref), target, `the oracle over ${ref}`)
							const got = yield* resolved(rfcBase, ref)
							assert.equal(got, target, `RFC 3986 §5.4: ${ref}`)
						}
						for (const [base, ref] of generated) {
							const got = yield* resolved(base, ref)
							assert.equal(got, resolveReference(base, ref), `'${ref}' against '${base}'`)
						}
					})
				),
		oracle: {
			kind: "second-implementation",
			name: "RFC 3986 §5.2's pseudocode over Appendix B's split, ported from v1's packages/text uri.ts"
		},
		kept: [],
		kills: [
			{
				file: "compiler/src/Grizzle/Scalar/Helpers/Uri.idr",
				original: "(82, andE (notE refNamed) (unstatedE (partOf 70 Ref)))",
				replacement: "(82, unstatedE (partOf 70 Ref))",
				why: "A reference with an authority and an empty path keeps the base's path, where the RFC's target has none."
			}
		]
	}
)
