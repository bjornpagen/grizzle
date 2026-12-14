/**
 * An installation drafted at a keyless pin after e40af629 (crossing.fixtures.ts crossedCutovers: 2248ec04, PS-1280's,
 * and 11b84f98, main's last before keys), holding data, is carried to this grizzle by `grizzle generate` and `grizzle
 * migrate`: generate crosses its committed snapshot through every crossing of core/crossing.ts and drafts the migration
 * from it, and migrate applies it. Each case installs the schema at the pin's own command line, in its spelling
 * (crossing.fixtures.ts storedGrantPinText), in a tree of that commit (test/support/pg/migrate/previous.ts), writes the
 * case's items into it, then repins: this grizzle's generate over the same migrations directory, the schema as this
 * grizzle states it (test/support/pg/cli/fixture.ts crossing), each judge log the record holds retired by its declared
 * drop (generatedRetiringJudgeLogs), then check, migrate and drift, which pass. The installation then holds the catalog
 * a fresh installation of the schema at this grizzle holds, loaded with the same items, and every table's rows are that
 * installation's; a follow-up change of the schema generates and migrates; and the record generate commits holds every
 * constant's body, no crossed constant. A case may instead install fresh through the crossing ("a fresh installation
 * through the crossing"): the pin's folder generated but never migrated there, this grizzle migrates the whole history,
 * the pin's folder and the crossing, on an empty database, each folder recorded in the ledger where the folders before
 * it put it (adapter/migrate/apply.ts ledgerPlaces), and its items are written once it stands.
 *
 * A cutover at e40af629 or before (95f9bdfb, the kept case) holds Steep by CREATE TABLE AS under a view over its
 * domain-typed columns, which PostgreSQL alters under no view: generate refuses its crossing, typed, naming the pin to
 * migrate at first.
 *
 * `grizzle check` holds each committed folder's literal packs to the layout that folder stands at in the chain's history
 * (deploy/ledger/ledger.ts folderPlaces, internalNameAt): the cutover's folders to their former names, the crossing's
 * and every folder after it to this grizzle's.
 *
 * Every cutover lays its internals out before this grizzle's: in its root's schema, each name grizzle derived under the
 * lead `__`, so the crossing both moves each such object into the internals schema and renames it to the name this
 * grizzle gives it there, no lead (deploy/diff/relocate.ts), the ledger among them (adapter/migrate/apply.ts LedgerAt
 * `rooted`); and once it ran, no text PostgreSQL keeps of the installation (a function's source or settings, a
 * trigger's arguments) names one by its former name (formerNamesHeld).
 *
 * The login reads the stored derived relation Steep, so it holds privileges on it; the crossing carries Steep's table
 * in place, its grants with it, and the crossed catalog, its grants among it, is a fresh installation's, and after the
 * follow-up folder a fresh installation's at the follow-up.
 *
 * Oracle: a fresh installation at this grizzle of the same schema and facts (sameCatalog, grants and published tables
 * among it, and the rows of every table of its schemas read as text).
 */
import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, FileSystem, Order, Record as Rec, String as Str } from "effect"
import { fromEngine } from "#adapter/engine.ts"
import { crossings } from "#compiler/core/crossing.ts"
import { internalsSchema } from "#compiler/core/identity.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import {
	type CrossingCase,
	type CrossingFeature,
	type CrossingPath,
	crossingCases,
	crossingPaths,
	crossingPlanOf,
	cutoverMembers,
	cutoverText,
	holdsCrossedConstant,
	type ItemFact,
	itemsOf,
	crossedCutovers,
	generatedRetiringJudgeLogs,
	judgeLogsOf,
	writtenAtCutover
} from "#test/pg/migrate/crossing.fixtures.ts"
import { letterKey } from "#test/pg/migrate/v1-adoption.fixtures.ts"
import { repoRoot } from "#test/support/files.ts"
import { parsedKey } from "#test/support/kernel/key.ts"
import { factStatements } from "#test/support/oracle/install/load.ts"
import { transaction } from "#test/support/oracle/install/transaction.ts"
import { ownerOn, workspace, writeConfig } from "#test/support/pg/cli/support.ts"
import {
	treeAt,
	treeBin,
	treeWorkspace,
	writeTreeConfig
} from "#test/support/pg/migrate/previous.ts"
import { sameCatalog } from "#test/support/pg/migrate/support.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** metis production's last reinstall: the oldest pin an installation holding data was drafted at, the roster's first. */
const cutover = crossings[0].pin

