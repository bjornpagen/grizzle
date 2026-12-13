/**
 * An installation drafted at grizzle 95f9bdfb, metis production's last reinstall, holding data, is carried to this
 * grizzle by `grizzle generate` and `grizzle migrate`: generate crosses its committed snapshot through every crossing of
 * core/crossing.ts and drafts the migration from it, and migrate applies it. Each case installs the schema at
 * 95f9bdfb's own command line, in its spelling (crossing.fixtures.ts cutoverText), in a tree of that commit
 * (test/support/pg/migrate/previous.ts), writes the case's items into it, then repins: this grizzle's generate over the
 * same migrations directory, the schema as this grizzle states it (test/support/pg/cli/fixture.ts crossing), then
 * check, migrate and drift, which pass. The installation then holds the catalog a fresh installation of the schema at
 * this grizzle holds, loaded with the same items, and every table's rows are that installation's; a follow-up change
 * of the schema generates and migrates. The cutover's record holds a constant of each form a record before constants'
 * bodies held by its header alone (an SQL constant, a literal pack and a PL/pgSQL constant, read apart from the
 * crossing: crossing.fixtures.ts recordedConstantForms), each crossed to a crossed constant, and the record generate
 * commits holds every constant's body, no crossed constant. A second cutover, at b929db05 (crossing.fixtures.ts
 * rowFunctionPin), installs the same schema in that commit's spelling: its record holds Heavy's row function by its
 * header alone under the name this grizzle installs it by, so its crossing holds that crossed PL/pgSQL constant at the
 * target's own identity, the arm 95f9bdfb's renamed row functions never reach ("a crossed PL/pgSQL constant held under
 * its name"). A case may instead install fresh through the crossing ("a fresh installation through the crossing"):
 * the cutover's folder generated but never migrated there, this grizzle migrates the whole history, the cutover's folder
 * and the crossing, on an empty database, each folder recorded in the ledger where the folders before it put it
 * (adapter/migrate/apply.ts ledgerPlaces), and its items are written once it stands.
 *
 * Oracle: a fresh installation at this grizzle of the same schema and facts (sameCatalog, and the rows of every table
 * of its schemas read as text).
 */
import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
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
import { crossings } from "#compiler/core/crossing.ts"
import { identity, internalsSchema } from "#compiler/core/identity.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import {
	type CrossingCase,
	type CrossingFeature,
	type CrossingPath,
	constantForms,
	crossingCases,
	crossingPaths,
	cutoverText,
	holdsCrossedConstant,
	type ItemFact,
	itemsOf,
	plConstantNames,
	recordedConstantForms,
	rowFunctionPin,
	rowFunctionPinText
} from "#test/pg/migrate/crossing.fixtures.ts"
import { repoRoot } from "#test/support/files.ts"
import { generatedDrafting } from "#test/support/install-migrate.ts"
import { parsedSchemaName } from "#test/support/kernel/naming.ts"
import { fromEmpty, noDeclarations } from "#test/support/migrate/kit.ts"
import { factStatements } from "#test/support/oracle/install/load.ts"
import { transaction } from "#test/support/oracle/install/transaction.ts"
import { crossing } from "#test/support/pg/cli/fixture.ts"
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
 * The harness's configuration as the cutover's configuration states it (previous.ts Tree): its migrations directory
 * and role prefix bytes; its connection's driver, database and role; its transport but for the routing and credential
 * the cutover's has not, whose password the cutover's connection holds; and each login's sign-in, every secret wrapped
 * again as the cutover's.
 */
const cutoverMembers: ReadonlyArray<string> = [
	"\tmigrations: base.migrations,",
	"\trolePrefixBytes: base.rolePrefixBytes,",
	"\tconnection: Effect.map(base.connection, (c) => {",
	"\t\tconst { routing, credential, ...transport } = c.transport",
	"\t\treturn {",
	"\t\t\tdriver: c.driver,",
	"\t\t\ttransport,",
	"\t\t\tdatabase: c.database,",
	"\t\t\trole: c.role,",
	"\t\t\tpassword: (role) => Effect.map(credential.password(role), own),",
	"\t\t\tsignIn: (role) => Effect.map(c.signIn(role), (s) => ({ ...s, password: own(s.password) }))",
	"\t\t}",
	"\t}),"
]

