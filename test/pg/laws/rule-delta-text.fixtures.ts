/** What rule-delta-text.test.ts reads: its schema and template, its space, and each case's run. */

import { type Gen, int } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Data, Effect, Formatter, Option } from "effect"
import { sqlstates } from "#compiler/core/sqlstate.ts"
import { compileInstallation } from "#compiler/program/install.ts"
import { Logic } from "#compiler/public/compute.ts"
import { float8, int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { check, derived, relation, schema, unit } from "#compiler/public/schema.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { type Installed, migratedTemplate, noPlaceholders } from "#test/support/install-migrate.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"
import { refusalOf } from "#test/support/substrate.ts"
import type { RawSession } from "#test/support/substrate/session.ts"

/** A document's measurements, each a float. */
const M = relation("M", { doc: int4, at: int4, x: float8 }, ["doc", "at"])

const Base = schema("delta_text", [M], [unit("Document", { doc: int4 }, "keyed")])

/**
 * M's measurements by document: a projection no wider than the document's unit, whose upkeep would re-derive a
 * document's facts at every write of it, so it is live (analysis/derived/storage.ts) and the check over it a rule the
 * judge holds over M's delta, read back from the text its capture set.
 */
const measured = derived(
	"Measured",
	query(Base).rule((r) => {
		const { doc, at, x } = v(M, "m")
		return r.match(M, { doc, at, x }).find({ doc, x })
	})
)

/** Every measurement is below 1: a check the judge holds over M's delta. */
const Text = schema.extend(
	[Base],
	"delta_text_1",
	[measured],
	[check("BelowOne", measured, (d) => Logic.lt(d.x, 1))]
)

/** Text installed through its first migration, with no login. */
export const textTemplate = migratedTemplate({
	declaredIn: import.meta,
	name: "rule delta text",
	content: { schema: "delta_text", logins: [] },
	versions: [{ schema: Text, declarations: noDeclarations }],
	options: {
		label: "rule_delta_text",
		extensions: [],
		compile: compileInstallation,
		ambient: ordinarySession,
		review: noPlaceholders
	}
})

/**
 * A case: the session's extra_float_digits as it writes, -15 to 1, and a measurement 2^-`k` from 1, below it where
 * `lawful` holds, above it otherwise, each a float whose text at too few digits reads as 1.
 */
interface Measuring {
	readonly digits: number
	readonly k: number
	readonly lawful: boolean
}

export const measuringGen: Gen<Measuring> = (s) => ({
	digits: s.draw(int(-15, 1)),
	k: s.draw(int(20, 52)),
	lawful: s.draw(int(0, 1)) === 1
})

export type MeasuringFeature =
	| "a lawful measurement committed at too few digits"
	| "a breaking measurement refused at too few digits"
	| "a measurement at shortest round-trip digits"

class Misjudged extends Data.TaggedError("Misjudged")<{ readonly message: string }> {}

/**
 * One case on a fresh clone, in one session as the owner's direct SQL: extra_float_digits set to the case's, then a
 * transaction that writes one measurement 2^-k below or above 1, computed by PostgreSQL in binary, and commits. The
 * lawful one commits and the breaking one is refused by BelowOne (23514), whatever digits the session writes floats
 * at: the capture and the judge's reading of the delta's text run under the delta text's settings (sql/ast.ts
 * FunctionSettings `deltaText`), so the text names the float the session wrote, where at -15 to 0 digits the
 * session's own text of a float 2^-52 below 1 reads as 1.
 */
export const runMeasuring = (
	installed: Installed,
	session: RawSession,
	k: Measuring,
	c: Case<MeasuringFeature>
) =>
	Effect.gen(function* () {
		const table = namesOf(installed).table(M)
		const where = Formatter.format(k)
		c.note(
			k.digits > 0
				? "a measurement at shortest round-trip digits"
				: k.lawful
					? "a lawful measurement committed at too few digits"
					: "a breaking measurement refused at too few digits"
		)
		yield* session.query(`SET extra_float_digits = ${String(k.digits)}`, [])
		yield* session.begin
		yield* session.query(
			`INSERT INTO ${table} (doc, at, x) VALUES (1, 1, 1::pg_catalog.float8 ${k.lawful ? "-" : "+"} pg_catalog.power(2::pg_catalog.float8, ${String(-k.k)}::pg_catalog.float8))`,
			[]
		)
		const refused = yield* refusalOf(session.commit)
		const expected = k.lawful ? undefined : sqlstates.checkViolation
		const met = Option.match(refused, { onNone: () => undefined, onSome: (r) => r.code })
		if (met !== expected) {
			return yield* new Misjudged({
				message: `a ${k.lawful ? "lawful" : "breaking"} measurement written at extra_float_digits ${String(k.digits)} met ${String(met)}, where ${String(expected)}: ${where}`
			})
		}
	})
