/**
 * What step-keys.test.ts reads: its box of migrations that add a check over a derived relation D, whose rule reads
 * S(doc, at, ref, a, b) at the value of ref a row of X names, S keyed by (doc, at), by (ref, a) and by (ref, b), so the
 * check's violation, a data step of Validate, reads S at a value of ref through one of S's two keys over it; each case
 * the column of S the rule reads beside ref, and whether the first version states S's key over (ref, b) or the
 * migration adds it; and of each case's draft, the keys of S its files' advice reads S through. Beside it, the
 * migrations that convert S's a, a closed relation's column a check over D reads, so its violation is checked again in
 * Structure (structure.recheck), where S's key over (ref, a), which the conversion took away, stands again only after
 * Structure's data steps (structure.constraints), and the keys of S that re-check reads S through. And the migration
 * that moves R's primary key from a to b under its own name, a swap (diff/plan.ts Swap), and contains Q's b in R's b,
 * and its reads through the key's name, which names the key's previous index, over a, until Publish swaps the new one
 * in.
 */

import { defined } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { regex } from "arkregex"
import { Array as Arr, Option, String as Str } from "effect"
import type { InstalledIndex } from "#compiler/physical/indexes/coverage.ts"
import type { Installation } from "#compiler/physical/install/compile.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4, int8 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	check,
	contained,
	derived,
	key,
	mutable,
	on,
	relation,
	schema,
	unit
} from "#compiler/public/schema.ts"
import { keyTermText } from "#compiler/sql/requests.ts"
import { succeeded } from "#test/support/assert.ts"
import { installedCodes } from "#test/support/compile.ts"
import {
	asDrafted,
	compile,
	type DeploySubject,
	draftChain,
	draftCodes,
	draftedAt,
	fromEmpty,
	fromSnapshot,
	generate,
	noDeclarations,
	asChange
} from "#test/support/migrate/kit.ts"

/** A column of S beside ref: each the second column of one of S's keys over ref. */
export type Column = "a" | "b"

/** Either column of S beside ref (Column). */
export const columnGen: Gen<Column> = (s) => s.draw(element<Column>(["a", "b"]))

/**
 * One case: the column of S the check's rule reads beside ref (`reads`); and how S's key over (ref, b) stands
 * (`other`): `held`, stated by the first version, so it stood before the migration, or `added`, stated by the second
 * alone, which the migration builds by a CREATE INDEX CONCURRENTLY in its Indexes file, before Validate's steps run,
 * and attaches in Publish (deploy/diff/diff.ts ownConstraint).
 */
export interface Shape {
	readonly reads: Column
	readonly other: "held" | "added"
}

export const shapeGen: Gen<Shape> = (s) => ({
	reads: s.draw(columnGen),
	other: s.draw(element<Shape["other"]>(["held", "added"]))
})

const S = relation("S", { doc: int4, at: int4, ref: int4, a: int4, b: int4 }, ["doc", "at"])
const X = relation("X", { doc: int4, at: int4, p: int4 }, ["doc", "at"])
const units = [unit("Document", { doc: int4 }, "keyed"), mutable(S), mutable(X)] as const
/** The second version's base: S keyed by (ref, a) and by (ref, b). */
const base = schema("step_keys", [S, X], [...units, key(on(S, "ref", "a")), key(on(S, "ref", "b"))])

/** The first version: S keyed by (ref, a), and by (ref, b) where the case holds that key. */
const firstOf = (shape: Shape): DeploySubject =>
	shape.other === "held" ? base : schema("step_keys", [S, X], [...units, key(on(S, "ref", "a"))])

/** The second version: the base with D, X's rows each with the column `reads` of the rows of S whose ref is its p, and a
 * check over D, which reads no column of S, so its violation reads S at X's p for that column alone. */
