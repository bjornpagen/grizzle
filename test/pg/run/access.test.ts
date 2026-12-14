/**
 * Who may call, against PostgreSQL 19: the runtime over the fixture installation (packages/run/test/fixtures
 * web.install.sql) with two roles beside its author, each standing for a grant the binding states but the database
 * does not hold. `r_qti_flow` is not granted to the login (another login's role, CUTOVER-3 case a'), so the prologue's
 * SET ROLE is refused; `r_qti_reader` is granted to the login but holds no grant on the programs' objects (a grant
 * revoked, or a foreign role's statement), so the statement is refused. Each refusal answers AccessRefused with its
 * Privilege arm and where it arose, never Unavailable (whose `retry: "safe"` would retry it), and before any law: the
 * same input that an author's call has refused for a missing item (Alignment.item) or for a domain's CHECK is, for a
 * principal the database refuses, AccessRefused.
 *
 * Every call here is a program value no generated module states, typed to admit the extra roles: the runtime's types
 * refuse a principal its program does not serve (scripts/boundary/access.ts), so a 42501 is reachable only through such
 * a disagreement between a binding and its database.
 *
 * Oracle: a model of which role the database grants what, and the contract's classification of each call
 * (errors.ts AccessCause).
 *
 * Features: each role, each call kind, each input's validity.
 */

import {
	Deadline,
	NodeDb,
	type Principal,
	principal,
	type QueryDb,
	read,
	type Read,
	type Write,
	type WriteError,
	write
} from "@bjornpagen/grizzle-run"
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { type Case, property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template, type TemplateDatabase } from "@bjornpagen/testing/resources"
import { Duration, Effect, FileSystem, Layer } from "effect"
import * as Pg from "pg"
import { align, author, titles, web } from "#run-fixtures/web.schema.g.js"

/**
 * The CPU a worker may spend opening the installation's template: one install of a few dozen statements and the two
 * roles beside it.
 *
 * @limitKind provisional
 * @owner the runtime's PostgreSQL tests (test/pg/run)
 * @unit milliseconds of CPU
 * @scope one template build of web.install.sql and this test's roles on one member
 * @guards a build that hangs or grows holds a worker without bound
 */
const templateBudgetMillis = 30_000

const installFile = new URL("../../../packages/run/test/fixtures/web.install.sql", import.meta.url)
	.pathname

/** The two roles a binding may state and the database not grant: the login does not hold one, the other holds nothing. */
const rolesSql = `
DO $roles$
BEGIN
	IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'r_qti_flow') THEN
		CREATE ROLE r_qti_flow NOLOGIN;
	END IF;
	IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'r_qti_reader') THEN
		CREATE ROLE r_qti_reader NOLOGIN;
	END IF;
END $roles$;
GRANT r_qti_reader TO l_qti_web WITH INHERIT FALSE, SET TRUE;
GRANT USAGE ON SCHEMA qti, "__grizzle_qti" TO r_qti_reader;
INSERT INTO qti."Item" VALUES ('i_a', 'A', 'S.1');
`

const installed = Template.database({
	declaredIn: import.meta,
	name: "web-access",
	content: "packages/run/test/fixtures/web.install.sql",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: (target: TemplateDatabase) =>
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const sql = yield* Effect.orDie(fs.readFileString(installFile))
			yield* Effect.acquireUseRelease(
				Effect.promise(() => superuserClient(target.member, target.name)),
				(client) => Effect.promise(() => client.query(sql).then(() => client.query(rolesSql))),
				(client) => Effect.promise(() => client.end())
			)
		})
})

const superuserClient = (member: PgMember, database: string): Promise<Pg.Client> => {
	const client = new Pg.Client({
		host: member.socket,
		port: member.port,
		user: bootstrapSuperuser(),
		database
	})
	return client.connect().then(() => client)
}

/** A role a call runs as: the fixture's author, granted all; or one the database refuses at SET ROLE or at the statement. */
type Who = "author" | "flow" | "reader"

/** A program's input: valid and present, valid and naming no item (a law refuses it), or refused by a domain's CHECK. */
type Input = "present" | "missing" | "invalid"

interface Call {
	readonly kind: "read" | "write"
	readonly who: Who
	readonly input: Input
}

const callGen: Gen<Call> = (source) => ({
	kind: source.draw(element(["read", "write"] as const)),
	who: source.draw(element(["author", "flow", "reader"] as const)),
	input: source.draw(element(["present", "missing", "invalid"] as const))
})

/** The fixture's titles and align, admitting the two refused roles beside the author, each running the author's call. */
const titlesAny: Read<{ readonly standard: string }, ReadonlyArray<string>, Who, "l_qti_web"> = {
	...titles,
	roles: ["author", "flow", "reader"]
}
const authorCall = align.calls.author
const alignAny: Write<
	{ readonly item: string },
	{ readonly item: string; readonly standard: string },
	"Alignment.key" | "Alignment.item",
	Who,
	"l_qti_web"
> = { ...align, roles: ["author", "flow", "reader"], calls: { author: authorCall, flow: authorCall, reader: authorCall } }

