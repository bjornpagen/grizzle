/**
 * Domain predicates against PostgreSQL 19 domains: a domain over numeric(7, 6), its predicate the installed domain's
 * CHECK.
 *
 * A literal stated as a value of a numeric domain is rounded to its scale before its predicate, as the domain cast does
 * (scalar/compute/literal.ts LiteralMeeting `stored`): the host admits a drawn literal about the predicate's bounds
 * exactly where PostgreSQL's cast does. A literal compared with a column of the domain is held to it as written
 * (`compared`), since PostgreSQL compares it at the base type: the host admits it exactly where the cast admits it and
 * leaves it as written, and refuses it where the cast would round it, so a comparison never reads a value its literal
 * does not state (README Arithmetic, main's ruling on a bare literal).
 *
 * Oracle: PostgreSQL itself, the domain cast of each literal.
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { jsonText } from "#compiler/core/trusted.ts"
import { predicateTree } from "#compiler/ir/expr.ts"
import { compareDecimal, Numeric } from "#compiler/scalar/values/decimal.ts"
import {
	domainEvaluator,
	Rate,
	type RoundingFeature,
	roundingBatch
} from "#test/pg/compute/domain.fixtures.ts"
import { succeeded } from "#test/support/assert.ts"
import { parseAnswer } from "#test/support/pg/compute/support.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"
import {
	adoptedLiteral,
	plainRender,
	renderSql,
	admittedStored
} from "#test/support/unit/compute/support.ts"

/** What the domain cast does with a literal: admits it as written, rounds it into Rate, or refuses it. */
const situations = [
	"a literal the cast admits as written",
	"a literal past Rate's scale the cast rounds into Rate",
	"a literal the cast refuses"
] as const satisfies ReadonlyArray<Reached<RoundingFeature>>

/**
 * Domain predicates against PostgreSQL 19 domains round a literal stated as a value of the domain to its scale
 * before its predicate, as PostgreSQL's domain cast does, and refuse a literal compared with one that the cast would
 * round.
 *
 * Its budget, derived:
 *
 * @limitKind derived
 * @owner test/pg/compute/domain.test.ts, this property's search
 * @unit cases: the rotating stream's runs, and the steered phase's most
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation runs 1, as it ran before: the rotating stream explores for what no situation names, and no claim rests
 *   on it; steered, one case per situation: its space is aimed (domain.fixtures.ts roundingBatch), a case whose turn
 *   aims at what the cast does a drawn batch beside an edge it does that to, so it reaches that situation by
 *   construction, and the runner's turns aim a window's cases at distinct pending situations (the toolchain's
 *   features.ts Turns), so none is pending after as many steered cases as there are situations. Each kill's witness is
 *   a literal past Rate's scale the cast rounds into it, which a comparison must refuse and a stored value admits
 */
export const domainPredicatesRoundALiteralToTheDomainsScaleBeforeItsPredicateAsPostgreSQLsDomainCastDoes =
	property.explore(roundingBatch, {
		needs: { evaluator: Substrate.rolledBack(domainEvaluator) },
		situations,
		check:
			({ evaluator }, c: Case<RoundingFeature>) =>
			(batch) =>
				Effect.gen(function* () {
					const { session: db, value: s } = yield* evaluator
					const predicate = Rate.scalar.domain?.predicate
					if (predicate === undefined) {
						return yield* Effect.die(new Error("Rate has no predicate table"))
					}
					yield* db.query(
						`CREATE DOMAIN "${s}".rate AS numeric(7, 6) CONSTRAINT rate_check CHECK ((${renderSql(succeeded(predicateTree(predicate)), plainRender)}) IS TRUE)`,
						[]
					)
					const literals = batch
					const rows = yield* db.values(
						`SELECT "${s}".try_eval(c.q, c.q) FROM jsonb_to_recordset($1::text::jsonb) AS c(ord int4, q text) ORDER BY c.ord`,
						[jsonText(Arr.map(literals, (l, ord) => ({ ord, q: `'${l}'::"${s}".rate` })))]
					)
					const disagreements = Arr.flatMap(literals, (l, i) => {
						const answer = parseAnswer(String(rows[i]?.[0]))
						const written = Numeric.of(l)
						const stored = admittedStored(written, Rate.scalar)
						const compared = adoptedLiteral(written, Rate.scalar)
						const pgAdmits = answer.kind !== "error"
						/** The cast admitted the literal as it is written: its value is the literal's own, not a rounding. */
						const unrounded =
							answer.kind === "value" && compareDecimal(Numeric.of(answer.text), written) === 0
						c.note(
							!pgAdmits
								? "a literal the cast refuses"
								: unrounded
									? "a literal the cast admits as written"
									: "a literal past Rate's scale the cast rounds into Rate"
						)
						return stored.ok === pgAdmits &&
							(pgAdmits || ["23514", "22003"].includes(answer.sqlstate)) &&
							compared.ok === unrounded
							? []
							: [
									{
										literal: l,
										pg: answer,
										stored: stored.ok
											? "admitted"
											: stored.error.kind === "prose"
												? stored.error.reason
												: stored.error.kind,
										compared: compared.ok ? "admitted" : compared.error.reason._tag
									}
								]
					})
					assert.deepEqual(disagreements, [])
				}),
		oracle: { kind: "postgresql", name: "the domain cast of each literal into numeric(7, 6)" },
		budget: { floor: 1, steered: situations.length },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/scalar/compute/literal.ts",
				original:
					"\tif (exact.ok) {\n\t\treturn undefined\n\t}\n\tconst shown = parsed.value.toString()\n",
				replacement:
					'\tif (exact.ok || exact.error === "numericScale") {\n\t\treturn undefined\n\t}\n\tconst shown = parsed.value.toString()\n',
				why: "A literal compared with a column of the domain is admitted past its scale, as a stored one is rounded: 0.0000005 compared with Rate compiles, where PostgreSQL's comparison at numeric reads it as written and its cast would round it, so the host must refuse it."
			},
			{
				file: "packages/engine/src/scalar/compute/literal.ts",
				original: "\tstored: (value, t) => hostLiteral(value, t),",
				replacement:
					"\tstored: (value, t) => Result.flatMap(hostLiteral(value, t), (literal) => asWritten(value, t, literal)),",
				why: "A literal stated as a value of the domain is held to its type as written: 0.0000005 is refused, where PostgreSQL's domain cast rounds it to 0.000001 and admits it."
			}
		]
	})
