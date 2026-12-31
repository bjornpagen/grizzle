/**
 * `grizzle migrate` (packages/cli/src/apply.ts), run as the command line runs it (bin.ts from the checkout, its
 * PostgreSQL environment naming a fresh database of stock PostgreSQL 19), over gate one's QTI project
 * (test/fixtures/next-gate) and the folders and snapshots grizzle generated for it (test/fixtures/apply: release a,
 * `grizzle migrate new grizzle.config.ts init` of the project, 269 files and its version 5 snapshot; release b,
 * `grizzle migrate new grizzle.config.ts sla` after the reader's login deadline moved from 16_929 to 16_931 ms in
 * qti/TimebackLists.schema.ts, a restamp whose folder holds no file, its snapshot alone, accepting only its own
 * contract; the generated admin module's history statements, `admin.history` of `grizzle generate`'s
 * admin/TimebackLists.ts), in one sequence:
 *
 * - a fresh installation refuses a false digest or any predecessor before writing a file;
 * - a fresh installation of a (no internals yet, so no lock): every file run whole, one receipt each numbered 0 to 268,
 *   generation 0 under a's contract, Ready under the snapshot's advice mode; and its repeat, a no-op;
 * - a missing folder or snapshot refused before applying any folder, the history untouched;
 * - drift of a's acceptance, members or advice refused before b, even under a fence. A fence permits a retry of b
 *   but never counts as applied on a repeat;
 * - b's folder (its restamp, given one no-op file of the test's so its receipt is numbered after a's) refused while a
 *   deployment leases a member no contract b accepts holds (GZ0918, naming it), and applied once only a lease of the
 *   reader's member under b's contract stands (generation 1, b's contract alone accepted, its receipt 269); its repeat a
 *   no-op;
 * - a conflicting member of b already held: no generation, receipt or acceptance may survive the refusal;
 * - a repeat with a wrong, missing or extra member refused, a withdrawn contract's members ignored;
 * - a repeat over a database the snapshot does not state (its advice mode and accepted contracts changed) refused,
 *   naming both, and a no-op once restored;
 * - a schema the migrating role owns outside the installation refused before any statement (GZ0924, naming it);
 * - a stored generation out of its numbering, and a committed file changed after it was applied, each refused;
 * - returning to a may keep b beside it in digest order, even on repeat. A further restamp cannot keep b.
 *
 * Oracle: the specification, apply.ts's JSDoc.
 */

import { readCanonical, textOf } from "@bjornpagen/grizzle-engine/protocol"
import { sha256 } from "@bjornpagen/grizzle-text/sha256"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Option, Order, Predicate, String as Str } from "effect"
import { asSuperuser, copied, dropRoles, grizzle, rows } from "#test/pg/cli/cli.fixtures.ts"
import { copyTree } from "#test/support/files.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the apply test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "apply",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

/** The installation's root and its internals' schema, as the fixtures' generation names them. */
const root = "TimebackLists"
const internals = `"__grizzle__${root}"`

const reader = `l__${root}__timeback_reader_app`

/** A member no contract holds. */
const stray = "00000000000000000000000000000000000000000000000000000000000000ff"

/** The project a case migrates: gate one's configuration and schemas, and a's folder and snapshot committed. */
const projectAt = Effect.fn("projectAt")(function* (checkoutRoot: string, dir: string) {
	const fs = yield* FileSystem.FileSystem
	const gate = `${checkoutRoot}/test/fixtures/next-gate`
	yield* copyTree(fs, `${gate}/qti`, `${dir}/qti`)
	yield* copied(`${gate}/grizzle.config.ts`, `${dir}/grizzle.config.ts`)
	yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
	const history = yield* fs.readFileString(`${checkoutRoot}/test/fixtures/apply/history.json`)
	const adminSource = `export const admin = { format: "grizzle.admin", version: 4, root: "${root}", internals: "__grizzle__${root}", position: 0, history: ${history} }\n`
	yield* fs.makeDirectory(`${dir}/admin`)
	yield* fs.writeFileString(`${dir}/admin/${root}.ts`, adminSource)
	yield* fs.makeDirectory(`${dir}/reports/${root}`, { recursive: true })
	yield* fs.writeFileString(
		`${dir}/reports/${root}/build.json`,
		`${textOf({
			admin: sha256(new TextEncoder().encode(adminSource)).toHex(),
			bundle: Str.repeat(64)("0"),
			clients: [],
			documents: [],
			engine: Str.repeat(64)("0"),
			format: "grizzle.build",
			modules: [],
			publications: { kind: "none" },
			root,
			version: 1
		})}\n`
	)
	const folders = `${dir}/migrations/${root}`
	yield* fs.makeDirectory(`${folders}/1_init`, { recursive: true })
	const sql = `${checkoutRoot}/test/fixtures/apply/a/sql`
	for (const file of yield* fs.readDirectory(sql)) {
		yield* copied(`${sql}/${file}`, `${folders}/1_init/${file}`)
	}
	yield* copied(
		`${checkoutRoot}/test/fixtures/apply/a/snapshot.json`,
		`${folders}/1_init/snapshot.json`
	)
	return folders
})

