/**
 * A chain of equalities prints its subject once, and a chain of one link is its connective (lower/conservative/expr/
 * share.ts #chain): the split of `e` on a subterm `s` of finitely many values (#split), and a chain of equalities as
 * written (#rewrittenArgs), is `cond(s = v1, r1, cond(s = v2, r2, ... otherwise))`, each link the conditional itself,
 * which lowerScalar prints as one simple CASE over `s` (equalityChain), `s` printed once; a link reduced to the
 * connective `s = v AND r` would end the chain there and print `s` again. A link whose result is the rest of the chain
 * is no link, and a chain left with one link is no chain: #cond reduces it to its connective, the equality where
 * PostgreSQL reads an index condition. A chain whose results are boolean constants, over a subject never NULL, is the
 * membership `s IN (v1, v2, ...)`: the subject once, and the values one array an index reads.
 *
 * The box: a generated boolean of Gen (share.fixtures.ts installationOfBoolean) under Pick.has(kind), so Pick's flag at
 * the row's kind, f, is never NULL, over a world of three or four flags each some kind's, P and Q comparisons of a
 * row's integers, distinct v1 and v2, in one of five shapes: a chain of two links as written, `cond(f = v1, P, cond(f
 * = v2, Q, false))`; the disjunction `(f = v1 AND P) OR (f = v2 AND Q)`, which the rewrite splits on f into that
 * chain; the disjunction `(f = v1 AND P) OR (f = v2 AND P)` in a world of three flags, which it splits into the one
 * link `cond(f = v3, false, P)`; the chain as written `cond(f = v1, P, cond(f = v2, false, false))`, whose last
 * link is its rest, so one link is left; and the chain as written `cond(f = v1, true, cond(f = v2, true, false))`.
 * Property, per case: g's column, as the installation creates it, prints f's read once; a chain of two links one
 * CASE, a chain of one link no CASE, a chain of constant results a membership and no CASE. Oracle: specification, a chain's subject printed once and one
 * link its connective. Kills: each link built by the caller's reduction; no link dropped; a chain of one link left the
 * conditional; a chain of constant results left a CASE.
 *
 * Features: a world of three flags, a world of four flags, a chain as written, a disjunction split, a split of one
 * link, a chain whose last link is its rest, a chain of constant results.
 */

import { assert, containsText, lacksText } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, type Gen, int } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { bool } from "#compiler/public/fields.ts"
import { computeCore as C } from "#compiler/scalar/compute/builders.ts"
import { buildPred } from "#test/support/null/build.ts"
import type { NullTerm, Pred } from "#test/support/null/language.ts"
import {
	countedWorld,
	generatedSql,
	installationOfBoolean,
	occurrences
} from "#test/unit/lower/conservative/share.fixtures.ts"

/** The tested flags of a case, distinct, in a world of `flags` flags, and the bound P compares a row's n to. */
interface Tested<F extends 3 | 4> {
	readonly flags: F
	readonly first: number
	readonly second: number
	readonly p: number
}

/**
 * A chain case, by its shape: a chain of two links, as written or split, P and Q its results, Q comparing a row's m to
 * `q`; a split of one link, `(f = v1 AND P) OR (f = v2 AND P)`, which is one link only in a world of three flags; a
 * chain as written whose last link is its rest.
 */
type ChainCase =
	| (Tested<3 | 4> & {
			readonly shape: "a chain as written" | "a disjunction split"
			readonly q: number
	  })
	| (Tested<3> & { readonly shape: "a split of one link" })
	| (Tested<3 | 4> & { readonly shape: "a chain whose last link is its rest" })
	| (Tested<3 | 4> & { readonly shape: "a chain of constant results" })

type Feature = "a world of three flags" | "a world of four flags" | ChainCase["shape"]

/**
 * What a case's chain prints as: one simple CASE; the connective of its one link left; or, every result a boolean
 * constant, the membership of its subject in its values.
 */
const printed: { readonly [S in ChainCase["shape"]]: "CASE" | "connective" | "membership" } = {
	"a chain as written": "CASE",
	"a disjunction split": "CASE",
	"a split of one link": "connective",
	"a chain whose last link is its rest": "connective",
	"a chain of constant results": "membership"
}

/** The tested flags of a world of `flags` flags. */
const testedGen =
	<F extends 3 | 4>(flags: F): Gen<Tested<F>> =>
	(s) => {
		const first = s.draw(int(0, flags - 1))
		return {
			flags,
			first,
			second: (first + s.draw(int(1, flags - 1))) % flags,
			p: s.draw(int(-2, 2))
		}
	}

const chainCaseGen: Gen<ChainCase> = (s) => {
	const shape = s.draw(
		element([
			"a chain as written",
			"a disjunction split",
			"a split of one link",
			"a chain whose last link is its rest",
			"a chain of constant results"
		] as const)
	)
	const anyWorld = (): Tested<3 | 4> => s.draw(testedGen(s.draw(int(3, 4)) === 3 ? 3 : 4))
	switch (shape) {
		case "a chain as written":
		case "a disjunction split":
			return { ...anyWorld(), shape, q: s.draw(int(-2, 2)) }
		case "a split of one link":
			return { ...s.draw(testedGen(3)), shape }
		case "a chain whose last link is its rest":
		case "a chain of constant results":
			return { ...anyWorld(), shape }
	}
}

/** Pick's flag at the row's kind. */
const flagRead: NullTerm = { t: "at", field: "flag", key: { k: "own" } }

/** `f = code`, Pick's flag at the row's kind the flag of `code`. */
const isFlag = (code: number): Pred => ({
	p: "cmp",
	op: "eq",
	a: flagRead,
	b: { t: "lit", literal: { sort: "code", code } }
})

