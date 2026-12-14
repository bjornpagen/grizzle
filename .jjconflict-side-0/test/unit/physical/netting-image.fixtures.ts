/** What the property of netting-image.test.ts reads: its box, each spelling's schema and the functions it prints. */

import { assert, defined } from "@bjornpagen/testing/assert"
import { boolean, element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { identifierOf } from "#compiler/core/identity.ts"
import { type Installation, installOptions } from "#compiler/physical/install/compile.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	check,
	contained,
	derived,
	mutable,
	on,
	relation,
	schema,
	unit
} from "#compiler/public/schema.ts"
import { printStatement } from "#compiler/sql/print.ts"
import { succeeded } from "#test/support/assert.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import { testKey } from "#test/support/kernel/key.ts"
import { owning } from "#test/support/policy.ts"

/**
 * One case: how many of T's fields its removed side's readers read, a and b or a, b and c, each by a containment of a
 * reader of its own in D, T's facts, at that field; and whether T's added side is read too, by a check of D at each of
 * those fields, a part of its own beside the readers', so T's netting nets olds from news (physical/ddl/deltas.ts
 * nettable, nettedRemoved), else the readers' part claims T's deltas itself and its capture alone prints its image.
 */
interface Shape {
	readonly read: 2 | 3
	readonly netted: boolean
}

export const shapeGen: Gen<Shape> = (s) => ({
	read: s.draw(element<Shape["read"]>([2, 3])),
	netted: s.draw(boolean)
})

export type Reached = "two readers" | "three readers" | "a netting of olds" | "a capture alone"

/** The readers' names, P, Q and R: relations of one heading, so a permutation of their names respells the laws. */
const readerNames = ["P", "Q", "R"] as const

type ReaderName = (typeof readerNames)[number]

/** T's fields the readers read, in its heading's order. */
const readFields = ["a", "b", "c"] as const

/** Every order of `names` (`spellingsOf`). */
const permutations = <A>(names: ReadonlyArray<A>): ReadonlyArray<ReadonlyArray<A>> =>
	names.length === 0
		? [[]]
		: Arr.flatMap(names, (name, at) =>
				Arr.map(permutations([...names.slice(0, at), ...names.slice(at + 1)]), (rest) => [
					name,
					...rest
				])
			)

/**
 * Each spelling of a shape's laws: for each order of the readers' names, the reader at T's i-th read field named the
 * i-th, so each spelling names the readers' rules (their triggers' stems lead with the reader's name) in an order of
 * T's fields of its own, the first in T's heading's order.
 */
const spellingsOf = (shape: Shape): ReadonlyArray<ReadonlyArray<ReaderName>> =>
	permutations(readerNames.slice(0, shape.read))

/**
 * The schema of `shape` under `spelling`: T, mutable inside the unit of its key, so the readers' rules read the rows it
 * removes; the readers, closed; Da, Db and Dc, T's facts at one field each, which no key of T holds, so the judge holds
 * each containment in one and no foreign key does, and each rule reads T at its own field; each reader contained in the
 * one of its field, and where the shape is netted each of those at least 0.
 */
const schemaOf = (shape: Shape, spelling: ReadonlyArray<ReaderName>) => {
	const T = relation("T", { k: int4, a: int4, b: int4, c: int4 }, ["k"])
	const readers = {
		P: relation("P", { x: int4 }, ["x"]),
		Q: relation("Q", { x: int4 }, ["x"]),
		R: relation("R", { x: int4 }, ["x"])
	}
	const Base = schema(
		"netting_image",
		[T, readers.P, readers.Q, readers.R],
		[unit("Ks", { k: int4 }, "keyed"), mutable(T)]
	)
	const Da = derived(
		"Da",
		query(Base).rule((r) => {
			const { k, a } = v(T, "t")
			return r.match(T, { k, a }).find({ k, a })
		})
	)
	const Db = derived(
		"Db",
		query(Base).rule((r) => {
			const { k, b } = v(T, "t")
			return r.match(T, { k, b }).find({ k, b })
		})
	)
	const Dc = derived(
		"Dc",
		query(Base).rule((r) => {
			const { k, c } = v(T, "t")
			return r.match(T, { k, c }).find({ k, c })
		})
	)
	const readerAt = (f: string, at: number) => readers[defined(spelling[at], `the reader at ${f}`)]
	const laws = {
		a: (at: number) => ({
			contained: contained(on(readerAt("a", at), "x"), on(Da, "a")),
			checked: check("NonnegativeA", Da, (d) => Logic.ge(d.a, 0))
		}),
		b: (at: number) => ({
			contained: contained(on(readerAt("b", at), "x"), on(Db, "b")),
			checked: check("NonnegativeB", Db, (d) => Logic.ge(d.b, 0))
		}),
		c: (at: number) => ({
			contained: contained(on(readerAt("c", at), "x"), on(Dc, "c")),
			checked: check("NonnegativeC", Dc, (d) => Logic.ge(d.c, 0))
		})
	}
	const read = Arr.map(readFields.slice(0, shape.read), (f, at) => laws[f](at))
	return schema.extend(
		[Base],
		"netting_image_1",
		[Da, Db, Dc],
		[...Arr.map(read, (l) => l.contained), ...(shape.netted ? Arr.map(read, (l) => l.checked) : [])]
	)
}

