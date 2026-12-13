/**
 * The box of load/derive's tests: stored relations of each upkeep form over closed holders, compiled as its serving
 * installation, its inserted relations' twins and its refills (load/derive.ts setRefills), which test/pg/load/
 * derive.test.ts installs and runs and test/unit/physical/heap-tables.test.ts prints.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { Array as Arr } from "effect"
import { deriveSourceOf, setRefills } from "#compiler/load/derive.ts"
import type { SetRefill } from "#compiler/load/types.ts"
import type { Installation } from "#compiler/physical/install/compile.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { check, derived, relation, schema, unit } from "#compiler/public/schema.ts"
import { binary, lit, objectName, types } from "#compiler/sql/build.ts"
import type { InstallCompile } from "#test/support/oracle/install/real.ts"
import { readerLogin, servingInstallation } from "#test/support/serving.ts"

/** A learner's sessions, closed, in the learner's unit. */
export const Session = relation("Session", { child: int4, s: int4 }, ["child", "s"])

/** A learner's answers in a session, closed, in the learner's unit. */
export const Answer = relation("Answer", { child: int4, s: int4, n: int4 }, ["child", "s", "n"])

/** A store's pull of a source, closed, the root of the pull's unit. */
export const Pull = relation("Pull", { store: int4, source: int4 }, ["store", "source"])

/** A pull's tests, each of a kind, closed, in the pull's unit. */
export const PullTest = relation(
	"PullTest",
	{ store: int4, source: int4, test: int4, kind: int4 },
	["store", "source", "kind", "test"]
)

const Base = schema(
	"LoadDerive",
	[Session, Answer, Pull, PullTest],
	[unit("Learner", { child: int4 }), unit("PullUnit", { store: int4, source: int4 })]
)

/** Each session's last answer: a unit form at (child, s), the Latest head a later answer moves. */
export const SessionLast = derived(
	"SessionLast",
	query(Base).rule((r) => {
		const { child, s, n } = v(Answer, "a")
		return r.match(Answer, { child, s, n }).find({ child, s, last: r.max(n) })
	})
)

/** The learners who answered: a checked delta form. */
export const Answered = derived(
	"Answered",
	query(Base).rule((r) => {
		const { child } = v(Answer, "a")
		return r.match(Answer, { child }).find({ child })
	})
)

/** Each session no answer is of: a checked delta form whose facts an answer withdraws. */
export const Unanswered = derived(
	"Unanswered",
	query(Base).rule((r) => {
		const { child, s } = v(Session, "q")
		return r.match(Session, { child, s }).where(r.not(Answer, { child, s })).find({ child, s })
	})
)

/** Each learner's answers counted: a counted form. */
export const Tally = derived(
	"Tally",
	query(Base).rule((r) => {
		const { child, s, n } = v(Answer, "a")
		return r.match(Answer, { child, s, n }).find({ child, answers: r.count() })
	})
)

/** Each session's answers counted: a counted form grouped narrower than its unit, the learner, as Shelf's Uses counts
 * each book's editions of each text. */
export const SessionTally = derived(
	"SessionTally",
	query(Base).rule((r) => {
		const { child, s, n } = v(Answer, "a")
		return r.match(Answer, { child, s, n }).find({ child, s, answers: r.count() })
	})
)

/** Each pull's count of its tests, 0 at a pull of none: a counted form with a zero arm (qti-pie's TestTally). */
export const TestTally = derived(
	"TestTally",
	query(Base)
		.rule((r) => {
			const { store, source, test, kind } = v(PullTest, "t")
			return r.match(PullTest, { store, source, test, kind }).find({ store, source, n: r.count() })
		})
		.rule((r) => {
			const { store, source } = v(Pull, "p")
			return r
				.match(Pull, { store, source })
				.where(r.not(PullTest, { store, source }))
				.find({ store, source, n: 0n })
		})
)

/** The highest last answer a session may hold: a CHECK of SessionLast's table, which a load's refill must refuse a
 * derived row against, never fire (load/derive.ts DeriveInput `admits`). */
export const highestLast = 3

const Level1 = schema.extend(
	[Base],
	"LoadDerive_1",
	[SessionLast, Answered, Unanswered, Tally, SessionTally, TestTally],
	[check("SessionLast_low", SessionLast, (d) => Logic.le(d.last, highestLast))]
)

/** Each session's last answer of at least 2 as a fact of its whole heading, over SessionLast's table: a refill over a
 * refilled relation, whose old row a moved head withdraws. */
export const LastSeen = derived(
	"LastSeen",
	query(Level1).rule((r) => {
		const { child, s, last } = v(SessionLast, "l")
		return r
			.match(SessionLast, { child, s, last })
			.where(Logic.ge(last, 2))
			.find({ child, s, last })
	})
)

export const deriveSchema = schema.extend([Level1], "LoadDerive_2", [LastSeen], [])

/** The relations a document inserts into. */
export const insertedNames = ["Session", "Answer", "Pull", "PullTest"] as const
export type Inserted = (typeof insertedNames)[number]

/** The added twin of an inserted relation, and the refill delta of a stored one, in the apply's session. */
export const twinTable = (relation: string) => objectName("pg_temp", `load_twin_${relation}`)

/** The box's compile: the serving installation, a read of each stored relation, so a table holds each. */
export const deriveCompile: InstallCompile = servingInstallation(
	readerLogin(deriveSchema, [
		SessionLast,
		Answered,
		Unanswered,
		Tally,
		SessionTally,
		TestTally,
		LastSeen
	])
)

/** The refills of the box's `installation` over its inserted relations, each twin and delta a temporary table. */
export const refillsOf = (installation: Installation): ReadonlyArray<SetRefill> => {
	const twins = new Map(
		Arr.map(insertedNames, (name) => {
			const relation = defined(installation.laws.theory.relations[name], `relation ${name}`)
			if (relation.kind === "closed") {
				return assert.fail(`${name}, an installed table`)
			}
			return [
				name,
				{
					table: twinTable(name),
					key: Arr.map(relation.primary.fields, (f) => ({
						name: installation.names.column(name, f.name),
						type: types.integer
					}))
				}
			] as const
		})
	)
	return setRefills(deriveSourceOf(installation), {
		twins,
		delta: twinTable,
		staged: (relation) => objectName("pg_temp", `load_staged_${relation}`),
		admits: (relation) => (column) =>
			relation === "SessionLast"
				? [
						binary(
							"<=",
							column(installation.names.column("SessionLast", "last")),
							lit.int(highestLast, types.integer)
						)
					]
				: []
	})
}
