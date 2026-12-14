/**
 * The work old-colour-serves.test.ts runs in a counting child (kernel/count-child.ts) of one grizzle tree: the tree the
 * test runs in (the new colour), or the archive of an earlier pin (the old colour) that the test lays this module into
 * at its own path, so each `#` import below is that tree's own. It names nothing but what both trees hold: the public
 * schema builders, the command line run in process, the Db, and the test support it reads the cluster through.
 *
 * The store is Timeback's shape (qti-pie's LiveEntry): an entry by its identifier, its kind and its version's instant,
 * with a folded title and a folded identifier, read by a count and a page of the entries of a kind whose title or
 * identifier holds a match of the call's pattern (Text.patternParam, read blind to case), and by its key.
 */

import {
	Array as Arr,
	Effect,
	type FileSystem,
	Layer,
	type Path,
	Redacted,
	type Scope
} from "effect"
import { defineConfig } from "#adapter/config/define.ts"
import type { CallDeadline } from "#adapter/deadline.ts"
import { Db } from "#adapter/public/db.ts"
import { roleNameOf } from "#adapter/served/served.ts"
import type { GrizzleConfig } from "#adapter/types/config.ts"
import { Logic, Text } from "#compiler/public/compute.ts"
import { closedId, int8 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { closed, login, relation, role, schema, wholeEntriesOf } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { answered, paged, workload } from "#compiler/public/workload.ts"
import { bounded } from "#test/support/deadline.ts"
import type { ChildWork } from "#test/support/kernel/child-counts.ts"
import { parsedKey } from "#test/support/kernel/naming.ts"
import { servedSourcedLayer } from "#test/support/live-layer.ts"
import { clusterConnection, loginPassword } from "#test/support/pg.ts"
import { cliOver, connectionOf, ownerOn, servedAt } from "#test/support/pg/cli/support.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"
import { withLayer } from "#test/support/with-layer.ts"
import { servedConfigOf } from "#test/support/worlds.ts"

/** An entry's kinds, a closed roster, as Timeback holds its document roots. */
export const kinds = ["item", "test", "stimulus"] as const
type Kind = (typeof kinds)[number]

/** The store under `name`, its reader and its login: one call builds one schema value, as a configuration reads it. */
export const store = (name: string) => {
	const Kind = closed.unordered("Kind", kinds)
	/** A folded text: a title's or an identifier's, lowercase, as Timeback's fold stores them. */
	const Folded = str.bytes(256)
	const LiveEntry = relation(
		"LiveEntry",
		{ ident: int8, kind: closedId(Kind), at: int8, titleFolded: Folded, identFolded: Folded },
		["ident", "kind", "at"]
	)
	const s = schema(name, [Kind, LiveEntry], [])
	/** The call's pattern, read blind to case, as Timeback's `query=` reads it. */
	const q = Text.patternParam("q", "isu")
	/** The entries of a kind whose folded title or identifier holds a match of the call's pattern, unordered. */
	const matches = query(s).rule((r) => {
		const { ident, at, titleFolded, identFolded } = v(LiveEntry, "live")
		return r
			.match(LiveEntry, {
				ident,
				kind: param("kind", closedId(Kind)),
				at,
				titleFolded,
				identFolded
			})
			.where(Logic.or([Text.matches(titleFolded, q), Text.matches(identFolded, q)]))
			.find({ ident, at })
	})
	/** The matches in their identifiers' order, a page of them at a time, as Timeback's list pages them. */
	const matchPage = query(s)
		.rule((r) => {
			const bound = matches.bind({ kind: param("kind", closedId(Kind)), q })
			const { ident, at } = v(bound, "matched")
			return r.match(bound, { ident, at }).find({ ident, at })
		})
		.orderBy(["ident", "asc"])
	/** The matches counted, as Timeback's patternCountOf counts them. */
	const matchCount = query(s).rule((r) => {
		const bound = matches.bind({ kind: param("kind", closedId(Kind)), q })
		const { ident, at } = v(bound, "matched")
		return r.match(bound, { ident, at }).find({ found: r.count() })
	})
	/** An entry by its key. */
	const entry = query(s).rule((r) => {
		const { titleFolded, identFolded } = v(LiveEntry, "live")
		return r
			.match(LiveEntry, {
				ident: param("ident", int8),
				kind: param("kind", closedId(Kind)),
				at: param("at", int8),
				titleFolded,
				identFolded
			})
			.find({ titleFolded, identFolded })
	})
	const reader = role(s, "reader", wholeEntriesOf(s), { writes: {}, contexts: [], scope: {} })
	const server = login(s, "server", [reader], {
		connections: 100,
		sla: { millis: 600_000 },
		workload: [
			workload(reader, {
				count: answered(matchCount),
				page: answered(paged(matchPage)),
				entry: answered(entry)
			})
		]
	})
	return { schema: s, server, LiveEntry, Kind }
}

/** The configuration of the store under `name` over the lent substrate: its one installation, its migrations directory. */
const configOf = (name: string) =>
	Effect.map(Substrate, (substrate): GrizzleConfig => {
		const built = store(name)
		return {
			installations: {
				[parsedKey(name)]: () => Promise.resolve({ schema: built.schema, logins: [built.server] })
			},
			migrations: "migrations",
			rolePrefixBytes: 0,
			planAdvice: "pinned",
			connection: Effect.succeed(
				connectionOf(substrate.cluster, ownerOn(substrate.cluster, substrate.database))
			)
		}
	})

/** The work's substrate: the place the case lent this child (substrate.ts Substrate.lentLayer). */
const lent = <A, E>(
	effect: Effect.Effect<A, E, Substrate | FileSystem.FileSystem | Path.Path | Scope.Scope>
) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate.lentLayer.pipe(Layer.fresh, Layer.build)
		return yield* Effect.provideContext(effect, substrate)
	}).pipe(Effect.scoped, Effect.orDie)

