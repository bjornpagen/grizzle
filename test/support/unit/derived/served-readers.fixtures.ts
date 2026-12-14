/**
 * What served-readers.test.ts reads: a document's places and notes under the unit of the document, open or sealed at
 * founding, beside Held, each place of a value not below zero, or each document's count of places, and Over, Held's
 * places of a value above zero; read by the case's login, if any, and by its laws; where the installation keeps Held, as
 * the rule restated holds it, as generate's compile states it, and as a compile of the login from the snapshot alone
 * reads it back.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect } from "effect"
import {
	artifactsUnder,
	builtLogin,
	loginPrograms,
	ownLoginOver,
	recordedReading
} from "#adapter/served/login.ts"
import type { CheckedSchema } from "#compiler/analysis/schema.ts"
import { trusted } from "#compiler/core/trusted.ts"
import { decodedSnapshot } from "#compiler/deploy/snapshot/served.ts"
import { firstCodebook } from "#compiler/ir/codes.ts"
import { installBasis } from "#compiler/physical/install/plan.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import {
	check,
	derived,
	login,
	relation,
	role,
	schema,
	unit,
	wholeEntriesOf
} from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import { queryOver, varsOver } from "#compiler/query/build/query.ts"
import type { RuleValue } from "#compiler/query/build/rule.ts"
import { rostersOf } from "#compiler/schema/own.ts"
import { noServedReach, servedReachOf } from "#compiler/schema/reach.ts"
import { succeeded } from "#test/support/assert.ts"
import { compiledSnapshots } from "#test/support/compiled-served.ts"

/** A document's place and its value. */
const Doc = relation("Doc", { doc: int4, at: int4, v: int4 }, ["doc", "at"])
/** A note at a document's place. */
const Note = relation("Note", { doc: int4, at: int4 }, ["doc", "at"])

/**
 * Who of the installation's programs reads Held: `no login`; a login whose program reads Doc alone (`Doc`); one whose
 * program reads Held (`Held`); one whose program reads Over, which reads Held (`Over`); or one whose ChangeSet inserts
 * Notes at Held's places (`a write from Held`); or one whose program reads HeldTwin, a relation of Held's own
 * definition, so one table holds both (`Held's twin`); or one whose role holds Doc through a query entry, so its read of
 * Held reads Held's definition over that entry and no table of Held (schema/own.ts OwnedRole `wholeDerived`, `Held
 * through an entry`).
 */
export type Reader =
	| "no login"
	| "Doc"
	| "Held"
	| "Over"
	| "a write from Held"
	| "Held's twin"
	| "Held through an entry"

/** The laws over Held: `none`, or a check of its rows. */
export type Law = "none" | "check"

/** The unit of the document: `open`, each write writing what it writes; `sealed`, every row of a document written by
 * the one transaction that founds it. */
export type Founding = "open" | "sealed"

/** What Held is: each place of a value not below zero (`places`), or each document's count of places (`count`). */
export type Shape = "places" | "count"

interface ReadersCase {
	readonly reader: Reader
	readonly law: Law
	readonly founding: Founding
	readonly shape: Shape
}

export const readersCase: Gen<ReadersCase> = (s) => ({
	reader: s.draw(
		element<Reader>([
			"no login",
			"Doc",
			"Held",
			"Over",
			"a write from Held",
			"Held's twin",
			"Held through an entry"
		])
	),
	law: s.draw(element<Law>(["none", "check"])),
	founding: s.draw(element<Founding>(["open", "sealed"])),
	shape: s.draw(element<Shape>(["places", "count"]))
})

/** The derived relation whose holding a case decides. */
const heldName = "Held"

/** Where the installation keeps Held: `stored`, in a table its upkeep keeps, and for whom; `live`, in its definition,
 * and why. */
type Holding =
	| { readonly kind: "stored"; readonly for: string }
	| { readonly kind: "live"; readonly why: string }

