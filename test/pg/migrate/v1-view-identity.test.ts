/**
 * V1's crossing keeps every view over a carried stored derived relation as the same PostgreSQL object, restated by the
 * target's own body (V1-DDL's contract: CREATE OR REPLACE VIEW of the view the target holds at its identity, after the
 * table moves and the schema renames, in the crossing's one transaction).
 *
 * Each case installs the QTI-shaped installation (v1-adoption.fixtures.ts) at a keyless pin, populated in every level,
 * whose stored derived relation Weights is read whole through a view, and, where the case says so, a view of the
 * operator's own over that view, in a schema of its own (a dependent PostgreSQL keeps by OID). It then adopts it as V1
 * does (generate under the declared login renames, check, migrate, drift), and holds against the same model installed
 * fresh at this grizzle under another key, loaded with the same facts:
 *
 * - **The same view.** Each view over a carried stored table is the same object by OID, with the same owner and the
 *   same privileges by grantee OID, and reads the rows it read.
 * - **Its dependents.** The operator's view over it still reads, and reads the rows it read.
 * - **The target's body.** pg_get_viewdef of each such view is a fresh installation's, the key and digests set apart,
 *   and its rows are the fresh installation's.
 * - **Captures.** Every capture trigger's arguments name its held twin in the internals schema of the key,
 *   `"__grizzle_<key>"."held_*"`, a function that stands there; and an update and a delete of a captured table run through
 *   its capture triggers.
 * - **At rest.** A second migrate writes no catalog row of the installation and no ledger row, and drift is clean.
 *
 * Oracle: PostgreSQL's catalog by OID before and after, and a fresh installation of the same model and facts.
 */
import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Order, String as Str } from "effect"
import { fromEngine } from "#adapter/engine.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import {
	adoptedModelOf,
	adoptedLevels,
	adoptedWorkspace,
	installedAtPin,
	type KeylessPin,
	keylessPins,
	letterKey,
	loginRenames,
	ranOk,
	rowsOf,
	schemasOf
} from "#test/pg/migrate/v1-adoption.fixtures.ts"
import { repoRoot } from "#test/support/files.ts"
import { generatedDrafting } from "#test/support/install-migrate.ts"
import { parsedKey } from "#test/support/kernel/key.ts"
import { fromEmpty, noDeclarations } from "#test/support/migrate/kit.ts"
import { factStatements } from "#test/support/oracle/install/load.ts"
import { transaction } from "#test/support/oracle/install/transaction.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** Whether the case adds a view of the operator's own over each carried view before the crossing. */
const dependents = ["with a view over it", "no view over it"] as const

type Dependent = (typeof dependents)[number]

type ViewFeature = KeylessPin | Dependent

/**
 * A name of an installation's catalog with its key and every digest set aside: the key as `$K`, and each word of ten
 * letters and digits (a whole-view schema's or a stored table's digest, derived from the key) as `$D`.
 */
const keyless =
	(key: string) =>
	(text: string): string =>
		Str.replaceAll(/(^|[_."])[a-z0-9]{10}(?=$|[_."])/g, "$1$$D")(Str.replaceAll(key, "$K")(text))

/**
 * Each view of `schemas` whose body reads a stored derived relation's table (`stored_` in its name, or `__stored_`
 * before the crossing): its OID, its name, its owner's OID, its privileges by grantee OID, its body and its rows as text,
 * sorted.
 */
const storedViews = (schemas: ReadonlyArray<string>) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const views = yield* substrate.admin.queryValues(
			`SELECT c.oid::pg_catalog.text, pg_catalog.format('%I.%I', n.nspname, c.relname), c.relowner::pg_catalog.text,
				COALESCE((SELECT pg_catalog.string_agg(a.grantee::pg_catalog.text || ':' || a.privilege_type || ':' || a.is_grantable::pg_catalog.text, ',' ORDER BY 1) FROM pg_catalog.aclexplode(c.relacl) AS a), ''),
				pg_catalog.pg_get_viewdef(c.oid)
			FROM pg_catalog.pg_class AS c JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
			WHERE n.nspname = ANY ($1::pg_catalog.text[]) AND c.relkind = 'v'
				AND EXISTS (SELECT FROM pg_catalog.pg_depend AS d JOIN pg_catalog.pg_rewrite AS w ON w.oid = d.objid
					JOIN pg_catalog.pg_class AS t ON t.oid = d.refobjid
					WHERE w.ev_class = c.oid AND t.relkind = 'r' AND t.relname LIKE '%stored\\_%')
			ORDER BY 2`,
			[schemas]
		)
		return yield* Effect.forEach(views, ([oid, name, owner, grants, body]) =>
			Effect.map(
				substrate.admin.query(`SELECT v::pg_catalog.text AS row FROM ${String(name)} AS v`, []),
				(read) => ({
					oid: String(oid),
					name: String(name),
					owner: String(owner),
					grants: String(grants),
					body: String(body),
					rows: Arr.sort(
						Arr.map(read.rows, (r) => String(r["row"])),
						Order.String
					)
				})
			)
		)
	})