/**
 * The functions of `installation`'s judge no rule's name names, each printed, by its name: each netting (core/
 * identity.ts ruleNetting, named by its deltas) and each capture (ruleCapture, named by its relation), which print a
 * table's image (deltas.ts imageOf). The judge's parts and blocks are named by their rules' laws, so a spelling names
 * them apart.
 */
const unnamedByRules = (installation: Installation): ReadonlyMap<string, string> => {
	const named = new Set<string>(
		Arr.flatMap(installation.identities, (i) =>
			i.kind === "ruleNetting" || i.kind === "ruleCapture" ? [identifierOf(i)] : []
		)
	)
	return new Map(
		Arr.flatMap(installation.statements, (s) =>
			s.kind === "createFunction" && named.has(s.name.name)
				? [[s.name.name, printStatement(s)] as const]
				: []
		)
	)
}

/** The nettings `installation` creates, by name. */
export const nettingsOf = (installation: Installation): ReadonlyArray<string> =>
	Arr.flatMap(installation.identities, (i) => (i.kind === "ruleNetting" ? [identifierOf(i)] : []))

/** The netted row types `installation` creates, one a netting that returns its row to its one reader, by name. */
export const returnedRowsOf = (installation: Installation): ReadonlyArray<string> =>
	Arr.flatMap(installation.identities, (i) => (i.kind === "ruleNettedRow" ? [identifierOf(i)] : []))

/** The captures `installation` creates, by name. */
const capturesOf = (installation: Installation): ReadonlyArray<string> =>
	Arr.flatMap(installation.identities, (i) => (i.kind === "ruleCapture" ? [identifierOf(i)] : []))

/** `shape`'s installation under its first spelling, its readers named in T's heading's order. */
export const installedShape = (shape: Shape): Installation => {
	const owned = owning(schemaOf(shape, readerNames.slice(0, shape.read)))
	return succeeded(fixtureInstallation(owned, installOptions(owned, testKey, "pinned")))
}

/**
 * Installs `shape` under each of its spellings and holds each installation's nettings and captures to the first's,
 * byte for byte: T's image is its heading's, whatever order its readers' rules are named in.
 */
export const respelled = (shape: Shape, note: (r: Reached) => void): void => {
	note(shape.read === 2 ? "two readers" : "three readers")
	const [first, ...others] = Arr.map(spellingsOf(shape), (spelling) => {
		const owned = owning(schemaOf(shape, spelling))
		return {
			spelling,
			installation: succeeded(fixtureInstallation(owned, installOptions(owned, testKey, "pinned")))
		}
	})
	assert.ok(first !== undefined, "a spelling")
	const nettings = nettingsOf(first.installation)
	const returned = returnedRowsOf(first.installation)
	if (shape.netted) {
		assert.equal(
			nettings.length - returned.length,
			1,
			"T's netting logs its row: two parts read its deltas, the readers' its olds and the checks' its news"
		)
		note("a netting of olds")
	} else {
		assert.equal(
			nettings.length,
			returned.length,
			"every netting returns its row to its one reader, T's to the readers' part alone"
		)
		note("a capture alone")
	}
	assert.ok(capturesOf(first.installation).length > 0, "T's capture")
	const printed = unnamedByRules(first.installation)
	for (const other of others) {
		assert.deepEqual(
			[...unnamedByRules(other.installation)],
			[...printed],
			`the nettings and captures under the spelling ${Arr.join(other.spelling, ", ")}, those under ${Arr.join(first.spelling, ", ")} byte for byte`
		)
	}
}
