/**
 * A load whose statement inserts a reference's target beside its referrer compiles whichever key of the target the
 * reference names: its admit reads the targets the statement inserts as a set of the referenced columns, each typed by
 * its column of the target (load/checks.ts visibleTarget), a column of a UNIQUE as well as of the primary key.
 *
 * Each case, a login of one loaded member inserting Parent and Child in one statement (Lineage's shape,
 * test/pg/load/reference.fixtures.ts), Child's reference immediate (it names every field of Parent): `primary`,
 * `Parent(parent)` and Child's `parent` contained in its primary key; `unique`, `Parent(parent) → code` and Child's
 * (parent, code) contained in the UNIQUE over them, a superkey whose `code` no primary key holds.
 * Compiled as `grizzle generate` drafts the installation, with no database (test/support/compiled-served.ts
 * compiledInstallation).
 *
 * Oracle: the specification: both compile.
 */
import { assert, defined } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Cause, Effect, Exit, Option } from "effect"
import { builtLogin } from "#adapter/served/login.ts"
import { firstCodebook } from "#compiler/ir/codes.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { int4 } from "#compiler/public/fields.ts"
import { contained, login, on, relation, role, schema, unit } from "#compiler/public/schema.ts"
import { loaded, workload } from "#compiler/public/workload.ts"
import { rostersOf } from "#compiler/schema/own.ts"
import { succeeded } from "#test/support/assert.ts"
import { compiledInstallation } from "#test/support/compiled-served.ts"

const situations = ["primary", "unique"] as const
type Situation = (typeof situations)[number]

/** The login of one loaded member inserting `Parent(parent)` and Child, Child's `parent` in Parent's primary key. */
const primaryLogin = () => {
	const Parent = relation("Parent", { parent: int4 }, ["parent"])
	const Child = relation("Child", { child: int4, parent: int4, code: int4 }, ["child"])
	const base = schema(
		"unique_target_primary",
		[Parent, Child],
		[
			unit.sealed("Parents", { parent: int4 }),
			unit("Children", { child: int4 }),
			contained(on(Child, "parent"), on(Parent, "parent"))
		]
	)
	const loader = role(
		base,
		"loader",
		{ Parent, Child },
		{ writes: { Parent: "insert", Child: "insert" }, contexts: [], scope: {} }
	)
	const load = ChangeSet.empty(loader).insertAll({ Parent: [], Child: [] })
	return login(base, "server", [loader], {
		connections: 1000,
		sla: { millis: 600_000 },
		workload: [workload(loader, { load: loaded(load) })]
	})
}

/** The login of one loaded member inserting `Parent(parent) → code` and Child, Child's (parent, code) in the UNIQUE
 * superkey over them. */
const uniqueLogin = () => {
	const Parent = relation("Parent", { parent: int4, code: int4 }, ["parent"])
	const Child = relation("Child", { child: int4, parent: int4, code: int4 }, ["child"])
	const base = schema(
		"unique_target_unique",
		[Parent, Child],
		[
			unit.sealed("Parents", { parent: int4 }),
			unit("Children", { child: int4 }),
			contained(on(Child, "parent", "code"), on(Parent, "parent", "code"))
		]
	)
	const loader = role(
		base,
		"loader",
		{ Parent, Child },
		{ writes: { Parent: "insert", Child: "insert" }, contexts: [], scope: {} }
	)
	const load = ChangeSet.empty(loader).insertAll({ Parent: [], Child: [] })
	return login(base, "server", [loader], {
		connections: 1000,
		sla: { millis: 600_000 },
		workload: [workload(loader, { load: loaded(load) })]
	})
}

/** The login of `situation`. */
const loginOf = (situation: Situation) => (situation === "primary" ? primaryLogin() : uniqueLogin())

/** The internal error the compile of `situation`'s login dies by, or none where it compiles. */
const compileDefect = (situation: Situation): Option.Option<string> => {
	const built = defined(builtLogin(loginOf(situation)), "a login built by login(...)")
	const owned = succeeded(built.base.content.owned(), "the login's base")
	const exit = Effect.runSyncExit(
		compiledInstallation(built, owned, firstCodebook(rostersOf(owned)))
	)
	return Exit.isSuccess(exit) ? Option.none() : Option.some(String(Cause.squash(exit.cause)))
}

/** A load whose statement inserts the target of a reference to a UNIQUE of it compiles, as one to its primary key does. */
export const aLoadInsertingTheTargetOfAReferenceToAUniqueBesideItsReferrerCompiles =
	property.exhaust(
		finite((source): Situation => source.draw(element(situations))),
		{
			needs: {},
			situations: situations satisfies ReadonlyArray<Reached<Situation>>,
			check: (_, c: Case<Situation>) => (situation) =>
				Effect.sync(() => {
					c.note(situation)
					assert.deepEqual(
						compileDefect(situation),
						Option.none(),
						`the ${situation} load compiles`
					)
				}),
			oracle: {
				kind: "specification",
				name: "load/checks.ts visibleTarget: a referenced column typed by its column of the target, whichever key holds it"
			},
			box: "a loaded member inserting Parent and Child in one statement, Child's code contained in Parent's primary key or in a UNIQUE of it",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/load/checks.ts",
					original: "\t\t\t\t\tinfo.heading.find((f) => f.column === o.target),\n",
					replacement: "\t\t\t\t\tinfo.primary.fields.find((f) => f.column === o.target),\n",
					why: "A referenced column read off the target's primary key alone: a reference to a UNIQUE beside it dies at compile by the internal error naming the column."
				}
			]
		}
	)