/** A dependent view's rows as text, sorted. */
const rowsOfView = (name: string) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const read = yield* substrate.admin.query(
			`SELECT v::pg_catalog.text AS row FROM ${name} AS v`,
			[]
		)
		return Arr.sort(
			Arr.map(read.rows, (r) => String(r["row"])),
			Order.String
		)
	})

/**
 * Every capture trigger of the tables of `schemas` whose arguments name a held table: its table and its arguments, each
 * as text.
 */
const captures = (schemas: ReadonlyArray<string>) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const rows = yield* substrate.admin.queryValues(
			`SELECT t.tgrelid::pg_catalog.regclass::pg_catalog.text, t.tgname::pg_catalog.text,
				pg_catalog.encode(t.tgargs, 'escape')
			FROM pg_catalog.pg_trigger AS t JOIN pg_catalog.pg_class AS c ON c.oid = t.tgrelid
				JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
			WHERE n.nspname = ANY ($1::pg_catalog.text[]) AND NOT t.tgisinternal
				AND pg_catalog.encode(t.tgargs, 'escape') LIKE '%held%'
			ORDER BY 1, 2`,
			[schemas]
		)
		return Arr.map(rows, ([table, name, args]) => ({
			table: String(table),
			name: String(name),
			args: Arr.filter(Str.split(String(args), "\\000"), Str.isNonEmpty)
		}))
	})

/** Every catalog row of `schemas`' objects by its xmin: what a migrate that runs DDL over them writes again. */
const catalogWrites = (schemas: ReadonlyArray<string>) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const rows = yield* substrate.admin.queryValues(
			`WITH ns AS (SELECT n.oid, n.xmin FROM pg_catalog.pg_namespace AS n WHERE n.nspname = ANY ($1::pg_catalog.text[])),
			rel AS (SELECT c.oid, c.xmin FROM pg_catalog.pg_class AS c WHERE c.relnamespace IN (SELECT oid FROM ns))
			SELECT 'namespace ' || oid::pg_catalog.text, xmin::pg_catalog.text FROM ns
			UNION ALL SELECT 'class ' || oid::pg_catalog.text, xmin::pg_catalog.text FROM rel
			UNION ALL SELECT 'rewrite ' || w.oid::pg_catalog.text, w.xmin::pg_catalog.text FROM pg_catalog.pg_rewrite AS w WHERE w.ev_class IN (SELECT oid FROM rel)
			UNION ALL SELECT 'trigger ' || t.oid::pg_catalog.text, t.xmin::pg_catalog.text FROM pg_catalog.pg_trigger AS t WHERE t.tgrelid IN (SELECT oid FROM rel)
			UNION ALL SELECT 'function ' || p.oid::pg_catalog.text, p.xmin::pg_catalog.text FROM pg_catalog.pg_proc AS p WHERE p.pronamespace IN (SELECT oid FROM ns)
			ORDER BY 1`,
			[schemas]
		)
		return Arr.map(rows, ([what, xmin]) => `${String(what)} ${String(xmin)}`)
	})

/** The ledger's rows of the installation of `key`, as text, sorted. */
const ledgerOf = (key: string) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const tables = yield* substrate.admin.queryValues(
			`SELECT c.oid::pg_catalog.regclass::pg_catalog.text FROM pg_catalog.pg_class AS c JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace WHERE n.nspname = $1 AND c.relkind = 'r' AND c.relname LIKE '%ledger%' ORDER BY 1`,
			[`__grizzle_${key}`]
		)
		assert.ok(tables.length > 0, `the ledger of ${key} stands in __grizzle_${key}`)
		return yield* Effect.forEach(tables, ([table]) =>
			Effect.map(
				substrate.admin.query(`SELECT t::pg_catalog.text AS row FROM ${String(table)} AS t`, []),
				(read) =>
					[
						String(table),
						Arr.sort(
							Arr.map(read.rows, (r) => String(r["row"])),
							Order.String
						)
					] as const
			)
		)
	})

/**
 * `dml` run over a captured table through its capture triggers, in a DO block that raises once it ran, so nothing
 * commits: true where it ran, the refusal's text otherwise.
 */
const runsThrough = (dml: string) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const ran = yield* Effect.flip(
			substrate.admin.query(`DO $probe$ BEGIN ${dml}; RAISE EXCEPTION 'dml ran'; END $probe$`, [])
		)
		const text = Formatter.format(ran)
		assert.ok(Str.includes("dml ran")(text), `${dml} runs through its capture triggers: ${text}`)
	})

