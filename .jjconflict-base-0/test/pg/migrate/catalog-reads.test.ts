/**
 * The drift check's catalog reads on PostgreSQL 19 (adapter/admission/drift.ts descriptionSelect, roles.ts
 * privilegesSelect): each reads a schema's objects through the dependency PostgreSQL records of every object on its
 * namespace (sql/catalog.ts namespaceMembers), by index probes keyed by the namespace's oid, since no index of pg_class,
 * pg_type or pg_proc leads with the namespace; edullm's ledger result composition's description read 29k blocks a call,
 * 1.35 M of the database's whole life's 1.84 M, by scans of each catalog once an arm and of pg_constraint once an index
 * (GATE5, census 5).
 *
 * - **Property:** a stray session's objects in a schema, every kind a description reads by its schema: the description's
 *   keys of its relations, types, functions and statistics objects are exactly the schema's by the namespace columns
 *   (relnamespace, typnamespace, pronamespace, stxnamespace), a relation's row type, an implicit array and an
 *   extension's member left out as both leave them, and that reach holds every object the situation made there.
 * - **Oracle:** specification, the reach restated by the namespace columns over the catalog PostgreSQL holds.
 * - **Box, exhausted:** each situation (catalog-reads.fixtures.ts situations): every relation kind, every type kind,
 *   every routine kind, a statistics object, a superuser's objects, objects moved in and out by ALTER ... SET SCHEMA,
 *   and an extension's members beside a table it takes.
 * - **Kills:** a reach that drops a composite type's relation; one that drops an index.
 * - **Features:** each situation.
 *
 * And the work each read does is its schema's own: the rows its plan examines (every row each scan of it reads, its
 * filters' among them, and every pair its joins examine, over all of their loops) never grow as the database grows by
 * objects no schema read holds.
 *
 * - **Property:** a schema of one unit and of four (catalog-reads.fixtures.ts schemaStatements), then the database
 *   doubled three times by unrelated tables, indexes, views, types, functions and statistics objects, each read's rows
 *   counted after each doubling, planned as the drift check plans it (a generic plan under the read's advice,
 *   adapter/admission/drift.ts advised), its catalogs as the template left them or analyzed after each doubling: the
 *   rows it examines after the second and the third are at most those after the one before.
 * - **Oracle:** EXPLAIN ANALYZE's counts of each node of the read's generic plan (bench/harness/explain.ts
 *   rowsScannedAndPaired), as the totals their rounded averages admit: refused only where a count's least passes the
 *   most of one before it.
 * - **Box, exhausted:** each read, the description and the privileges read, over each size, under each statistics state.
 * - **Kills:** a description under no advice; the privileges read's members unadvised; the functions of a
 *   description read by pronamespace; an index's constraint found by conindid alone; the
 *   privileges read's functions by pronamespace.
 * - **Features:** each read over each size.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	adviceCases,
	type AdviceFeature,
	adviceFeatures,
	adviceOf,
	reachOf,
	situationNames,
	type SituationName,
	situations,
	workCases,
	type WorkFeature,
	workFeatures,
	workOf
} from "#test/pg/migrate/catalog-reads.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** Every kind of object a stray session makes in a schema is described exactly as the namespace columns reach it. */
export const aDescriptionReachesEveryObjectItsSchemasNamespaceColumnsHold = property.exhaust(
	finite((source) => source.draw(element(situations))),
	{
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: situationNames satisfies ReadonlyArray<Reached<SituationName>>,
		check:
			({ substrate }, k: Case<SituationName>) =>
			(situation) =>
				Effect.provideServiceEffect(
					Effect.sync(() => k.note(situation.name)).pipe(Effect.andThen(reachOf(situation))),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				),
		oracle: {
			kind: "specification",
			name: "the schema's relations, types, functions and statistics objects by the namespace columns, row types, implicit arrays and extension members left out"
		},
		box: "each situation: every relation, type and routine kind, a statistics object, a superuser's objects, objects moved in and out, an extension's members",
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/admission/drift.ts",
				original:
					'\t\t\tC.catalogCore(\n\t\t\t\trow(c),\n\t\t\t\t[C.join(t.item, c.item, C.eq(c.col("oid"), t.col("typrelid")))],\n\t\t\t\tC.eq(t.col("typtype"), C.letter("c"))\n\t\t\t),\n',
				replacement: "",
				why: "A description reaches no composite type's relation, so a stray CREATE TYPE ... AS is never drift."
			},
			{
				file: "packages/grizzle/src/adapter/admission/drift.ts",
				original: '\t\t\t\t\t\tC.eq(c.col("oid"), i.col("indexrelid"))\n',
				replacement: "\t\t\t\t\t\tC.bool(false)\n",
				why: "A description reaches no index, so a stray CREATE INDEX is never drift."
			}
		]
	}
)

