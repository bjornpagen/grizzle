/**
 * A read's pattern parameter (Text.patternParam), called against PostgreSQL 19.
 *
 * Docs stores documents of a title within 64 bytes and serves one read per flags, "u", "su", "iu" and "isu", each the
 * documents whose title holds a match of the call's source `q`. Over drawn titles of an alphabet of cased letters whose
 * folding classes are more than their lower and upper case, a newline and characters no case maps, and drawn sources
 * of grizzle's grammar over the same alphabet beside sources it refuses (an unbalanced group, a lookahead, a POSIX
 * class, a backreference, `\s`, an unnamed letter escape, a nested quantifier), the served read of the case's flags:
 *
 * - admits the source exactly where grizzle's admission does (ir/pattern.ts admitIr), and refuses every source
 *   ECMAScript's Unicode mode refuses, before any SQL, as the call's `input` error naming the parameter
 *   (InputReason `pattern`): no source reaches PostgreSQL unadmitted, so no call meets 2201B;
 * - answers, under isu, through three imports whose bind maps pass the importer's own pattern parameter through
 *   (Query.bind({ q: Text.patternParam("q", "isu") })), exactly as the read itself does;
 * - delivers, for an admitted source, exactly the documents whose title ECMAScript's RegExp under the same flags finds
 *   a match in: PostgreSQL's `~` over the ARE the read binds reads each atom's case folding as /iu does, a class negated
 *   after its members are closed, and dot as the flags say.
 *
 * Oracle: ECMAScript's RegExp (test/support/regex.ts jsMatcher), whose /iu Canonicalize is simple case folding and
 * which shares no code with grizzle's parser, fold table or ARE printer.
 */

import { assert, assertVariant, unorderedEqual } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case as CaseOf, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Result, String as Str } from "effect"
import { Db } from "#adapter/public/db.ts"
import type { CallError } from "#compiler/live/index.ts"
import {
	admitted,
	callPatternCaseGen,
	callPatternInstall,
	callPatternTemplate,
	docId,
	Docs,
	type Feature,
	matchedTitles
} from "#test/pg/parameters/call-pattern.fixtures.ts"
import { bareRecord } from "#test/support/assert.ts"
import { listedRows } from "#test/support/calls.ts"
import { bounded } from "#test/support/deadline.ts"
import { openedIn } from "#test/support/pg/reads/support.ts"
import { jsMatcher, jsValid } from "#test/support/regex.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"
import { withLayer } from "#test/support/with-layer.ts"

/**
 * A read's pattern parameter against PostgreSQL 19: a source admitted is matched as ECMAScript's RegExp under its
 * flags matches it, and a source refused is the call's input error naming the parameter, before any SQL.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const aReadsPatternParameterAgainstPostgreSQL19MatchesAsECMAScriptUnderItsFlagsAndRefusesAnInadmissibleSourceBeforeAnySQL =
	property.explore(callPatternCaseGen, {
		needs: { fixture: Substrate.fresh(callPatternTemplate) },
		situations: [
			"a source admitted",
			"a source refused",
			"a title matched under i that case-sensitive matching refuses",
			"a title refused",
			"a pattern passed through three binds"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check:
			({ fixture }, c: CaseOf<Feature>) =>
			(k) =>
				Effect.flatMap(fixture, (taken) =>
					Effect.provideService(
						Effect.gen(function* () {
							const o = yield* openedIn(
								Docs,
								{ Doc: Arr.map(k.titles, (title, i) => ({ id: docId(i), title })) },
								callPatternInstall,
								taken
							)
							return yield* Effect.gen(function* () {
								const db = yield* Db.open(o.served.login.roles.app, {})
								const read: Result.Result<
									ReadonlyArray<Readonly<Record<string, unknown>>>,
									CallError
								> = yield* db.workload[k.flags]
									.once({ params: { q: k.source }, facts: {} })
									.pipe(listedRows, Effect.result)
								const where = `/${k.source}/${k.flags} over ${Formatter.format(k.titles)}`
								if (k.flags === "isu") {
									const bound = yield* db.workload.isuBound
										.once({ params: { q: k.source }, facts: {} })
										.pipe(listedRows, Effect.result)
									const outcome = (
										r: Result.Result<ReadonlyArray<Readonly<Record<string, unknown>>>, CallError>
									): string =>
										Result.isSuccess(r)
											? `rows ${Arr.join(
													Arr.sort(
														Arr.map(r.success, (row) => String(row["id"])),
														Str.Order
													),
													","
												)}`
											: `refused ${r.failure._tag}`
									assert.equal(
										outcome(bound),
										outcome(read),
										`the read through three binds that pass q through answers as the read itself: ${where}`
									)
									c.note("a pattern passed through three binds")
								}
								if (!admitted(k)) {
									c.note("a source refused")
									if (Result.isSuccess(read)) {
										return assert.fail(`an inadmissible source is refused: ${where}`)
									}
									const failure = read.failure
									assertVariant(failure, "_tag", "input", `refused as input: ${where}`)
									assertVariant(failure.reason, "_tag", "pattern", `a pattern's refusal: ${where}`)
									assert.equal(failure.reason.param, "q", "the refusal names the parameter")
									return
								}
								assert.ok(jsValid(k.source), `an admitted source is ECMAScript's: ${where}`)
								c.note("a source admitted")
								if (Result.isFailure(read)) {
									return assert.fail(
										`an admitted source is matched: ${read.failure._tag}, ${where}`
									)
								}
								const expected = matchedTitles(k)
								unorderedEqual(
									read.success,
									Arr.map(expected, (i) => bareRecord({ id: docId(i) })),
									`the documents whose title ECMAScript finds a match in: ${where}`
								)
								if (expected.length < k.titles.length) {
									c.note("a title refused")
								}
								if (k.flags === "iu" || k.flags === "isu") {
									const sensitive = jsMatcher(k.source, k.flags === "isu" ? "su" : "u")
									if (Arr.some(expected, (i) => !sensitive(k.titles[i] ?? ""))) {
										c.note("a title matched under i that case-sensitive matching refuses")
									}
								}
							}).pipe(Effect.scoped, withLayer(o.served.layer))
						}).pipe(Effect.scoped),
						Substrate,
						taken.substrate
					)
				).pipe(bounded),
		oracle: {
			kind: "second-implementation",
			name: "ECMAScript's RegExp under the case's flags (jsMatcher), whose /iu Canonicalize is simple case folding"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/check/checker.ts",
				original:
					'\t\t\t? this.#used(cell, { kind: "pattern", name: cell.name, flags: term.type.flags, loc })',
				replacement: "\t\t\t? this.useParam(cell, this.paramType(term, loc), loc)",
				why: "A bind map's pattern parameter is recorded as a scalar use, refused as no scalar: the read through three binds fails to compile, as every TimeBack member that crossed a bind did at c2f3e2c4."
			},
			{
				file: "packages/engine/src/codec/scalar.ts",
				original: "		? Result.ok(paramText(value.are))",
				replacement: "		? Result.ok(paramText(value.source))",
				why: "The placeholder binds the source as written, not the ARE of its folded IR: a case-insensitive source matches as PostgreSQL's case-sensitive `~` reads it."
			},
			{
				file: "packages/text/src/regex/parse.ts",
				original:
					'		this.#cased = flags === "iu" || flags === "isu" ? caseClosure : (set) => set',
				replacement: "		this.#cased = (set) => set",
				why: "The flag i folds nothing: a source under i matches case-sensitively, which /iu does not."
			}
		]
	})