/**
 * The rule restated (analysis/derived/storage.ts): Held is stored where a served read reaches it, the login's read of
 * Held or of Over or its write's query over Held; where its laws alone reach it, stored only where a law judged on its
 * definition would cost more, its unit sealed (founded) or Held a count (counted); live otherwise, unserved, no login
 * among them.
 */
export const holdingOf = (c: ReadersCase): Holding =>
	c.reader === "Held" ||
	c.reader === "Over" ||
	c.reader === "a write from Held" ||
	c.reader === "Held's twin"
		? { kind: "stored", for: "served" }
		: c.law === "check" && c.founding === "sealed"
			? { kind: "stored", for: "founded" }
			: c.law === "check" && c.shape === "count"
				? { kind: "stored", for: "counted" }
				: { kind: "live", why: "unserved" }

/** The holding a checked schema states for Held (`Holding`). */
const holdingIn = (checked: CheckedSchema): Holding => {
	const holding = defined(checked.holding(heldName), "Held's holding")
	switch (holding.kind) {
		case "stored":
			return {
				kind: "stored",
				for: holding.reason.kind === "served" ? "served" : holding.reason.need
			}
		case "live":
			return { kind: "live", why: holding.why.kind }
	}
}

/** The case's base: Doc and Note under the unit of the document, open or sealed. */
const baseOf = (c: ReadersCase) => {
	const document = { doc: int4 }
	return schema(
		"ServedReaders",
		[Doc, Note],
		[
			c.founding === "sealed"
				? unit.sealed("Document", document, "keyed")
				: unit("Document", document, "keyed")
		]
	)
}

/**
 * The case's login where Held is each place of a value not below zero: the base, Held and its check above it, Over (a
 * value above zero) above Held, and the login's one program as the case reads.
 */
const placesLogin = (c: ReadersCase) => {
	const base = baseOf(c)
	const Held = derived(
		heldName,
		query(base).rule((r) => {
			const { doc, at, v: x } = v(Doc, "d")
			return r.match(Doc, { doc, at, v: x }).where(Logic.ge(x, 0)).find({ doc, at, v: x })
		})
	)
	const HeldTwin = derived(
		"HeldTwin",
		query(base).rule((r) => {
			const { doc, at, v: x } = v(Doc, "d")
			return r.match(Doc, { doc, at, v: x }).where(Logic.ge(x, 0)).find({ doc, at, v: x })
		})
	)
	const held = schema.extend(
		[base],
		"ServedReadersHeld",
		[Held, HeldTwin],
		c.law === "check" ? [check("HeldSmall", Held, (h) => Logic.le(h.v, 100))] : []
	)
	const Over = derived(
		"Over",
		query(held).rule((r) => {
			const { doc, v: x } = v(Held, "h")
			return r.match(Held, { doc, v: x }).where(Logic.ge(x, 1)).find({ doc, v: x })
		})
	)
	const top = schema.extend([held], "ServedReadersTop", [Over], [])
	const reader = role(top, "reader", wholeEntriesOf(top), {
		writes: c.reader === "a write from Held" ? { Note: "insert" } : {},
		contexts: [],
		scope: {}
	})
	const desk = { connections: 1000, sla: { millis: 600_000 } }
	switch (c.reader) {
		case "no login":
		case "Doc":
			return login(top, "desk", [reader], {
				...desk,
				workload: [
					workload(reader, {
						doc: query(reader).rule((r) => {
							const { doc, at } = v(Doc, "d")
							return r.match(Doc, { doc, at }).find({ doc, at })
						})
					})
				]
			})
		case "Held":
			return login(top, "desk", [reader], {
				...desk,
				workload: [
					workload(reader, {
						held: query(reader).rule((r) => {
							const { doc, v: x } = v(Held, "h")
							return r.match(Held, { doc, v: x }).find({ doc, v: x })
						})
					})
				]
			})
		case "Over":
			return login(top, "desk", [reader], {
				...desk,
				workload: [
					workload(reader, {
						over: query(reader).rule((r) => {
							const { doc, v: x } = v(Over, "o")
							return r.match(Over, { doc, v: x }).find({ doc, v: x })
						})
					})
				]
			})
		case "Held's twin":
			return login(top, "desk", [reader], {
				...desk,
				workload: [
					workload(reader, {
						twin: query(reader).rule((r) => {
							const { doc, v: x } = v(HeldTwin, "t")
							return r.match(HeldTwin, { doc, v: x }).find({ doc, v: x })
						})
					})
				]
			})
		case "Held through an entry": {
			const entered = role(
				top,
				"reader",
				{
					Doc: query(top).rule((r) => {
						const { doc, at, v: x } = v(Doc, "d")
						return r.match(Doc, { doc, at, v: x }).find({ doc, at, v: x })
					}),
					Note
				},
				{ writes: {}, contexts: [], scope: {} }
			)
			/** A role whose Doc is a query entry reads Held through its definition, a read the typed builder refuses:
			 * built untyped, and trusted as the role's program. */
			const held = queryOver(entered).rule((r: RuleValue) => {
				const { doc, v: value } = varsOver(Held, "h")
				return r.match(Held, { doc, v: value }).find({ doc, v: value })
			})
			return login(top, "desk", [entered], {
				...desk,
				workload: [workload(entered, { held: trusted<never>(held) })]
			})
		}
		case "a write from Held":
			return login(top, "desk", [reader], {
				...desk,
				workload: [
					workload(reader, {
						note: ChangeSet.empty(reader).insert(
							reader.relations.Note,
							query(reader).rule((r) => {
								const doc = param("doc", int4)
								return r.match(Held, { doc }).find({ doc, at: doc })
							})
						)
					})
				]
			})
	}
}

