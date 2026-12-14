/**
 * V1 adopts an installation drafted before installation keys, holding data, in place, and is then at rest.
 *
 * Each case installs the QTI-shaped installation (v1-adoption.fixtures.ts) at a grizzle commit that drafted keyless
 * snapshots (keylessPins: 2248ec04, PS-1280's pin, and 11b84f98, main's last before keys), by that commit's command line,
 * under an allocated role prefix as PS-1280's is under `timeback`, populates it there, then repins: this grizzle's
 * `generate` over the same committed directory, under the key its sealed record's root level names, which is the
 * directory's name, every login renamed by a declared rename; then `check`, `migrate` and `drift`, which pass.
 *
 * - **In place, to the target.** Every schema, table, sequence, view and role the pin installed is the same PostgreSQL
 *   object after the adoption, by OID, renamed or not: its owner is the same role by OID and every table holds the rows
 *   it held. Its privileges are the target's, least privilege winning: every privilege a fresh installation grants is
 *   held, by grantee OID, and every one the pin granted that the target does not (a root level's USAGE a login held
 *   before keys) is revoked, and no other.
 * - **A fresh installation's catalog.** The adopted installation's catalog, grants and published tables among it, is a
 *   fresh installation's of the same model under another key at this grizzle, loaded with the same facts, and every
 *   table's rows are that installation's (support.ts sameCatalog).
 * - **At rest.** `migrate` run again applies nothing: no DDL command runs over the installation (no catalog row of it
 *   is written again: catalogWrites), the ledger holds the rows it held, and the catalog, every name, OID, owner, privilege and row, is unchanged.
 * - **Declared level renames.** Under the approved map's shape (QTI-V1-NAMES: Qti to Content, QtiTraits to Traits,
 *   TimebackLists to Lists, each declared `--rename %Old=%New`), every level's schema the pin installed stands, by
 *   OID, as `<key>_<level>`: the root renamed, `<key>_traits` under the name it had, `timeback_lists` renamed.
 * - **No ownership by directory.** A committed directory whose name is not the key its record's root names (the pin's
 *   history copied under another key) is refused by `generate` naming both, and nothing changes: not the directory, not
 *   the database.
 *
 * Oracle: PostgreSQL's catalog by OID before and after, and a fresh installation at this grizzle of the same model and
 * facts.
 */
import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import {
	Array as Arr,
	Effect,
	FileSystem,
	Option,
	Order,
	Record as Rec,
	String as Str
} from "effect"
import { fromEngine } from "#adapter/engine.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import {
	adoptedLevels,
	adoptedModelOf,
	adoptedWorkspace,
	adoptedWorkspaceNamed,
	installedAtPinNamed,
	levelRenames,
	type Naming,
	pinnedLevels,
	letterKey,
	type KeylessPin,
	keylessPins,
	loginRenames,
	type Population,
	populations,
	ran,
	ranOk,
	rolesLedBy,
	rowsOf,
	schemasOf,
	standing,
	type Standing,
	timebackLogins
} from "#test/pg/migrate/v1-adoption.fixtures.ts"
import { repoRoot } from "#test/support/files.ts"
import { generatedDrafting } from "#test/support/install-migrate.ts"
import { parsedKey } from "#test/support/kernel/key.ts"
import { fromEmpty, noDeclarations } from "#test/support/migrate/kit.ts"
import { factStatements } from "#test/support/oracle/install/load.ts"
import { transaction } from "#test/support/oracle/install/transaction.ts"
import { sameCatalog } from "#test/support/pg/migrate/support.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** How a case meets V1 after the pin installed its installation. */
const paths = [
	"adopted, then migrated again at rest",
	"adopted under the approved map's level renames, then migrated again at rest",
	"a directory not named by its record's root, refused"
] as const

/** How a path names the installation's levels (v1-adoption.fixtures.ts namings). */
const namingOf = (path: AdoptionPath): Naming =>
	path === "adopted under the approved map's level renames, then migrated again at rest"
		? "approved map"
		: "kept"

type AdoptionPath = (typeof paths)[number]

type AdoptionFeature = KeylessPin | Population | AdoptionPath

/** The facts a fresh installation is loaded with: the population, by relation. */
const factsOf = (population: Population) => ({
	Item: Arr.map(rowsOf[population].items, (i) => ({ ...i })),
	Note: Arr.map(rowsOf[population].notes, (n) => ({ ...n }))
})

