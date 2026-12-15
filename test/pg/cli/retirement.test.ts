/**
 * A contract's retirement by `grizzle migrate`, run as the command line runs it (the checkout's bin over the engine the
 * Idris gate built, a fresh database of stock PostgreSQL 19), over gate one's QTI installation (root TimebackLists, its
 * folders test/fixtures/apply's: a's install and b's restamp, b's window adjacent to a's contract) and, beside it in
 * the same database, a stationary second installation (the aggregate fixture's project, root Tallies, generated,
 * drafted and migrated by the same command line). A third QTI folder serving b's contract again (alone, why same)
 * retires a's contract, in one sequence:
 *
 * 1. a call of a's reader holds the call gate (`LOCK TABLE <internals>.call_gate IN ACCESS SHARE MODE` after BEGIN):
 *    the retiring folder is refused at once (GZ0931, its retirement barrier NOWAIT), never waiting behind the call;
 * 2. that refusal leaves the history as it was: the generations, the receipts and both accepted contracts;
 * 3. the call ended, a live lease of a's reader under a's member (a deployment no contract of the folder admits) refuses
 *    the folder (GZ0918, naming it), the history again unchanged;
 * 4. the lease drained, the folder retires exactly a's contract: generation 2 under b's contract, b's alone accepted;
 * 5. the stationary installation's generation, accepted contracts and calls are what they were throughout;
 * 6. a late call of a's reader, gated after the retirement commits, is refused a's member by the fence (GZ001).
 *
 * And the configuration's `retirements` reach the engine: an entry naming no installation of the project is refused
 * (GZ0902), and one naming the installation where its draft needs no retirement is refused by the engine (GZ1018).
 *
 * Oracle: the specification, apply.ts's retirement barrier and Migrate.Draft's window (MG-HANDOFF/WINDOW.md).
 */

import { readCanonical, textOf } from "@bjornpagen/grizzle-engine/protocol"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Option, Predicate, String as Str } from "effect"
import * as Pg from "pg"
import { copied, dropRoles, grizzle, type Runner, rows } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the retirement test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "retirement",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "TimebackLists"
const internals = `"__grizzle__${root}"`
const reader = `l__${root}__timeback_reader_app`
const tally = "Tallies"
const tallyInternals = `"__grizzle__${tally}"`

/** A snapshot's member: its generation's contract and the contracts it accepts, read from its canonical text. */
const parsed = (text: string): object => {
	const r = readCanonical(text)
	return r.kind === "read" && Predicate.isObject(r.value)
		? r.value
		: assert.fail("a snapshot is canonical JSON")
}

const servingOf = (s: object): string =>
	Predicate.hasProperty(s, "generation") &&
	Predicate.isObject(s.generation) &&
	Predicate.hasProperty(s.generation, "contract") &&
	typeof s.generation.contract === "string"
		? s.generation.contract
		: assert.fail("a snapshot's generation serves a contract")

const acceptedOf = (s: object): ReadonlyArray<unknown> =>
	Predicate.hasProperty(s, "accepted") && Arr.isArray(s.accepted)
		? s.accepted
		: assert.fail("accepted contracts")

const idOf = (c: unknown): string =>
	Predicate.isObject(c) && Predicate.hasProperty(c, "id") && typeof c.id === "string"
		? c.id
		: assert.fail("an id")

/** The member a contract holds for `login`. */
const memberOf = (c: unknown, login: string): string => {
	const members =
		Predicate.isObject(c) && Predicate.hasProperty(c, "members") && Arr.isArray(c.members)
			? c.members
			: []
	const found = Arr.findFirst(
		members,
		(m) => Predicate.isObject(m) && Predicate.hasProperty(m, "login") && m.login === login
	)
	const m = Option.getOrUndefined(found)
	return Predicate.isObject(m) && Predicate.hasProperty(m, "member") && typeof m.member === "string"
		? m.member
		: assert.fail(`${login}'s member`)
}