/**
 * Each text PostgreSQL keeps of the installation's schemas $2 that names an object of its internals schema $1 by the name
 * a former layout gave it, `__` and its name (core/identity.ts formerInternalName), as a word of its own: every function's
 * source, every function's settings and every trigger's arguments, the texts PostgreSQL follows no rename into. Each row
 * the text's place and the former name it holds; none once the crossing carried the installation.
 */
const formerNamesHeld = `WITH formers AS (
	SELECT c.relname::pg_catalog.text AS name FROM pg_catalog.pg_class AS c WHERE c.relnamespace = $1::pg_catalog.regnamespace AND c.relkind IN ('r', 'p', 'c', 'v', 'm')
	UNION SELECT t.typname::pg_catalog.text FROM pg_catalog.pg_type AS t WHERE t.typnamespace = $1::pg_catalog.regnamespace AND t.typtype = 'd'
	UNION SELECT p.proname::pg_catalog.text FROM pg_catalog.pg_proc AS p WHERE p.pronamespace = $1::pg_catalog.regnamespace
), texts AS (
	SELECT 'source of ' || p.oid::pg_catalog.regprocedure::pg_catalog.text AS place, p.prosrc AS text FROM pg_catalog.pg_proc AS p JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace WHERE n.nspname = ANY ($2::pg_catalog.text[])
	UNION ALL SELECT 'settings of ' || p.oid::pg_catalog.regprocedure::pg_catalog.text, pg_catalog.array_to_string(p.proconfig, ',') FROM pg_catalog.pg_proc AS p JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace WHERE n.nspname = ANY ($2::pg_catalog.text[]) AND p.proconfig IS NOT NULL
	UNION ALL SELECT 'arguments of trigger ' || t.tgname::pg_catalog.text || ' on ' || t.tgrelid::pg_catalog.regclass::pg_catalog.text, pg_catalog.encode(t.tgargs, 'escape') FROM pg_catalog.pg_trigger AS t JOIN pg_catalog.pg_class AS c ON c.oid = t.tgrelid JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace WHERE n.nspname = ANY ($2::pg_catalog.text[])
)
SELECT x.place, '__' || f.name FROM texts AS x, formers AS f WHERE x.text ~ ('(^|[^a-z0-9_])__' || f.name || '($|[^a-z0-9_])') ORDER BY 1, 2`

/** An installation drafted at the cutover holding data is carried by generate and migrate to a fresh installation's
 * catalog and rows. */