/** This grizzle's plan of the model under `key` with its levels as `naming` names them at V1, drafted from nothing. */
const planOf = (key: string, naming: Naming) => {
	const { schema, logins } = adoptedModelOf(adoptedLevels(key, naming))
	return Effect.map(
		generatedDrafting(
			{ schema, logins, declarations: noDeclarations },
			{ key: parsedKey(key), previous: fromEmpty, step: 1 }
		),
		(drafted) => drafted.plan
	)
}

/** The names the roles of OIDs `oids` stand under now, those that exist. */
const rolesByOid = (oids: ReadonlyArray<string>) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const rows = yield* substrate.admin.queryValues(
			"SELECT r.rolname::pg_catalog.text FROM pg_catalog.pg_roles AS r WHERE r.oid = ANY ($1::pg_catalog.oid[]) ORDER BY 1",
			[oids]
		)
		return Arr.map(rows, (r) => String(r[0]))
	})

/** Every role's name by its OID, as text, PUBLIC's (0) as `public`: what a grant's grantee OID names. */
const roleNames = Effect.gen(function* () {
	const substrate = yield* Substrate
	const rows = yield* substrate.admin.queryValues(
		"SELECT r.oid::pg_catalog.text, r.rolname::pg_catalog.text FROM pg_catalog.pg_roles AS r UNION ALL SELECT '0', 'public'",
		[]
	)
	return new Map(Arr.map(rows, ([oid, name]) => [String(oid), String(name)] as const))
})

/**
 * A name of an installation's catalog under the key `key` with the key and every digest set aside: the key as `$K`, and
 * each word of ten letters and digits of each dotted part (a whole-view schema's or a hashed role's digest, which its
 * key's name derives) as `$D`, so an object or role of one installation names the same thing as its counterpart in another.
 */
const keyless =
	(key: string) =>
	(name: string): string =>
		Arr.join(
			Arr.map(Str.split(Str.replaceAll(key, "$K")(name), "."), (part) =>
				Arr.join(
					Arr.map(Str.split(part, "_"), (word) =>
						word.length === 10 && word !== "$K" ? "$D" : word
					),
					"_"
				)
			),
			"."
		)

/** An object's grants (Standing `grants`), each `<grantee OID>:<privilege>:<grantable>`, none for an empty list. */
const grantsOf = (grants: string): ReadonlyArray<string> =>
	Arr.filter(Str.split(grants, ","), Str.isNonEmpty)

/** A grant (grantsOf) with its grantee named by `names` and set apart from its key (keyless). */
const namedGrant = (names: ReadonlyMap<string, string>, key: string) => (grant: string) => {
	const [grantee, ...rest] = Str.split(grant, ":")
	const name = defined(names.get(defined(grantee, "a grantee")), `the role of OID ${grantee}`)
	return Arr.join([keyless(key)(name), ...rest], ":")
}

/**
 * The adoption carried every object and role the pin installed (`before`) in place, to the target: each is the same
 * object by OID after it (`after`), with the same owner by OID and the rows it held; and the privileges it grants are the
 * target's, a fresh installation's (`fresh`, under `freshKey`), least privilege winning over what the pin granted:
 *
 * - every privilege the target grants on an object is held on its adopted counterpart, by grantee OID;
 * - every privilege the pin granted that the target does not is revoked, and no other is.
 *
 * An object and its counterpart in the fresh installation are the ones of one name with each key set aside (keyless).
 */
const carriedInPlace = (
	before: Standing,
	after: Standing,
	fresh: Standing,
	keys: { readonly adopted: string; readonly fresh: string },
	names: ReadonlyMap<string, string>
) => {
	const afterByOid = new Map(Arr.map(after.held, (h) => [h.oid, h] as const))
	const freshByName = new Map(
		Arr.map(fresh.held, (h) => [`${h.kind} ${keyless(keys.fresh)(h.name)}`, h] as const)
	)
	const adoptedGrant = namedGrant(names, keys.adopted)
	const freshGrant = namedGrant(names, keys.fresh)
	for (const b of before.held) {
		const a = afterByOid.get(b.oid)
		assert.ok(
			a !== undefined,
			`${b.kind} ${b.name} (OID ${b.oid}) is the same object after the adoption`
		)
		assert.equal(a.owner, b.owner, `${b.kind} ${b.name} keeps its owner, by OID`)
		if (a.kind === "role") {
			continue
		}
		const counterpart = defined(
			freshByName.get(`${a.kind} ${keyless(keys.adopted)(a.name)}`),
			`${a.kind} ${a.name}'s counterpart in the fresh installation, ${a.kind} ${keyless(keys.adopted)(a.name)}, among ${Arr.join([...freshByName.keys()], ", ")}`
		)
		const target = new Set(Arr.map(grantsOf(counterpart.grants), freshGrant))
		const held = new Set(grantsOf(a.grants))
		for (const g of grantsOf(counterpart.grants)) {
			const named = freshGrant(g)
			assert.ok(
				Arr.some(grantsOf(a.grants), (h) => adoptedGrant(h) === named),
				`${a.kind} ${a.name} holds the target's grant ${named}`
			)
		}
		for (const g of grantsOf(b.grants)) {
			const named = adoptedGrant(g)
			assert.equal(
				held.has(g),
				target.has(named),
				`${b.kind} ${b.name}: the pin's grant ${named} (grantee OID ${g}) is ${target.has(named) ? "the target's, so kept" : "not the target's, so revoked"}`
			)
		}
	}
	/** The pin's data tables, by OID: every table but the internals grizzle keeps beside the data, each named under the
	 * lead `__` (its ledger, whose rows record every folder, the adoption's among them; its sessions and proofs). */
	const data = new Set(
		Arr.map(
			Arr.filter(before.held, (h) => h.kind === "table" && !Str.includes(".__")(h.name)),
			(h) => h.oid
		)
	)
	assert.ok(data.size > 0, "the pin installed data tables")
	assert.deepEqual(
		Arr.filter(after.rows, ([oid]) => data.has(oid)),
		Arr.filter(before.rows, ([oid]) => data.has(oid)),
		"every data table the pin installed holds the rows it held"
	)
}