/** The functions of the schema `schema` named `name`, by their OIDs as text. */
const functionsNamed = (schema: string, name: string) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const rows = yield* substrate.admin.queryValues(
			`SELECT p.oid::pg_catalog.text FROM pg_catalog.pg_proc AS p JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace WHERE n.nspname = $1 AND p.proname = $2`,
			[schema, name]
		)
		return Arr.map(rows, (r) => String(r[0]))
	})

const viewCase = (pin: KeylessPin, dependent: Dependent, c: Case<ViewFeature>) =>
	Effect.gen(function* () {
		c.note(pin)
		c.note(dependent)
		const substrate = yield* Substrate
		const caFile = substrate.cluster.tls.caFile
		const old = yield* installedAtPin(pin, "rows in every level")
		const oldSchemas = yield* schemasOf(old.key)
		const before = yield* storedViews(oldSchemas)
		assert.ok(
			before.length > 0,
			`the pin installed a view over a stored derived relation's table in ${Arr.join(oldSchemas, ", ")}`
		)
		const depSchema = `${old.key}deps`
		const dependentsOf = new Map<string, string>()
		if (dependent === "with a view over it") {
			yield* substrate.admin.query(`CREATE SCHEMA ${quoteIdent(depSchema)}`, [])
			yield* Effect.addFinalizer(() =>
				Effect.orDie(
					substrate.admin.query(`DROP SCHEMA IF EXISTS ${quoteIdent(depSchema)} CASCADE`, [])
				)
			)
			for (const [i, v] of before.entries()) {
				const name = `${quoteIdent(depSchema)}.${quoteIdent(`over_${i}`)}`
				yield* substrate.admin.query(`CREATE VIEW ${name} AS SELECT * FROM ${v.name}`, [])
				dependentsOf.set(v.oid, name)
			}
		}
		const dependentRows = new Map<string, ReadonlyArray<string>>()
		for (const [oid, name] of dependentsOf) {
			const rows = yield* rowsOfView(name)
			dependentRows.set(oid, rows)
		}

		const ws = yield* adoptedWorkspace(old.key, {
			kind: "copied",
			from: `${old.workspace}/migrations`
		})
		yield* ranOk(repoRoot, ws, ["generate", ...loginRenames], "adopting", caFile)
		yield* ranOk(repoRoot, ws, ["check"], "adopting", caFile)
		yield* ranOk(repoRoot, ws, ["migrate", "--former-role-prefix", old.prefix], "adopting", caFile)
		yield* ranOk(repoRoot, ws, ["drift"], "adopting", caFile)

		const newSchemas = yield* schemasOf(old.key)
		const after = yield* storedViews(newSchemas)
		const afterByOid = new Map(Arr.map(after, (v) => [v.oid, v] as const))
		for (const b of before) {
			const a = afterByOid.get(b.oid)
			assert.ok(
				a !== undefined,
				`the view ${b.name} (OID ${b.oid}) is the same object after the crossing, among ${Arr.join(
					Arr.map(after, (v) => `${v.name} (${v.oid})`),
					", "
				)}`
			)
			assert.equal(a.owner, b.owner, `${b.name} keeps its owner, by OID`)
			assert.equal(a.grants, b.grants, `${b.name} keeps its privileges, by grantee OID`)
			assert.deepEqual(a.rows, b.rows, `${b.name} reads the rows it read`)
			const dep = dependentsOf.get(b.oid)
			if (dep !== undefined) {
				const depRows = yield* rowsOfView(dep)
				assert.deepEqual(
					[...depRows],
					[...defined(dependentRows.get(b.oid), "the dependent's rows before")],
					`the view over ${b.name}, ${dep}, still reads the rows it read`
				)
			}
		}

		const freshKey = yield* letterKey("fresh")
		const freshWs = yield* adoptedWorkspace(freshKey, { kind: "empty" })
		yield* ranOk(repoRoot, freshWs, ["generate"], "fresh", caFile)
		yield* ranOk(repoRoot, freshWs, ["migrate"], "fresh", caFile)
		const { schema, logins } = adoptedModelOf(adoptedLevels(freshKey, "kept"))
		const freshPlan = yield* Effect.map(
			generatedDrafting(
				{ schema, logins, declarations: noDeclarations },
				{ key: parsedKey(freshKey), previous: fromEmpty, step: 1 }
			),
			(drafted) => drafted.plan
		)
		yield* Effect.flatMap(
			fromEngine(
				factStatements(freshPlan, {
					Item: Arr.map(rowsOf["rows in every level"].items, (i) => ({ ...i })),
					Note: Arr.map(rowsOf["rows in every level"].notes, (n) => ({ ...n }))
				})
			),
			(statements) => transaction(substrate.admin, statements)
		)
		const freshSchemas = yield* schemasOf(freshKey)
		const fresh = yield* storedViews(freshSchemas)
		const freshByName = new Map(Arr.map(fresh, (v) => [keyless(freshKey)(v.name), v] as const))
		for (const a of after) {
			const f = defined(
				freshByName.get(keyless(old.key)(a.name)),
				`${a.name}'s counterpart in the fresh installation, among ${Arr.join([...freshByName.keys()], ", ")}`
			)
			assert.equal(
				keyless(old.key)(a.body),
				keyless(freshKey)(f.body),
				`${a.name}'s body (pg_get_viewdef) is a fresh installation's`
			)
			assert.deepEqual(a.rows, f.rows, `${a.name} reads a fresh installation's rows`)
		}

		const captured = yield* captures(newSchemas)
		assert.ok(captured.length > 0, "the installation holds capture triggers over its tables")
		const internals = `"__grizzle_${old.key}"`
		for (const t of captured) {
			const held = Arr.filter(t.args, Str.includes("held"))
			assert.ok(held.length > 0, `${t.name} on ${t.table} names a held table`)
			for (const h of held) {
				assert.ok(
					Str.startsWith(`${internals}.`)(h) && Str.includes(`"held_`)(h),
					`${t.name} on ${t.table} names its held table ${h} in ${internals}, as held_*`
				)
			}
		}
		for (const t of captured) {
			for (const h of Arr.filter(t.args, Str.includes("held"))) {
				const quoted = defined(/"held_[^"]*"$/.exec(h)?.[0], `the held function's name in ${h}`)
				const name = Str.slice(1, -1)(quoted)
				const found = yield* functionsNamed(`__grizzle_${old.key}`, name)
				assert.ok(
					found.length > 0,
					`${t.name} on ${t.table} names ${h}, a function standing in ${internals}`
				)
			}
		}
		const probe = defined(captured[0], "a capture trigger")
		const column = yield* Effect.map(
			substrate.admin.queryValues(
				`SELECT pg_catalog.quote_ident(a.attname) FROM pg_catalog.pg_attribute AS a WHERE a.attrelid = $1::pg_catalog.regclass AND a.attnum > 0 AND NOT a.attisdropped AND a.attgenerated = '' ORDER BY a.attnum LIMIT 1`,
				[probe.table]
			),
			(rows) => String(defined(rows[0], "a written column")[0])
		)
		yield* runsThrough(`UPDATE ${probe.table} SET ${column} = ${column}`)
		yield* runsThrough(`DELETE FROM ${probe.table}`)

		const ledger = yield* ledgerOf(old.key)
		const written = yield* catalogWrites(newSchemas)
		const again = yield* ranOk(repoRoot, ws, ["migrate"], "at rest", caFile)
		const writtenAgain = yield* catalogWrites(newSchemas)
		assert.deepEqual(
			writtenAgain,
			written,
			`a migrate at rest writes no catalog row of the installation: ${again.stdout}`
		)
		const ledgerAgain = yield* ledgerOf(old.key)
		assert.deepEqual(ledgerAgain, ledger, "a migrate at rest records no ledger row")
		yield* ranOk(repoRoot, ws, ["drift"], "at rest", caFile)
	}).pipe(Effect.scoped)