/**
 * The case's login where Held is each document's count of places: the base, Held and its check above it, Over (a count
 * above zero) above Held, and the login's one program as the case reads.
 */
const countLogin = (c: ReadersCase) => {
	const base = baseOf(c)
	const Held = derived(
		heldName,
		query(base).rule((r) => {
			const { doc, at } = v(Doc, "d")
			return r.match(Doc, { doc, at }).find({ doc, v: r.count() })
		})
	)
	const HeldTwin = derived(
		"HeldTwin",
		query(base).rule((r) => {
			const { doc, at } = v(Doc, "d")
			return r.match(Doc, { doc, at }).find({ doc, v: r.count() })
		})
	)
	const held = schema.extend(
		[base],
		"ServedReadersHeld",
		[Held, HeldTwin],
		c.law === "check" ? [check("HeldSmall", Held, (h) => Logic.le(h.v, 100n))] : []
	)
	const Over = derived(
		"Over",
		query(held).rule((r) => {
			const { doc, v: x } = v(Held, "h")
			return r.match(Held, { doc, v: x }).where(Logic.ge(x, 1n)).find({ doc, v: x })
		})
	)
	const top = schema.extend([held], "ServedReadersTop", [Over], [])
	const reader = role(top, "reader", wholeEntriesOf(top), {
		writes: c.reader === "a write from Held" ? { Note: "insert" } : {},
		contexts: [],
		scope: {}
	})
	const desk = { connections: 1000, sla: { millis: 600_000 } }
	switch (c.reader) {
		case "no login":
		case "Doc":
			return login(top, "desk", [reader], {
				...desk,
				workload: [
					workload(reader, {
						doc: query(reader).rule((r) => {
							const { doc, at } = v(Doc, "d")
							return r.match(Doc, { doc, at }).find({ doc, at })
						})
					})
				]
			})
		case "Held":
			return login(top, "desk", [reader], {
				...desk,
				workload: [
					workload(reader, {
						held: query(reader).rule((r) => {
							const { doc, v: x } = v(Held, "h")
							return r.match(Held, { doc, v: x }).find({ doc, v: x })
						})
					})
				]
			})
		case "Over":
			return login(top, "desk", [reader], {
				...desk,
				workload: [
					workload(reader, {
						over: query(reader).rule((r) => {
							const { doc, v: x } = v(Over, "o")
							return r.match(Over, { doc, v: x }).find({ doc, v: x })
						})
					})
				]
			})
		case "Held's twin":
			return login(top, "desk", [reader], {
				...desk,
				workload: [
					workload(reader, {
						twin: query(reader).rule((r) => {
							const { doc, v: x } = v(HeldTwin, "t")
							return r.match(HeldTwin, { doc, v: x }).find({ doc, v: x })
						})
					})
				]
			})
		case "Held through an entry": {
			const entered = role(
				top,
				"reader",
				{
					Doc: query(top).rule((r) => {
						const { doc, at, v: x } = v(Doc, "d")
						return r.match(Doc, { doc, at, v: x }).find({ doc, at, v: x })
					}),
					Note
				},
				{ writes: {}, contexts: [], scope: {} }
			)
			/** A role whose Doc is a query entry reads Held through its definition, a read the typed builder refuses:
			 * built untyped, and trusted as the role's program. */
			const held = queryOver(entered).rule((r: RuleValue) => {
				const { doc, v: value } = varsOver(Held, "h")
				return r.match(Held, { doc, v: value }).find({ doc, v: value })
			})
			return login(top, "desk", [entered], {
				...desk,
				workload: [workload(entered, { held: trusted<never>(held) })]
			})
		}
		case "a write from Held":
			return login(top, "desk", [reader], {
				...desk,
				workload: [
					workload(reader, {
						note: ChangeSet.empty(reader).insert(
							reader.relations.Note,
							query(reader).rule((r) => {
								const doc = param("doc", int4)
								return r.match(Held, { doc }).find({ doc, at: doc })
							})
						)
					})
				]
			})
	}
}

