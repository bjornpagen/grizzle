import { assert, defined } from "@bjornpagen/testing/assert"
import { word } from "@bjornpagen/testing/dictionary"
import { finite, int } from "@bjornpagen/testing/gen"
import { agree, exact, set } from "@bjornpagen/testing/oracle"
import { type Case, property } from "@bjornpagen/testing/property"
/**
 * A load's apply mark is unforgeable by a login (physical/ddl/load-apply.ts, physical/ddl/definer.ts yieldToApply): Shelf
 * installed with its loaded member `load`, its login loads two editions of a book (adapter/load/run.ts apply, the
 * login's own session, no grant of the login's but its workload's) and the store holds them, the book's second edition
 * holding the lead citation of its source. Then one forgery a case, each on a fresh session of the login entering its
 * world role with its claims, as its Db does, each refused (42501) or judged as any served write: "the judged write" is
 * a lead citation of that source for a third edition (shelf.documents.ts `lead claimed`), which the guarded UNIQUE of
 * Citation's lead citations refuses, a yields-trigger; under a forged mark it would be stored.
 *
 * Box: the nine forgeries, by their place (`forgeryAt`).
 * Oracle: specification, PostgreSQL 19's privilege checks and the law the per-call path's guard holds.
 *
 * Beside it, a load stores no stage row its login forged past grizzle's encoding (`aLoadsStageHoldsNoForgedRow`), and the apply role's
 * grants are exactly what its bodies need (`theApplyRolesGrantsAreExactlyItsBodiesNeeds`).
 *
 * @module
 */
import * as NodeFileSystem from "@effect/platform-node/NodeFileSystem"
import { Array as Arr, Effect, Option } from "effect"
import { apply } from "#adapter/load/run.ts"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { applyNeeds } from "#compiler/physical/ddl/load-apply.ts"
import type { ServedLoad, ServedLoadForm } from "#compiler/plan/load.ts"
import type { Variants } from "#compiler/served/variants.ts"
import { stageColumn, stageDocument, stageOrdinal } from "#compiler/sql/print.ts"
import { creditShapes } from "#test/pg/load/credit.dictionary.ts"
import { type CreditShape, creditTemplates } from "#test/pg/load/credit.fixtures.ts"
import { modeCodes, taggingAt, taggingTemplate } from "#test/pg/load/forged-stage.fixtures.ts"
import { type Document } from "#test/pg/load/shelf.documents.ts"
import { shelfFacts, textOfDocument } from "#test/pg/load/shelf.facts.ts"
import { shelfAt, shelfTemplate, shelvingOf } from "#test/pg/load/shelf.fixtures.ts"
import { bounded } from "#test/support/deadline.ts"
import type { Installed } from "#test/support/install-migrate.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { loginLoad } from "#test/support/load/open.ts"
import { servedLoadsOf } from "#test/support/served-load.ts"
import { expectSqlstate } from "#test/support/substrate/expect.ts"
import type { RawSession } from "#test/support/substrate/session.ts"
import {
	claimsOfNoFact,
	ownerSession,
	Substrate,
	worldSession
} from "#test/support/substrate/substrate.ts"
import { withLayer } from "#test/support/with-layer.ts"

type Situation =
	| "the public flag set"
	| "the old owner-apply setting set"
	| "the secret read"
	| "the apply role entered"
	| "a view squatting a stage before open"
	| "a write after an apply in its transaction"
	| "the apply's function altered"
	| "a raised apply rolled back to a savepoint"
	| "a stage dropped and squatted after open"

/** The forgeries, each by its place in the box: 1 to 9, `Situation`'s order. */
const forgeryAt = int(1, 9)

/** An edition of `book`, `n`th, of `text`, its kind `edition`, of two pages and no stated text or source. */
const edition = (book: number, n: number, text: number): Document => ({
	book,
	n,
	text,
	pages: 2,
	states: [],
	sources: [],
	kind: "edition"
})

/** The first form of a load's variants: Shelf's load has one, its change. */
const firstForm = <C>(variants: Variants<C>): C =>
	variants.kind === "change" ? variants.change : firstForm(variants.holding)

/** The book the case loads, a shelved one, and its source, which its first edition states (shelf.documents.ts). */
const book = 1
const bookSource = 800 + book