/**
 * The harness's configuration as b929db05's configuration states it (rowFunctionPin): the cutover's members with its
 * plan-advice setting, and its connection's transport whole, its routing and its credential among it, the credential's
 * password and each login's sign-in wrapped again as that commit's.
 */
const rowFunctionPinMembers: ReadonlyArray<string> = [
	"\tmigrations: base.migrations,",
	"\trolePrefixBytes: base.rolePrefixBytes,",
	"\tplanAdvice: base.planAdvice,",
	"\tconnection: Effect.map(base.connection, (c) => {",
	"\t\tconst { credential, ...transport } = c.transport",
	"\t\treturn {",
	"\t\t\tdriver: c.driver,",
	"\t\t\ttransport: {",
	"\t\t\t\t...transport,",
	'\t\t\t\tcredential: credential.kind === "password" ? { kind: "password", password: (role) => Effect.map(credential.password(role), own) } : credential',
	"\t\t\t},",
	"\t\t\tdatabase: c.database,",
	"\t\t\troleSpace: c.roleSpace,",
	"\t\t\trole: c.role,",
	'\t\t\tsignIn: (role) => Effect.map(c.signIn(role), (s) => (s.kind === "password" ? { ...s, password: own(s.password) } : s))',
	"\t\t}",
	"\t}),"
]

/** The cutovers a case installs at: 95f9bdfb, the roster's first, and b929db05, whose row functions stand under this
 * grizzle's names, each with its configuration's members and its spelling of the schema. */
const cutovers = [
	{ pin: cutover, members: cutoverMembers, text: cutoverText },
	{ pin: rowFunctionPin, members: rowFunctionPinMembers, text: rowFunctionPinText }
] as const

/** An installation drafted at the cutover holding data is carried by generate and migrate to a fresh installation's
 * catalog and rows. */