/** The ledger's rows of the installation of `key`, every column as text, sorted: what a migrate at rest leaves alone. */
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
 * Every catalog row of the installation whose schemas are `schemas` that a DDL command writes, each by its OID (an
 * attribute by its relation's OID and number) and its xmin, the transaction that last wrote it: the schemas, and in them
 * each relation, attribute, index, constraint, trigger, function and type. Any DDL over the installation, a GRANT among
 * them, writes one of these rows again and so changes its xmin; a migrate that runs none leaves every one as it was.
 * (An event trigger would see the commands themselves, but only a superuser creates one, and the substrate's migration
 * identity is none.)
 */
const catalogWrites = (schemas: ReadonlyArray<string>) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const rows = yield* substrate.admin.queryValues(
			`WITH ns AS (SELECT n.oid, n.xmin FROM pg_catalog.pg_namespace AS n WHERE n.nspname = ANY ($1::pg_catalog.text[])),
			rel AS (SELECT c.oid, c.xmin FROM pg_catalog.pg_class AS c WHERE c.relnamespace IN (SELECT oid FROM ns))
			SELECT 'namespace ' || oid::pg_catalog.text, xmin::pg_catalog.text FROM ns
			UNION ALL SELECT 'class ' || oid::pg_catalog.text, xmin::pg_catalog.text FROM rel
			UNION ALL SELECT 'attribute ' || a.attrelid::pg_catalog.text || '.' || a.attnum::pg_catalog.text, a.xmin::pg_catalog.text FROM pg_catalog.pg_attribute AS a WHERE a.attrelid IN (SELECT oid FROM rel)
			UNION ALL SELECT 'index ' || i.indexrelid::pg_catalog.text, i.xmin::pg_catalog.text FROM pg_catalog.pg_index AS i WHERE i.indrelid IN (SELECT oid FROM rel)
			UNION ALL SELECT 'constraint ' || o.oid::pg_catalog.text, o.xmin::pg_catalog.text FROM pg_catalog.pg_constraint AS o WHERE o.connamespace IN (SELECT oid FROM ns)
			UNION ALL SELECT 'trigger ' || t.oid::pg_catalog.text, t.xmin::pg_catalog.text FROM pg_catalog.pg_trigger AS t WHERE t.tgrelid IN (SELECT oid FROM rel)
			UNION ALL SELECT 'function ' || p.oid::pg_catalog.text, p.xmin::pg_catalog.text FROM pg_catalog.pg_proc AS p WHERE p.pronamespace IN (SELECT oid FROM ns)
			UNION ALL SELECT 'type ' || y.oid::pg_catalog.text, y.xmin::pg_catalog.text FROM pg_catalog.pg_type AS y WHERE y.typnamespace IN (SELECT oid FROM ns)
			ORDER BY 1`,
			[schemas]
		)
		return Arr.map(rows, ([what, xmin]) => `${String(what)} ${String(xmin)}`)
	})

