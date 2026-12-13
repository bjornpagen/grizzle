/**
 * A load's statements read its session tables whole, never once a row of something else: over the generic plan of every
 * statement of a load's installed apply and of each routine it calls (test/support/load/explain.ts loadPlans, its session
 * tables made empty and never analysed by its open, as a load's session first plans them, each statement planned with no
 * advice, as an installation of a provider without pg_plan_advice runs it, and under its routine's own), no session table's scan is a probe (test/support/load/probes.ts): on a Nested Loop's inner
 * side, under a SubPlan, or taking a parameter of a row outside it, except under a Hash Join's inner Hash that takes
 * none, built once and kept across rescans. A probe is a document's row reading the apply's set, its cost the set's size
 * again for every row: the O(n²) a set-wise load exists to remove. Held over each load program of the bulk load's test
 * schemas, Shelf (shelf.fixtures.ts) and Lineage (reference.fixtures.ts), each statement's probes reported with its
 * text; and the law itself over plans of each standing, so a probe it misses fails here before any load file meets it.
 *
 * @module
 */
import { assert } from "@bjornpagen/testing/assert"
import { word } from "@bjornpagen/testing/dictionary"
import { finite, recorded } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, String as Str } from "effect"
import { loadForm } from "#adapter/load/bind.ts"
import type { ServedLoad } from "#compiler/plan/load.ts"
import { elderAnalysed, elderSizingOf, generationsAt, generationsTemplate } from "#test/pg/load/generations.fixtures.ts"
import { loadStores } from "#test/pg/load/plans.dictionary.ts"
import {
	drawnLoadInstall,
	drawnSchemaGen,
	lawPlans,
	modelRefusedOf,
	planGen,
	relationOfRead
} from "#test/pg/load/plans.fixtures.ts"
import { lineageAt, lineageTemplate } from "#test/pg/load/reference.fixtures.ts"
import {
	headNeverAnalysed,
	headPastCrossover,
	headSizingOf,
	pageNeverAnalysed,
	pagePastCrossover,
	pageAnalysed,
	pageAnalysedOf,
	pagePrefixPastOneRow,
	pageSizingOf,
	shelfAt,
	shelfTemplate
} from "#test/pg/load/shelf.fixtures.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { bounded } from "#test/support/deadline.ts"
import type { Installed } from "#test/support/install-migrate.ts"
import { loadPlans, routinesOf, type Store, uniqueKeysOf } from "#test/support/load/explain.ts"
import {
	cursorBreaksOf,
	deleteTargetReadsOf,
	type Read,
	onePageTables,
	probesOf,
	refusedReadsOf,
	removalBreaksOf,
	seekBreaksOf,
	wholeReadsOf
} from "#test/support/load/probes.ts"
import { servedLoadsOf } from "#test/support/served-load.ts"
import {
	baseSubstrate,
	ownerSession,
	Substrate,
	type SubstrateCase
} from "#test/support/substrate/substrate.ts"

/** A load file and the store it plans over (plans.dictionary.ts loadStores). */
type Situation = (typeof loadStores)[number]

/**
 * The store each situation plans over (explain.ts Store), and why the law holds over it as it is, with advice absent, no
 * size floor and no exemption. A deleter's DELETE WHERE CURRENT OF plans a Tid Scan at every size: a CurrentOfExpr
 * gives the planner the TidPath alone (PostgreSQL 19, src/backend/optimizer/path/allpaths.c 839-848,
 * set_plain_rel_pathlist; src/backend/optimizer/path/tidpath.c 508-533, create_tidscan_paths). Shelf's empty store is
 * never analysed, its reltuples -1, which PostgreSQL plans as 10 pages (src/backend/access/table/tableam.c 771-774);
 * its sized store holds twice ceil(10 * random_page_cost) pages, never analysed either. Neither lies in the residue
 * band of an analysed relation under about 3 pages (docs/limits.md), and no situation of this law draws from it, so a
 * Seq Scan of a deleter's cursor probe over either is this construction's red, not PostgreSQL's costing. Each store
 * asserts its premises in the planning transaction (shelf.fixtures.ts headNeverAnalysed, headPastCrossover), so a plan
 * is never judged over a store its premise does not hold of.
 *
 * The never-analysed stores hold only the laws that hold at every size: the DELETE's Tid Scan target, no stored Seq
 * Scan, no session table read once a row, the cursor's shape. The seek law (probes.ts seekBreaksOf) is held only over
 * the analysed store: a never-analysed relation estimates a prefix of a unique key at under one row, raised to one
 * (selfuncs.c 7505-7509), as cheap as the whole key's unique index, and add_path keeps whichever it built first
 * (pathnode.c add_path), so a whole-key read may seek a prefix by PostgreSQL's costing (docs/limits.md). The analysed
 * store's premises rule that out by name: Page analysed, and the planner's estimate of its rows at one (book, n) above
 * one row, so the whole key's index is the cheaper.
 */