const secondOf = (reads: Column): DeploySubject => {
	if (reads === "a") {
		const D = derived(
			"D",
			query(base).rule((r) => {
				const { doc, at, p } = v(X, "x")
				const { a } = v(S, "s")
				return r.match(X, { doc, at, p }).match(S, { ref: p, a }).find({ doc, at, a })
			})
		)
		return schema.extend(
			[base],
			"step_keys_1",
			[D],
			[check("Positive", D, (d) => Logic.ge(d.at, 0))]
		)
	}
	const D = derived(
		"D",
		query(base).rule((r) => {
			const { doc, at, p } = v(X, "x")
			const { b } = v(S, "s")
			return r.match(X, { doc, at, p }).match(S, { ref: p, b }).find({ doc, at, b })
		})
	)
	return schema.extend([base], "step_keys_1", [D], [check("Positive", D, (d) => Logic.ge(d.at, 0))])
}

/** An item of advice text over no parenthesized group, `<TAG>(<targets>)`, a scan's among them, as sql/advice.ts
 * prints one; a join order's or a join method's item nesting a group matches as none. */
const adviceItem = regex("[A-Z_]+\\([^()]*\\)", "g")

/** A scan's item through an index, as sql/advice.ts prints one: its target and the index it names, `<schema>.<name>`. */
const indexScan = regex("^(?:INDEX_SCAN|INDEX_ONLY_SCAN)\\([^ ]+ ([^ ]+)\\)$")

/**
 * The keys of S the second draft's files' advice reads S through, each by the column it holds beside ref, in the order
 * the advice names them: S's keys are found by their columns among the installation's indexes, as an advice names
 * each, never by a name spelled.
 */
export const stepKeys = (shape: Shape): ReadonlyArray<Column> =>
	keysRead(firstOf(shape), secondOf(shape.reads))

/**
 * A version of the converting box: S closed, its a an int4 or, converted, an int8, keyed by (ref, a) and by (ref, b); X
 * mutable; and a check over D, X's rows each with the rows of S whose ref is its p, their a, and b too where `reads` is
 * b: the column of S the rule reads beside ref and a.
 */
const convertingVersion = (a: typeof int4 | typeof int8, reads: Column): DeploySubject => {
	const S = relation("S", { doc: int4, at: int4, ref: int4, a, b: int4 }, ["doc", "at"])
	const X = relation("X", { doc: int4, at: int4, p: int4 }, ["doc", "at"])
	const closedBase = schema(
		"step_keys",
		[S, X],
		[
			unit("Document", { doc: int4 }, "keyed"),
			mutable(X),
			key(on(S, "ref", "a")),
			key(on(S, "ref", "b"))
		]
	)
	if (reads === "a") {
		const D = derived(
			"D",
			query(closedBase).rule((r) => {
				const { doc, at, p } = v(X, "x")
				const { a } = v(S, "s")
				return r.match(X, { doc, at, p }).match(S, { ref: p, a }).find({ doc, at, a })
			})
		)
		return schema.extend(
			[closedBase],
			"step_keys_1",
			[D],
			[check("Positive", D, (d) => Logic.ge(d.at, 0))]
		)
	}
	const D = derived(
		"D",
		query(closedBase).rule((r) => {
			const { doc, at, p } = v(X, "x")
			const { a, b } = v(S, "s")
			return r.match(X, { doc, at, p }).match(S, { ref: p, a, b }).find({ doc, at, a, b })
		})
	)
	return schema.extend(
		[closedBase],
		"step_keys_1",
		[D],
		[check("Positive", D, (d) => Logic.ge(d.at, 0))]
	)
}

/**
 * The keys of S the converting migration's files' advice reads S through, each by the column it holds beside ref (see
 * `stepKeys`): the first version's S keeps a as an int4, the second converts it to an int8, the re-check of Positive in
 * Structure reading S at X's p for a and `reads`.
 */
export const convertedKeys = (reads: Column): ReadonlyArray<Column> =>
	keysRead(convertingVersion(int4, reads), convertingVersion(int8, reads))

/** The swapping box's R(a, b), keyed by a in its first version and by b in its second, mutable in both, under the unit
 * over its primary key's field. */