/** `grizzle migrate grizzle.config.ts --lock-wait 2` in `dir`, against the database (cli.fixtures.ts grizzle). */
const migrate = (checkoutRoot: string, dir: string, member: PgMember, database: string) =>
	grizzle(
		checkoutRoot,
		dir,
		["migrate", "grizzle.config.ts", "--lock-wait", "2"],
		member,
		database,
		asSuperuser
	)

/**
 * A release's own contract: the one its generation serves, among the ones it accepts (b's window keeps a's beside it).
 * A restamp changes only the generation and its accepted contracts.
 */
const release = (text: string) => {
	const parsed = readCanonical(text)
	if (parsed.kind === "malformed") {
		return assert.fail(parsed.detail)
	}
	const s = parsed.value
	if (
		!Predicate.isObject(s) ||
		!Predicate.hasProperty(s, "accepted") ||
		!Arr.isArray(s.accepted) ||
		!Predicate.hasProperty(s, "generation") ||
		!Predicate.isObject(s.generation) ||
		!Predicate.hasProperty(s.generation, "contract")
	) {
		return assert.fail("expected the fixture's accepted contracts and generation")
	}
	const serving = s.generation.contract
	const own = Option.getOrElse(
		Arr.findFirst(
			s.accepted,
			(c) => Predicate.isObject(c) && Predicate.hasProperty(c, "id") && c.id === serving
		),
		() => assert.fail("expected the contract the generation serves among the accepted ones")
	)
	if (!Predicate.isObject(own)) {
		return assert.fail("expected the contract the generation serves")
	}
	if (
		!Predicate.hasProperty(own, "id") ||
		!Predicate.isString(own.id) ||
		!Predicate.hasProperty(own, "members") ||
		!Arr.isArray(own.members)
	) {
		return assert.fail("expected the contract's id and members")
	}
	const members = own.members
	const id = own.id
	/** The member the contract holds for `login`. */
	const memberOf = (login: string): string => {
		const found = Arr.findFirst(
			members,
			(m) => Predicate.isObject(m) && Predicate.hasProperty(m, "login") && m.login === login
		)
		const m = Option.getOrUndefined(found)
		return Predicate.isObject(m) &&
			Predicate.hasProperty(m, "member") &&
			Predicate.isString(m.member)
			? m.member
			: assert.fail(`expected ${login}'s member`)
	}
	return { snapshot: s, own: { ...own, id }, id, memberOf }
}