const storeOf = (situation: Situation, installed: Installed): Store => {
	switch (situation) {
		case "Shelf's load file over an empty store":
			return { sizing: [], premises: [headNeverAnalysed(installed)], seeks: "unjudged" }
		case "Shelf's load file over Head and Page sized past the crossover":
			return {
				sizing: [headSizingOf(installed), pageSizingOf(installed)],
				premises: [
					headNeverAnalysed(installed),
					headPastCrossover(installed),
					pageNeverAnalysed(installed),
					pagePastCrossover(installed)
				],
				seeks: "unjudged"
			}
		case "Shelf's load file over Head and Page sized and analysed":
			return {
				sizing: [headSizingOf(installed), pageSizingOf(installed), pageAnalysedOf(installed)],
				premises: [pageAnalysed(installed), pagePrefixPastOneRow(installed)],
				seeks: "judged"
			}
		case "Lineage's load file over an empty store":
			return { sizing: [], premises: [], seeks: "unjudged" }
		case "Generations' load file over Elder sized and analysed":
			return { sizing: elderSizingOf(installed), premises: [elderAnalysed(installed)], seeks: "judged" }
	}
}

/** The test schema whose load file a situation plans: Shelf's, Lineage's or Generations'. */
const schemaOf = (situation: Situation): "shelf" | "lineage" | "generations" => {
	switch (situation) {
		case "Lineage's load file over an empty store":
			return "lineage"
		case "Generations' load file over Elder sized and analysed":
			return "generations"
		case "Shelf's load file over an empty store":
		case "Shelf's load file over Head and Page sized past the crossover":
		case "Shelf's load file over Head and Page sized and analysed":
			return "shelf"
	}
}

/** The login of `installed` a situation's schema loads by. */
const loginOf = (situation: Situation, installed: Installed) => {
	switch (schemaOf(situation)) {
		case "shelf":
			return shelfAt(installed.declared).login
		case "lineage":
			return lineageAt(installed.declared).login
		case "generations":
			return generationsAt(installed.declared).login
	}
}

/** The loaded member of `installed`'s login: Shelf's `load`, Lineage's and Generations' one loaded member. */
const loadOf = (situation: Situation, installed: Installed) =>
	Effect.gen(function* () {
		const login = loginOf(situation, installed)
		const loads = yield* servedLoadsOf(installed, login, login.workload)
		return Option.getOrThrow(Arr.head(loads))
	})

/**
 * The law over a load file's plans at a store, on the substrate in scope: every statement's probes and whole reads, by its
 * text, how each DELETE of a stored relation reads its target, and how each deleter's cursor plan breaks its shape.
 */
const lawOver = (load: ServedLoad, installed: Installed, store: Store) =>
	Effect.gen(function* () {
		const s = yield* Substrate
		const explainer = yield* s.session({ ...ownerSession(), label: "the explainer" })
		const plans = yield* loadPlans(
			explainer,
			loadForm(load, new Set()).form,
			store,
			routinesOf(installed.installation)
		)
		const keys = yield* uniqueKeysOf(explainer)
		const onePage = onePageTables(
			installed.installation.heapBounds,
			(relation) => installed.installation.names.relation(relation).name
		)
		return {
			probes: Arr.flatMap(plans, ({ text, plan }) => {
				const probes = probesOf(plan)
				return probes.length === 0
					? []
					: [`${Arr.join(probes, "; ")} in ${Str.slice(0, 240)(text)}`]
			}),
			wholeReads: Arr.flatMap(plans, ({ text, plan }) => {
				const whole = wholeReadsOf(plan, onePage)
				return whole.length === 0 ? [] : [`${Arr.join(whole, "; ")} in ${Str.slice(0, 240)(text)}`]
			}),
			removals: Arr.flatMap(plans, ({ text, plan }) =>
				Arr.map(removalBreaksOf(plan, text), (b) => `${b} in ${Str.slice(0, 240)(text)}`)
			),
			deletes: Arr.flatMap(plans, ({ plan }) => deleteTargetReadsOf(plan)),
			seeks: Arr.flatMap(store.seeks === "judged" ? plans : [], ({ text, plan }) =>
				Arr.map(seekBreaksOf(plan, keys), (b) => `${b} in ${Str.slice(0, 240)(text)}`)
			),
			cursors: Arr.flatMap(plans, (p) =>
				p.kind === "cursor"
					? Arr.map(cursorBreaksOf(p.plan, p.table), (b) => `${b} in ${Str.slice(0, 240)(p.text)}`)
					: []
			)
		}
	})