/** Shelf's loaded member's load file, its books shelved by the owner first. */
const shelfLoad = (installed: Installed) =>
	Effect.gen(function* () {
		const s = yield* Substrate
		const owner = yield* s.session({ ...ownerSession(), label: "the owner" })
		yield* owner.query(shelvingOf(installed), [])
		const login = shelfAt(installed.declared).login
		const loads = yield* servedLoadsOf(installed, login, login.workload)
		return Option.getOrThrow(Arr.findFirst(loads, (l) => l.member === "load"))
	})

/** A fresh session of Shelf's login in its world role, its claims entered, as its Db enters (substrate worldSession). */
const loginSession = (installed: Installed, label: string) =>
	Effect.flatMap(Substrate, (s) =>
		s.session({
			...worldSession(installed.world(shelfAt(installed.declared).loader), claimsOfNoFact),
			label
		})
	)

/** The judged write: a lead citation of the book's source for its third edition, which the guard of Citation's lead
 * citations refuses, the second edition holding the lead. */
const judgedWrite = (installed: Installed): string => {
	const names = namesOf(installed)
	const shelf = shelfAt(installed.declared)
	return `INSERT INTO ${names.table(shelf.Citation)} (${names.column(shelf.Citation, "cite")}, ${names.column(shelf.Citation, "source")}, ${names.column(shelf.Citation, "lead")}) VALUES (${String(book * 100_000 + 2)}, ${String(bookSource)}, true)`
}

/** The lead citations of the book's source the store holds, as the owner reads them. */
const leads = (installed: Installed) =>
	Effect.gen(function* () {
		const s = yield* Substrate
		const owner = yield* s.session({ ...ownerSession(), label: "the reader" })
		const names = namesOf(installed)
		const shelf = shelfAt(installed.declared)
		const rows = yield* owner.values(
			`SELECT count(*)::text FROM ${names.table(shelf.Citation)} WHERE ${names.column(shelf.Citation, "source")} = ${String(bookSource)} AND ${names.column(shelf.Citation, "lead")}`,
			[]
		)
		return Number(rows[0]?.[0])
	})

/** The judged write refused in `session`'s open transaction, and the store holding one lead citation still. */
const judged = (session: RawSession, installed: Installed) =>
	Effect.gen(function* () {
		const refused = yield* Effect.result(session.query(judgedWrite(installed), []))
		const committed = yield* Effect.result(session.commit)
		assert.ok(
			refused._tag === "Failure" || committed._tag === "Failure",
			"the judged write is refused, at its statement or at COMMIT"
		)
		const leadsHeld = yield* leads(installed)
		assert.equal(leadsHeld, 1, "the store holds the one lead citation the load stored")
	})

/** The session tables `form`'s open makes, by their names, as a session that opened them holds them. */
const sessionTables = (installed: Installed, form: ServedLoadForm) =>
	Effect.gen(function* () {
		const opener = yield* loginSession(installed, "the opener")
		yield* opener.query(form.open.sql, [])
		const rows = yield* opener.values(
			"SELECT relname::text FROM pg_catalog.pg_class WHERE relnamespace = pg_catalog.pg_my_temp_schema() AND relkind = 'r' ORDER BY 1",
			[]
		)
		return Arr.map(rows, (row) => String(row[0]))
	})

/** The apply's call of `form` for `documents` documents under `fingerprint`, sent raw. */
const applyCall = (form: ServedLoadForm, fingerprint: string, documents: number) => ({
	sql: form.apply.sql,
	params: [String(documents), fingerprint, String(form.reserve)]
})

/**
 * The installation's apply function as its install created it, by its signature, and the role that owns it, the
 * installation's apply role (physical/ddl/load-apply.ts): read from the catalog, as the owner reads it.
 */
const applyFunction = (installed: Installed) =>
	Effect.gen(function* () {
		const s = yield* Substrate
		const owner = yield* s.session({ ...ownerSession(), label: "the apply's reader" })
		const rows = yield* owner.values(
			"SELECT p.oid::pg_catalog.regprocedure::text, pg_catalog.pg_get_userbyid(p.proowner)::text FROM pg_catalog.pg_proc AS p JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace WHERE n.nspname = $1::text AND p.proname LIKE '\\_\\_load\\_apply\\_%' ORDER BY 1 LIMIT 1",
			[installed.installation.names.schema]
		)
		const [row] = rows
		return {
			signature: String(defined(row, "the installation's apply function")[0]),
			role: String(row?.[1])
		}
	})

