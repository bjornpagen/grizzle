/**
 * A read's pattern parameter (Text.patternParam), called against PostgreSQL 19.
 *
 * Docs stores documents of a title within 64 bytes and serves one read per flags, "u", "su", "iu" and "isu", each the
 * documents whose title holds a match of the call's source `q`, read as the ARE upstream's PostgreSQL read it under
 * en_US.UTF-8 (parse.ts parseCallPattern). Over drawn titles of an ASCII alphabet, where that ARE and ECMAScript's
 * Unicode mode agree, of no newline under flags without s, where REG_NLSTOP and ECMAScript's `[^...]` part, and drawn sources of a stored pattern's grammar over the same alphabet beside sources a call's
 * grammar refuses (an unbalanced group, a backreference, an escape no ARE names, a possessive quantifier), the served
 * read of the case's flags:
 *
 * - admits the source exactly where a call's admission does (scalar/regex/admit.ts AdmittedCallPattern), and refuses
 *   every source ECMAScript's Unicode mode refuses, before any SQL, as the call's `input` error naming the parameter
 *   (InputReason `pattern`): no source reaches PostgreSQL unadmitted, so no call meets 2201B;
 * - answers, under isu, through three imports whose bind maps pass the importer's own pattern parameter through
 *   (Query.bind({ q: Text.patternParam("q", "isu") })), exactly as the read itself does;
 * - delivers, for an admitted source, exactly the documents whose title ECMAScript's RegExp under the same flags finds
 *   a match in: PostgreSQL's `~` over the ARE the read binds reads each letter under i as its two cases, a class
 *   negated after its members are cased, and dot as the flags say.
 *
 * Oracle: ECMAScript's RegExp (test/support/regex.ts jsMatcher), which shares no code with grizzle's parser, ctype
 * table or ARE printer.
 */

import { assert, assertVariant, unorderedEqual } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case as CaseOf, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Result, String as Str } from "effect"
import { Db } from "#adapter/public/db.ts"
import type { CallError } from "#compiler/live/index.ts"
import {
	admitted,
	callOnlyCaseGen,
	callPatternCaseGen,
	callPatternInstall,
	callPatternTemplate,
	docId,
	Docs,
	type Feature,
	matchedTitles,
	rawMatchQuery
} from "#test/pg/parameters/call-pattern.fixtures.ts"
import { bareRecord } from "#test/support/assert.ts"
import { listedRows } from "#test/support/calls.ts"
import { bounded } from "#test/support/deadline.ts"
import { openedIn } from "#test/support/pg/reads/support.ts"
import { jsMatcher, jsValid } from "#test/support/regex.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"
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
				original: "\t\t\t\tthis.#literalSet = icase ? (c) => allcases(enUs, c) : single",
				replacement: "\t\t\t\tthis.#literalSet = single",
				why: "The flag i folds no character of a call's pattern: a source under i matches case-sensitively, which PostgreSQL's ~* does not."
			}
		]
	})

/**
 * A call's pattern of the constructs its grammar reads beyond a stored pattern's (call-pattern.fixtures.ts
 * callOnlySource: lookahead and lookbehind, `\s` `\d` `\w`, POSIX classes, `\B` as a backslash and `\b` as a
 * backspace, lazy quantifiers) is admitted, and the read under each flags delivers exactly the documents whose title
 * PostgreSQL's own `~` (`~*` under i, REG_NLSTOP without s, as jsonpath's like_regex compiles it) finds a match of the
 * source as written in, as upstream ran it: the ARE grizzle prints from its IR reads as the source does; and a source
 * PostgreSQL refuses as an invalid regular expression, a repetition count above RE_DUP_MAX (upstream's `.{0,400}` and
 * `.{0,4000}`, answered 400), is the call's input refusal.
 *
 * Oracle: PostgreSQL's regex engine over the source as written (rawMatchQuery), which shares no code with grizzle's
 * parser or printer, over ASCII titles, where this server's ctype and en_US.UTF-8 agree.
 */
