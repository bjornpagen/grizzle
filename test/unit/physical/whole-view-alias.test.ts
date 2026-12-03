/**
 * A whole view's table is planned under one alias in every compile that reads the view: the alias the body of each
 * whole view an installation creates names its table by (physical/ddl/roles.ts wholeView) is the alias the catalog of a
 * login over a level below the configured schema reads that table under (physical/access/catalog.ts lawCatalogOf,
 * sql/bind.ts BindView `whole`), whatever closed imports the installation and the level serve. Both are the table's
 * installed identifier in upper case (sql/naming.ts wholeViewAlias), a name of the table's alone. The installation's law
 * model holds every level's relations and admits every login's served imports as stored canonical relations, and a
 * level's model its own levels' relations and its own logins' imports alone (cli/generate.ts installationUnder,
 * planningOf, adapter/served/login.ts basisUnder), so an alias numbered by its relation's place among the stored
 * relations of the model a compile read, `v<n>`, named in a login's advice another relation than the one its view's body
 * plans under wherever a stored relation the installation's model holds and the level's does not stood before it, a
 * canonical relation of another level's import or a relation of a level above: metis's logins below its configured
 * level, over a generate at 8a3b5857 (assignment_live 1586 of its 1592 whole view atoms, student_app 2002 of 2549), each
 * such atom naming an alias no relation its statement reads is planned under, so PostgreSQL matched none of them and
 * planned those reads by its own costs (VIEW-ALIAS).
 *
 * The box is whole-view-alias.fixtures.ts: Root's content, First's Visit, Second's Seen and Top's Note, installed at Top,
 * a login over Root, First or Second holding every relation of its level whole, and a stored closed derivation over the
 * content imported by no login's served program, another level's login's, or the level's own login's, whose table the
 * login reads, where its level admits the import, through the whole view the installation creates of it.
 *
 * Oracle: the installation's own whole views, a second implementation: each view's body, which PostgreSQL flattens into
 * the level that reads it and plans its table there under the alias the body names it by.
 *
 * Features: each whose import the derivation is.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Order } from "effect"
import { isCanonicalName } from "#compiler/analysis/derived/canonical.ts"
import { nameKey } from "#compiler/sql/ast.ts"
import {
	aliasCase,
	heldRelations,
	installedAndRead,
	type Served
} from "#test/unit/physical/whole-view-alias.fixtures.ts"

/**
 * Every whole view a login below the configured schema reads names its table by the alias its body in the installation
 * names it by, whatever closed imports the installation and the level serve.
 */
export const aWholeViewsTableIsPlannedUnderOneAliasInEveryCompileThatReadsTheView =
	property.exhaust(finite(aliasCase), {
		needs: {},
		situations: ["no login's", "another level's", "the level's own"] satisfies ReadonlyArray<
			Reached<Served>
		>,
		check: (_, c: Case<Served>) => (drawn) =>
			Effect.sync(() => {
				const { installation, catalog } = installedAndRead(drawn)
				const read = new Set<string>()
				for (const view of installation.statements) {
					if (view.kind !== "createView" || view.barrier) {
						continue
					}
					const viewed = catalog.view(nameKey(view.name))
					if (viewed?.kind !== "whole") {
						continue
					}
					const body = view.query.body
					const from = body.kind === "core" ? body.from : []
					assert.deepEqual(
						Arr.map(from, (item) => (item.kind === "table" ? item.alias : item.kind)),
						[viewed.alias],
						`${drawn.level}, the import ${drawn.served}: the login reads ${viewed.table.relation}'s whole view ${view.name.name} under the alias its body names the table by`
					)
					read.add(viewed.table.relation)
				}
				const relations = Arr.sort([...read], Order.String)
				assert.deepEqual<ReadonlyArray<string>>(
					Arr.filter(relations, (r) => !isCanonicalName(r)),
					heldRelations(drawn),
					`${drawn.level}: the login reads every relation of its level through a whole view the installation creates`
				)
				assert.equal(
					Arr.some(relations, isCanonicalName),
					drawn.served === "the level's own",
					`${drawn.level}, the import ${drawn.served}: the login reads the derivation's table through its whole view exactly where its level admits the import`
				)
				c.note(drawn.served)
			}),
		oracle: {
			kind: "second-implementation",
			name: "the installation's whole views, each body naming its table by the alias PostgreSQL plans the table under once it flattens the view"
		},
		box: "a login over Root, First or Second of a four-level chain installed at Top, holding its level whole, beside a stored closed derivation over Root's content that no login's served program imports, another level's login's does, or the level's own login's does",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/access/catalog.ts",
				original: "\t\t\t\talias: wholeViewAlias(source),\n",
				replacement:
					"\t\t\t\talias: wholeViewAlias({ ...source, name: 'v' + String(Object.keys(model.theory.relations).indexOf(relation) + 1) }),\n",
				why: "A whole view's alias numbered by its relation's place in the law model the compile reads: a login's advice names each whole view's table by a name its body never plans it under, so PostgreSQL matches no atom of it (metis's logins below its configured level, VIEW-ALIAS)."
			}
		]
	})