const Ra = relation("R", { a: int4, b: int4 }, ["a"])
const Rb = relation("R", { a: int4, b: int4 }, ["b"])
/** The swapping box's Q, keyed by its one field b, whose b the second version contains in R's b. */
const Q = relation("Q", { b: int4 }, ["b"])

/**
 * The swapping migration's reads through R's primary key, each by its index's name, in the order its files' advice
 * names them: the first version keys R by a; the second moves R's primary key to b under its own name, so the draft
 * builds the key under a temporary and swaps it in at Publish (diff/plan.ts Swap), and contains Q's b in R's b, whose
 * check, a data step of Validate, reads R at b while the key's name still names its previous index, over a.
 */
export const swappedKeyReads = (): ReadonlyArray<string> => {
	const { installation, through } = draftedReads(
		schema("step_keys", [Ra, Q], [unit("Lead", { a: int4 }, "keyed"), mutable(Ra)]),
		schema(
			"step_keys",
			[Rb, Q],
			[unit("Lead", { b: int4 }, "keyed"), mutable(Rb), contained(on(Q, "b"), on(Rb, "b"))]
		)
	)
	const primary = new Set(
		Arr.flatMap(installation.indexSet.indexes, (i) => {
			const columns = Arr.map(i.keys, (k) => keyTermText(k.column))
			return i.relation === "R" && columns.length === 1 && columns[0] === "b" ? [indexName(i)] : []
		})
	)
	return Arr.filter(through, (name) => primary.has(name))
}

/** An index's name as an advice names it, `<schema>.<name>`. */
const indexName = (i: InstalledIndex): string => `${i.ref.name.schema}.${i.ref.name.name}`

/** The keys of S the draft from `firstDesc` to `desc` reads S through in its files' advice (see `stepKeys`). */
const keysRead = (firstDesc: DeploySubject, desc: DeploySubject): ReadonlyArray<Column> => {
	const { installation, through } = draftedReads(firstDesc, desc)
	const keys = new Map<string, Column>(
		Arr.flatMap(installation.indexSet.indexes, (i) => {
			const columns = Arr.map(i.keys, (k) => keyTermText(k.column))
			const beside = columns[1]
			return i.relation === "S" &&
				columns.length === 2 &&
				columns[0] === "ref" &&
				(beside === "a" || beside === "b")
				? [[indexName(i), beside] as const]
				: []
		})
	)
	return Arr.flatMap(through, (name) => {
		const column = keys.get(name)
		return column === undefined ? [] : [column]
	})
}

/**
 * The draft from `firstDesc` to `desc`: the installation of `desc` it drafts toward, and each index its files' advice
 * reads through, by name (`indexName`), in the order the advice names them. An index is found among the installation's
 * by its name, as an advice names each, never by a name spelled.
 */
const draftedReads = (
	firstDesc: DeploySubject,
	desc: DeploySubject
): { readonly installation: Installation; readonly through: ReadonlyArray<string> } => {
	const [first] = draftChain(
		[{ desc: firstDesc, options: asDrafted, declared: noDeclarations }],
		fromEmpty
	)
	const from = fromSnapshot(defined(first, "the first migration").snapshot)
	const codes = succeeded(draftCodes(desc, from, noDeclarations))
	const installation = compile(desc, { ...asDrafted, codes: installedCodes(codes) })
	const drafted = succeeded(
		generate({
			installation,
			ordinal: draftedAt(2),
			previous: from,
			declared: noDeclarations,
			name: "step_2"
		})
	)
	return {
		installation,
		through: Arr.flatMap(asChange(drafted).folder.meta.files, (f) =>
			Arr.flatMap(
				Option.getOrElse(Str.match(adviceItem)(f.advice), () => []),
				(item) =>
					Option.match(Str.match(indexScan)(item), {
						onNone: () => [],
						onSome: (match) => [defined(match[1], "a scan's index")]
					})
			)
		)
	}
}