/**
 * QTI's project in `dir`: gate one's configuration and schemas under a managed administrator, its admin module and its
 * folders a and b written by the command line itself (`generate`, `migrate new init`, and `migrate new sla` after the
 * reader's login deadline moved from 16_929 to 16_931 ms, which changes its contract: b's window adjacent to a's).
 */
const qtiAt = Effect.fn("qtiAt")(function* (checkoutRoot: string, dir: string) {
	const fs = yield* FileSystem.FileSystem
	const gate = `${checkoutRoot}/test/fixtures/next-gate`
	yield* fs.copy(`${gate}/qti`, `${dir}/qti`)
	const config = yield* fs.readFileString(`${gate}/grizzle.config.ts`)
	yield* fs.writeFileString(
		`${dir}/grizzle.config.ts`,
		Str.replace('installer: "bootstrapSuperuser"', 'installer: "managedAdministrator"')(config)
	)
	yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
})

/** QTI's b: the reader's login deadline moved from 16_929 to 16_931 ms, which changes its contract. */
const qtiB = Effect.fn("qtiB")(function* (dir: string) {
	const fs = yield* FileSystem.FileSystem
	const lists = yield* fs.readFileString(`${dir}/qti/TimebackLists.schema.ts`)
	yield* fs.writeFileString(
		`${dir}/qti/TimebackLists.schema.ts`,
		Str.replace("16_929", "16_931")(lists)
	)
})

/**
 * The stationary installation's project in `dir`: the aggregate fixture's schema, under plan advice off, installed by a
 * managed administrator of its own (the owner fence, GZ0924: one role owns one installation).
 */
const tallyAt = Effect.fn("tallyAt")(function* (checkoutRoot: string, dir: string) {
	const fs = yield* FileSystem.FileSystem
	yield* copied(`${checkoutRoot}/test/fixtures/aggregate/tally.schema.ts`, `${dir}/tally.schema.ts`)
	yield* fs.writeFileString(
		`${dir}/grizzle.config.ts`,
		`export default { modules: ["tally.schema.ts"], planAdvice: "off", installer: "managedAdministrator", retirements: [] }\n`
	)
	yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
})

/** That a statement's answer is the one wanted. */
const is = (got: Effect.Effect<string>, want: string, what: string) =>
	Effect.map(got, (g) => assert.equal(g, want, what))

/** A session of `user` on the database, over the member's socket. */
const sessionOf = (member: PgMember, database: string, user: string) =>
	Effect.acquireRelease(
		Effect.promise(() => {
			const client = new Pg.Client({
				host: member.socket,
				port: member.port,
				user,
				database,
				types: { getTypeParser: () => (text: string) => text }
			})
			return client.connect().then(() => client)
		}),
		(client) => Effect.promise(() => client.end())
	)

/** A statement's answer on a session: its rows' first cells, or the SQLSTATE it failed with. */
const answer = (client: Pg.Client, sql: string, values: ReadonlyArray<unknown>) =>
	Effect.promise(() =>
		client.query({ text: sql, values: [...values], rowMode: "array" }).then(
			(r) =>
				Arr.join(
					Arr.map(r.rows, (row: ReadonlyArray<unknown>) => String(row[0])),
					","
				),
			(e: unknown) =>
				`fails ${Predicate.isObject(e) && Predicate.hasProperty(e, "code") ? String(e.code) : "?"}`
		)
	)

/** The stationary installation's installer: a managed administrator of the database, as gate-one's. */
const tallyInstaller = (database: string): string => `${database}__tallies_installer`

/** QTI's installer: a managed administrator of its own, as the stationary installation's. */
const qtiInstaller = (database: string): string => `${database}__qti_installer`