export const aCallsPatternOfTheAREsOwnConstructsMatchesAsPostgreSQLReadsItsSourceAsWritten =
	property.explore(callOnlyCaseGen, {
		needs: { fixture: Substrate.fresh(callPatternTemplate) },
		situations: [
			"a source admitted",
			"a source refused",
			"a title refused"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check:
			({ fixture }, c: CaseOf<Feature>) =>
			(k) =>
				Effect.flatMap(fixture, (taken) =>
					Effect.provideService(
						Effect.gen(function* () {
							const raw = yield* taken.substrate.session({
								...ownerSession(),
								label: "call-pattern raw oracle"
							})
							const answered = yield* Effect.result(
								raw.values(rawMatchQuery(k.flags), [k.titles, k.source])
							)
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
								if (Result.isFailure(answered)) {
									const refusal = answered.failure.reason
									assert.ok(
										refusal._tag === "ServerError" && refusal.fields.code === "2201B",
										`PostgreSQL refuses the source only as an invalid regular expression: ${where}`
									)
									c.note("a source refused")
									if (Result.isSuccess(read)) {
										return assert.fail(`a source upstream's ARE refuses is refused: ${where}`)
									}
									assertVariant(read.failure, "_tag", "input", `refused as input: ${where}`)
									assertVariant(
										read.failure.reason,
										"_tag",
										"pattern",
										`a pattern's refusal: ${where}`
									)
									return
								}
								const expected = Arr.map(answered.success, (row) => Number(row[0]))
								if (Result.isFailure(read)) {
									return assert.fail(
										`a call-only source is admitted and matched: ${read.failure._tag}, ${where}`
									)
								}
								c.note("a source admitted")
								unorderedEqual(
									read.success,
									Arr.map(expected, (i) => bareRecord({ id: docId(i) })),
									`the documents whose title PostgreSQL's own ARE finds a match in: ${where}`
								)
								if (expected.length < k.titles.length) {
									c.note("a title refused")
								}
							}).pipe(Effect.scoped, withLayer(o.served.layer))
						}).pipe(Effect.scoped),
						Substrate,
						taken.substrate
					)
				).pipe(bounded),
		oracle: {
			kind: "postgresql",
			name: "PostgreSQL's own `~` and `~*` over the call's source as written, ASCII titles"
		},
		kept: [],
		kills: [
			{
				file: "packages/text/src/regex/parse.ts",
				original:
					'					return { kind: "node", node: Ir.set(single(name === "b" ? 0x08 : 0x5c)) }',
				replacement:
					'					return { kind: "node", node: Ir.set(single(name === "b" ? 0x5c : 0x08)) }',
				why: "\\B reads as a backspace and \\b as a backslash: a source naming a backslash matches no title holding one, as PostgreSQL's ARE does."
			},
			{
				file: "packages/text/src/regex/print.ts",
				original: 'atom.sense === "holds" ? "=" : "!"',
				replacement: 'atom.sense === "holds" ? "!" : "="',
				why: "A lookaround is printed in the other sense: a title the source's lookahead admits is refused."
			},
			{
				file: "packages/text/src/regex/parse.ts",
				original: "\t\t\t\tthis.#negatedStops = dotAll ? charSet([]) : single(0x0a)",
				replacement: "\t\t\t\tthis.#negatedStops = charSet([])",
				why: "Without s a negated bracket expression matches a newline, which PostgreSQL's REG_NLSTOP, like_regex's, refuses."
			},
			{
				file: "packages/text/src/regex/parse.ts",
				original: "\t\t\t\tconst read = digits(2, 16, areMaxHexDigits)",
				replacement: "\t\t\t\tconst read = digits(2, 16, 2)",
				why: "\\x reads two hexadecimal digits as ECMAScript does: \\x6b0 matches k0, where an ARE reads U+06B0."
			},
			{
				file: "packages/text/src/regex/parse.ts",
				original:
					'\t\tif (this.#grammar.kind === "call" && numeralBelow(String(areMaxRepeat), count)) {',
				replacement: "\t\tif (false) {",
				why: "A count above RE_DUP_MAX is admitted: upstream's `.{0,400}`, which PostgreSQL refuses and upstream answered 400, is matched."
			},
			{
				file: "packages/text/src/regex/ctype.ts",
				original:
					'icase && (name === "upper" || name === "lower") ? ctype.classes.alpha : ctype.classes[name]',
				replacement: "ctype.classes[name]",
				why: "[[:upper:]] under i reads as upper case alone, where PostgreSQL's cclass reads it as alpha: a lowercase title matches no more."
			},
			{
				file: "packages/text/src/regex/parse.ts",
				original: '\t\treturn name === "s" ? enUs.classes.space : complement(enUs.classes.space)',
				replacement:
					'\t\treturn name === "s" ? enUs.classes.digit : complement(enUs.classes.digit)',
				why: "\\s reads as a digit: a title of a space matches it no more."
			}
		]
	})