export const anInstallationDraftedAtTheCutoverHoldingDataIsCarriedByGenerateAndMigrateToAFreshInstallationsCatalogAndRows =
	property.exhaust(
		finite((source) => ({
			at: source.draw(element(cutovers)),
			which: source.draw(element(crossingCases)),
			path: source.draw(element(crossingPaths))
		})),
		{
			needs: { caseSubstrate: Substrate.fresh(baseSubstrate), checkout: Checkout.dir },
			situations: [...crossingCases, ...crossingPaths, ...constantForms],
			box: "an installation at 95f9bdfb or at b929db05 holding no item, and one holding items of both kinds of its roster, crossed or installed fresh through the crossing",
			check:
				({ caseSubstrate }, c: Case<CrossingFeature>) =>
				({
					at,
					which,
					path
				}: {
					readonly at: (typeof cutovers)[number]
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
							const crossed = yield* substrate.schema({ create: false, label: "crossed" })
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
								Effect.flatMap(treeBin(root, ws, [command], caFile), (r) =>
									Effect.sync(() =>
										assert.equal(r.status, 0, `${what}: grizzle ${command}: ${r.stderr}${r.stdout}`)
									)
								)
							/** This grizzle's plan of the schema `name`, drafted from nothing. */
							const planOf = (name: string) =>
								Effect.map(
									generatedDrafting(
										{
											schema: crossing(name, "repinned").schema,
											logins: [crossing(name, "repinned").server],
											declarations: noDeclarations
										},
										{
											installation: identity.schema(parsedSchemaName(name)),
											previous: fromEmpty,
											step: 1
										}
									),
									(drafted) => drafted.plan
								)
							const facts = { Item: Arr.map(items, (i: ItemFact) => ({ ...i })) }
							/**
							 * The items written into the installation the cutover installed, before the crossing: each an INSERT of
							 * its values as parameters into the columns of `plan`'s Item, each value taking the type the cutover
							 * gave its column, a domain of this grizzle's no part of that installation; the kind by its code in the
							 * roster's order.
							 */
							const writeAtCutover = (plan: Effect.Success<ReturnType<typeof planOf>>) =>
								Effect.gen(function* () {
									const table = defined(plan.tables["Item"], "the plan's table of Item")
									const codes = defined(plan.rosters["Kind"], "the plan's roster Kind").codes.names
									const column = (field: keyof ItemFact) =>
										quoteIdent(
											defined(
												Arr.findFirst(table.columns, (c) => c.field === field).pipe(
													Option.getOrUndefined
												),
												`Item's column of ${field}`
											).column
										)
									for (const item of items) {
										yield* substrate.admin.query(
											`INSERT INTO ${quoteIdent(table.name.schema)}.${quoteIdent(table.name.name)} (${column("id")}, ${column("kind")}, ${column("weight")}, ${column("step")}) VALUES ($1, $2, $3, $4)`,
											[item.id, codes.indexOf(item.kind), item.weight, item.step]
										)
									}
								})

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
								yield* ran(old.root, before, "migrate", "at the cutover")
							}
							const committed = `${before}/migrations/${crossed}`
							const entries = yield* fs.readDirectory(committed)
							const init = defined(
								Arr.findFirst(entries, Str.endsWith("_init")).pipe(Option.getOrUndefined),
								"the cutover's init folder"
							)
							const cutoverManifest = yield* fs.readFileString(`${committed}/manifest.json`)
							const cutoverSetup = yield* fs.readFileString(`${committed}/${init}/01-setup.sql`)
							for (const form of recordedConstantForms(cutoverManifest, cutoverSetup)) {
								c.note(form)
							}
							const crossedPlan = yield* planOf(crossed)
							if (path !== "a fresh installation through the crossing") {
								yield* writeAtCutover(crossedPlan)
							}

							const after = yield* configured(crossed, "repinned")
							yield* fs.copy(`${before}/migrations`, `${after}/migrations`)
							yield* ran(repoRoot, after, "generate", "repinned")
							const repinnedManifest = yield* fs.readFileString(
								`${after}/migrations/${crossed}/manifest.json`
							)
							assert.ok(
								!holdsCrossedConstant(repinnedManifest),
								"generate commits every constant's body: its record holds no crossed constant"
							)
							const held = Arr.filter([...plConstantNames(cutoverManifest)], (name) =>
								plConstantNames(repinnedManifest).has(name)
							)
							if (Arr.isReadonlyArrayNonEmpty(held)) {
								c.note("a crossed PL/pgSQL constant held under its name")
							}
							if (at.pin === rowFunctionPin) {
								assert.ok(
									Arr.isReadonlyArrayNonEmpty(held),
									"b929db05's record holds Heavy's row function under this grizzle's name: the crossing holds it, never drops it"
								)
							}
							if (path === "a crossing refused at its publish, nothing of it committed") {
								/** The installation's own state: where its ledger stands, the folders it holds, and whether its
								 * internals schema exists, as the cluster's superuser reads them. */
								const standing = Effect.map(
									substrate.admin.queryValues(
										`SELECT pg_catalog.to_regclass($1)::text, pg_catalog.to_regnamespace($2)::text`,
										[`${quoteIdent(crossed)}.__ledger`, internalsSchema(crossed)]
									),
									(rows) => Arr.map(rows, (row) => Arr.map(row, (cell) => String(cell)))
								)
								const stood = yield* standing
								const [login] = yield* substrate.admin.queryValues(
									"SELECT rolname::text FROM pg_catalog.pg_roles WHERE rolcanlogin AND starts_with(rolname, $1) ORDER BY 1 LIMIT 1",
									[`${crossed}__`]
								)
								const name = String(defined(login, "a login of the installation")[0])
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
									!Str.includes("01-setup")(`${refused.stderr}${refused.stdout}`),
									`refused after the files that move the ledger, at its publish: ${refused.stderr}`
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
							if (path === "a fresh installation through the crossing") {
								yield* Effect.flatMap(
									fromEngine(factStatements(crossedPlan, facts)),
									(statements) => transaction(substrate.admin, statements)
								)
							}

							const oracle = yield* configured(fresh, "repinned")
							yield* ran(repoRoot, oracle, "generate", "fresh")
							yield* ran(repoRoot, oracle, "migrate", "fresh")
							const freshPlan = yield* planOf(fresh)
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
					file: "packages/grizzle/src/adapter/migrate/apply.ts",
					original:
						"\t\t\t? first !== undefined && createsTable(first.folder.files, plan.schema, ledgerTableName)\n",
					replacement: "\t\t\t? false\n",
					why: "A fresh installation records every folder in the internals schema: the cutover's folder creates its ledger in the root schema, so its first file's rows find no ledger (42P01) and migrate refuses at stage record."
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
					file: "packages/engine/src/core/crossing.ts",
					original: "\t\tstep: classesFromRanks",
					replacement: "\t\tstep: unchanged",
					why: "An installation's lock classes crossed unrecorded: the record holds no theory.locks, so the next draft numbers the classes afresh rather than by the ranks its installed ids hold."
				}
			]
		}
	)