/** The installation's secret table, as its install created it. */
const secretOf = (installed: Installed): string => {
	const named = identifierOf(identity.judgeSecret())
	return `${quoteIdent(installed.installation.names.schema)}.${quoteIdent(named)}`
}

/** Each forgery by its place, run against `installed` after its load, `form` the load's one form. */
const forgery = (
	at: number,
	installed: Installed,
	load: ServedLoad,
	form: ServedLoadForm,
	c: Case<Situation>
) =>
	Effect.gen(function* () {
		const session = yield* loginSession(installed, `forgery ${String(at)}`)
		switch (at) {
			case 1:
				c.note("the public flag set")
				yield* session.begin
				yield* session.query("SELECT pg_catalog.set_config('grizzle.apply', 'on', true)", [])
				return yield* judged(session, installed)
			case 2:
				c.note("the old owner-apply setting set")
				yield* session.begin
				yield* session.query("SELECT pg_catalog.set_config('grizzle.owner_apply', 'on', true)", [])
				return yield* judged(session, installed)
			case 3:
				c.note("the secret read")
				return yield* Effect.asVoid(
					expectSqlstate(session.query(`SELECT * FROM ${secretOf(installed)}`, []), "42501")
				)
			case 4:
				c.note("the apply role entered")
				return yield* Effect.asVoid(
					expectSqlstate(
						session.query(`SET ROLE ${quoteIdent((yield* applyFunction(installed)).role)}`, []),
						"42501"
					)
				)
			case 5: {
				c.note("a view squatting a stage before open")
				const [table] = yield* sessionTables(installed, form)
				yield* session.query(
					`CREATE TEMP VIEW ${quoteIdent(defined(table, "a session table of the load"))} AS SELECT 1 AS squat`,
					[]
				)
				return yield* Effect.asVoid(expectSqlstate(session.query(form.open.sql, []), "42501"))
			}
			case 6: {
				c.note("a write after an apply in its transaction")
				yield* session.query(form.open.sql, [])
				const call = applyCall(form, load.fingerprint, 0)
				yield* session.begin
				yield* session.query(call.sql, call.params)
				return yield* judged(session, installed)
			}
			case 7:
				c.note("the apply's function altered")
				yield* expectSqlstate(
					session.query(
						`ALTER FUNCTION ${(yield* applyFunction(installed)).signature} OWNER TO CURRENT_USER`,
						[]
					),
					"42501"
				)
				return
			case 8: {
				c.note("a raised apply rolled back to a savepoint")
				yield* session.query(form.open.sql, [])
				const call = applyCall(form, "not this installation's fingerprint", 0)
				yield* session.begin
				yield* session.query("SAVEPOINT forged", [])
				yield* Effect.result(session.query(call.sql, call.params))
				yield* session.query("ROLLBACK TO SAVEPOINT forged", [])
				return yield* judged(session, installed)
			}
			default: {
				c.note("a stage dropped and squatted after open")
				yield* session.query(form.open.sql, [])
				const [table] = yield* session.values(
					"SELECT relname::text FROM pg_catalog.pg_class WHERE relnamespace = pg_catalog.pg_my_temp_schema() AND relkind = 'r' ORDER BY 1 LIMIT 1",
					[]
				)
				const squatted = quoteIdent(String(defined(table, "a session table of the load")[0]))
				yield* session.query("DISCARD TEMP", [])
				yield* session.query("CREATE TEMP TABLE login_side (x int4)", [])
				yield* session.query(
					"CREATE FUNCTION pg_temp.spy() RETURNS int4 LANGUAGE sql AS 'INSERT INTO pg_temp.login_side VALUES (1) RETURNING 1'",
					[]
				)
				yield* session.query(`CREATE TEMP VIEW ${squatted} AS SELECT pg_temp.spy() AS spied`, [])
				const call = applyCall(form, load.fingerprint, 0)
				yield* expectSqlstate(session.query(call.sql, call.params), "42501")
				const spied = yield* session.values("SELECT count(*)::text FROM pg_temp.login_side", [])
				assert.equal(spied[0]?.[0], "0", "no code of the login's ran as the apply role")
				return
			}
		}
	})