const adoptionCase = (
	pin: KeylessPin,
	population: Population,
	path: AdoptionPath,
	c: Case<AdoptionFeature>
) =>
	Effect.gen(function* () {
		c.note(pin)
		c.note(population)
		c.note(path)
		const substrate = yield* Substrate
		const fs = yield* FileSystem.FileSystem
		const caFile = substrate.cluster.tls.caFile
		const naming = namingOf(path)
		const old = yield* installedAtPinNamed(pin, population, naming)
		const pinnedTop = pinnedLevels(old.key, naming).lists
		const committed = `${old.workspace}/migrations/${old.key}`
		const oldRoles = yield* rolesLedBy(old.prefix)
		for (const name of Arr.flatMap(timebackLogins, (l) => [l.before, l.role])) {
			assert.ok(
				Arr.contains(oldRoles, `${old.prefix}__${pinnedTop}__${name}`),
				`the pin installed ${name} under the prefix: ${Arr.join(oldRoles, ", ")}`
			)
		}
		const oldSchemas = yield* schemasOf(old.key)
		const before = yield* standing(oldSchemas, oldRoles)

		if (path === "a directory not named by its record's root, refused") {
			const other = yield* letterKey("stray")
			const ws = yield* adoptedWorkspace(other, { kind: "empty" })
			yield* fs.makeDirectory(`${ws}/migrations`, { recursive: true })
			yield* fs.copy(committed, `${ws}/migrations/${other}`)
			const refused = yield* ran(repoRoot, ws, ["generate", ...loginRenames], caFile)
			const said = `${refused.stderr}${refused.stdout}`
			assert.notEqual(
				refused.status,
				0,
				`generate refuses a directory its record's root does not name: ${said}`
			)
			assert.ok(
				Str.includes(old.key)(said) && Str.includes(other)(said),
				`the refusal names the record's root ${old.key} and the directory ${other}: ${said}`
			)
			assert.ok(
				!Str.includes("undefined")(said),
				`the refusal is typed, never of an undefined key: ${said}`
			)
			const left = yield* fs.readDirectory(`${ws}/migrations/${other}`)
			const committedEntries = yield* fs.readDirectory(committed)
			assertThat(left, multisetOf(committedEntries), "generate wrote nothing")
			const schemasNow = yield* schemasOf(old.key)
			const now = yield* standing(schemasNow, oldRoles)
			assert.deepEqual(now, before, "nothing in the database changed")
			return
		}

		const ws = yield* adoptedWorkspaceNamed(
			old.key,
			{ kind: "copied", from: `${old.workspace}/migrations` },
			naming
		)
		const copied = yield* fs.readDirectory(`${ws}/migrations`)
		const pinned = yield* fs.readDirectory(`${old.workspace}/migrations`)
		assert.deepEqual(
			copied,
			pinned,
			"the pin's committed history stands in V1's workspace as the pin committed it"
		)
		assert.deepEqual(
			copied,
			[old.key],
			"the pin committed its history under its root's schema, which is the key its record names"
		)
		yield* ranOk(
			repoRoot,
			ws,
			["generate", ...loginRenames, ...levelRenames(old.key, naming)],
			"adopting",
			caFile
		)
		yield* ranOk(repoRoot, ws, ["check"], "adopting", caFile)
		yield* ranOk(repoRoot, ws, ["migrate", "--former-role-prefix", old.prefix], "adopting", caFile)
		yield* ranOk(repoRoot, ws, ["drift"], "adopting", caFile)
		const prefixed = yield* rolesLedBy(old.prefix)
		const keyed = yield* rolesLedBy(old.key)
		/** Every role the pin installed, by its OID, under whatever name it stands now: a hashed role (`__live_<digest>`)
		 * moves from the pin's prefixed space to the stems space, led by neither the prefix nor the key. */
		const carried = yield* rolesByOid(
			Arr.map(
				Arr.filter(before.held, (h) => h.kind === "role"),
				(h) => h.oid
			)
		)
		const newRoles = Arr.dedupe([...prefixed, ...keyed, ...carried])
		const newSchemas = yield* schemasOf(old.key)
		const after = yield* standing(newSchemas, newRoles)
		/** Each level's schema the pin installed, by OID, stands under the name V1 gives its level, `<key>_<level>`. */
		const pinnedNames = pinnedLevels(old.key, naming)
		const adoptedNames = adoptedLevels(old.key, naming)
		for (const level of ["root", "traits", "lists"] as const) {
			const was = Arr.findFirst(
				before.held,
				(h) => h.kind === "schema" && h.name === pinnedNames[level]
			)
			assert.ok(Option.isSome(was), `the pin installed the schema ${pinnedNames[level]}`)
			const now = Arr.findFirst(after.held, (h) => h.oid === was.value.oid)
			assert.deepEqual(
				Option.map(now, (h) => h.name),
				Option.some(`${old.key}_${adoptedNames[level]}`),
				`the schema ${pinnedNames[level]} (OID ${was.value.oid}) stands as ${old.key}_${adoptedNames[level]}`
			)
		}
		for (const login of timebackLogins) {
			assert.ok(
				Arr.some(after.held, (h) => h.kind === "role" && Str.endsWith(`__${login.after}`)(h.name)),
				`the login ${login.before} stands renamed to ${login.after}: ${Arr.join(newRoles, ", ")}`
			)
		}

		const adoptedPlan = yield* planOf(old.key, naming)
		const freshKey = yield* letterKey("fresh")
		const freshWs = yield* adoptedWorkspaceNamed(freshKey, { kind: "empty" }, naming)
		yield* ranOk(repoRoot, freshWs, ["generate"], "fresh", caFile)
		yield* ranOk(repoRoot, freshWs, ["migrate"], "fresh", caFile)
		const freshPlan = yield* planOf(freshKey, naming)
		yield* Effect.flatMap(
			fromEngine(factStatements(freshPlan, factsOf(population))),
			(statements) => transaction(substrate.admin, statements)
		)
		yield* sameCatalog(adoptedPlan.installation, freshPlan.installation, "adopted")
		const freshSchemas = yield* schemasOf(freshKey)
		const freshRoles = yield* rolesLedBy(freshKey)
		const freshStanding = yield* standing(freshSchemas, freshRoles)
		const names = yield* roleNames
		carriedInPlace(before, after, freshStanding, { adopted: old.key, fresh: freshKey }, names)
		const rowsOfPlan = (plan: typeof adoptedPlan) =>
			Effect.forEach(Rec.values(plan.tables), (table) =>
				Effect.map(
					substrate.admin.query(
						`SELECT t::pg_catalog.text AS row FROM ${quoteIdent(table.name.schema)}.${quoteIdent(table.name.name)} t`,
						[]
					),
					(read) =>
						[
							table.relation,
							Arr.sort(
								Arr.map(read.rows, (r) => String(r["row"])),
								Order.String
							)
						] as const
				)
			)
		const adoptedRows = yield* rowsOfPlan(adoptedPlan)
		const freshRows = yield* rowsOfPlan(freshPlan)
		assert.deepEqual(adoptedRows, freshRows, "every table's rows are the fresh installation's")

		const ledger = yield* ledgerOf(old.key)
		const settled = yield* standing(newSchemas, newRoles)
		const written = yield* catalogWrites(newSchemas)
		const again = yield* ranOk(repoRoot, ws, ["migrate"], "at rest", caFile)
		const writtenAgain = yield* catalogWrites(newSchemas)
		assert.deepEqual(
			writtenAgain,
			written,
			`a migrate at rest writes no catalog row of the installation, so runs no DDL over it: ${again.stdout}`
		)
		const ledgerAgain = yield* ledgerOf(old.key)
		assert.deepEqual(ledgerAgain, ledger, "a migrate at rest records nothing")
		const schemasAgain = yield* schemasOf(old.key)
		const rested = yield* standing(schemasAgain, newRoles)
		assert.deepEqual(
			rested,
			settled,
			"a migrate at rest changes no name, object, owner, privilege or row"
		)
		yield* ranOk(repoRoot, ws, ["drift"], "at rest", caFile)
	}).pipe(Effect.scoped)

