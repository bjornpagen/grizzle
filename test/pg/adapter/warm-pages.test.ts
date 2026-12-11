/**
 * A warm read reads the same pages alone and after another database of its server reset its session: its warm count,
 * the pages pg_stat_statements counts of a call that planned nothing, is its pinned plan's alone. PostgreSQL's shared
 * invalidation queue is the server's, every database's (sinvaladt.c): a transaction that queues more messages than it
 * holds, as an installation's migration does, resets every session that was not reading it, which empties its catalog,
 * relation and plan caches, so its next call plans every statement again and reads the catalog pages it needs back,
 * inside its own execution where a function's statements plan. A count of that call is the refill's and no statement's:
 * metis's budget counted a student's instructions at 1,050 pages beside seven workers' installations on its member,
 * where alone it reads 811 (PAGEDET); here the warm read reads 3 pages, and the call the burst reset read 175. A call
 * that planned is refused as no warm count (NotWarm), and once the read is warm again it reads the alone count's pages.
 *
 * Each case, on a fresh clone of one relation read by its key: its backends counting every statement's pages and plans
 * (pg_stat_statements, track all, for the database alone), the login's layer over a pool of one session, the read called
 * twice to warm it, then counted warm; then nothing, or the read called while another session holds its relation
 * locked, where it reads no message, and the member's owner database commits a transaction that queues more messages
 * than the queue holds (warm-pages.fixtures.ts burstSql); then the read counted warm again.
 *
 * Oracle: PostgreSQL's pg_stat_statements, its pages and plans of the login's statements around each call: a warm call
 * plans nothing and reads the alone count's pages; the call the burst reset planned again.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	runWarmPages,
	type WarmPagesFeature,
	warmPagesGen,
	warmPagesTemplate
} from "#test/pg/adapter/warm-pages.fixtures.ts"
import { bounded } from "#test/support/deadline.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * A warm read's pages are its pinned plan's alone: counted again, or after another database's burst reset its session
 * and a call of it planned again, which is no warm count, its warm pages are the ones it read alone.
 */
export const aWarmReadReadsItsPagesAloneAndAfterAnotherDatabaseResetItsSession = property.exhaust(
	finite(warmPagesGen),
	{
		needs: { fixture: Substrate.fresh(warmPagesTemplate) },
		situations: ["again", "reset"] satisfies ReadonlyArray<Reached<WarmPagesFeature>>,
		check:
			({ fixture }, c) =>
			(feature) =>
				fixture.pipe(
					Effect.flatMap((taken) => runWarmPages(taken, feature, c)),
					Effect.scoped,
					bounded
				),
		oracle: {
			kind: "postgresql",
			name: "pg_stat_statements' pages and plans of the login's statements around each call of the read"
		},
		box: "a read of one relation by its key on a pool of one session, counted warm alone, then again or after another database's burst reset its session",
		kept: [],
		kills: [
			{
				file: "test/pg/adapter/warm-pages.fixtures.ts",
				original: "\t\t\t\tif (planned > 0n) {\n",
				replacement: "\t\t\t\tif (planned < 0n) {\n",
				why: "A count that takes a call that planned for a warm one: the read the burst reset is counted with the catalog pages its planning read back, past its warm pages alone, as metis's budget counted 1,050 pages of a read of 811."
			},
			{
				file: "packages/engine/src/physical/ddl/startup.ts",
				original: '\t{ parameter: "lc_time", value: "C.UTF-8" },\n\tgenericPlans\n',
				replacement: '\t{ parameter: "lc_time", value: "C.UTF-8" }\n',
				why: "A login's defaults without generic plans: its session plans the read with its values at each of its first five calls, so the third call, counted warm, plans, and no count of it is warm."
			}
		]
	}
)