/** Each catalog read examines its schema's own rows: doubling the database by unrelated objects adds none. */
export const aCatalogReadExaminesItsSchemasRowsAndNoneOfTheDatabasesOthers = property.exhaust(
	finite((source) => source.draw(element(workCases))),
	{
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: workFeatures satisfies ReadonlyArray<Reached<WorkFeature>>,
		check:
			({ substrate }, k: Case<WorkFeature>) =>
			(w) =>
				Effect.provideServiceEffect(
					Effect.sync(() => k.note(w.feature)).pipe(
						Effect.andThen(workOf(w.read, w.units, w.statistics))
					),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				),
		oracle: {
			kind: "postgresql",
			name: "EXPLAIN ANALYZE's counts of the rows each scan of the read's generic plan read and each of its joins paired"
		},
		box: "the description and the privileges read over a schema of one and of four units, the database doubled three times, its catalogs as grown and analyzed",
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/admission/drift.ts",
				original:
					'\t\t\t\t[C.namespaceMembers("pg_proc", "p").item],\n\t\t\t\tnotExtensionMember(names, "pg_proc", p.col("oid"))',
				replacement:
					'\t\t\t\t[C.inNamespace(p.item, n, p.col("pronamespace"))],\n\t\t\t\tC.and([inSchema(n), notExtensionMember(names, "pg_proc", p.col("oid"))])',
				why: "A description reads its schema's functions by a scan of pg_proc, every function of the database."
			},
			{
				file: "packages/grizzle/src/adapter/admission/drift.ts",
				original: 'C.join(i.item, k.item, C.eq(k.col("conrelid"), i.col("indrelid")))',
				replacement: "C.join(i.item, k.item, C.bool(true))",
				why: "An index's constraint is found by conindid alone, a scan of pg_constraint, every constraint of the database, an index."
			},
			{
				file: "packages/grizzle/src/adapter/admission/roles.ts",
				original: '\tconst f = C.namespaceMembers("pg_proc", "f")',
				replacement: '\tconst f = C.from("pg_proc", "f")',
				why: "The privileges read reads its schemas' functions by a scan of pg_proc, every function of the database."
			},
			{
				file: "packages/grizzle/src/adapter/admission/drift.ts",
				original: "export const descriptionAdvice: string = describing.advice",
				replacement: 'export const descriptionAdvice: string = ""',
				why: "A description is planned under no advice, so analyzed catalogs plan its arms by hash joins over scans of pg_constraint and pg_statistic_ext."
			},
			{
				file: "packages/engine/src/sql/catalog.ts",
				original: "\t\t...sublinkAdvice(arm.core)\n",
				replacement: "",
				why: "A pinned arm's scalar reads are planned by the catalogs' statistics, scans of pg_attrdef, pg_sequence and pg_collation, every schema's defaults, sequences and collations."
			},
			{
				file: "packages/grizzle/src/adapter/admission/drift.ts",
				original: '["d", "pg_attrdef_adrelid_adnum_index"]',
				replacement: "",
				why: "A column's default is read by a scan of pg_attrdef, every default of the database."
			}
		]
	}
)

/**
 * Every scan of a catalog a pinned read's plan performs is one its advice states, under every statistics state: the
 * scans the planner generated advice for, every level's, each among the scans the read's advice states, so none is
 * chosen by the catalogs' statistics, whatever they say.
 */
export const everyScanOfAPinnedCatalogReadIsOneItsAdviceStates = property.exhaust(
	finite((source) => source.draw(element(adviceCases))),
	{
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: adviceFeatures satisfies ReadonlyArray<Reached<AdviceFeature>>,
		check:
			({ substrate }, k: Case<AdviceFeature>) =>
			(c) =>
				Effect.provideServiceEffect(
					Effect.sync(() => k.note(c.feature)).pipe(Effect.andThen(adviceOf(c.read, c.statistics))),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				),
		oracle: {
			kind: "postgresql",
			name: "the scans pg_plan_advice generates advice for from the plan the read is planned to, against the read's own advice"
		},
		box: "the description and the privileges read over a schema of four units, the database doubled once, its catalogs as grown and analyzed",
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/admission/roles.ts",
				original: '\t\tC.namespaceMemberAdvice,\n\t\t...C.armAdvice(judgedRelation, "relation"),',
				replacement: '\t\t...C.armAdvice(judgedRelation, "relation"),',
				why: "The privileges read's namespace members are read by any plan, a scan of pg_depend among them."
			},
			{
				file: "packages/engine/src/sql/catalog.ts",
				original: "\t\t...sublinkAdvice(arm.core)\n",
				replacement: "",
				why: "A pinned arm's scalar reads are planned by the catalogs' statistics."
			},
			{
				file: "packages/grizzle/src/adapter/admission/roles.ts",
				original:
					'\tC.cast(C.catalogCall("to_regrole", [C.catalogCall("quote_ident", [C.param(1, "text")])]), "oid")',
				replacement: '\tC.roleOid(C.param(1, "text"))',
				why: "The grantee is read from pg_roles, a scan of pg_authid, every role of the cluster."
			}
		]
	}
)