/** V1's crossing keeps every view over a carried stored relation as the same object, of the target's body, its
 * dependents, privileges and rows intact, its captures writing to the key's internals, and is then at rest. */
export const v1CrossingKeepsEveryViewOverACarriedStoredRelationAsTheSameObjectOfTheTargetsBody =
	property.exhaust(
		finite((source) => ({
			pin: source.draw(element(keylessPins)),
			dependent: source.draw(element(dependents))
		})),
		{
			needs: { caseSubstrate: Substrate.fresh(baseSubstrate) },
			situations: [...keylessPins, ...dependents],
			box: "an installation at 2248ec04 or 11b84f98 holding rows in every level, with or without a view of the operator's over each view over its stored derived relation, adopted then migrated at rest",
			check:
				({ caseSubstrate }, c: Case<ViewFeature>) =>
				({ pin, dependent }: { readonly pin: KeylessPin; readonly dependent: Dependent }) =>
					Effect.provideServiceEffect(
						viewCase(pin, dependent, c),
						Substrate,
						Effect.map(caseSubstrate, (taken) => taken.substrate)
					),
			oracle: {
				kind: "postgresql",
				name: "PostgreSQL's catalog by OID before and after, and a fresh installation of the same model and facts"
			},
			kept: [],
			kills: []
		}
	)