const installerSetup = (database: string, role: string): ReadonlyArray<string> => [
	`CREATE ROLE "${role}" LOGIN NOSUPERUSER CREATEDB CREATEROLE INHERIT REPLICATION BYPASSRLS PASSWORD 'installer'`,
	`GRANT pg_read_all_data, pg_write_all_data, pg_read_all_settings, pg_read_all_stats, pg_stat_scan_tables, pg_monitor, pg_signal_backend, pg_checkpoint, pg_maintain, pg_use_reserved_connections, pg_create_subscription TO "${role}" WITH ADMIN OPTION`,
	`GRANT CREATE, CONNECT ON DATABASE "${database}" TO "${role}" WITH GRANT OPTION`
]

const installerDropped = (database: string, role: string): ReadonlyArray<string> => [
	`REVOKE ALL ON DATABASE "${database}" FROM "${role}" CASCADE`,
	`REASSIGN OWNED BY "${role}" TO CURRENT_USER`,
	`DROP OWNED BY "${role}"`,
	`DROP ROLE "${role}"`
]

const sequence = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-retire-" })
			const tallyDir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-tally-" })
			yield* tallyAt(checkoutRoot, tallyDir)
			const q = (sql: string) => rows(member, database, sql)
			const holds = (sql: string, expected: ReadonlyArray<string>, what: string) =>
				Effect.map(q(sql), (got) => assert.deepEqual(got, [...expected], what))
			// each installation by an installer of its own: one role owns one installation (the owner fence, GZ0924)
			for (const role of [qtiInstaller(database), tallyInstaller(database)]) {
				yield* Effect.acquireRelease(
					Effect.forEach(installerSetup(database, role), q, { discard: true }),
					() =>
						Effect.ignore(Effect.forEach(installerDropped(database, role), q, { discard: true }))
				)
			}
			const asQtiInstaller: Runner = {
				kind: "installer",
				role: qtiInstaller(database),
				password: "installer"
			}
			const cli = (at: string, argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, at, argv, member, database, asQtiInstaller)
			const migrate = cli(dir, ["migrate", "grizzle.config.ts", "--lock-wait", "2"])
			yield* qtiAt(checkoutRoot, dir)
			const step = (argv: ReadonlyArray<string>) =>
				Effect.map(cli(dir, argv), (r) =>
					assert.equal(r.status, 0, `QTI: ${Arr.join(argv, " ")}: ${Arr.join(r.lines, "; ")}`)
				)
			yield* step(["generate", "grizzle.config.ts"])
			yield* step(["migrate", "new", "grizzle.config.ts", "init"])
			yield* qtiB(dir)
			yield* step(["generate", "grizzle.config.ts"])
			yield* step(["migrate", "new", "grizzle.config.ts", "b"])
			const folders = `${dir}/migrations/${root}`
			const written = yield* fs.readDirectory(folders)
			const bFolder = Option.getOrElse(Arr.findFirst(written, Str.startsWith("2_")), () =>
				assert.fail("migrate new wrote b's folder")
			)

			// the stationary installation: generated, drafted and migrated by the command line, as its own installer
			const asTallyInstaller: Runner = {
				kind: "installer",
				role: tallyInstaller(database),
				password: "installer"
			}
			for (const argv of [
				["generate", "grizzle.config.ts"],
				["migrate", "new", "grizzle.config.ts", "init"],
				["migrate", "grizzle.config.ts", "--lock-wait", "2"]
			]) {
				const r = yield* grizzle(checkoutRoot, tallyDir, argv, member, database, asTallyInstaller)
				assert.equal(
					r.status,
					0,
					`the stationary installation: ${Arr.join(argv, " ")}: ${Arr.join(r.lines, "; ")}`
				)
			}
			const tallyState = () =>
				q(
					`SELECT g.ordinal || ':' || encode(g.contract, 'hex') || ':' || (SELECT string_agg(encode(contract, 'hex'), ',' ORDER BY contract) FROM ${tallyInternals}.accepted_contract) || ':' || i.state FROM ${tallyInternals}.generation AS g, ${tallyInternals}.installation AS i ORDER BY g.ordinal DESC LIMIT 1`
				)
			const tallyBefore = yield* tallyState()
			const stationary = (what: string) =>
				Effect.map(tallyState(), (now) =>
					assert.deepEqual(now, tallyBefore, `the stationary installation, ${what}`)
				)

			// QTI: a, then b (adjacent: both contracts accepted)
			const first = yield* migrate
			assert.equal(first.status, 0, `a and b apply: ${Arr.join(first.lines, "; ")}`)
			const aText = yield* fs.readFileString(`${folders}/1_init/snapshot.json`)
			const bText = yield* fs.readFileString(`${folders}/${bFolder}/snapshot.json`)
			const a = parsed(aText)
			const b = parsed(bText)
			const contractA = servingOf(a)
			const contractB = servingOf(b)
			const ownA = Option.getOrElse(
				Arr.findFirst(acceptedOf(a), (c) => idOf(c) === contractA),
				() => assert.fail("a's own contract")
			)
			const ownB = Option.getOrElse(
				Arr.findFirst(acceptedOf(b), (c) => idOf(c) === contractB),
				() => assert.fail("b's own contract")
			)
			const readerOfA = memberOf(ownA, reader)
			const both = Arr.sort([contractA, contractB], Str.Order)
			const history = () =>
				q(
					`SELECT (SELECT count(*) FROM ${internals}.generation) || ':' || (SELECT count(*) FROM ${internals}.migration_history) || ':' || (SELECT string_agg(encode(contract, 'hex'), ',' ORDER BY contract) FROM ${internals}.accepted_contract)`
				)
			const before = yield* history()
			assert.ok(
				Arr.some(before, Str.startsWith("2:")) &&
					Arr.some(before, Str.endsWith(`:${Arr.join(both, ",")}`)),
				`a and b, both contracts accepted: ${Arr.join(before, "; ")}`
			)

			// c: b's contract again (alone, same): retires a's contract
			yield* fs.makeDirectory(`${folders}/3_c`)
			yield* fs.writeFileString(
				`${folders}/3_c/snapshot.json`,
				textOf({
					...b,
					generation: { ordinal: 2, contract: contractB },
					accepted: [ownB],
					window: { kind: "alone", why: "same" }
				})
			)
			yield* fs.writeFileString(`${folders}/3_c/001.sql`, "SELECT 1;\n")
			const c3 = `migrations/${root}/3_c`

			// 1, 2: a call holding the gate refuses the retirement at once; the history is unchanged
			const call = yield* sessionOf(member, database, reader)
			yield* is(answer(call, "BEGIN", []), "", "the call opens")
			yield* is(
				answer(call, `LOCK TABLE ${internals}.call_gate IN ACCESS SHARE MODE`, []),
				"",
				"the call takes the gate"
			)
			const busy = yield* migrate
			assert.equal(
				busy.status,
				1,
				`a retirement beside a gated call: ${Arr.join(busy.lines, "; ")}`
			)
			assert.ok(
				Arr.some(busy.lines, Str.startsWith(`${c3} GZ0931 `)),
				`refused GZ0931 at c: ${Arr.join(busy.lines, "; ")}`
			)
			yield* holds(
				`SELECT (SELECT count(*) FROM ${internals}.generation) || ':' || (SELECT count(*) FROM ${internals}.migration_history) || ':' || (SELECT string_agg(encode(contract, 'hex'), ',' ORDER BY contract) FROM ${internals}.accepted_contract)`,
				before,
				"a refused retirement leaves the history as it was"
			)
			yield* stationary("while a call holds QTI's gate")
			yield* is(answer(call, "ROLLBACK", []), "", "the call ends")

			// 3: a live lease no contract of the folder admits refuses it; the history again unchanged
			yield* q(
				`INSERT INTO ${internals}.binding_lease VALUES ('dep-a', '${reader}', decode('${readerOfA}', 'hex'))`
			)
			const leased = yield* migrate
			assert.deepEqual(
				[String(leased.status), ...Arr.filter(leased.lines, Str.startsWith(c3))],
				[
					"1",
					`${c3} GZ0918 dep-a still lease bindings no contract the folder accepts holds: each drains first`
				],
				"an incompatible live lease refuses the retirement"
			)
			yield* holds(
				`SELECT (SELECT count(*) FROM ${internals}.generation) || ':' || (SELECT count(*) FROM ${internals}.migration_history) || ':' || (SELECT string_agg(encode(contract, 'hex'), ',' ORDER BY contract) FROM ${internals}.accepted_contract)`,
				before,
				"a lease's refusal leaves the history as it was"
			)

			// 4: drained, the folder retires exactly a's contract
			yield* q(`DELETE FROM ${internals}.binding_lease WHERE deployment = 'dep-a'`)
			const retired = yield* migrate
			assert.equal(
				retired.status,
				0,
				`drained, the retirement applies: ${Arr.join(retired.lines, "; ")}`
			)
			assert.ok(
				Arr.some(retired.lines, (l) => l === `${c3} applied`),
				Arr.join(retired.lines, "; ")
			)
			yield* holds(
				`SELECT ordinal || ':' || encode(contract, 'hex') FROM ${internals}.generation ORDER BY ordinal DESC LIMIT 1`,
				[`2:${contractB}`],
				"generation 2 under b's contract"
			)
			yield* holds(
				`SELECT encode(contract, 'hex') FROM ${internals}.accepted_contract ORDER BY 1`,
				[contractB],
				"b's contract alone accepted: a's retired, nothing else"
			)

			// 5, 6: the stationary installation unchanged; a late call of a's reader refused a's member
			yield* stationary("after QTI's retirement")
			const late = yield* sessionOf(member, database, reader)
			yield* is(answer(late, "BEGIN READ ONLY", []), "", "a late call opens")
			yield* is(
				answer(late, `LOCK TABLE ${internals}.call_gate IN ACCESS SHARE MODE`, []),
				"",
				"the late call takes the gate"
			)
			yield* is(
				answer(late, `SELECT ${internals}.fence(decode($1, 'hex'))`, [readerOfA]),
				"fails GZ001",
				"a late call under a's member is refused: a's contract is retired"
			)
			yield* Effect.promise(() => late.query("ROLLBACK"))

			// the configuration's retirements reach the engine
			const config = yield* fs.readFileString(`${dir}/grizzle.config.ts`)
			yield* fs.writeFileString(
				`${dir}/grizzle.config.ts`,
				Str.replace("retirements: []", `retirements: [{ root: "Nowhere", ordinal: 2 }]`)(config)
			)
			const stray = yield* cli(dir, ["migrate", "new", "grizzle.config.ts", "d"])
			assert.ok(
				stray.status === 2 && Arr.some(stray.lines, Str.includes("GZ0902")),
				`a retirement naming no installation: ${Arr.join(stray.lines, "; ")}`
			)
			yield* fs.writeFileString(
				`${dir}/grizzle.config.ts`,
				Str.replace("retirements: []", `retirements: [{ root: "${root}", ordinal: 2 }]`)(config)
			)
			const unused = yield* cli(dir, ["migrate", "new", "grizzle.config.ts", "d"])
			assert.ok(
				unused.status === 1 && Arr.some(unused.lines, Str.includes("GZ1018")),
				`a retirement the draft has no use for: ${Arr.join(unused.lines, "; ")}`
			)
		})
	)

export const aRetirementWaitsForNoCallAndRetiresExactlyItsPredecessor = property.exhaust(
	finite(() => "retire a"),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [],
		check:
			({ db, checkout }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const clone = yield* db
						const drop = dropRoles(clone.member, clone.name, root).pipe(
							Effect.andThen(dropRoles(clone.member, clone.name, tally))
						)
						yield* drop
						yield* sequence(checkoutRoot, clone.member, clone.name).pipe(Effect.ensuring(drop))
					})
				),
		oracle: {
			kind: "specification",
			name: "apply.ts's retirement barrier and Migrate.Draft's window"
		},
		box: "gate one's QTI installation retiring a's contract beside a stationary Tallies installation, on a fresh database",
		kept: [],
		kills: []
	}
)