const principalOf = (who: Who): Principal<"l_qti_web", Who> =>
	who === "author"
		? principal(author, { sub: "user_1" })
		: { login: "l_qti_web", role: who, dbRole: `r_qti_${who}`, claims: '{"sub":"user_1"}' }

type Situation =
	| "refused at SET ROLE before a law"
	| "refused at SET ROLE before a domain's CHECK"
	| "refused at the statement before a law"
	| "refused at the statement before a domain's CHECK"
	| "refused at the statement"
	| "an author's call answered"

const situations: ReadonlyArray<Situation> = [
	"refused at SET ROLE before a law",
	"refused at SET ROLE before a domain's CHECK",
	"refused at the statement before a law",
	"refused at the statement before a domain's CHECK",
	"refused at the statement",
	"an author's call answered"
]

/** An outcome: a value's tag, or an error's tag and its cause, as the contract classifies it. */
type Outcome =
	| { readonly tag: "Value" }
	| { readonly tag: "Error"; readonly error: string; readonly detail: string }

const detailOf = (error: { readonly _tag: string }): string =>
	"cause" in error &&
	typeof error.cause === "object" &&
	error.cause !== null &&
	"tag" in error.cause &&
	"at" in error.cause &&
	typeof error.cause.tag === "string" &&
	typeof error.cause.at === "string"
		? `${error.cause.tag} ${error.cause.at}`
		: "constraint" in error && typeof error.constraint === "string"
			? error.constraint
			: "domain" in error && typeof error.domain === "string"
				? error.domain
				: ""

/** What the contract says `call` answers, and the situation it reaches. */
const expected = (call: Call): { readonly outcome: Outcome; readonly situation: Situation } => {
	switch (call.who) {
		case "flow":
			return {
				outcome: { tag: "Error", error: "AccessRefused", detail: "Privilege role" },
				situation:
					call.input === "invalid"
						? "refused at SET ROLE before a domain's CHECK"
						: "refused at SET ROLE before a law"
			}
		case "reader":
			return {
				outcome: { tag: "Error", error: "AccessRefused", detail: "Privilege statement" },
				situation:
					call.input === "invalid"
						? "refused at the statement before a domain's CHECK"
						: call.input === "missing" && call.kind === "write"
							? "refused at the statement before a law"
							: "refused at the statement"
			}
		case "author":
			return {
				outcome:
					call.input === "invalid"
						? { tag: "Error", error: "DomainRefused", detail: call.kind === "read" ? "StandardId" : "ItemId" }
						: call.input === "missing" && call.kind === "write"
							? { tag: "Error", error: "Refused", detail: "Alignment.item" }
							: { tag: "Value" },
				situation: "an author's call answered"
			}
	}
}

const ran = (call: Call): Effect.Effect<Outcome, never, QueryDb<"l_qti_web">> => {
	const who = principalOf(call.who)
	const effect: Effect.Effect<
		unknown,
		WriteError<"Alignment.key" | "Alignment.item">,
		QueryDb<"l_qti_web"> | Deadline
	> =
		call.kind === "read"
			? read(titlesAny, { standard: call.input === "invalid" ? "bad standard" : "S.1" }, who)
			: write(
					alignAny,
					{ item: call.input === "invalid" ? "BAD-ID" : call.input === "missing" ? "i_z" : "i_a" },
					who
				)
	return effect.pipe(
		Deadline.within(Duration.seconds(10)),
		Effect.match({
			onSuccess: (): Outcome => ({ tag: "Value" }),
			onFailure: (e): Outcome => ({ tag: "Error", error: e._tag, detail: detailOf(e) })
		})
	)
}

/**
 * A principal the database refuses answers AccessRefused, with where it was refused, before any law, constraint or
 * domain the same input meets as an author; never Unavailable.
 */
export const aPrincipalTheDatabaseRefusesAnswersAccessRefusedBeforeAnyLaw = property.explore(callGen, {
	needs: { db: Database.fresh(installed) },
	situations: situations satisfies ReadonlyArray<Reached<Situation>>,
	check:
		({ db }, c: Case<Situation>) =>
		(call) =>
			Effect.scoped(
				Effect.gen(function* () {
					const clone = yield* db
					const member = clone.member
					const connection: Pg.ClientConfig = {
						user: "l_qti_web",
						password: "web",
						database: clone.name,
						port: member.port,
						...(member.tls.kind === "tls"
							? { host: "localhost", ssl: { ca: member.tls.ca, servername: "localhost" } }
							: { host: member.socket })
					}
					const services = yield* Layer.build(NodeDb.layer({ login: web, connection, deploymentId: "d_test" }))
					const actual = yield* Effect.provideContext(ran(call), services)
					const want = expected(call)
					c.note(want.situation)
					assert.deepEqual(actual, want.outcome, `${call.kind} as ${call.who}, ${call.input}`)
				})
			),
	oracle: {
		kind: "second-implementation",
		name: "a model of which role the database grants what, and the contract's AccessCause"
	},
	kept: [],
	kills: []
})