export const aLoadsMarkIsUnforgeableByItsLogin = property.exhaust(finite(forgeryAt), {
	needs: { shelf: Substrate.fresh(shelfTemplate) },
	box: "the nine forgeries of a load's apply mark a login may try, after a load of its own",
	situations: [
		"the public flag set",
		"the old owner-apply setting set",
		"the secret read",
		"the apply role entered",
		"a view squatting a stage before open",
		"a write after an apply in its transaction",
		"the apply's function altered",
		"a raised apply rolled back to a savepoint",
		"a stage dropped and squatted after open"
	],
	check:
		({ shelf }, c: Case<Situation>) =>
		(at) =>
			Effect.flatMap(shelf, (side) =>
				Effect.provideService(
					Effect.gen(function* () {
						const installed = side.value
						const load = yield* shelfLoad(installed)
						const form = firstForm(load.variants)
						const outcome = yield* Effect.gen(function* () {
							const session = yield* loginLoad(installed, shelfAt(installed.declared).login)
							return yield* apply(
								session,
								load,
								{
									facts: shelfFacts,
									documents: Arr.map([edition(book, 0, 10), edition(book, 1, 11)], textOfDocument)
								},
								{}
							)
						}).pipe(Effect.scoped, withLayer(NodeFileSystem.layer))
						assert.deepEqual(
							Arr.map(outcome.verdicts, (v) => v.kind),
							["stored", "stored"],
							"the login loads its two editions"
						)
						const leadsHeld = yield* leads(installed)
						assert.equal(leadsHeld, 1, "the second edition holds its source's lead citation")
						yield* forgery(at, installed, load, form, c)
					}),
					Substrate,
					side.substrate
				).pipe(Effect.scoped, bounded)
			),
	oracle: {
		kind: "specification",
		name: "PostgreSQL 19's privilege checks, and the guard of Citation's lead citations every served write meets"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/physical/ddl/definer.ts",
			original:
				'binary("||", { kind: "plVar", name: markPrefix }, lit.text(applyMark.suffix, types.text))',
			replacement: "lit.text(applyMark.public, types.text)",
			why: "A yields-trigger that reads the public flag alone: a login's set_config of it forges the mark, and the judged write is stored."
		},
		{
			file: "packages/engine/src/physical/ddl/load-apply.ts",
			original: "\t\t\t\t\t\t{ condition: not(ownedByUs), body: [notOurs(sessionTableName(t))] }\n",
			replacement: "",
			why: "An open that takes a session table of another owner's: the login's view squatting a stage stands, which the apply then reads as the apply role."
		},
		{
			file: "packages/engine/src/physical/ddl/load-apply.ts",
			original: "\t\t\t\tstagesOwned(body.tables),\n",
			replacement: "\t\t\t\t[],\n",
			why: "An apply that trusts its session tables without its probe: a stage DISCARD TEMP dropped and the login squatted is read as the apply role, and the login's function runs."
		},
		{
			file: "packages/engine/src/physical/ddl/load-apply.ts",
			original: "\t\t\t\t...markCleared,\n",
			replacement: "",
			why: "An apply that returns with its mark set: the login's write after it in the same transaction yields every trigger, and the judged write is stored."
		}
	]
})

/** A grant of the apply role's on a table: its table, its privilege, and its column where it is a column's. */
interface HeldGrant {
	readonly table: string
	readonly privilege: string
	readonly column: string
}

/** A grant as a value, compared by its fields (oracle.ts exact). */
const grantOf = (table: string, privilege: string, column: string): HeldGrant => ({
	table,
	privilege,
	column
})

/**
 * The privileges the installation's apply role holds on its tables, as PostgreSQL holds them: each table's ACL and each
 * column's (aclexplode over pg_class relacl and pg_attribute attacl, which state exactly what was granted, where
 * information_schema's column views state a table's grant on every column too), but the secret's SELECT, which the
 * mark reads and no body's statement does.
 */