/** A row's integer `field` above `bound`, as a boolean. */
const above = (field: "n" | "m", bound: number): Pred => ({
	p: "cmp",
	op: "gt",
	a: { t: "field", field },
	b: { t: "lit", literal: { sort: "int", value: bound } }
})

/** `(f = v1 AND P) OR (f = v2 AND Q)`. */
const disjunction = (cc: Tested<3 | 4>, q: Pred): Pred => ({
	p: "or",
	args: [
		{ p: "and", args: [isFlag(cc.first), above("n", cc.p)] },
		{ p: "and", args: [isFlag(cc.second), q] }
	]
})

/** A chain of equalities prints its subject once, and a split of one link is its connective. */
export const aChainOfEqualitiesPrintsItsSubjectOnce = property.explore(chainCaseGen, {
	needs: {},
	situations: [
		"a world of three flags",
		"a world of four flags",
		"a chain as written",
		"a disjunction split",
		"a split of one link",
		"a chain whose last link is its rest",
		"a chain of constant results"
	] satisfies ReadonlyArray<Reached<Feature>>,
	check: (_, k: Case<Feature>) => (cc) =>
		Effect.sync(() => {
			k.note(cc.flags === 3 ? "a world of three flags" : "a world of four flags")
			k.note(cc.shape)
			const yes = C.literal(bool, true)
			const no = C.literal(bool, false)
			const installation = installationOfBoolean(countedWorld(cc.flags, cc.flags), (c, row) => {
				const holds = (pred: Pred) => C.cond(buildPred(c, row, pred), yes, no)
				const term = (): unknown => {
					switch (cc.shape) {
						case "a chain as written":
							return C.cond(
								buildPred(c, row, isFlag(cc.first)),
								holds(above("n", cc.p)),
								C.cond(buildPred(c, row, isFlag(cc.second)), holds(above("m", cc.q)), no)
							)
						case "a disjunction split":
							return holds(disjunction(cc, above("m", cc.q)))
						case "a split of one link":
							return holds(disjunction(cc, above("n", cc.p)))
						case "a chain whose last link is its rest":
							return C.cond(
								buildPred(c, row, isFlag(cc.first)),
								holds(above("n", cc.p)),
								C.cond(buildPred(c, row, isFlag(cc.second)), no, no)
							)
						case "a chain of constant results":
							return C.cond(
								buildPred(c, row, isFlag(cc.first)),
								yes,
								C.cond(buildPred(c, row, isFlag(cc.second)), yes, no)
							)
					}
				}
				return C.cond(
					buildPred(c, row, { p: "has", key: { rel: "pick", key: { k: "own" } } }),
					term(),
					no
				)
			})
			const column = generatedSql(installation, "g")
			assert.equal(
				occurrences(column, generatedSql(installation, "h")),
				1,
				`the flag's read stands once in ${column}`
			)
			switch (printed[cc.shape]) {
				case "CASE":
					containsText(column, "CASE", `the chain is one CASE in ${column}`)
					break
				case "connective":
					lacksText(column, "CASE", `one link is its connective in ${column}`)
					break
				case "membership":
					lacksText(column, "CASE", `a chain of constants is a membership in ${column}`)
					containsText(column, " IN (", `a chain of constants is a membership in ${column}`)
					break
			}
		}),
	oracle: {
		kind: "specification",
		name: "a chain's subject printed once and one link its connective"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/lower/conservative/expr/share.ts",
			original:
				'\t\t\t\tchain = this.#built(\n\t\t\t\t\t{\n\t\t\t\t\t\tkind: "cond",\n\t\t\t\t\t\targs: [link.condition, link.result, chain],\n\t\t\t\t\t\ttype: like.type,\n\t\t\t\t\t\tnonNull: "cond"\n\t\t\t\t\t},\n\t\t\t\t\tlike\n\t\t\t\t)\n',
			replacement: "\t\t\t\tchain = one(link.condition, link.result, chain)\n",
			why: "Each link built by the caller's reduction (#cond for a split, #factored over #cond for a chain as written): the innermost link of a boolean whose rest is false reduces to `f = v AND r`, the chain stops there and prints the flag's read twice."
		},
		{
			file: "packages/engine/src/lower/conservative/expr/share.ts",
			original: "\t\t\tif (link.result !== chain || !this.#droppable(link.condition)) {\n",
			replacement: "\t\t\tif (true) {\n",
			why: "No link dropped: the chain as written whose last link is its rest keeps that link, `CASE f WHEN v1 THEN P WHEN v2 THEN false ELSE false END`, where one link is left and its connective is `f = v1 AND P`."
		},
		{
			file: "packages/engine/src/lower/conservative/expr/share.ts",
			original: "\t\treturn only !== undefined && more.length === 0\n",
			replacement: "\t\treturn only !== undefined && more.length === 0 && more.length > 0\n",
			why: "A chain of one link left the conditional: `CASE WHEN f = v3 THEN false ELSE P END` of the split, `CASE WHEN f = v1 THEN P ELSE false END` of the chain whose last link is its rest, where their connectives are `NOT (f = v3) AND P` and `f = v1 AND P`."
		},
		{
			file: "packages/engine/src/lower/conservative/expr/share.ts",
			original: "\t\t\t: (this.#membership(subject, kept, otherwise, like, facts) ?? chain)\n",
			replacement: "\t\t\t: chain\n",
			why: "A chain of constant results left a CASE, `CASE f WHEN v1 THEN true WHEN v2 THEN true ELSE false END`, where its value is the membership `f IN (v1, v2)`, which an index reads."
		}
	]
})
