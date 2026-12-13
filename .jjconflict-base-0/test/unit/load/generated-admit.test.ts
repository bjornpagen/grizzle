/**
 * A load whose insert is admitted by an immediate reference over a generated column compiles: the reference's column
 * is the row's generation over the columns the insert writes (load/checks.ts loadAdmits, `generatedOver`), since an
 * insert writes no generated column and a stage holds only what a document states.
 *
 * Each case, a login of one loaded member inserting `Next(a, b)` from a relation parameter, `b` a natural, beside
 * `Prior(a, b)`: `pred`, Next's `(a, pred(b))` contained in Prior's `(a, b)`, the containment PostgreSQL holds by a
 * reference over Next's generated predecessor of `b`; `plain`, Next's `(a, b)` contained in Prior's, a reference over
 * written columns alone. Compiled as `grizzle generate` drafts the installation, with no database
 * (test/support/compiled-served.ts compiledInstallation).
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
import { int4, natural } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	contained,
	login,
	on,
	pred,
	relation,
	role,
	schema,
	unit
} from "#compiler/public/schema.ts"
import { loaded, workload } from "#compiler/public/workload.ts"
import { rostersOf } from "#compiler/schema/own.ts"
import { succeeded } from "#test/support/assert.ts"
import { compiledInstallation } from "#test/support/compiled-served.ts"

const situations = ["pred", "plain"] as const
type Situation = (typeof situations)[number]

/** The login of one loaded member inserting Next, contained in Prior at its predecessor or at itself. */
const loginOf = (situation: Situation) => {
	const Prior = relation("Prior", { a: int4, b: natural }, ["a", "b"])
	const Next = relation("Next", { a: int4, b: natural }, ["a", "b"])
	const base = schema(
		`generated_admit_${situation}`,
		[Prior, Next],
		[
			unit("Items", { a: int4 }),
			situation === "pred"
				? contained(on(Next, "a", pred("b")), on(Prior, "a", "b"))
				: contained(on(Next, "a", "b"), on(Prior, "a", "b"))
		]
	)
	const loader = role(
		base,
		"loader",
		{ Next },
		{ writes: { Next: "insert" }, contexts: [], scope: {} }
	)
	const load = ChangeSet.empty(loader).insert(
		Next,
		query(loader).rule((r) => {
			const nexts = r.relation("nexts", { a: int4, b: natural })
			const { a, b } = v(nexts, "n")
			return r.match(nexts, { a, b }).find({ a, b })
		})
	)
	return login(base, "server", [loader], {
		connections: 1000,
		sla: { millis: 600_000 },
		workload: [workload(loader, { load: loaded(load) })]
	})
}

/** The internal error the compile of `situation`'s login dies by, or none where it compiles. */
const compileDefect = (situation: Situation): Option.Option<string> => {
	const built = defined(builtLogin(loginOf(situation)), "a login built by login(...)")
	const owned = succeeded(built.base.content.owned(), "the login's base")
	const exit = Effect.runSyncExit(
		compiledInstallation(built, owned, firstCodebook(rostersOf(owned)))
	)
	return Exit.isSuccess(exit) ? Option.none() : Option.some(String(Cause.squash(exit.cause)))
}

/** A load admitted by a reference over a generated column compiles, as one over written columns does. */
export const aLoadAdmittedByAReferenceOverAGeneratedColumnCompiles = property.exhaust(
	finite((source): Situation => source.draw(element(situations))),
	{
		needs: {},
		situations: situations satisfies ReadonlyArray<Reached<Situation>>,
		check: (_, c: Case<Situation>) => (situation) =>
			Effect.sync(() => {
				c.note(situation)
				assert.deepEqual(compileDefect(situation), Option.none(), `the ${situation} load compiles`)
			}),
		oracle: {
			kind: "specification",
			name: "load/checks.ts loadAdmits: an admitted row's generated column is its generation over the columns its insert writes"
		},
		box: "a loaded member inserting Next from a relation parameter, contained in Prior at pred(b) or at b",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/load/checks.ts",
				original: "\t\t\tisGenerated(columns, name) ? undefined : column(name)\n",
				replacement: "\t\t\tcolumn(name)\n",
				why: "An admitted row's generated column is asked of the insert, which writes none: the pred load dies by the internal error naming the column."
			}
		]
	}
)