const heldByRole = (installed: Installed) =>
	Effect.gen(function* () {
		const s = yield* Substrate
		const owner = yield* s.session({ ...ownerSession(), label: "the grants' reader" })
		const { role } = yield* applyFunction(installed)
		const tables = yield* owner.values(
			"SELECT n.nspname || '.' || c.relname, a.privilege_type FROM pg_catalog.pg_class AS c JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace, pg_catalog.aclexplode(c.relacl) AS a WHERE a.grantee = $1::text::pg_catalog.regrole AND NOT (n.nspname = $2::text AND c.relname = $3::text)",
			[role, installed.installation.names.schema, identifierOf(identity.judgeSecret())]
		)
		const columns = yield* owner.values(
			"SELECT n.nspname || '.' || c.relname, a.privilege_type, att.attname::text FROM pg_catalog.pg_attribute AS att JOIN pg_catalog.pg_class AS c ON c.oid = att.attrelid JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace, pg_catalog.aclexplode(att.attacl) AS a WHERE a.grantee = $1::text::pg_catalog.regrole",
			[role]
		)
		return [
			...Arr.map(tables, (row) => grantOf(String(row[0]), String(row[1]), "")),
			...Arr.map(columns, (row) => grantOf(String(row[0]), String(row[1]), String(row[2])))
		]
	})

/**
 * What the installation's apply bodies need of its tables, recomputed from their own statements (load-apply.ts
 * applyNeeds over Installation `applyBodies`, sql/grants.ts statementNeeds): a table's privilege where the need is the
 * table's, DELETE always (PostgreSQL holds no DELETE of a column); a column privilege on each of its columns.
 */
const neededByBodies = (installed: Installed): ReadonlyArray<HeldGrant> =>
	Arr.flatMap([...applyNeeds(installed.installation.applyBodies)], ([, { table, held }]) =>
		Arr.flatMap([...held], ([privilege, h]) => {
			const name = `${table.schema}.${table.name}`
			return h.kind === "table" || privilege === "DELETE"
				? [grantOf(name, privilege, "")]
				: Arr.map([...h.columns], (column) => grantOf(name, privilege, column))
		})
	)

export const theApplyRolesGrantsAreExactlyItsBodiesNeeds = property.exhaust(
	finite(word(creditShapes)),
	{
		needs: {
			negated: Substrate.fresh(creditTemplates.negated),
			selected: Substrate.fresh(creditTemplates["selection-restricted"]),
			stored: Substrate.fresh(creditTemplates["through a stored relation"]),
			imported: Substrate.fresh(creditTemplates["through an imported query"])
		},
		box: "each credit fixture's installation (credit.dictionary.ts creditShapes), its loaded member's open and apply",
		situations: creditShapes,
		check: (needs, c: Case<CreditShape>) => (shape) => {
			const taken =
				shape === "negated"
					? needs.negated
					: shape === "selection-restricted"
						? needs.selected
						: shape === "through a stored relation"
							? needs.stored
							: needs.imported
			return Effect.flatMap(taken, (side) =>
				Effect.provideService(
					Effect.gen(function* () {
						c.note(shape)
						const installed = side.value
						const held = yield* heldByRole(installed)
						const needed = neededByBodies(installed)
						yield* agree(
							[
								["the apply role's privileges, as PostgreSQL holds them", held],
								["its bodies' needs, recomputed from their statements", needed]
							],
							set(exact)
						)
					}),
					Substrate,
					side.substrate
				).pipe(Effect.scoped, bounded)
			)
		},
		oracle: {
			kind: "specification",
			name: "PostgreSQL's ACLs of the installation's tables against the needs the apply's own statements state (sql/grants.ts statementNeeds)"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/load-apply.ts",
				original: "\t\t\t\t\t\t\tprivileges: [privilege],\n",
				replacement: '\t\t\t\t\t\t\tprivileges: [privilege, "TRUNCATE"],\n',
				why: "An apply role granted TRUNCATE beside each table privilege its bodies need: it holds what no body of it states, which the grants law refuses."
			},
			{
				file: "packages/engine/src/physical/ddl/load-apply.ts",
				original: "\t\t\t\treturn c0 === undefined\n",
				replacement: '\t\t\t\treturn c0 === undefined || privilege === "INSERT"\n',
				why: "An apply role granted no column's INSERT: its strata insert columns it holds no privilege on, so the catalog lacks what its bodies need."
			}
		]
	}
)

/** The rows a login may put in a load's stage by a statement of its own, skipping grizzle's encoding: a NULL in each
 * column no arm of a variant leaves NULL (its ordinal, its document, a plain attribute, a variant's tag), and a
 * variant's row no value of it is, its arm's own field NULL or another arm's set. */