/** A command line of this tree run in process in `dir` over the store under `schema`. */
export type CliArgument = {
	readonly dir: string
	readonly schema: string
	readonly argv: ReadonlyArray<string>
}

/** What a command line did: its exit code and its output, as the bin writes it. */
export type CliAnswer = {
	readonly code: number
	readonly stdout: string
	readonly stderr: string
}

export const storeCli: ChildWork<CliArgument> = (a) =>
	lent(
		Effect.gen(function* () {
			const config = yield* configOf(a.schema)
			const ran = yield* cliOver(a.dir, defineConfig(config), a.argv)
			const answer: CliAnswer = { code: ran.code, stdout: ran.stdout, stderr: ran.stderr }
			return answer
		})
	)

/** The calls a serving reads, each by its kind and pattern. */
export type ServeArgument = {
	readonly dir: string
	readonly schema: string
	readonly kind: Kind
	readonly pattern: string
	readonly ident: number
	readonly size: number
}

/** One call's answer: its rows, each as its text (answerOf), or the tag and message of the CallError that ended it. */
export type CallAnswer =
	| { readonly kind: "rows"; readonly rows: ReadonlyArray<string> }
	| { readonly kind: "failed"; readonly tag: string; readonly message: string }

/** What the store's three calls answered through this tree's Db, opened by the login's served file in `dir`. */
export type ServeAnswer = {
	readonly count: CallAnswer
	readonly page: CallAnswer
	readonly entry: CallAnswer
}

/**
 * A call's answer bound by the test's Sla: its rows, each as `text` writes it, the same text in either tree whatever
 * the tree's own formatting, or its failure.
 */
const answerOf = <Row, E extends { readonly _tag: string; readonly message: string }, R>(
	call: Effect.Effect<Iterable<Row>, E, R>,
	text: (row: Row) => string
): Effect.Effect<CallAnswer, never, Exclude<R, CallDeadline>> =>
	bounded(call).pipe(
		Effect.match({
			onSuccess: (rows): CallAnswer => ({ kind: "rows", rows: Arr.map([...rows], text) }),
			onFailure: (e): CallAnswer => ({ kind: "failed", tag: e._tag, message: e.message })
		})
	)

export const storeServe: ChildWork<ServeArgument> = (a) =>
	lent(
		Effect.gen(function* () {
			const substrate = yield* Substrate
			const built = store(a.schema)
			const file = yield* servedAt(`${a.dir}/migrations/${a.schema}`, built.server)
			const signedIn = (role: string) => Redacted.make(loginPassword(substrate.cluster, role))
			const connection = clusterConnection(
				substrate.cluster,
				substrate.database,
				signedIn(roleNameOf(file, parsedKey(a.schema), { kind: "stems" }))
			)
			const params = { kind: a.kind, q: a.pattern }
			const calls = Effect.gen(function* () {
				const db = yield* Db.open(file.roles.reader, {})
				const count = yield* answerOf(db.workload.count.once({ params, facts: {} }), (r) =>
					String(r.found)
				)
				const page = yield* answerOf(
					db.workload.page.once({
						params,
						facts: {},
						window: { anchor: { kind: "start" }, size: a.size }
					}),
					(r) => `${String(r.ident)}@${String(r.at)}`
				)
				const entry = yield* answerOf(
					db.workload.entry.once({
						params: { ident: BigInt(a.ident), kind: a.kind, at: 1n },
						facts: {}
					}),
					(r) => `${r.titleFolded}|${r.identFolded}`
				)
				const answer: ServeAnswer = { count, page, entry }
				return answer
			})
			return yield* withLayer(
				Effect.scoped(calls),
				servedSourcedLayer(
					(role) => Effect.succeed(signedIn(role)),
					servedConfigOf(connection, file)
				)
			)
		})
	)

/** This module's file, the one the test lays into an old colour's workspace. */
export const childFile = "old-colour-serves.child.ts"