/** The law's verdict over what lawOver found: its DELETEs by tuple id, its cursors' shape, then its reads. */
const assertLaw = (found: Effect.Success<ReturnType<typeof lawOver>>): void => {
	assert.deepEqual(
		found.removals,
		[],
		"every removal of a stored row is its deleter's DELETE WHERE CURRENT OF, its target read by a Tid Scan"
	)
	assert.deepEqual(
		found.cursors,
		[],
		"every deleter's cursor locks each row of its relation an index read reaches, the LockRows directly over the read"
	)
	assert.deepEqual(
		found.seeks,
		[],
		"every keyed read of a stored relation seeks a key its statement binds whole, none of it left to a Filter"
	)
	assert.deepEqual(found.probes, [], "no statement probes a session table once a row of another relation")
	assert.deepEqual(
		found.wholeReads,
		[],
		"no statement reads a stored relation whole but one whose bounded rows fit one heap page"
	)
}

/** The law over one test schema's installation's load file, at the situation's store. */
const probedIn = (situation: Situation, side: SubstrateCase<Installed>) =>
	loadOf(situation, side.value).pipe(
		Effect.flatMap((load) => lawOver(load, side.value, storeOf(situation, side.value))),
		Effect.provideService(Substrate, side.substrate),
		Effect.scoped,
		bounded
	)