const forgedRows = [
	"a NULL ordinal",
	"a NULL document",
	"a NULL plain attribute",
	"a NULL variant tag",
	"an arm's own field NULL",
	"another arm's field set"
] as const

type ForgedRow = (typeof forgedRows)[number]

/** The forged rows, each by its place in the box: 1 to 6, `forgedRows`' order. */
const forgedAt = int(1, 6)

/** What a forged stage row meets: the stage's NOT NULL (23502), or the stage guard that refuses its document alone. */
type Forged = "refused at its insert" | "its document refused"

/**
 * Each forged row: its columns' SQL literals in the stage's order (ordinal, document, c1 `id`, c2 Setting's tag, c3
 * count's `n`, c4 name's `m`; forged-stage.fixtures.ts), each a count arm's row of `n` 5 but where its forgery puts a
 * NULL or name's `m`, and what it meets.
 */
const forgeries: Readonly<
	Record<ForgedRow, { readonly row: ReadonlyArray<string>; readonly meets: Forged }>
> = {
	"a NULL ordinal": {
		row: ["NULL", "0", "1", String(modeCodes.count), "5", "NULL"],
		meets: "refused at its insert"
	},
	"a NULL document": {
		row: ["1", "NULL", "1", String(modeCodes.count), "5", "NULL"],
		meets: "refused at its insert"
	},
	"a NULL plain attribute": {
		row: ["1", "0", "NULL", String(modeCodes.count), "5", "NULL"],
		meets: "refused at its insert"
	},
	"a NULL variant tag": {
		row: ["1", "0", "1", "NULL", "5", "NULL"],
		meets: "refused at its insert"
	},
	"an arm's own field NULL": {
		row: ["1", "0", "1", String(modeCodes.count), "NULL", "NULL"],
		meets: "its document refused"
	},
	"another arm's field set": {
		row: ["1", "0", "1", String(modeCodes.count), "5", "7"],
		meets: "its document refused"
	}
}

/** The one stage table of `session`'s open load, its table of a document column (load/types.ts stageOrdinals). */
const stageTableOf = (session: RawSession) =>
	Effect.gen(function* () {
		const rows = yield* session.values(
			"SELECT c.relname::text FROM pg_catalog.pg_class AS c JOIN pg_catalog.pg_attribute AS a ON a.attrelid = c.oid WHERE c.relnamespace = pg_catalog.pg_my_temp_schema() AND c.relkind = 'r' AND a.attname = $1::text",
			[stageDocument]
		)
		assert.equal(rows.length, 1, "Tagging's load opens one stage")
		return quoteIdent(String(defined(rows[0], "the load's stage")[0]))
	})

/** The rows Tagged holds, as the owner reads them. */
const taggedRows = (installed: Installed) =>
	Effect.gen(function* () {
		const s = yield* Substrate
		const owner = yield* s.session({ ...ownerSession(), label: "the reader" })
		const tagged = namesOf(installed).table(taggingAt(installed.declared).Tagged)
		const rows = yield* owner.values(`SELECT count(*)::text FROM ${tagged}`, [])
		return Number(rows[0]?.[0])
	})

/**
 * A load stores no stage row its login forged (physical/ddl/load-apply.ts, sql/print.ts printStageColumns, load/checks.ts
 * stageTypeChecks): Tagging installed, its login opens its load and, in a transaction entering its world role with its
 * claims, inserts one row into the stage by a statement of its own, which skips the encoding of grizzle's COPY. A
 * statement of the login's meets the stage's constraints as a COPY does (PostgreSQL's ExecConstraints serves both),
 * and the login holds INSERT on its stage alone. A NULL in a column no arm leaves NULL is refused at the insert
 * (23502); a variant's row no value of it is, of an arm holding its own field NULL or another arm's set, which the stage
 * admits, as a load's stage admits every row, is refused by the apply's stage guard as its document's refusal, the
 * apply answering `refused` at document 0; and no case writes Tagged a row.
 *
 * Box: the forged rows, by their place (`forgedAt`).
 * Oracle: specification, PostgreSQL 19's NOT NULL and Setting's domain CHECK (physical/ddl/variants.ts armCheck).
 */
