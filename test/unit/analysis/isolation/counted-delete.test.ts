/**
 * A counted family's member deleted from an array is served under READ COMMITTED, its borrows the unit keys its facts
 * bind: the member's unit at each fact's group, and the owner's unit at the same value, the owner's key, whose count and
 * ends the delete changes (analysis/isolation/borrows.ts memberBorrows). The delete compiles one removal statement
 * (write/family/removals.ts) whose CTE of put-updated members a stratum of no put leaves `WHERE false`, and every read
 * of the touched groups is bound to the deleted facts' input through a UNION and COALESCEs over it, which the
 * extraction reads as yielding no row (program/isolation/extract.ts rowlessFrom, nullFolded). Before, generate refused
 * the delete (BorrowRefused: "Group: unit Id ... id unbound; Tag: unit Grp ... grp unbound"), so no form deleted a
 * counted member (census DERIVED-WRITES, lane COUNTED-DELETE).
 *
 * The box: Shop's counted family, Tag keyed (grp, id) under unit Grp and Group under unit Id, both mutable; a ChangeSet
 * deleting Tag rows from an array, alone or before an insert of others: 2 cases.
 *
 * Oracle: universal: the delete is served, borrowing Grp and Id exclusively, each at the deleted facts' grp.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { boolean, finite } from "@bjornpagen/testing/gen"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Result } from "effect"
import { resolveConfig } from "#cli/config.ts"
import { draftSchema } from "#cli/generate.ts"
import { compileSchema, loadedConfig } from "#cli/installations.ts"
import { silentPhases } from "#compiler/core/phase.ts"
import { emptySnapshot } from "#compiler/deploy/snapshot/read.ts"
import { workload } from "#compiler/program/workload/value.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { drawn, int4, natural } from "#compiler/public/fields.ts"
import {
	counted,
	fin,
	login,
	mutable,
	on,
	relation,
	schema,
	unit,
	wholeEntriesOf
} from "#compiler/public/schema.ts"
import { roleBuilder as role } from "#compiler/schema/world.ts"
import { defineConfig } from "#index.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"
import { offlineOwner } from "#test/support/pg/cli/support.ts"
import { file } from "#test/support/unit/cli/served-borrowed.fixtures.ts"

const Group = relation("Group", { id: int4, size: drawn(natural) }, ["id"])
const Tag = relation("Tag", { grp: int4, id: int4, payload: int4 }, ["grp", "id"])

/** A counted family of Tags in each Group, both open in their units: a schema of its own for each case, whose login
 * holds its writer alone. */
const shop = () =>
	schema(
		"Shop",
		[Group, Tag],
		[
			counted(on(Tag, "grp"), fin(Group, "size")),
			unit("Id", { id: int4 }),
			unit("Grp", { grp: int4 }),
			mutable(Group),
			mutable(Tag)
		]
	)

/** The slot of the deleted facts, whose grp every borrow is keyed at. */
const deleted = "slot:0:delete:none:Tag"

export const aCountedMembersDeleteFromAnArrayIsServedBorrowingItsUnitsAtTheFactsGroup =
	property.exhaust(finite(boolean), {
		box: "Shop's counted Tags deleted from an array, alone or before an insert of others",
		needs: {},
		situations: [],
		check: () => (inserts: boolean) =>
			Effect.gen(function* () {
				const Shop = shop()
				const writer = role(Shop, "writer", wholeEntriesOf(Shop), { write: ["Group", "Tag"] })
				const deletes = ChangeSet.empty(writer).delete(Tag, [{ grp: 1, id: 1, payload: 1 }])
				const program = inserts ? deletes.insert(Tag, [{ grp: 2, id: 2, payload: 2 }]) : deletes
				const app = login(Shop, "app", [writer], {
					workload: [workload(writer, { remove: program })]
				})
				const config = yield* Effect.flatMap(
					resolveConfig(
						defineConfig({
							installations: () => Promise.resolve({ schemas: [Shop], logins: [app] }),
							migrations: "migrations",
							rolePrefixBytes: 0,
							connection: Effect.succeed(offlineOwner)
						}),
						file
					),
					loadedConfig
				)
				const configured = defined(config.schemas[0], "the configured schema")
				const compiled = yield* Effect.fromResult(compileSchema(configured))
				const draft = yield* Effect.result(
					draftSchema(
						compiled,
						emptySnapshot({ schemaName: configured.declared, schema: configured.ident }),
						[],
						noDeclarations,
						silentPhases
					)
				)
				assert.ok(
					Result.isSuccess(draft) && draft.success.served.kind === "logins",
					`a counted member's delete is served, where ${Result.isFailure(draft) ? draft.failure.message : "its schema plans no login"}`
				)
				const variants = defined(
					draft.success.served.logins.get("app")?.roles.get("writer")?.members.get("remove"),
					"the writer's remove"
				)
				assert.ok(variants.kind === "form", "remove compiles one form")
				const atDeleted = Arr.flatMap(variants.entry.compiled.locks.borrows, (b) =>
					b.lock.kind === "unit" &&
					b.mode === "exclusive" &&
					Arr.some(
						b.keys,
						(k) =>
							k.kind === "bound" &&
							Arr.some(k.keys, (key) =>
								Arr.some(
									key,
									(f) =>
										f.source.kind === "input" &&
										f.source.parameter === deleted &&
										f.source.field === "grp"
								)
							)
					)
						? [b.lock.unit]
						: []
				)
				assertThat(
					atDeleted,
					setOf(["Grp", "Id"]),
					"the delete borrows Grp and Id exclusively at the deleted facts' grp"
				)
			}),
		oracle: {
			kind: "universal",
			name: "a counted member's delete from an array is served, borrowing Grp and Id exclusively at its facts' grp"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original:
					"\t\t\t\tpushed.map((p) => p.expr),\n\t\t\t\tc.ctes,\n\t\t\t\tnew Set()\n\t\t\t)\n",
				replacement:
					"\t\t\t\tpushed.map((p) => p.expr),\n\t\t\t\tc.ctes,\n\t\t\t\tnew Set()\n\t\t\t) && false\n",
				why: "The removal's reads under WHERE false stand, at no key: the delete is refused at Tag's and Group's units."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: "\t\t\t\t\tconst expr = nullFolded(t.expr, ctes)\n",
				replacement: "\t\t\t\t\tconst expr = t.expr\n",
				why: "The redrawn members' keys, COALESCEs over the empty put-updated rows, carry nothing: the in-place update of Tag reads at no key of Grp."
			}
		]
	})
