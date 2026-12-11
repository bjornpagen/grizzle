/**
 * The constant fold's casts and comparisons, and uuid_in's reader, on PostgreSQL 19: for every drawn constant, the host
 * door the binder folds by (scalar/compute/cast.ts foldCast, foldCompare; scalar/values/uuid.ts uuidIn) and PostgreSQL
 * agree on whether the cast, the comparison or the parse raises an error and, where none does, on its value.
 *
 * - **Casts:** an integer, a numeric or a float of any carrier, near each integer range's ends, at numeric's
 *   exponents past a float's range and below its least subnormal, NaN, the infinities and the zeros among them, cast
 *   to every integer and float carrier and to numeric with a typmod or none, raises an error exactly where the host
 *   refuses it, and otherwise reads as the host's value: an integer by its digits, a numeric by its one form, a float
 *   by its binary image, -0 its own.
 * - **Comparisons:** two such constants compare under <, = and > as the host orders them, and the comparison raises
 *   an error exactly where the host refuses it, as a numeric past float8's range does beside a float.
 * - **uuid_in:** a text of 32 hexadecimal digits in either case, hyphenated after each group of four digits, as the
 *   8-4-4-4-12 spelling or not at all, braced or not, then edited by stray characters inserted or digits deleted,
 *   reads as the uuid the host reads it as (uuid_out's text), or raises an error exactly where the host refuses it.
 *
 * Oracle: PostgreSQL itself, the casts, comparison operators and uuid_in of its catalog.
 *
 * Features: the casts' and comparisons' outcomes (FoldFeature) and uuid_in's spellings (UuidFeature).
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Formatter, Result } from "effect"
import { trusted } from "#compiler/core/trusted.ts"
import { foldCast, foldCompare } from "#compiler/scalar/compute/cast.ts"
import { uuidIn } from "#compiler/scalar/values/uuid.ts"
import {
	castAgrees,
	castSql,
	comparedOf,
	compareSql,
	type FoldFeature,
	foldCaseGen,
	isSmall,
	type UuidFeature,
	uuidFeature,
	uuidTextGen
} from "#test/pg/scalar/fold.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/**
 * The fold's casts and comparisons: PostgreSQL raises an error on a cast or a comparison of constants exactly where
 * the host refuses it, and otherwise reads each as the host does.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const theFoldsCastsAndComparisonsRaiseExactlyWherePostgreSQLRaisesAndOtherwiseReadAsPostgreSQLReadsThem =
	property.explore(foldCaseGen, {
		needs: { tx: Substrate.rolledBack(baseSubstrate) },
		situations: [
			"an integer cast",
			"a numeric cast",
			"a float cast",
			"a cast PostgreSQL refuses",
			"an underflow PostgreSQL refuses",
			"a typmod's coercion",
			"NaN at a typmod of scale 0",
			"an exact comparison",
			"a float comparison",
			"an integer beside its float8 rounding",
			"a comparison PostgreSQL refuses"
		] satisfies ReadonlyArray<Reached<FoldFeature>>,
		check:
			({ tx }, c: Case<FoldFeature>) =>
			(drawn) =>
				Effect.gen(function* () {
					const { session: db } = yield* tx
					const cast = yield* Effect.result(db.values(castSql(drawn.value, drawn.target), []))
					const host = foldCast(drawn.value, drawn.target)
					const label = `${Formatter.format(drawn.value)} as ${Formatter.format(drawn.target)}`
					assert.equal(Result.isSuccess(cast), host.ok, `${label}: whether PostgreSQL raises`)
					if (Result.isSuccess(cast) && host.ok) {
						const text = trusted<string>(cast.success[0]?.[0])
						assert.ok(castAgrees(text, host.value), `${label}: PostgreSQL read ${text}`)
						const typmod = drawn.target.carrier === "numeric" ? drawn.target.typmod : undefined
						c.note(
							host.value.carrier === "numeric"
								? typmod === undefined
									? "a numeric cast"
									: host.value.value.isNaN() && typmod.scale === 0
										? "NaN at a typmod of scale 0"
										: "a typmod's coercion"
								: host.value.carrier === "float4" || host.value.carrier === "float8"
									? "a float cast"
									: "an integer cast"
						)
					} else {
						const float = drawn.target.carrier === "float4" || drawn.target.carrier === "float8"
						c.note(
							float && isSmall(drawn.value)
								? "an underflow PostgreSQL refuses"
								: "a cast PostgreSQL refuses"
						)
					}
					const compared = yield* Effect.result(db.values(compareSql(drawn.left, drawn.right), []))
					const order = foldCompare(drawn.left, drawn.right)
					const pair = `${Formatter.format(drawn.left)} beside ${Formatter.format(drawn.right)}`
					assert.equal(Result.isSuccess(compared), order.ok, `${pair}: whether PostgreSQL raises`)
					if (Result.isSuccess(compared) && order.ok) {
						const [lt, eq] = trusted<readonly [string, string, string]>(compared.success[0])
						assert.equal(comparedOf(lt, eq), order.value, `${pair}: the order`)
						const float = (carrier: string) => carrier === "float4" || carrier === "float8"
						const rounded =
							(drawn.left.carrier === "int8" &&
								drawn.right.carrier === "float8" &&
								Number(drawn.left.value) === drawn.right.value) ||
							(drawn.right.carrier === "int8" &&
								drawn.left.carrier === "float8" &&
								Number(drawn.right.value) === drawn.left.value)
						c.note(
							rounded
								? "an integer beside its float8 rounding"
								: float(drawn.left.carrier) || float(drawn.right.carrier)
									? "a float comparison"
									: "an exact comparison"
						)
					} else {
						c.note("a comparison PostgreSQL refuses")
					}
				}),
		oracle: {
			kind: "postgresql",
			name: "PostgreSQL's casts among the integers, numeric and the floats, numeric's typmod coercion, and their comparison operators"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/scalar/compute/cast.ts",
				original:
					'\treturn (finite && !Number.isFinite(x)) || (!zero && x === 0) ? Result.err("fits") : Result.ok(x)',
				replacement: '\treturn finite && !Number.isFinite(x) ? Result.err("fits") : Result.ok(x)',
				why: "A numeric below a float's least subnormal folds to zero, where PostgreSQL's cast raises an underflow."
			},
			{
				file: "packages/engine/src/scalar/compute/cast.ts",
				original: "\t\t\t\tconst coerced = d.isNaN() ? Result.ok(d) : normalizeNumeric(d, typmod)",
				replacement: "\t\t\t\tconst coerced = normalizeNumeric(d, typmod)",
				why: "NaN cast to a numeric of scale 0 is refused, where PostgreSQL's apply_typmod_special passes it."
			},
			{
				file: "packages/engine/src/scalar/compute/cast.ts",
				original: "\tconst exact = !isFloatFolded(l) && !isFloatFolded(r)",
				replacement: "\tconst exact = !isFloatFolded(l)",
				why: "An integer beside a float compares exactly, where PostgreSQL compares the integer's float8 rounding."
			}
		]
	})

/**
 * uuid_in's reader: PostgreSQL reads a uuid text as the uuid the host reads it as, and raises an error on it exactly
 * where the host refuses it.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const uuidInsReaderReadsEveryTextAsPostgreSQLsUuidInReadsItAndRefusesExactlyWhatItRefuses =
	property.explore(uuidTextGen, {
		needs: { tx: Substrate.rolledBack(baseSubstrate) },
		situations: [
			"hyphenated",
			"regrouped",
			"braced",
			"a hyphen between bytes",
			"a misplaced hyphen",
			"a brace left open",
			"refused otherwise"
		] satisfies ReadonlyArray<Reached<UuidFeature>>,
		check:
			({ tx }, c: Case<UuidFeature>) =>
			(text) =>
				Effect.gen(function* () {
					const { session: db } = yield* tx
					const read = yield* Effect.result(db.values("SELECT $1::text::uuid::text", [text]))
					const host = uuidIn(text)
					const label = Formatter.format(text)
					assert.equal(Result.isSuccess(read), host.ok, `${label}: whether uuid_in raises`)
					if (Result.isSuccess(read) && host.ok) {
						assert.equal(trusted<string>(read.success[0]?.[0]), host.value, `${label}: the uuid`)
					}
					c.note(uuidFeature(text, host.ok))
				}),
		oracle: { kind: "postgresql", name: "PostgreSQL's uuid_in and uuid_out" },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/scalar/values/uuid.ts",
				original: '\t\tif (text.startsWith("-", at) && byte % 2 === 1 && byte < uuidBytes - 1) {',
				replacement: '\t\tif (text.startsWith("-", at)) {',
				why: "A hyphen inside a group of four digits, or after the last, reads as a uuid uuid_in refuses."
			},
			{
				file: "packages/engine/src/scalar/values/uuid.ts",
				original: '\tif (braced && !text.startsWith("}", at++)) {',
				replacement: '\tif (braced && text.startsWith("}", at)) {\n\t\tat++\n\t}\n\tif (false) {',
				why: "A brace left open reads as a uuid uuid_in refuses."
			}
		]
	})