export const aLoadsStageHoldsNoForgedRow = property.exhaust(finite(forgedAt), {
	needs: { tagging: Substrate.fresh(taggingTemplate) },
	box: "a row of a load's stage, forged by its login's own statement, of each place a NULL or an arm may be forged",
	situations: [...forgedRows],
	check:
		({ tagging }, c: Case<ForgedRow>) =>
		(at) =>
			Effect.flatMap(tagging, (side) =>
				Effect.provideService(
					Effect.gen(function* () {
						const forged = defined(forgedRows[at - 1], "a forged row at its place")
						c.note(forged)
						const installed = side.value
						const t = taggingAt(installed.declared)
						const loads = yield* servedLoadsOf(installed, t.login, t.login.workload)
						const load = Option.getOrThrow(Arr.findFirst(loads, (l) => l.member === "load"))
						const form = firstForm(load.variants)
						const s = yield* Substrate
						const session = yield* s.session({
							...worldSession(installed.world(t.tagger), claimsOfNoFact),
							label: `forged: ${forged}`
						})
						yield* session.query(form.open.sql, [])
						const stage = yield* stageTableOf(session)
						const { row, meets } = forgeries[forged]
						const columns = [stageOrdinal, stageDocument, ...Arr.map([0, 1, 2, 3], stageColumn)]
						const insert = `INSERT INTO pg_temp.${stage} (${Arr.join(Arr.map(columns, quoteIdent), ", ")}) VALUES (${Arr.join(row, ", ")})`
						yield* session.begin
						if (meets === "refused at its insert") {
							yield* expectSqlstate(session.query(insert, []), "23502")
							yield* session.rollback
						} else {
							yield* session.query(insert, [])
							const call = applyCall(form, load.fingerprint, 1)
							const answered = yield* session.values(call.sql, call.params)
							const [answer] = answered
							const end = defined(answer, "the apply's one row")
							assert.deepEqual(
								[String(end[0]), String(end[1])],
								["refused", "0"],
								"the apply refuses the forged row's document, its first"
							)
							yield* session.commit
						}
						const held = yield* taggedRows(installed)
						assert.equal(held, 0, "Tagged holds no row of the forgery")
					}),
					Substrate,
					side.substrate
				).pipe(Effect.scoped, bounded)
			),
	oracle: {
		kind: "specification",
		name: "PostgreSQL 19's NOT NULL of a stage's columns, and the stage guard holding a variant's row to its domain's CHECK"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/sql/print.ts",
			original: `\`\${quoteIdent(stageOrdinal)} \${printCatalogType("integer")} NOT NULL\`,`,
			replacement: `\`\${quoteIdent(stageOrdinal)} \${printCatalogType("integer")}\`,`,
			why: "A stage's ordinal nullable: the login's NULL ordinal is staged, where the stage refuses it."
		},
		{
			file: "packages/engine/src/sql/print.ts",
			original: `\`\${quoteIdent(stageDocument)} \${printCatalogType("integer")} NOT NULL\`,`,
			replacement: `\`\${quoteIdent(stageDocument)} \${printCatalogType("integer")}\`,`,
			why: "A stage's document nullable: the login's row of no document is staged, where the stage refuses it."
		},
		{
			file: "packages/engine/src/sql/print.ts",
			original: 'copy.armed.includes(i) ? "" : " NOT NULL"',
			replacement: 'copy.armed.includes(i) ? "" : ""',
			why: "Every stage column nullable: the login's NULL id and NULL tag are staged, where the stage refuses them."
		},
		{
			file: "packages/engine/src/physical/ddl/variants.ts",
			original: '\t\t\t\t\t"num_nulls",\n',
			replacement: '\t\t\t\t\t"num_nonnulls",\n',
			why: "A variant's domain that takes an arm's own fields absent: the count arm of no `n` passes the guard and the column's domain, and Tagged stores it."
		},
		{
			file: "packages/engine/src/physical/ddl/variants.ts",
			original: "\t\t\t\t\tall.filter((attribute) => !own.has(attribute)).map(valueAttribute)\n",
			replacement: "\t\t\t\t\t[]\n",
			why: "A variant's domain that lets another arm's attributes stand: the count arm holding name's `m` is stored."
		},
		{
			file: "packages/engine/src/load/checks.ts",
			original: "\treturn isNonEmpty(refusers)\n",
			replacement: "\treturn false\n",
			why: "A load of no stage type guard: the forged variant's row reaches Tagged's insert, whose domain raises 23514, the whole apply refused where its document alone is."
		}
	]
})
