/**
 * The indexes standing as a migration's files run (deploy/locks/demand.ts StandingIndexes), which a data step's plan
 * advice may read through (deploy/render/advise.ts): an index stands exactly while its table does, under the table's
 * name of the moment, so a table dropped, or renamed aside and dropped, leaves none of its indexes standing, and a table
 * renamed keeps them.
 *
 * Each case installs T and U, each of a primary key (T's t_pk, U's u_pk), as a previous snapshot records them, then
 * runs its situation's statements, each a draft of its own: T dropped; T renamed aside and the aside dropped; T renamed;
 * or nothing. The lock catalog learned no table's drop and kept a renamed table's indexes under its old name too, so a
 * dropped table's t_pk stood for every later step of the migration.
 *
 * Oracle: specification, PostgreSQL's catalog: an index is dropped with its table (dependency.c findDependentObjects)
 * and keeps its name and schema through its table's rename.
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { StandingIndexes } from "#compiler/deploy/locks/demand.ts"
import { emptySnapshot, installedState } from "#compiler/deploy/snapshot/read.ts"
import type { WholeStatement } from "#compiler/deploy/snapshot/recorded.ts"
import type { AlterTable, ObjectName, SqlStatement } from "#compiler/sql/ast.ts"
import { types } from "#compiler/sql/build.ts"
import { testKey } from "#test/support/kernel/key.ts"

const situations = ["dropped", "aside", "renamed", "kept"] as const
type Situation = (typeof situations)[number]

const schema = "s"
const t: ObjectName = { schema, name: "t" }
const u: ObjectName = { schema, name: "u" }

/** A table of one integer column, its primary key `key`. */
const keyed = (table: ObjectName, key: string): WholeStatement => ({
	kind: "createTable",
	persistence: "logged",
	table,
	columns: [
		{
			name: "c",
			type: types.integer,
			collation: "default",
			compression: "default",
			generated: { kind: "plain" }
		}
	],
	primaryKey: { kind: "primaryKey", name: key, columns: [{ column: "c", withoutOverlaps: false }] },
	secondary: []
})

/** The statements a situation runs after the installation, in their order. */
const statementsOf = (situation: Situation): ReadonlyArray<Exclude<SqlStatement, AlterTable>> => {
	switch (situation) {
		case "dropped":
			return [{ kind: "drop", object: "TABLE", name: t, ifExists: false }]
		case "aside":
			return [
				{ kind: "rename", object: "TABLE", name: t, to: "t_aside" },
				{ kind: "drop", object: "TABLE", name: { schema, name: "t_aside" }, ifExists: false }
			]
		case "renamed":
			return [{ kind: "rename", object: "TABLE", name: t, to: "t2" }]
		case "kept":
			return []
	}
}

/** Whether T's key stands once a situation's statements ran: while T does, under whatever name. */
const tStands = (situation: Situation): boolean => situation === "renamed" || situation === "kept"

/** An index stands exactly while its table does, so a dropped table's, renamed aside or not, stands no longer. */
export const anIndexStandsExactlyWhileItsTableDoesSoADroppedTablesRenamedAsideOrNotStandsNoLonger =
	property.exhaust(
		finite((source): Situation => source.draw(element(situations))),
		{
			box: "T dropped, T renamed aside and dropped, T renamed, and nothing, over T and U of a primary key each (4 cases)",
			needs: {},
			situations: situations satisfies ReadonlyArray<Reached<Situation>>,
			check: (_, c: Case<Situation>) => (situation) =>
				Effect.sync(() => {
					c.note(situation)
					const empty = installedState(emptySnapshot(testKey))
					const previous = {
						...empty,
						manifest: {
							...empty.manifest,
							objects: [
								{
									kind: "table" as const,
									ident: "t and u",
									ddl: [keyed(t, "t_pk"), keyed(u, "u_pk")],
									unnamed: []
								}
							]
						}
					}
					const standing = new StandingIndexes(previous)
					for (const statement of statementsOf(situation)) {
						standing.ran({ kind: "statement", statement })
					}
					assert.equal(
						standing.stands({ schema, name: "t_pk" }),
						tStands(situation),
						`T's key stands exactly while T does, ${situation}`
					)
					assert.equal(
						standing.stands({ schema, name: "u_pk" }),
						true,
						`U's key stands, ${situation}`
					)
				}),
			oracle: {
				kind: "specification",
				name: "PostgreSQL's catalog: an index is dropped with its table and keeps its name and schema through its table's rename"
			},
			kept: [],
			kills: [
				{
					file: "packages/engine/src/deploy/locks/demand.ts",
					original:
						'\t} else if ((s.kind === "rename" || s.kind === "drop") && s.object === "TABLE") {\n\t\tcatalogOf.indexes.delete(named(s.name))\n\t} else if',
					replacement: "\t} else if",
					why: "The catalog learns no table's drop and keeps a renamed table's indexes under its old name: T's key stands once T is dropped, renamed aside or not."
				},
				{
					file: "packages/engine/src/deploy/locks/demand.ts",
					original:
						'\t} else if ((s.kind === "rename" || s.kind === "drop") && s.object === "TABLE") {',
					replacement: '\t} else if (s.kind === "drop" && s.object === "TABLE") {',
					why: "A renamed table's indexes stand under its old name too: T renamed aside and the aside dropped leaves T's key standing under T."
				}
			]
		}
	)