export const aLoadsStatementsReadItsSessionTablesWholeNeverOnceARow = property.exhaust(
	finite(word(loadStores)),
	{
		needs: {
			shelf: Substrate.fresh(shelfTemplate),
			lineage: Substrate.fresh(lineageTemplate),
			generations: Substrate.fresh(generationsTemplate)
		},
		box: "the generic plan of every statement of each test schema's load file, no plan advice, over an empty store, Shelf's over Head and Page sized past the crossover and analysed, and Generations' over Elder sized and analysed",
		situations: [...loadStores],
		check:
			(sides, c: Case<Situation>) =>
			(situation) =>
				Effect.gen(function* () {
					c.note(situation)
					const side = yield* sides[schemaOf(situation)]
					const found = yield* probedIn(situation, side)
					assertLaw(found)
					assert.ok(
						schemaOf(situation) !== "shelf" || Arr.isReadonlyArrayNonEmpty(found.deletes),
						"Shelf's load file deletes Head's dropped rows by tuple id"
					)
				}),
		oracle: {
			kind: "specification",
			name: "EXPLAIN (GENERIC_PLAN, FORMAT JSON) of the load file's statements over its session tables"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/load/checks.ts",
				original:
					"\t\t\t\t\t: { when: [...when.when, when.expr, ...expr.when], expr: stored(expr.expr) }\n",
				replacement:
					"\t\t\t\t\t: { when: [...when.when, when.expr, ...expr.when], expr: expr.expr }\n",
				why: "An admit that reads a partial generated column (a heir's pred(n), Generations') as its generation's own type, numeric, not the column's, binds the referenced key's column through a cast no index of it seeks: the store probe seeks a prefix of the key and filters the rest."
			},
			{
				file: "packages/engine/src/load/derive.ts",
				original:
					'\t\t\t\t\t\t\t{ name: deletedName, materialized: "MATERIALIZED", query: dropped.deleted(goneName) },\n',
				replacement:
					'\t\t\t\t\t\t\t{ name: deletedName, materialized: "MATERIALIZED", query: { kind: "merge", with: { kind: "none" }, table: create.name, alias: "r1", using: cteRefAs(goneName, "g"), on: and(mapNonEmpty(columns, (c) => eq(col("r1", c), col("g", c)))), whens: [{ match: "MATCHED", condition: [], action: { kind: "delete" } }], returning: [target(col("r1", columns[0]))], region: { kind: "rows", of: "the dropped rows" } } },\n',
				why: "A refill that removes Head's dropped rows by a MERGE INTO S USING the dropped rows ON their columns WHEN MATCHED THEN DELETE, in place of its deleter's PERFORM, removes stored rows by a join the planner reads S for, not where a cursor over each key stands."
			},
			{
				file: "test/pg/load/plans.test.ts",
				original: '\t\t\t\t\tpagePastCrossover(installed)\n\t\t\t\t],\n\t\t\t\tseeks: "unjudged"\n',
				replacement:
					'\t\t\t\t\tpagePastCrossover(installed)\n\t\t\t\t],\n\t\t\t\tseeks: "judged"\n',
				why: "The seek law held over the never-analysed sized store goes red on Page's tie, a whole-key read seeking the prefix its unique indexes share, which PostgreSQL's clamp and add_path order make there (docs/limits.md): the analysed store's premise is what the law holds by."
			},
			{
				file: "test/pg/load/shelf.fixtures.ts",
				original: "\t\t\treturn { schema: s.schema, logins: [s.login, s.readers] }\n",
				replacement: "\t\t\treturn { schema: s.schema, logins: [s.login] }\n",
				why: "A Shelf installed without the login that reads Head leaves Head live, no table, no upkeep, no deleter and no refill in the load file: the template refuses it at planning by name (load/claims.ts), before a case can pass over a load that never touches it."
			},
			{
				file: "packages/engine/src/physical/ddl/tid-delete.ts",
				original: "\t\t\t\t[and(mapNonEmpty(key, (k) => eq(col(stored, k), col(given, k))))]\n",
				replacement: "\t\t\t\t[]\n",
				why: "A deleter whose probe reads S apart from the row handed it, the fenced read taking no parameter of it, is planned once and kept across the cursor's join, a Materialize over a scan of S between the LockRows and S: the rows it locks are no index read's at the row the cursor stands on."
			},
			{
				file: "packages/engine/src/load/derive.ts",
				original:
					'\t\t\t\t\t\t\t{ name: deletedName, materialized: "MATERIALIZED", query: dropped.deleted(goneName) },\n',
				replacement:
					'\t\t\t\t\t\t\t{\n\t\t\t\t\t\t\t\tname: deletedName,\n\t\t\t\t\t\t\t\tmaterialized: "MATERIALIZED",\n\t\t\t\t\t\t\t\tquery: {\n\t\t\t\t\t\t\t\t\tkind: "delete",\n\t\t\t\t\t\t\t\t\twith: { kind: "none" },\n\t\t\t\t\t\t\t\t\ttable: create.name,\n\t\t\t\t\t\t\t\t\talias: "r1",\n\t\t\t\t\t\t\t\t\tusing: [cteRefAs(goneName, "g")],\n\t\t\t\t\t\t\t\t\twhere: columns.map((c) => eq(col("r1", c), col("g", c))),\n\t\t\t\t\t\t\t\t\treturning: columns.map((c) => target(col("r1", c)))\n\t\t\t\t\t\t\t\t}\n\t\t\t\t\t\t\t},\n',
				why: "A refill that deletes Head's dropped rows inline, a DELETE of S USING the dropped rows joined by their columns (the join form the deleter's PERFORM replaced), keeps a stored DELETE in the load file whose target the planner reads by a scan, never by tuple id: the DELETE's target read is no Tid Scan."
			},
			{
				file: "packages/engine/src/physical/ddl/tid-delete.ts",
				original: `\t\t\t\t\tkind: "deleteEach",\n\t\t\t\t\tcursor: cursorName,\n\t\t\t\t\tquery: select(\n\t\t\t\t\t\tprovedCore(\n\t\t\t\t\t\t\t"keyed",\n\t\t\t\t\t\t\tkey.map((_, i) => target(col(probe, \`c\${i + 1}\`))),\n\t\t\t\t\t\t\t[\n\t\t\t\t\t\t\t\t{\n\t\t\t\t\t\t\t\t\tkind: "joins",\n\t\t\t\t\t\t\t\t\tfirst: {\n\t\t\t\t\t\t\t\t\t\tkind: "function",\n\t\t\t\t\t\t\t\t\t\tcall: call("unnest", [{ kind: "plVar", name: rowsParam }]),\n\t\t\t\t\t\t\t\t\t\talias: given,\n\t\t\t\t\t\t\t\t\t\tcolumns: { kind: "named", names: [], ordinality: false },\n\t\t\t\t\t\t\t\t\t\tlateral: false,\n\t\t\t\t\t\t\t\t\t\trows: "operand"\n\t\t\t\t\t\t\t\t\t},\n\t\t\t\t\t\t\t\t\tsteps: [{ kind: "cross", source: derived(probed, probe, true) }]\n\t\t\t\t\t\t\t\t}\n\t\t\t\t\t\t\t],\n\t\t\t\t\t\t\t[]\n\t\t\t\t\t\t)\n\t\t\t\t\t),\n\t\t\t\t\tlockOf: probe,\n\t\t\t\t\ttable\n`,
				replacement: `\t\t\t\t\tkind: "modify",\n\t\t\t\t\tstatement: {\n\t\t\t\t\t\tkind: "delete",\n\t\t\t\t\t\twith: { kind: "none" },\n\t\t\t\t\t\ttable,\n\t\t\t\t\t\talias: stored,\n\t\t\t\t\t\tusing: [\n\t\t\t\t\t\t\tderived(\n\t\t\t\t\t\t\t\tnamedQuery(\n\t\t\t\t\t\t\t\t\tselect(\n\t\t\t\t\t\t\t\t\t\tprovedCore(\n\t\t\t\t\t\t\t\t\t\t\t"keyed",\n\t\t\t\t\t\t\t\t\t\t\tkey.map((_, i) => target(col(probe, \`c\${i + 1}\`))),\n\t\t\t\t\t\t\t\t\t\t\t[\n\t\t\t\t\t\t\t\t\t\t\t\t{\n\t\t\t\t\t\t\t\t\t\t\t\t\tkind: "joins",\n\t\t\t\t\t\t\t\t\t\t\t\t\tfirst: {\n\t\t\t\t\t\t\t\t\t\t\t\t\t\tkind: "function",\n\t\t\t\t\t\t\t\t\t\t\t\t\t\tcall: call("unnest", [{ kind: "plVar", name: rowsParam }]),\n\t\t\t\t\t\t\t\t\t\t\t\t\t\talias: given,\n\t\t\t\t\t\t\t\t\t\t\t\t\t\tcolumns: { kind: "named", names: [], ordinality: false },\n\t\t\t\t\t\t\t\t\t\t\t\t\t\tlateral: false,\n\t\t\t\t\t\t\t\t\t\t\t\t\t\trows: "operand"\n\t\t\t\t\t\t\t\t\t\t\t\t\t},\n\t\t\t\t\t\t\t\t\t\t\t\t\tsteps: [{ kind: "cross", source: derived(probed, probe, true) }]\n\t\t\t\t\t\t\t\t\t\t\t\t}\n\t\t\t\t\t\t\t\t\t\t\t],\n\t\t\t\t\t\t\t\t\t\t\t[]\n\t\t\t\t\t\t\t\t\t\t)\n\t\t\t\t\t\t\t\t\t),\n\t\t\t\t\t\t\t\t\tkey\n\t\t\t\t\t\t\t\t),\n\t\t\t\t\t\t\t\t"ids",\n\t\t\t\t\t\t\t\tfalse\n\t\t\t\t\t\t\t)\n\t\t\t\t\t\t],\n\t\t\t\t\t\twhere: [and(mapNonEmpty(key, (k) => eq(col(stored, k), col("ids", k))))],\n\t\t\t\t\t\treturning: []\n\t\t\t\t\t}\n`,
				why: "A deleter that deletes S's rows by a join of S to the rows handed it (the USING form the CURRENT OF deleter replaced) lets the planner choose how it reads its target: past the crossover with advice absent it reads Head by a scan rather than by tuple id, so Shelf's sized case meets a DELETE whose target is no Tid Scan."
			},
			{
				file: "packages/engine/src/load/checks.ts",
				original: "\t\treturn [inKeySet(set, (c) => col(at, c))]\n",
				replacement:
					'\t\treturn [exists(writtenSublink, () => simpleSelect([], [{ kind: "table", table: twin.table, alias: "load_i" }], fields.map((f) => not(or([lt(col("load_i", f.column), col(at, f.column)), lt(col(at, f.column), col("load_i", f.column))])))))]\n',
				why: "A stands check that tells the staged row among the stored ones by a correlated read of the twin of a key holding a stamped instant (Shelf's Stamp, its at stamped by its clock), correlated by no equality PostgreSQL could hash or join, scans a session table once for every stored row it tries."
			},
			{
				file: "packages/engine/src/load/compile.ts",
				original:
					'\t\t\tusing: [],\n\t\t\twhere: [\n\t\t\t\tge(\n\t\t\t\t\tcol("s", stageOrdinals.document),\n\t\t\t\t\tsubquery(writtenSublink, () =>\n\t\t\t\t\t\toperandSelect(\n\t\t\t\t\t\t\tprovedCore("oneRow", [targetAs(col("c", "document"), "document")], [cteRefAs(cut, "c")], [])\n\t\t\t\t\t\t)\n\t\t\t\t\t)\n\t\t\t\t)\n\t\t\t],',
				replacement:
					'\t\t\tusing: [cteRefAs(cut, "c")],\n\t\t\twhere: [ge(col("s", stageOrdinals.document), col("c", "document"))],',
				why: "The cut's DELETE of each stage joined to the cut's one row puts each stage on a nested loop's inner side, read once a row of the cut."
			}
		]
	}
)