const sequence = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-apply-" })
			const folders = yield* projectAt(checkoutRoot, dir)
			const q = (sql: string) => rows(member, database, sql)
			const holds = (sql: string, expected: ReadonlyArray<string>, what: string) =>
				Effect.map(q(sql), (got) => assert.deepEqual(got, [...expected], what))
			const m = migrate(checkoutRoot, dir, member, database)
			const a1 = `migrations/${root}/1_init`
			const b2 = `migrations/${root}/2_b`

			const firstSnapshot = `${folders}/1_init/snapshot.json`
			const original = yield* fs.readFileString(firstSnapshot)
			const aRelease = release(original)
			const second = yield* fs.readFileString(`${checkoutRoot}/test/fixtures/apply/b/snapshot.json`)
			const bRelease = release(second)
			const contractA = aRelease.id
			const contractB = bRelease.id
			const readerB = bRelease.memberOf(reader)
			/** a's and b's contracts as a snapshot accepts them, ascending by id, and the same two out of that order. */
			const beside = Arr.sort(
				[aRelease.own, bRelease.own],
				Order.mapInput(Str.Order, (c: { readonly id: string }) => c.id)
			)
			const [low, high] = beside
			const reversed = [high, low]
			/** a's and b's contracts as the database lists them, ascending. */
			const both = Arr.sort([contractA, contractB], Str.Order)
			/** a restamped at `ordinal` accepting `accepted`, its window the one they state: adjacent to the other contract, or alone. */
			const restamped = (ordinal: number, accepted: ReadonlyArray<unknown>) =>
				textOf({
					...aRelease.snapshot,
					generation: { ordinal, contract: contractA },
					accepted,
					window:
						accepted.length === 2
							? { kind: "adjacent", previous: contractB }
							: ordinal === 0
								? { kind: "alone", why: "initial" }
								: { kind: "alone", why: "same" }
				})
			const invalid = (folder: string, text: string) =>
				Effect.gen(function* () {
					yield* fs.writeFileString(`${folders}/${folder}/snapshot.json`, text)
					const r = yield* m
					assert.equal(r.status, 1, "the snapshot is refused")
					assert.ok(
						Arr.some(r.lines, Str.startsWith(`migrations/${root}/${folder}/snapshot.json GZ0917 `)),
						Arr.join(r.lines, "; ")
					)
				})
			yield* invalid("1_init", restamped(0, [{ ...bRelease.own, id: contractA }]))
			yield* invalid("1_init", restamped(0, beside))
			yield* holds(
				`SELECT count(*) FROM pg_namespace WHERE nspname = '__grizzle__${root}'`,
				["0"],
				"no partial installation"
			)
			yield* fs.writeFileString(firstSnapshot, original)

			const fresh = yield* m
			assert.deepEqual([fresh.status, ...fresh.lines], [0, `${a1} applied`], "a fresh install")
			yield* holds(
				`SELECT count(*), min(ordinal), max(ordinal) FROM ${internals}.migration_history`,
				["246|0|245"],
				"one receipt a file, numbered from the history's first"
			)
			yield* holds(
				`SELECT generation_ordinal, folder, encode(contract, 'hex') FROM ${internals}.generation ORDER BY generation_ordinal`,
				[`0|1_init|${contractA}`],
				"generation 0 under a's contract"
			)
			yield* holds(
				`SELECT (lifecycle).tag::text, advice_mode FROM ${internals}.installation`,
				["ready|Off"],
				"Ready under the snapshot's advice mode"
			)
			const repeat = yield* m
			assert.deepEqual([repeat.status, ...repeat.lines], [0, `${a1} already applied`], "a repeat")

			const refused = (where: string, code: string) =>
				Effect.map(m, (r) => {
					assert.equal(r.status, 1, `refused: ${Arr.join(r.lines, "; ")}`)
					assert.ok(Arr.some(r.lines, Str.startsWith(`${where} ${code} `)), Arr.join(r.lines, "; "))
				})
			yield* fs.makeDirectory(`${folders}/3_b`)
			yield* refused(`migrations/${root}/3_b`, "GZ0917")
			yield* fs.rename(`${folders}/3_b`, `${folders}/2_b`)
			yield* refused(b2, "GZ0906")
			yield* holds(`SELECT count(*) FROM ${internals}.generation`, ["1"], "nothing written")

			yield* copied(
				`${checkoutRoot}/test/fixtures/apply/b/snapshot.json`,
				`${folders}/2_b/snapshot.json`
			)
			yield* fs.writeFileString(`${folders}/2_b/001.sql`, "SELECT 1;\n")
			const members = `${internals}.contract_member`
			const a = `decode('${contractA}', 'hex')`
			yield* q(`UPDATE ${internals}.installation SET advice_mode = 'On'`)
			yield* refused(b2, "GZ0917")
			yield* q(`UPDATE ${internals}.installation SET advice_mode = 'Off'`)
			yield* q(`INSERT INTO ${members} VALUES (${a}, 'extra', decode('${stray}', 'hex'))`)
			yield* refused(b2, "GZ0917")
			yield* q(`DELETE FROM ${members} WHERE login = 'extra'`)
			yield* q(`SELECT ${internals}.transition('ready', 'migrating_crossing')`)
			yield* q(`DELETE FROM ${internals}.accepted_contract`)
			yield* refused(b2, "GZ0917")
			yield* holds(`SELECT count(*) FROM ${internals}.generation`, ["1"], "no advance on drift")
			yield* q(`INSERT INTO ${internals}.accepted_contract VALUES (${a})`)
			yield* q(
				`INSERT INTO ${internals}.binding_lease VALUES ('dep-old', '${reader}', decode('${readerB}', 'hex')), ('dep-stray', '${reader}', decode('${stray}', 'hex'))`
			)
			const leased = yield* m
			assert.deepEqual(
				[leased.status, ...leased.lines],
				[
					1,
					`${b2} GZ0918 dep-stray still lease bindings no contract the folder accepts holds: each drains first (grizzle drain, once the deployment is gone)`
				],
				"a lease no accepted contract admits"
			)
			yield* q(`DELETE FROM ${internals}.binding_lease WHERE deployment = 'dep-stray'`)
			const b = `decode('${contractB}', 'hex')`
			const readerOfB = `contract = ${b} AND login = '${reader}'`
			yield* q(`INSERT INTO ${internals}.contract VALUES (${b})`)
			yield* q(`INSERT INTO ${members} VALUES (${b}, '${reader}', decode('${stray}', 'hex'))`)
			yield* refused(b2, "GZ0917")
			yield* holds(`SELECT count(*) FROM ${internals}.generation`, ["1"], "generation rolled back")
			yield* holds(
				`SELECT encode(contract, 'hex') FROM ${internals}.accepted_contract`,
				[contractA],
				"acceptance rolled back"
			)
			yield* holds(
				`SELECT count(*) FROM ${internals}.migration_history WHERE folder = '2_b'`,
				["0"],
				"receipts rolled back"
			)
			yield* q(`DELETE FROM ${members} WHERE ${readerOfB}`)
			yield* holds(
				`SELECT (lifecycle).tag::text FROM ${internals}.installation`,
				["migrating_crossing"],
				"the fence held on refusal"
			)
			const restamp = yield* m
			assert.deepEqual(
				[restamp.status, ...restamp.lines],
				[0, `${a1} already applied`, `${b2} applied`],
				"the restamp, beside a lease b's contract admits"
			)
			yield* holds(
				`SELECT generation_ordinal, folder, encode(contract, 'hex') FROM ${internals}.generation ORDER BY generation_ordinal`,
				[`0|1_init|${contractA}`, `1|2_b|${contractB}`],
				"generation 1 under b's contract"
			)
			yield* holds(
				`SELECT ordinal, file FROM ${internals}.migration_history WHERE folder = '2_b'`,
				["246|001.sql"],
				"a later folder's receipts numbered after every earlier one"
			)
			yield* holds(
				`SELECT encode(contract, 'hex') FROM ${internals}.accepted_contract ORDER BY 1`,
				both,
				"b's accepted contracts: its own and a's, its window adjacent"
			)
			yield* holds(
				`SELECT (lifecycle).tag::text FROM ${internals}.installation`,
				["ready"],
				"the retry serves b"
			)
			yield* q(`SELECT ${internals}.transition('ready', 'migrating_crossing')`)
			yield* refused(b2, "GZ0917")
			yield* q(`SELECT ${internals}.transition('migrating_crossing', 'ready')`)
			const again = yield* m
			assert.deepEqual(
				[again.status, ...again.lines],
				[0, `${a1} already applied`, `${b2} already applied`],
				"the restamp's repeat"
			)

			yield* q(`UPDATE ${members} SET member = decode('${stray}', 'hex') WHERE ${readerOfB}`)
			yield* refused(b2, "GZ0917")
			yield* q(`DELETE FROM ${members} WHERE ${readerOfB}`)
			yield* refused(b2, "GZ0917")
			yield* q(
				`INSERT INTO ${members} VALUES (${b}, '${reader}', decode('${readerB}', 'hex')), (${b}, 'extra', decode('${stray}', 'hex'))`
			)
			yield* refused(b2, "GZ0917")
			yield* q(`DELETE FROM ${members} WHERE login = 'extra'`)
			yield* q(`UPDATE ${internals}.installation SET advice_mode = 'On'`)
			yield* q(
				`DELETE FROM ${internals}.accepted_contract WHERE contract = decode('${contractB}', 'hex')`
			)
			const unstated = yield* m
			assert.equal(unstated.status, 1, "a database the snapshot does not state is refused")
			assert.ok(
				Arr.some(
					unstated.lines,
					(line) =>
						Str.startsWith(`${b2} GZ0917 applied, but the database differs`)(line) &&
						Str.includes("the accepted contracts are")(line) &&
						Str.includes("the installation is ready under On, not ready under Off")(line)
				),
				`the differences are named: ${Arr.join(unstated.lines, "; ")}`
			)
			yield* q(`UPDATE ${internals}.installation SET advice_mode = 'Off'`)
			yield* q(`INSERT INTO ${internals}.accepted_contract VALUES (decode('${contractB}', 'hex'))`)
			const restored = yield* m
			assert.equal(restored.status, 0, "restored, a no-op")

			yield* q(`CREATE SCHEMA "Other"`)
			const bridged = yield* m
			assert.deepEqual(
				[bridged.status, ...bridged.lines],
				[
					1,
					`${root} GZ0924 the migrating role owns Other outside this project's installations, which one migration installs together as one role: migrate as a role that owns nothing else, itself or through a role it is a member of`
				],
				"a schema the migrating role owns outside the installation"
			)
			yield* holds(`SELECT count(*) FROM ${internals}.generation`, ["2"], "nothing written")
			yield* q(`DROP SCHEMA "Other"`)

			yield* q(
				`INSERT INTO ${internals}.generation VALUES (5, '9_stray', decode('${contractA}', 'hex'))`
			)
			const misnumbered = yield* m
			assert.deepEqual(
				[misnumbered.status, ...misnumbered.lines],
				[
					1,
					`${a1} GZ0917 the history's generations are not numbered 0 to 2 in order: the one in position 2 is numbered 5`
				],
				"a stored generation out of its numbering"
			)
			yield* q(`DELETE FROM ${internals}.generation WHERE generation_ordinal = 5`)

			const first = yield* fs.readFileString(`${folders}/1_init/001.sql`)
			yield* fs.writeFileString(`${folders}/1_init/001.sql`, `${first}-- changed\n`)
			const changed = yield* m
			assert.deepEqual(
				[changed.status, ...changed.lines],
				[
					1,
					`${a1} GZ0917 applied with other files than it holds now: its 246 receipts are not its 246 files'`
				],
				"a committed file changed after it was applied"
			)
			yield* fs.writeFileString(`${folders}/1_init/001.sql`, first)

			yield* fs.makeDirectory(`${folders}/3_return`)
			yield* invalid("3_return", restamped(2, reversed))
			yield* fs.writeFileString(`${folders}/3_return/snapshot.json`, restamped(2, beside))
			const c3 = `migrations/${root}/3_return`
			const previous = [0, `${a1} already applied`, `${b2} already applied`]
			const returning = yield* m
			assert.deepEqual(
				[returning.status, ...returning.lines],
				[...previous, `${c3} applied`],
				"return to a beside b"
			)
			const replay = yield* m
			assert.deepEqual(
				[replay.status, ...replay.lines],
				[...previous, `${c3} already applied`],
				"the pair survives replay"
			)
			yield* holds(
				`SELECT encode(contract, 'hex') FROM ${internals}.accepted_contract ORDER BY 1`,
				both,
				"only a and b"
			)
			yield* q(`DELETE FROM ${internals}.binding_lease WHERE deployment = 'dep-old'`)
			yield* fs.makeDirectory(`${folders}/4_close`)
			yield* fs.writeFileString(`${folders}/4_close/snapshot.json`, restamped(3, [aRelease.own]))
			const c4 = `migrations/${root}/4_close`
			const closing = yield* m
			assert.deepEqual(
				[closing.status, ...closing.lines],
				[...previous, `${c3} already applied`, `${c4} applied`],
				"close the window back to a alone"
			)
			yield* holds(
				`SELECT encode(contract, 'hex') FROM ${internals}.accepted_contract ORDER BY 1`,
				[contractA],
				"only a after closing the window"
			)
			yield* fs.makeDirectory(`${folders}/5_stale`)
			yield* invalid("5_stale", restamped(4, beside))
			yield* holds(
				`SELECT count(*) FROM ${internals}.generation`,
				["4"],
				"b is retired and cannot be resurrected by a later folder"
			)
		})
	)