/** V1 adopts an installation drafted before keys, holding data, in place, to a fresh installation's catalog and rows,
 * and is then at rest; a directory its record's root does not name is refused. */
export const v1AdoptsAKeylessInstallationHoldingDataInPlaceToAFreshInstallationsCatalogAndIsThenAtRest =
	property.exhaust(
		finite((source) => ({
			pin: source.draw(element(keylessPins)),
			population: source.draw(element(populations)),
			path: source.draw(element(paths))
		})),
		{
			needs: { caseSubstrate: Substrate.fresh(baseSubstrate) },
			situations: [...keylessPins, ...populations, ...paths],
			box: "an installation at 2248ec04 or 11b84f98, empty or holding rows in every level, adopted then migrated at rest with its levels kept or renamed by the approved map, or committed under a directory its record's root does not name",
			check:
				({ caseSubstrate }, c: Case<AdoptionFeature>) =>
				({
					pin,
					population,
					path
				}: {
					readonly pin: KeylessPin
					readonly population: Population
					readonly path: AdoptionPath
				}) =>
					Effect.provideServiceEffect(
						adoptionCase(pin, population, path, c),
						Substrate,
						Effect.map(caseSubstrate, (taken) => taken.substrate)
					),
			oracle: {
				kind: "postgresql",
				name: "PostgreSQL's catalog by OID before and after, and a fresh installation at this grizzle of the same model and facts"
			},
			kept: [],
			kills: []
		}
	)