export const anInstallationDraftedAtTheCutoverHoldingDataIsCarriedByGenerateAndMigrateToAFreshInstallationsCatalogAndRows =
	property.exhaust(
		finite((source) => ({
			at: source.draw(element(crossedCutovers)),
			which: source.draw(element(crossingCases)),
			path: source.draw(element(crossingPaths))
		})),
		{
			needs: { caseSubstrate: Substrate.fresh(baseSubstrate), checkout: Checkout.dir },
			situations: [...crossingCases, ...crossingPaths],
			box: "an installation at 2248ec04 or 11b84f98 holding no item, and one holding items of both kinds of its roster, crossed or installed fresh through the crossing",
			check:
				({ caseSubstrate }, c: Case<CrossingFeature>) =>
				({
					at,
					which,
					path
				}: {
					readonly at: (typeof crossedCutovers)[number]
					readonly which: CrossingCase
					readonly path: CrossingPath
				}) =>
					Effect.provideServiceEffect(
						Effect.gen(function* () {
							c.note(which)
							c.note(path)
							const items = itemsOf[which]
							const substrate = yield* Substrate
							const fs = yield* FileSystem.FileSystem
							const caFile = substrate.cluster.tls.caFile
							const old = yield* treeAt(at.pin, at.members)
							const crossed = yield* letterKey("crossed")
							const fresh = yield* substrate.schema({ create: false, label: "crossed_fresh" })
							const connection = ownerOn(substrate.cluster, substrate.database)
							/** A workspace of this tree configured for the schema `name` at `stage`. */
							const configured = (name: string, stage: "repinned" | "followed up") =>
								Effect.gen(function* () {
									const ws = yield* workspace("crossing")
									yield* writeConfig(ws, {
										schemas: [{ name, fixture: "crossing", stage }],
										connection
									})
									return ws
								})
							const ran = (root: string, ws: string, command: string, what: string) =>
								ranArgs(root, ws, [command], what)
							const ranArgs = (
								root: string,
								ws: string,
								argv: ReadonlyArray<string>,
								what: string
							) =>
								Effect.flatMap(treeBin(root, ws, argv, caFile), (r) =>
									Effect.sync(() =>
										assert.equal(
											r.status,
											0,
											`${what}: grizzle ${Arr.join(argv, " ")}: ${r.stderr}${r.stdout}`
										)
									)
								)
							const facts = { Item: Arr.map(items, (i: ItemFact) => ({ ...i })) }
							const before = yield* treeWorkspace(old, "crossing")
							yield* writeTreeConfig(
								old,
								before,
								{
									schemas: [{ name: crossed, fixture: "crossing", stage: "repinned" }],
									connection
								},
								at.text(crossed)
							)
							yield* ran(old.root, before, "generate", "at the cutover")
							if (path !== "a fresh installation through the crossing") {
								yield* ranArgs(old.root, before, at.migrate, "at the cutover")
							}
							const crossedPlan = yield* crossingPlanOf(crossed, "repinned")
							if (path !== "a fresh installation through the crossing") {
								yield* writtenAtCutover(crossedPlan, crossed, items)
							}

							const after = yield* configured(crossed, "repinned")
							yield* fs.copy(`${before}/migrations`, `${after}/migrations`)
							yield* generatedRetiringJudgeLogs(
								after,
								crossed,
								path === "a fresh installation through the crossing" ? "drafted only" : "migrated",
								caFile
							)
							const repinnedManifest = yield* fs.readFileString(
								`${after}/migrations/${crossed}/manifest.json`
							)
							assert.ok(
								!holdsCrossedConstant(repinnedManifest),
								"generate commits every constant's body: its record holds no crossed constant"
							)
							if (path === "a crossing refused at its grant, nothing of it committed") {
								/** The installation's own state: where its ledger stands, the folders it holds, and whether its
								 * internals schema exists, as the cluster's superuser reads them. */
								const standing = Effect.map(
									substrate.admin.queryValues(
										`SELECT pg_catalog.to_regclass($1)::text, pg_catalog.to_regnamespace($2)::text`,
										[`${quoteIdent(crossed)}.__ledger`, internalsSchema(parsedKey(crossed))]
									),
									(rows) => Arr.map(rows, (row) => Arr.map(row, (cell) => String(cell)))
								)
								const stood = yield* standing
								/** A role of the installation holding USAGE on the root's schema (a login, or a role logins hold, as the pin grants it),
								 * to which the crossing grants USAGE on the internals schema: a grantee, never the schema's owner, the migration
								 * identity, which the database's extension schemas belong to. */
								const [login] = yield* substrate.admin.queryValues(
									"SELECT r.rolname::text FROM pg_catalog.pg_namespace AS n, pg_catalog.aclexplode(n.nspacl) AS a JOIN pg_catalog.pg_roles AS r ON r.oid = a.grantee WHERE n.nspname = $1 AND a.privilege_type = 'USAGE' AND a.grantee <> n.nspowner ORDER BY 1 LIMIT 1",
									[crossed]
								)
								const name = String(defined(login, "a role of the installation")[0])
								yield* substrate.admin.query(`DROP OWNED BY ${quoteIdent(name)}`, [])
								yield* substrate.admin.query(`DROP ROLE ${quoteIdent(name)}`, [])
								yield* ran(repoRoot, after, "check", "repinned")
								const refused = yield* treeBin(repoRoot, after, ["migrate"], caFile)
								assert.notEqual(
									refused.status,
									0,
									"the crossing is refused once a login it grants to is gone"
								)
								assert.ok(
									Str.includes(name)(`${refused.stderr}${refused.stdout}`),
									`refused naming the role gone, ${name}: before the crossing binds its former roles, or at its grant to it: ${refused.stderr}`
								)
								const after195 = yield* standing
								assert.deepEqual(
									after195,
									stood,
									"nothing of the crossing committed: the ledger stands in the root schema and no internals schema exists"
								)
								return
							}
							for (const command of ["check", "migrate", "drift"]) {
								yield* ran(repoRoot, after, command, "repinned")
							}
							const stale = yield* substrate.admin.queryValues(formerNamesHeld, [
								internalsSchema(parsedKey(crossed)),
								crossedPlan.installation.names.installed.schemas
							])
							assert.deepEqual(
								stale,
								[],
								"no function body, function setting or trigger argument of the installation names an object of its internals schema by its former name"
							)
							if (path === "a fresh installation through the crossing") {
								yield* Effect.flatMap(
									fromEngine(factStatements(crossedPlan, facts)),
									(statements) => transaction(substrate.admin, statements)
								)
							}

							const oracle = yield* configured(fresh, "repinned")
							yield* ran(repoRoot, oracle, "generate", "fresh")
							yield* ran(repoRoot, oracle, "migrate", "fresh")
							const freshPlan = yield* crossingPlanOf(fresh, "repinned")
							yield* Effect.flatMap(fromEngine(factStatements(freshPlan, facts)), (statements) =>
								transaction(substrate.admin, statements)
							)
							yield* sameCatalog(crossedPlan.installation, freshPlan.installation, "crossed")
							/** Every relation's stored rows in `plan`'s installation, each as its row's text, sorted. */
							const rowsOf = (plan: typeof crossedPlan) =>
								Effect.forEach(Rec.values(plan.tables), (table) =>
									Effect.map(
										substrate.admin.query(
											`SELECT t::pg_catalog.text AS row FROM ${quoteIdent(table.name.schema)}.${quoteIdent(table.name.name)} t`,
											[]
										),
										(read) => [
											table.relation,
											Arr.sort(
												Arr.map(read.rows, (r) => String(r["row"])),
												Order.String
											)
										]
									)
								)
							const crossedRows = yield* rowsOf(crossedPlan)
							const freshRows = yield* rowsOf(freshPlan)
							assert.deepEqual(
								crossedRows,
								freshRows,
								"every table's rows are the fresh installation's"
							)

							yield* writeConfig(after, {
								schemas: [{ name: crossed, fixture: "crossing", stage: "followed up" }],
								connection
							})
							for (const command of ["generate", "migrate", "drift"]) {
								yield* ran(repoRoot, after, command, "followed up")
							}
							const followed = yield* substrate.schema({ create: false, label: "followed_fresh" })
							const followedOracle = yield* configured(followed, "followed up")
							yield* ran(repoRoot, followedOracle, "generate", "followed up fresh")
							yield* ran(repoRoot, followedOracle, "migrate", "followed up fresh")
							yield* sameCatalog(
								(yield* crossingPlanOf(crossed, "followed up")).installation,
								(yield* crossingPlanOf(followed, "followed up")).installation,
								"crossed, then followed up"
							)
						}).pipe(Effect.scoped),
						Substrate,
						Effect.map(caseSubstrate, (taken) => taken.substrate)
					),
			oracle: {
				kind: "postgresql",
				name: "a fresh installation at this grizzle of the same schema and facts: its catalog and every table's rows"
			},
			kept: [],
			kills: [
				{
					file: "packages/grizzle/src/cli/files-check.ts",
					original: "\t\t\tinternalNameAt(pack.place, name)\n",
					replacement: '\t\t\tinternalNameAt("internals", name)\n',
					why: "check holds a folder drafted before the crossing to this layout's names: the cutover's literal packs, named under the lead their layout gave every name, read as edited packs, and check refuses the repinned tree."
				},
				{
					file: "packages/grizzle/src/cli/files-check.ts",
					original: "\t\t\tinternalNameAt(pack.place, name)\n",
					replacement: '\t\t\tinternalNameAt("rooted", name)\n',
					why: "check holds every folder to a former layout's names: a folder drafted from the crossing on names its constants with no lead, read as edited packs, and check refuses the followed-up tree."
				},
				{
					file: "packages/grizzle/src/adapter/migrate/apply.ts",
					original: "\t\t\t\t: firstLedgerPlace(root, Arr.map(first.folder.files, stepFile))\n",
					replacement: '\t\t\t\t: "internals"\n',
					why: "A fresh installation records every folder in the internals schema: the cutover's folder creates its ledger in the root schema under its former name, so its first file's rows find no ledger (42P01) and migrate refuses at stage record."
				},
				{
					file: "packages/engine/src/deploy/snapshot/read.ts",
					original: '\t\tif (crossing.kind === "none") {',
					replacement: "\t\tif (true) {",
					why: "generate reads a committed snapshot of the cutover's format as every other command reads it, refusing it at the stage format: the installation and its data are purged where the crossing carries them."
				},
				{
					file: "packages/engine/src/core/crossing.ts",
					original: "\t\tstep: capturesAlone",
					replacement: "\t\tstep: unchanged",
					why: "A recorded rule capture's trigger crossed naming no twin: the record states a trigger this grizzle never writes, and the migration drafted from it misses the twin captures a fresh installation holds."
				},
				{
					file: "packages/engine/src/deploy/diff/diff.ts",
					original: '\t\t\t\t? was.kind === "constant" && canonicalEquals(was.create, v.create)',
					replacement: "\t\t\t\t? false",
					why: "A crossed constant is never held to its target's signature: generate refuses the crossed record of every installation holding a constant, as a constant whose name does not digest what it installs."
				},
				{
					file: "packages/engine/src/core/crossing.ts",
					original: '\tnode["kind"] !== "recordedConstant" || Object.hasOwn(node, "source")',
					replacement:
						'\tnode["kind"] !== "recordedConstant" || Object.hasOwn(node, "source") || (node["header"] as { returns: { name: string } }).returns.name === "bigint"',
					why: "A literal pack of the cutover's record is left uncrossed, a recorded constant of no source digest, which this format's record cannot hold."
				},
				{
					file: "packages/engine/src/deploy/diff/diff.ts",
					original:
						'\t\t\t\tcase "TABLE":\n\t\t\t\t\treturn recreated.relations.has(nameKey(x.name))\n',
					replacement: '\t\t\t\tcase "TABLE":\n\t\t\t\t\treturn false\n',
					why: "A stored table the crossing drops and creates again (Steep, a crossedStoredTable) keeps none of its grants: Publish grants nothing on it again, so the server's SELECT on its columns is missing where a fresh installation holds it, and drift refuses the crossed installation."
				},
				{
					file: "packages/engine/src/core/crossing.ts",
					original: "\t\tstep: classesFromRanks",
					replacement: "\t\tstep: unchanged",
					why: "An installation's lock classes crossed unrecorded: the record holds no theory.locks, so the next draft numbers the classes afresh rather than by the ranks its installed ids hold."
				}
			]
		}
	)