/** grizzle migrate applies, repeats and refuses as its contract states, on a fresh database of stock PostgreSQL 19. */
export const migrateAppliesEachFolderOnce = property.exhaust(
	finite((source) => source.draw(element(["gate one's a and its restamp b"]))),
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
						yield* sequence(checkoutRoot, clone.member, clone.name).pipe(
							Effect.ensuring(dropRoles(clone.member, clone.name, root))
						)
					})
				),
		oracle: { kind: "specification", name: "apply.ts's JSDoc: grizzle migrate's contract" },
		box: "gate one's QTI installation on a fresh database: a false digest, a forged predecessor, a fresh install, its repeat, a missing folder or snapshot, predecessor drift, a stray lease, a fenced restamp and its repeat, contract member drift, a database the snapshot does not state, a schema its role owns outside it, a misnumbered generation, a changed file, a return to the first contract beside the second in digest order, an expired predecessor",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/installations.ts",
				original: "\t\t\tif (e.ordinal !== BigInt(index + 1)) {\n",
				replacement: "\t\t\tif (false) {\n",
				why: "A gap in the committed folders no longer refuses the wrong ordinal."
			},
			{
				file: "packages/cli/src/apply.ts",
				original: "\t\tafter: (ans) => verifyMembersRows(ans.rows, at, stated)",
				replacement: "\t\tafter: () => Effect.void",
				why: "A conflicting member silently survives the insert when the old row is kept."
			},
			{
				file: "packages/cli/src/apply.ts",
				original: "\t\t\tif (members.size !== 0) {\n",
				replacement: "\t\t\t\tif (false) {\n",
				why: "A repeat passes a missing member of an accepted contract."
			},
			{
				file: "packages/cli/src/apply.ts",
				original: "\t\t\t\tString(first + n),\n",
				replacement: "\t\t\t\tString(n),\n",
				why: "Each folder numbers its receipts from 0, so a later folder's first receipt collides with the history's first (the history's ordinal is its key)."
			},
			{
				file: "packages/cli/src/apply.ts",
				original:
					'\t\t\t\t\t\t\t\tif (last) {\n\t\t\t\t\t\t\t\t\tyield* judge(\n\t\t\t\t\t\t\t\t\t\tverifyStatedFrom(\n\t\t\t\t\t\t\t\t\t\t\th,\n\t\t\t\t\t\t\t\t\t\t\tat,\n\t\t\t\t\t\t\t\t\t\t\tstated,\n\t\t\t\t\t\t\t\t\t\t\tsnap.generations,\n\t\t\t\t\t\t\t\t\t\t\tsnap.accepted,\n\t\t\t\t\t\t\t\t\t\t\tsnap.installation,\n\t\t\t\t\t\t\t\t\t\t\tsnap.members,\n\t\t\t\t\t\t\t\t\t\t\t"repeat"\n\t\t\t\t\t\t\t\t\t\t)\n\t\t\t\t\t\t\t\t\t)\n\t\t\t\t\t\t\t\t}',
				replacement: "",
				why: "A repeat passes a database whose accepted contracts and advice mode the snapshot does not state as applied."
			},
			{
				file: "packages/cli/src/apply.ts",
				original:
					'const validState = state === "ready" || (action === "advance" && state === "migrating_crossing")',
				replacement: 'const validState = state === "ready"',
				why: "A fenced upgrade cannot resume from MigratingCrossing."
			},
			{
				file: "packages/cli/src/lease-drain.ts",
				original:
					"\t\t\tadmitted(login, hexOf(member)) ? Result.failVoid : Result.succeed(deployment)\n",
				replacement: "\t\t\tResult.failVoid\n",
				why: "A deployment leasing a member no accepted contract holds is left running under contracts that refuse it."
			},
			{
				file: "packages/cli/src/apply.ts",
				original:
					"\t\t\t\t\tyield* verifyFencedRows(fence.root, fence.rows, retiringSchemas).pipe(\n\t\t\t\t\t\tEffect.tapError(() => rollback)\n\t\t\t\t\t)\n",
				replacement: "",
				why: "A migrating role owning another installation's schema migrates this one, one owner bridging both."
			},
			{
				file: "packages/cli/src/apply.ts",
				original: "return id === digest ? { id, members: read } : undefined",
				replacement: "return { id, members: read }",
				why: "A contract's members no longer have to match its id."
			},
			{
				file: "packages/cli/src/apply.ts",
				original: "previous === undefined || previous.id < c.id",
				replacement: "previous === undefined || previous.id !== c.id",
				why: "The two accepted contracts can be out of digest order."
			},
			{
				file: "packages/cli/src/apply.ts",
				original: "(c.id === contract || priorAccepted.has(c.id))",
				replacement: '(c.id === contract || prior._tag === "Some")',
				why: "A later folder can resurrect a retired contract no longer accepted by its predecessor."
			}
		]
	}
)
