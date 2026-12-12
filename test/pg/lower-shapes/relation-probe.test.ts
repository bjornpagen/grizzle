/**
 * A relation parameter's rows that bind a stored table at columns no declared key leads with drive a probe of the
 * table at each row: qti-pie's Timeback metadata filter reads MetadataString at (kind, path), each path one of the
 * call's rows, where its key leads with the entry. Read with the rows after the table, the read bound the table at
 * its kind alone, a roster's share no index was requested for, and with no advice in force PostgreSQL read it whole and
 * hash-joined the rows. Read with the rows first (sql/bind.ts #drivenOrder), each row probes the table at its (kind,
 * path), the index requested there as a scalar parameter's equality requests it.
 *
 * On PostgreSQL 19, strings of entries of two kinds at many paths (relation-probe.fixtures.ts), the table in each
 * pg_class state (test/support/advice.ts PgClassState), the read run with no advice in force.
 *
 * Oracle: the read's index scans of the table read at most the strings at the paths its rows name, and a sequential
 * scan of it reads at most one probe's pages for each row (a table counted empty or analysed small, whose whole scan
 * costs less than a descent).
 *
 * Space: the entries, the paths each holds, the paths the rows name, each pg_class state.
 *
 * Features: one path named and many; each pg_class state.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type ProbeFeature,
	probeGen,
	relationProbeTemplate,
	runProbe
} from "#test/pg/lower-shapes/relation-probe.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

const situations = [
	"one path named",
	"many paths named",
	"its table never vacuumed",
	"its table counted empty",
	"its table analyzed",
	"its table skewed",
	"its table large"
] as const satisfies ReadonlyArray<Reached<ProbeFeature>>

/** A relation parameter's rows probe the table they bind at each row's columns, never read it whole. */
export const aRelationParametersRowsProbeTheTableTheyBindAtEachRowNeverReadItWhole =
	property.explore(probeGen, {
		needs: { stored: Substrate.rolledBack(relationProbeTemplate) },
		situations,
		check:
			({ stored }, c) =>
			(drawn) =>
				Effect.gen(function* () {
					const { connection, value } = yield* stored
					yield* runProbe(value.installed, connection, drawn, c)
				}),
		oracle: {
			kind: "universal",
			name: "probes at the rows: the read's index scans read at most the strings at the paths its rows name, a sequential scan at most one probe's pages a row, with no advice in force, in any pg_class state"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t\tif (driver > at) {\n",
				replacement: "\t\t\tif (driver < 0) {\n",
				why: "The rows stay after the table they bind: the table is read at its kind alone, beside an equality no index serves, a missed index the binding refuses (an internal compiler error), where it read the table whole and hash-joined the rows."
			}
		]
	})