/** What a drawn schema's load file reaches: one relation loaded, or several, one of them a reference's. */
type DrawnSituation = "a schema of one relation" | "a schema of several relations"

/**
 * The law over drawn schemas' load files: each a schema the write oracle draws (oracle/write/schema.ts schemaSketchGen,
 * resolved), installed as `grizzle generate` drafts it, its whole role's one loaded member inserting into every
 * relation it holds (plans.fixtures.ts drawnLoadInstall), every statement of its load file and of each deleter it
 * calls planned with advice absent over its empty store, held to the law property 1 holds the test schemas to.
 */
export const aDrawnSchemasLoadReadsItsSessionTablesWholeNeverOnceARow = property.explore(
	drawnSchemaGen,
	{
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: ["a schema of one relation", "a schema of several relations"],
		check:
			({ substrate }, c: Case<DrawnSituation>) =>
			(schema) =>
				Effect.gen(function* () {
					const side = yield* substrate
					c.note(
						Arr.flatMap(schema.groups, (g) => g.relations).length === 1
							? "a schema of one relation"
							: "a schema of several relations"
					)
					const found = yield* Effect.gen(function* () {
						const { installed, login } = yield* drawnLoadInstall(schema, ordinarySession)
						const loads = yield* servedLoadsOf(installed, login, login.workload)
						const served = Option.getOrThrow(Arr.head(loads))
						return yield* lawOver(served, installed, {
							sizing: [],
							premises: [],
							seeks: "unjudged"
						})
					}).pipe(Effect.provideService(Substrate, side.substrate), Effect.scoped, bounded)
					assertLaw(found)
				}),
		oracle: {
			kind: "specification",
			name: "EXPLAIN (GENERIC_PLAN, FORMAT JSON) of a drawn schema's load file's statements over its session tables"
		},
		kept: [
			{
				token: ReplayToken(
					"test/pg/load/plans.test.ts#aDrawnSchemasLoadReadsItsSessionTablesWholeNeverOnceARow:3.0:1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"a drawn G1R13(a, pred(b), c) contained in G1R12(a, b, c), G1R12 inserted by the same statement (D's wave 1 on 9ab71d82): its admit read the insert's CTE by a correlated EXISTS under an OR, a SubPlan scanning it once a staged row, and its store probe compared b in numeric, keyed on (a, c) alone; load/checks.ts visibleTarget now reads the statement's inserted keys as one set built once (load/visible.ts keySet) and generatedOver casts a generation to its column's type",
				since: "2026-12-13"
			},
			{
				token: ReplayToken(
					"test/pg/load/plans.test.ts#aDrawnSchemasLoadReadsItsSessionTablesWholeNeverOnceARow:3.1:1.1.0.l2j.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"a drawn G0R0(a) loaded alone (B's flag6): its stratum insert joined the least document's row of each key, a DISTINCT ON of the stage, on a nested loop's inner side, rescanned once a source row; load/stage.ts leastOf now reads each key's least row from one map built once (load/visible.ts keyValues), and the source's normal read is its distinct stage columns",
				since: "2026-12-13"
			},
			{
				token: ReplayToken(
					"test/pg/load/plans.test.ts#aDrawnSchemasLoadReadsItsSessionTablesWholeNeverOnceARow:-:1.1.pa8.l2j.l2j.0.0.0.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"a drawn G0R0(a bool, b bool, c int4) keyed by (a, b) (real14-L's red): its probe of the store is a Seq Scan, a table of at most four rows that one heap page holds; analysis/physical/cardinality.ts bounds the key at its domains' product and probes.ts onePageTables admits the whole read of a table so bounded (main's ruling (ii)), and the case kills a boolean counted unbounded",
				since: "2026-12-13"
			}
		],
		kills: [
			{
				file: "packages/engine/src/analysis/physical/cardinality.ts",
				original: "\t\t? atMost(2n, just)\n",
				replacement: "\t\t? unbounded\n",
				why: "A key of booleans whose domain no bound counts leaves its relation unbounded, so the whole read of a table of at most four rows its probe makes is refused: the one-page bound of a key of finite domains is what the law admits such a read by."
			},
			{
				file: "packages/engine/src/load/checks.ts",
				original:
					'\t\t\t\t\t\tfirst: { kind: "table", table: w.twin, alias: twin },\n\t\t\t\t\t\tsteps: [\n\t\t\t\t\t\t\t{\n\t\t\t\t\t\t\t\tkind: "on",\n\t\t\t\t\t\t\t\tsource: { kind: "table", table: w.table, alias: row },',
				replacement:
					'\t\t\t\t\t\tfirst: { kind: "table", table: w.table, alias: row },\n\t\t\t\t\t\tsteps: [\n\t\t\t\t\t\t\t{\n\t\t\t\t\t\t\t\tkind: "on",\n\t\t\t\t\t\t\t\tsource: { kind: "table", table: w.twin, alias: twin },',
				why: "A delta CTE driven by the stored table probes the twin at each stored row's key, a session table read once a row; the binder refuses it at compile (a twin bound as an inner keyed read), so the load file is never generated."
			},
			{
				file: "packages/engine/src/load/compile.ts",
				original:
					'\t\t\tusing: [],\n\t\t\twhere: [\n\t\t\t\tge(\n\t\t\t\t\tcol("s", stageOrdinals.document),\n\t\t\t\t\tsubquery(writtenSublink, () =>\n\t\t\t\t\t\toperandSelect(\n\t\t\t\t\t\t\tprovedCore("oneRow", [targetAs(col("c", "document"), "document")], [cteRefAs(cut, "c")], [])\n\t\t\t\t\t\t)\n\t\t\t\t\t)\n\t\t\t\t)\n\t\t\t],',
				replacement:
					'\t\t\tusing: [cteRefAs(cut, "c")],\n\t\t\twhere: [ge(col("s", stageOrdinals.document), col("c", "document"))],',
				why: "The cut's DELETE of each stage joined to the cut's one row puts each stage on a nested loop's inner side, read once a row of the cut, in every drawn schema's load file."
			}
		]
	}
)

/** What a drawn plan reaches: a session read once a row, a session read once a statement, a whole stored read. */
type LawSituation =
	| "a session table read once a row of another relation"
	| "a session table read once a statement"
	| "a stored relation read whole"
	| "a session table only written"

/** Every node of a plan, itself first. */
const nodesIn = (n: Read): ReadonlyArray<Read> => [n, ...Arr.flatMap(n.Plans ?? [], nodesIn)]

export const aProbeIsASessionTablesScanThatRunsOnceARowOfAnotherRelation = property.explore(
	recorded(planGen, lawPlans),
	{
		needs: {},
		situations: [
			"a session table read once a row of another relation",
			"a session table read once a statement",
			"a stored relation read whole",
			"a session table only written"
		],
		check: (_, c: Case<LawSituation>) => (plan) =>
			Effect.sync(() => {
				const model = modelRefusedOf(plan)
				const sessions = Arr.filter(nodesIn(plan), (n) =>
					Str.startsWith("grizzle_")(n["Relation Name"] ?? "")
				)
				if (Arr.some(sessions, (n) => Str.endsWith(" Scan")(n["Node Type"]))) {
					c.note(
						Arr.some(model, Str.startsWith("grizzle_"))
							? "a session table read once a row of another relation"
							: "a session table read once a statement"
					)
				}
				if (Arr.some(sessions, (n) => n["Node Type"] === "ModifyTable")) {
					c.note("a session table only written")
				}
				if (Arr.some(model, (r) => !Str.startsWith("grizzle_")(r) && !Str.startsWith("CTE ")(r))) {
					c.note("a stored relation read whole")
				}
				assertThat(Arr.map(refusedReadsOf(plan, new Set()), relationOfRead), multisetOf(model))
			}),
		oracle: {
			kind: "second-implementation",
			name: "an executor model counting each scan's runs at one row a source and at two (plans.fixtures.ts modelRefusedOf)"
		},
		kept: [
			{
				token: ReplayToken(
					"test/pg/load/plans.test.ts#aProbeIsASessionTablesScanThatRunsOnceARowOfAnotherRelation:-:1"
				),
				reason: "a session table hashed under a SubPlan, built once",
				since: "2026-12-13"
			},
			{
				token: ReplayToken(
					"test/pg/load/plans.test.ts#aProbeIsASessionTablesScanThatRunsOnceARowOfAnotherRelation:-:2"
				),
				reason: "a session table scanned under a SubPlan",
				since: "2026-12-13"
			},
			{
				token: ReplayToken(
					"test/pg/load/plans.test.ts#aProbeIsASessionTablesScanThatRunsOnceARowOfAnotherRelation:-:3"
				),
				reason: "a session table on a Nested Loop's inner side",
				since: "2026-12-13"
			},
			{
				token: ReplayToken(
					"test/pg/load/plans.test.ts#aProbeIsASessionTablesScanThatRunsOnceARowOfAnotherRelation:-:4"
				),
				reason: "a session table hashed with a parameter of the row outside it",
				since: "2026-12-13"
			},
			{
				token: ReplayToken(
					"test/pg/load/plans.test.ts#aProbeIsASessionTablesScanThatRunsOnceARowOfAnotherRelation:-:5"
				),
				reason: "a session table hashed into a DISTINCT on a Nested Loop's inner side, built once",
				since: "2026-12-13"
			},
			{
				token: ReplayToken(
					"test/pg/load/plans.test.ts#aProbeIsASessionTablesScanThatRunsOnceARowOfAnotherRelation:-:6"
				),
				reason: "a session table on a Nested Loop's inner side beside a one-row plain aggregate",
				since: "2026-12-13"
			},
			{
				token: ReplayToken(
					"test/pg/load/plans.test.ts#aProbeIsASessionTablesScanThatRunsOnceARowOfAnotherRelation:-:7"
				),
				reason: "a session table written on a Nested Loop's inner side, never scanned",
				since: "2026-12-13"
			},
			{
				token: ReplayToken(
					"test/pg/load/plans.test.ts#aProbeIsASessionTablesScanThatRunsOnceARowOfAnotherRelation:-:8"
				),
				reason: "a session table read by an uncorrelated InitPlan under a SubPlan, once",
				since: "2026-12-13"
			},
			{
				token: ReplayToken(
					"test/pg/load/plans.test.ts#aProbeIsASessionTablesScanThatRunsOnceARowOfAnotherRelation:-:9"
				),
				reason: "a stored relation read whole by a Seq Scan",
				since: "2026-12-13"
			},
			{
				token: ReplayToken(
					"test/pg/load/plans.test.ts#aProbeIsASessionTablesScanThatRunsOnceARowOfAnotherRelation:-:a"
				),
				reason: "a stored relation hashed whole for a session table's join",
				since: "2026-12-13"
			},
			{
				token: ReplayToken(
					"test/pg/load/plans.test.ts#aProbeIsASessionTablesScanThatRunsOnceARowOfAnotherRelation:-:b"
				),
				reason:
					"a session table hashed under a SubPlan, a cast's schema-qualified type in its condition",
				since: "2026-12-13"
			},
			{
				token: ReplayToken(
					"test/pg/load/plans.test.ts#aProbeIsASessionTablesScanThatRunsOnceARowOfAnotherRelation:-:c"
				),
				reason: "a CTE over a session table scanned on a Nested Loop's inner side",
				since: "2026-12-13"
			},
			{
				token: ReplayToken(
					"test/pg/load/plans.test.ts#aProbeIsASessionTablesScanThatRunsOnceARowOfAnotherRelation:-:d"
				),
				reason: "a session table read by a parameter-free InitPlan under a rescanned LATERAL, once",
				since: "2026-12-13"
			},
			{
				token: ReplayToken(
					"test/pg/load/plans.test.ts#aProbeIsASessionTablesScanThatRunsOnceARowOfAnotherRelation:-:e"
				),
				reason:
					"a session table under an InitPlan, an installation's function called in its filter",
				since: "2026-12-13"
			},
			{
				token: ReplayToken(
					"test/pg/load/plans.test.ts#aProbeIsASessionTablesScanThatRunsOnceARowOfAnotherRelation:-:f"
				),
				reason: "a session table scanned once, a statement's own parameter aside",
				since: "2026-12-13"
			},
			{
				token: ReplayToken(
					"test/pg/load/plans.test.ts#aProbeIsASessionTablesScanThatRunsOnceARowOfAnotherRelation:-:g"
				),
				reason:
					"a DELETE by tid scanning its own target whole, joined by its tid alone, refused: its bound rests on the planner's costing, which the law does not check",
				since: "2026-12-13"
			}
		],
		kills: [
			{
				file: "test/support/load/probes.ts",
				original: '\t\t? { kind: "once" }\n\t\t: child["Parent Relationship"] === "SubPlan"',
				replacement: '\t\t? standing\n\t\t: child["Parent Relationship"] === "SubPlan"',
				why: "A law that does not count a parameter-free inner Hash as built once names the probe P1's judge sub-links are allowed to keep."
			},
			{
				file: "test/support/load/probes.ts",
				original: '\t(node["Node Type"] === "Aggregate" && node.Strategy === "Hashed")',
				replacement: "\tfalse",
				why: "A law that counts a parameter-free hashed DISTINCT on a Nested Loop's inner side as scanned once a row names the probe H's positive EXISTS rewrite is built to remove."
			},
			{
				file: "test/support/load/probes.ts",
				original:
					'\t(node["Node Type"] === "Aggregate" &&\n\t\tnode.Strategy === "Plain" &&\n\t\tnode["Group Key"] === undefined) ||',
				replacement: "\tfalse ||",
				why: "A law that counts a Nested Loop's inner side beside a one-row plain aggregate (a carrier's fills, a cross join of two ungrouped counts) as read once a row names a probe that runs once."
			},
			{
				file: "test/support/load/probes.ts",
				original: 'const scans = (node: Read): boolean => Str.endsWith(" Scan")(node["Node Type"])',
				replacement: "const scans = (node: Read): boolean => node !== undefined",
				why: "A law that counts a ModifyTable's target as a scan names a probe where a statement only writes the session table (C's refill deltas, r415 and r109)."
			},
			{
				file: "test/support/load/probes.ts",
				original:
					'\t(keeps(child) || child["Parent Relationship"] === "InitPlan") && !parameterized(child)',
				replacement: "\tkeeps(child) && !parameterized(child)",
				why: "A law that counts an uncorrelated InitPlan (a CTE's, B's r9; B and C's credit map) under a SubPlan as run once a row names a probe that runs once a statement."
			},
			{
				file: "test/support/load/probes.ts",
				original: '\t\tnode["Node Type"] === "Seq Scan" &&\n\t\trelation !== undefined &&',
				replacement:
					'\t\treturn n["Node Type"] === "Index Scan" &&\n\t\t\trelation !== undefined &&',
				why: "A law that reads no Seq Scan of a stored relation as whole passes a load that hashes or scans the store whole, its cost the relation's size (C's refill MERGE, hashing a stored relation from the planner's ten-page floor)."
			},
			{
				file: "test/support/load/probes.ts",
				original: '\'(?<![:\\\\w$".])(?:"((?:',
				replacement: "'(?:\"((?:",
				why: "A law that reads a cast's schema-qualified type (`::schema.type`) as a reference to a relation outside the subtree counts a parameter-free hash as parameterized (A's r124, r154, r241 and r345)."
			},
			{
				file: "test/support/load/probes.ts",
				original:
					'\t\t: node["Node Type"] === "CTE Scan" && cte !== undefined && sessionCtes.has(cte)',
				replacement:
					'\t\t: node["Node Type"] === "CTE Scan" && cte !== undefined && !sessionCtes.has(cte)',
				why: "A law that takes a CTE's once-run producing subtree for its reads passes a CTE Scan of a session table's CTE on a Nested Loop's inner side, its tuplestore reread once a row."
			},

			{
				file: "test/support/load/probes.ts",
				original: "(?![\\\\w$]|\\\\s*\\\\()",
				replacement: "(?!\\\\s*\\\\()",
				why: "A law whose alias pattern backtracks one character into a function's name (`schema.functio` before `n(`) reads an installation's function call as a column of a relation outside the subtree, so a stage's guard calling it counts as parameterized (G's r9)."
			}
		]
	}
)