/**
 * A cutover at e40af629 or before holds its stored derived relation Steep by CREATE TABLE AS under a view over its
 * domain-typed columns, which PostgreSQL alters under no view, so no crossing carries it in place: an installation the
 * cutover (95f9bdfb) installed and migrated, repinned with its judge log's drop declared (generatedRetiringJudgeLogs'
 * declarations), is refused by `generate` as CrossingRecreates naming Steep and the pin to migrate at first, after
 * e40af629, and generate commits nothing: the committed directory is the cutover's, file for file.
 */
export const aCutoverAtOrBeforeE40af629IsRefusedTypedAtItsStoredRelationNamingThePinToMigrateAtFirst =
	property.exhaust(
		finite(() => cutover),
		{
			needs: { caseSubstrate: Substrate.fresh(baseSubstrate) },
			situations: ["a stored relation no crossing carries, refused"],
			box: "one installation at 95f9bdfb holding Steep and its judge log, repinned",
			check:
				({ caseSubstrate }, c: Case<"a stored relation no crossing carries, refused">) =>
				(pin: string) =>
					Effect.provideServiceEffect(
						Effect.gen(function* () {
							c.note("a stored relation no crossing carries, refused")
							const substrate = yield* Substrate
							const fs = yield* FileSystem.FileSystem
							const caFile = substrate.cluster.tls.caFile
							const old = yield* treeAt(pin, cutoverMembers)
							const crossed = yield* letterKey("steep")
							const connection = ownerOn(substrate.cluster, substrate.database)
							const spec = {
								schemas: [
									{ name: crossed, fixture: "crossing" as const, stage: "repinned" as const }
								],
								connection
							}
							const before = yield* treeWorkspace(old, "steep")
							yield* writeTreeConfig(old, before, spec, cutoverText(crossed))
							for (const command of ["generate", "migrate"]) {
								const r = yield* treeBin(old.root, before, [command], caFile)
								assert.equal(
									r.status,
									0,
									`at the cutover: grizzle ${command}: ${r.stderr}${r.stdout}`
								)
							}
							const after = yield* workspace("steep")
							yield* writeConfig(after, spec)
							yield* fs.copy(`${before}/migrations`, `${after}/migrations`)
							const committed = yield* fs.readDirectory(`${after}/migrations/${crossed}`)
							const manifest = yield* fs.readFileString(
								`${after}/migrations/${crossed}/manifest.json`
							)
							const drops = Arr.flatMap(judgeLogsOf(manifest), (log) => [
								"--drop",
								`!${crossed}_${crossed}.${log}`
							])
							const refused = yield* treeBin(repoRoot, after, ["generate", ...drops], caFile)
							const said = `${refused.stderr}${refused.stdout}`
							assert.notEqual(refused.status, 0, `generate refuses the crossing: ${said}`)
							assert.ok(
								Str.includes("CrossingRecreates")(said) && Str.includes(".__stored_")(said),
								`the refusal is CrossingRecreates naming Steep's stored table: ${said}`
							)
							assert.ok(
								Str.includes("e40af629")(said),
								`the refusal names the pin to migrate at first, after e40af629: ${said}`
							)
							const left = yield* fs.readDirectory(`${after}/migrations/${crossed}`)
							assertThat(left, multisetOf(committed), "generate commits nothing")
						}).pipe(Effect.scoped),
						Substrate,
						Effect.map(caseSubstrate, (taken) => taken.substrate)
					),
			oracle: {
				kind: "specification",
				name: "a stored relation PostgreSQL cannot alter in place is never dropped by the crossing: generate refuses it, typed, naming the pin to migrate at first"
			},
			kept: [],
			kills: []
		}
	)