/**
 * Held's holding as generate's compile states it, and as a compile of the login from the snapshot alone reads it back
 * (adapter/served/login.ts recordedReading), the two equal; for `no login`, the installation serving no program's.
 */
export const holdingsStated = (
	c: ReadersCase
): { readonly generated: Holding; readonly upkept: boolean } => {
	const desk = c.shape === "places" ? placesLogin(c) : countLogin(c)
	const built = defined(builtLogin(desk), "a login built by login(...)")
	const owned = succeeded(built.base.content.owned(), "the schema")
	const codes = firstCodebook(rostersOf(owned))
	if (c.reader === "no login") {
		const basis = succeeded(
			installBasis(owned, codes, noServedReach),
			"the basis serving no program"
		)
		return {
			generated: holdingIn(basis.model.checked),
			upkept: Arr.some(basis.model.theory.upkeeps, (u) => u.relation === heldName)
		}
	}
	const json = Effect.runSync(
		compiledSnapshots(built, owned, codes).pipe(Effect.map((compiled) => compiled.json))
	)
	const decoded = succeeded(decodedSnapshot(json), "the snapshot decodes")
	const ownedLogin = succeeded(ownLoginOver(built, owned), "the login over its base")
	const reach = servedReachOf(owned, loginPrograms({ login: built, owned: ownedLogin }))
	const generatedBasis = succeeded(installBasis(owned, codes, reach), "generate's basis")
	const generated = holdingIn(generatedBasis.model.checked)
	const recorded = succeeded(
		artifactsUnder(
			owned,
			codes,
			decoded.derived,
			recordedReading(decoded.derived, reach.imports),
			decoded.planAdvice,
			decoded.key
		),
		"the login's artifacts from the snapshot alone"
	)
	assert.deepEqual(
		holdingIn(recorded.laws.checked),
		generated,
		"a compile from the snapshot alone holds Held as generate's does"
	)
	return {
		generated,
		upkept: Arr.some(generatedBasis.model.theory.upkeeps, (u) => u.relation === heldName)
	}
}
