/** What the property of literal-heads.test.ts reads: its uses of a literal-headed column, and each one's installation. */

import * as Result from "@bjornpagen/grizzle-text/base/result"
import { defined } from "@bjornpagen/testing/assert"
import type { CompileError } from "#compiler/core/errors.ts"
import { firstCodebook } from "#compiler/ir/codes.ts"
import { completeInstallOptions } from "#compiler/physical/complete.ts"
import { Logic, Type } from "#compiler/public/compute.ts"
import { bool, closedId, natural, int4, int8 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	check,
	closed,
	contained,
	derived,
	login,
	mutable,
	on,
	relation,
	schema,
	unit
} from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { installationsOf, ownLogin, rostersOf } from "#compiler/schema/own.ts"
import { loginDescOf, roleBuilder as role } from "#compiler/schema/world.ts"
import type { RelationName } from "#compiler/types/schema/relation.ts"
import { compileChangeSet } from "#compiler/write/frontend/compile.ts"
import { type FixtureSchema, fixtureInstallation } from "#test/support/compile.ts"
import { frontendOptions } from "#test/support/compile.ts"
import { checking, owning } from "#test/support/policy.ts"
import { cs, descOf } from "#test/support/unit/write/changeset/fixtures.ts"

/**
 * Where a column a rule's head fixes at a literal is read after navigation substitutes the literal for it: a selection
 * comparing it first with a literal, by `<` or `<>`; a selection equating it with a column of its own type; a join of
 * it to a stored relation's column; a check over the derived relation comparing it first; a check reading a bool
 * column the head fixes at false, whose upkeep navigation reads at false, as qti-pie's ledger UnadmittedSave is read;
 * or a stored union a write may withdraw a fact of at its literal, as metis's EffectiveGrant is.
 */
export const uses = [
	"a selection by lt against a literal",
	"a selection by ne against a literal",
	"a selection by eq against a column",
	"a join to a stored relation",
	"a check comparing it first",
	"a union's literal compared with a natural column",
	"a check over a union's literal",
	"a write member's query over a union's literal",
	"a union's literal beside a channel-bound recursive import",
	"a union selected at its literal beside a channel-bound recursive import",
	"a check of a bool column its head fixes at false",
	"a stored union's literal a write may withdraw"
] as const
export type Use = (typeof uses)[number]

/** The uses that read the union `scoped`. */
type UnionUse = Extract<
	Use,
	"a union's literal compared with a natural column" | "a check over a union's literal"
>

/** The use a write member makes of the union `scoped`. */
type WriteUse = Extract<Use, "a write member's query over a union's literal">

/** The use whose union a stored relation's upkeep walk binds to its unit's channels. */
type WalkUse = Extract<
	Use,
	| "a union's literal beside a channel-bound recursive import"
	| "a union selected at its literal beside a channel-bound recursive import"
>

/** The use that checks a bool column a derived relation's head fixes at false. */
type AdmissionUse = Extract<Use, "a check of a bool column its head fixes at false">

/** The use whose stored union's upkeep checks a fact a write may withdraw at its literal. */
type GrantUse = Extract<Use, "a stored union's literal a write may withdraw">

/** The uses that read the one-rule query `fixed`. */
type PlainUse = Exclude<Use, UnionUse | WriteUse | WalkUse | AdmissionUse | GrantUse>

const label = str.bytes(64)

const Item = relation("Item", { id: int4, kind: int4 }, ["id"])

const Doc = relation("Doc", { id: int4, start: int8, label }, ["id"])

/** A node of a document: its start, natural, as pantry's Node.start is. */
const Node = relation("Node", { id: int4, start: natural }, ["id"])

const Base = schema("LiteralHeads", [Item, Doc, Node], [])

/**
 * A union whose heading types `scope` natural: one rule fixes it at the literal 0n, the other reads Node.start, as
 * pantry's testReadingRows does with its unsplit and split readings.
 */
const scoped = query(Base)
	.rule((r) => {
		const { id } = v(Item, "item")
		return r.match(Item, { id }).find({ id, scope: 0n })
	})
	.rule((r) => {
		const { id, start } = v(Node, "node")
		return r.match(Node, { id, start }).find({ id, scope: start })
	})

/** A query whose one rule fixes `scope` at the literal 0n and `variable` at the literal "numAttempts". */
const fixed = query(Base).rule((r) => {
	const { id, kind } = v(Item, "item")
	return r.match(Item, { id, kind }).find({ id, scope: 0n, kind, variable: "numAttempts" })
})

/** The derived relation over `fixed` and Doc that reads `fixed`'s literal-headed columns as `use` reads them. */
const readOf = (use: PlainUse) =>
	derived(
		"Read",
		query(Base).rule((r) => {
			const { id, scope, kind, variable } = v(fixed, "fixed")
			const { start, label: text } = v(Doc, "doc")
			const read = r.match(fixed, { id, scope, kind, variable })
			const joined = use === "a join to a stored relation"
			const bound = joined
				? read.match(Doc, { id, start: scope, label: text })
				: read.match(Doc, { id, start, label: text })
			const selected = (() => {
				switch (use) {
					case "a selection by lt against a literal":
						return bound.where(Logic.lt(scope, 5n))
					case "a selection by ne against a literal":
						return bound.where(Logic.ne(scope, 3n))
					case "a selection by eq against a column":
						return bound.where(Logic.eq(variable, text))
					case "a join to a stored relation":
					case "a check comparing it first":
						return bound
				}
			})()
			return selected.find({ id, start: joined ? scope : start, scope })
		})
	)

/** The derived relation over `scoped` and Node that reads `scoped`'s literal-headed column as `use` does. */
const unionReadOf = (use: UnionUse) =>
	derived(
		"Read",
		query(Base).rule((r) => {
			const { id, scope } = v(scoped, "scoped")
			const { start } = v(Node, "node")
			const read = r.match(scoped, { id, scope }).match(Node, { id, start })
			return (
				use === "a check over a union's literal" ? read : read.where(Logic.eq(scope, start))
			).find({
				id,
				start,
				scope
			})
		})
	)

/**
 * The installation of the schema over Base whose derived relation reads `fixed` as `use` does, with a containment and
 * a check over it, which a writer of Item and Doc probes, so navigation inlines `fixed` into every probe: compiled, or
 * the refusal it meets.
 */
export const installed = (use: Use): Result.Result<unknown, CompileError> =>
	use === "a stored union's literal a write may withdraw"
		? installedOverGrants()
		: use === "a check of a bool column its head fixes at false"
			? installedOverAdmission()
			: use === "a union's literal beside a channel-bound recursive import" ||
				  use === "a union selected at its literal beside a channel-bound recursive import"
				? installedOverWalk(use)
				: use === "a write member's query over a union's literal"
					? writtenOverUnion()
					: use === "a union's literal compared with a natural column" ||
						  use === "a check over a union's literal"
						? installedOverUnion(use)
						: installedOverQuery(use)

/** Where a write member's rows land: a scope and its node's start. */
const Scoped = relation("Scoped", { id: int4, start: natural }, ["id"])

/** Base with Scoped, which the write member inserts into. */
const Written = schema.extend([Base], "LiteralHeadsWritten", [Scoped], [])

/**
 * A ChangeSet whose member inserts into Scoped the rows `scoped` holds at a node of its start, its query compiled as
 * every write member's is, navigated read by read (write/frontend/compile.ts): `scoped` split into its rules, each
 * matched alone, so the rule fixing `scope` at 0n is read beside Node.start.
 */
const writtenOverUnion = (): Result.Result<unknown, CompileError> =>
	compileChangeSet(
		checking(Written),
		descOf(
			cs(Written).insert(
				Scoped,
				query(Written).rule((r) => {
					const { id, scope } = v(scoped, "scoped")
					const { start } = v(Node, "node")
					return r
						.match(scoped, { id, scope })
						.match(Node, { id, start })
						.where(Logic.eq(scope, start))
						.find({ id, start })
				})
			)
		),
		frontendOptions(Written)
	)

/** The installation of a use that reads `fixed`. */
const installedOverQuery = (use: PlainUse): Result.Result<unknown, CompileError> => {
	const Read = readOf(use)
	const top = schema.extend(
		[Base],
		"LiteralHeadsTop",
		[Read],
		[
			contained(on(Read, "id"), on(Item, "id")),
			use === "a check comparing it first"
				? check("Small", Read, (x) => Logic.lt(x.scope, 5n))
				: check("Unseven", Read, (x) => Logic.ne(x.start, 7n))
		]
	)
	return installedAs(
		login(
			top,
			"desk",
			[
				role(
					top,
					"writer",
					{ Item, Doc, Node },
					{ writes: { Item: "insert", Doc: "insert", Node: "insert" }, contexts: [], scope: {} }
				)
			],
			{ connections: 1000, sla: { millis: 600_000 }, workload: [] }
		)
	)
}

/** The installation of a use that reads `scoped`. */
const installedOverUnion = (use: UnionUse): Result.Result<unknown, CompileError> => {
	const Read = unionReadOf(use)
	const top = schema.extend(
		[Base],
		"LiteralHeadsTop",
		[Read],
		[
			contained(on(Read, "id"), on(Item, "id")),
			use === "a check over a union's literal"
				? check("Small", Read, (x) => Logic.lt(x.scope, 5n))
				: check("Unseven", Read, (x) => Logic.ne(x.start, 7n))
		]
	)
	return installedAs(
		login(
			top,
			"desk",
			[
				role(
					top,
					"writer",
					{ Item, Doc, Node },
					{ writes: { Item: "insert", Doc: "insert", Node: "insert" }, contexts: [], scope: {} }
				)
			],
			{ connections: 1000, sla: { millis: 600_000 }, workload: [] }
		)
	)
}

/** The installation of a login's writer: compiled, or the refusal it meets. */
const installedAs = (desk: {
	readonly base: FixtureSchema
}): Result.Result<unknown, CompileError> => {
	const owned = owning(desk.base)
	return Result.flatMap(
		ownLogin(defined(loginDescOf(desk), "a login built by login(...)")),
		(own) =>
			fixtureInstallation(
				owned,
				completeInstallOptions(
					owned,
					installationsOf(owned),
					[own],
					[],
					firstCodebook(rostersOf(owned)),
					"pinned"
				)
			)
	)
}

/**
 * A derived relation reading `scoped`, a union one rule of which fixes `scope` at 0n, beside Node by `id`, checked by a
 * check of its own: its check over every row inlines the union, whose literal navigation types at the union's heading
 * (physical/ddl/context.ts InstallBuilder.columns).
 */
const readerOf = <const Name extends string>(name: RelationName<Name>) =>
	derived(
		name,
		query(Base).rule((r) => {
			const { id, scope } = v(scoped, "scoped")
			const { start } = v(Node, "node")
			return r.match(scoped, { id, scope }).match(Node, { id, start }).find({ id, start, scope })
		})
	)

const Read0 = readerOf("Read0")
const Read1 = readerOf("Read1")
const Read2 = readerOf("Read2")

/**
 * An installation of one or of three derived relations, each reading `scoped` and checked, so each reader's check over
 * every row inlines `scoped` and types its head literal at `scoped`'s heading: compiled, or the refusal it meets.
 */
export const installedReaders = (
	readers: "one reader" | "three readers"
): Result.Result<unknown, CompileError> => {
	if (readers === "one reader") {
		const top = schema.extend(
			[Base],
			"LiteralHeadsOne",
			[Read0],
			[check("Small0", Read0, (x) => Logic.lt(x.scope, 5n))]
		)
		return installedAs(
			login(
				top,
				"desk",
				[
					role(
						top,
						"writer",
						{ Item, Doc, Node },
						{ writes: { Item: "insert", Doc: "insert", Node: "insert" }, contexts: [], scope: {} }
					)
				],
				{ connections: 1000, sla: { millis: 600_000 }, workload: [] }
			)
		)
	}
	const top = schema.extend(
		[Base],
		"LiteralHeadsThree",
		[Read0, Read1, Read2],
		[
			check("Small0", Read0, (x) => Logic.lt(x.scope, 5n)),
			check("Small1", Read1, (x) => Logic.lt(x.scope, 5n)),
			check("Small2", Read2, (x) => Logic.lt(x.scope, 5n))
		]
	)
	return installedAs(
		login(
			top,
			"desk",
			[
				role(
					top,
					"writer",
					{ Item, Doc, Node },
					{ writes: { Item: "insert", Doc: "insert", Node: "insert" }, contexts: [], scope: {} }
				)
			],
			{ connections: 1000, sla: { millis: 600_000 }, workload: [] }
		)
	)
}

/** A part of a document at its parent's place, keyed by its document first: the unit a rule over a walk is judged in. */
const Part = relation("Part", { doc: int4, start: int4, parent: int4 }, ["doc", "start"])

/** A part's level, natural. */
const Level = relation("Level", { doc: int4, start: int4, level: natural }, ["doc", "start"])

/** Parts and levels sealed in their document, which one transaction writes whole, as pantry's package is: a rule over
 * the walk below is judged whole over the documents a transaction founded. */
const Parts = schema(
	"LiteralHeadsParts",
	[Part, Level],
	[unit.sealed("Document", { doc: int4 }, "keyed")]
)

/** Every part a document's root reaches, its document carried through every step: a recursion local to the document. */
const descent = query(Parts).recursive("Descent", {
	row: { doc: int4, part: int4 },
	base: [
		(r) => {
			const p = v(Part, "p")
			return r
				.match(Part, { doc: p.doc, start: p.start, parent: p.start })
				.find({ doc: p.doc, part: p.start })
		}
	],
	rec: [
		(r, self) => {
			const s = v(self, "s")
			const p = v(Part, "p")
			return r
				.match(self, { doc: s.doc, part: s.part })
				.match(Part, { doc: s.doc, parent: s.part, start: p.start })
				.find({ doc: s.doc, part: p.start })
		}
	]
})

/**
 * A union whose heading types `level` natural: one rule fixes it at the literal 0n for a document's roots, the other
 * reads Level.level of each part the recursion reaches, as pantry's assembledPartRows does with its instance 0n and its
 * instanceParts (qti/overlay-queries/tests.ts).
 */
const leveled = query(Parts)
	.rule((r) => {
		const p = v(Part, "p")
		return r
			.match(Part, { doc: p.doc, start: p.start, parent: p.start })
			.find({ doc: p.doc, part: p.start, level: 0n })
	})
	.rule((r) => {
		const { doc, part } = v(descent, "descent")
		const { level } = v(Level, "level")
		return r
			.match(descent, { doc, part })
			.match(Level, { doc, start: part, level })
			.find({ doc, part, level })
	})

const Leveled = derived("Leveled", leveled)

/**
 * The parts Leveled holds at level 0n, a document's roots: a selection of the union at the literal its first rule's head
 * fixes, as qti's statements of one required fact select a union at the literal one of its rules fixes. Its upkeep's
 * statement over the documents a transaction founded reads the union's walked copy, which reads the recursion at the
 * document's channels, at the literal, typed at the column it binds (analysis/theory/navigate.ts boundInside), the
 * union's.
 */
const Roots = derived(
	"Roots",
	query(Parts).rule((r) => {
		const { doc, part } = v(leveled, "leveled")
		return r.match(leveled, { doc, part, level: 0n }).find({ doc, part })
	})
)

/**
 * The installation of a check over Leveled or Roots, each stored in its document and its check its table's native
 * CHECK: its upkeep's walk per document reads the recursion at the document's channels, so each query it reads that
 * reads the recursion is a copy that reads them, which only its import types. Over Leveled the upkeep reads the union's
 * copy whole; over Roots it reads the copy at level 0n and types the literal at the copy's heading, read at the union
 * the copy was walked from (analysis/theory/unit.ts UnitForm `definitionOf`): compiled, or the refusal it meets.
 */
const installedOverWalk = (use: WalkUse): Result.Result<unknown, CompileError> => {
	const writer = { writes: { Part: "insert", Level: "insert" }, contexts: [], scope: {} } as const
	if (use === "a union's literal beside a channel-bound recursive import") {
		const top = schema.extend(
			[Parts],
			"LiteralHeadsWalked",
			[Leveled],
			[check("Shallow", Leveled, (x) => Logic.lt(x.level, 5n))]
		)
		return installedAs(
			login(top, "desk", [role(top, "writer", { Part, Level }, writer)], {
				connections: 1000,
				sla: { millis: 600_000 },
				workload: []
			})
		)
	}
	const top = schema.extend(
		[Parts],
		"LiteralHeadsRoots",
		[Roots],
		[check("Placed", Roots, (x) => Logic.lt(x.part, 1000))]
	)
	return installedAs(
		login(top, "desk", [role(top, "writer", { Part, Level }, writer)], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: []
		})
	)
}

/** A snapshot of an item at an instant, of a kind: a save at 1, as qti-pie's ledger ResponseSnapshot is at "save". */
const Snapshot = relation("Snapshot", { id: int4, at: int8, kind: int4 }, ["id", "at"])

/** A save admitted on the attempt its admission read, `prior`. */
const SavedOn = relation("SavedOn", { id: int4, at: int8, prior: int8 }, ["id", "at"])

/** A save admitted on no attempt. */
const SavedFirst = relation("SavedFirst", { id: int4, at: int8 }, ["id", "at"])

const Saves = schema(
	"LiteralHeadsSaves",
	[Snapshot, SavedOn, SavedFirst],
	[unit("Items", { id: int4 }, "keyed")]
)

/**
 * Each save naming no admission, its head fixing the bool `admitted` at false, as qti-pie's ledger UnadmittedSave does
 * (graded-laws.ts): a check of `admitted` holds of none of its rows, and the check's upkeep reads it at the violation's
 * `admitted`, false, which navigation equates with the head's false, a comparison of one term the author never spelled
 * (query/build/self-comparison.ts selfComparison reads only what walk.ts spellExpr spells, the terms r.find spells).
 */
const Unadmitted = derived(
	"Unadmitted",
	query(Saves).rule((r) => {
		const { id, at } = v(Snapshot, "unadmitted")
		return r
			.match(Snapshot, { id, at, kind: 1 })
			.where(r.not(SavedOn, { id, at }), r.not(SavedFirst, { id, at }))
			.find({ admitted: Type.literal(bool, false), id, at })
	})
)

/** The installation of a check that every save is admitted, over Unadmitted: compiled, or the refusal it meets. */
const installedOverAdmission = (): Result.Result<unknown, CompileError> => {
	const top = schema.extend(
		[Saves],
		"LiteralHeadsAdmitted",
		[Unadmitted],
		[check("Admitted", Unadmitted, (x) => x.admitted)]
	)
	return installedAs(
		login(
			top,
			"desk",
			[
				role(
					top,
					"writer",
					{ Snapshot, SavedOn, SavedFirst },
					{
						writes: { Snapshot: "insert", SavedOn: "insert", SavedFirst: "insert" },
						contexts: [],
						scope: {}
					}
				)
			],
			{ connections: 1000, sla: { millis: 600_000 }, workload: [] }
		)
	)
}

/** The capabilities a person may hold, as metis's Capability is (packages/schema/src/auth.ts). */
const Capability = closed.unordered("Capability", ["teach", "administer", "superAdmin"])

/** A capability granted to a person. */
const Grant = relation("Grant", { person: int4, capability: closedId(Capability) }, [
	"person",
	"capability"
])

/** The capabilities a super administrator's grant implies, a fact each. */
const SuperImplies = closed.relation(
	"SuperImplies",
	{ capability: closedId(Capability) },
	["capability"],
	[{ capability: "teach" }]
)

/** A person's email, which a write changes in place. */
const PersonEmail = relation("PersonEmail", { person: int4, email: label }, ["person"])

const People = schema(
	"LiteralHeadsPeople",
	[Capability, Grant, SuperImplies, PersonEmail],
	[unit("Persons", { person: int4 }, "keyed"), mutable(PersonEmail)]
)

/**
 * Each capability a person holds, stored in its unit: each one granted, each one a super administrator's grant
 * implies, and administering for the person whose email an IN list of one literal names, as metis's EffectiveGrant
 * grants administerTests to TEST_ADMINISTRATORS (packages/schema/src/views.ts). A write of a person's email may
 * withdraw the third rule's fact, `administer`, and its upkeep reads Granted's rules at that fact, keeping it where one
 * still derives it, where navigation equates the third rule's head literal with the fact's, a comparison of one term the
 * author never spelled, which 0331f752's checker refused as metis's suite met it. The IN list is metis's spelling, no
 * part of the refusal: navigation reads it as the match's own step.
 */
const Granted = derived(
	"Granted",
	query(People)
		.rule((r) => {
			const { person, capability } = v(Grant, "grant")
			return r.match(Grant, { person, capability }).find({ person, capability })
		})
		.rule((r) => {
			const { person } = v(Grant, "super")
			const { capability } = v(SuperImplies, "implied")
			return r
				.match(Grant, { person, capability: "superAdmin" })
				.match(SuperImplies, { capability })
				.find({ person, capability })
		})
		.rule((r) => {
			const { person, email } = v(PersonEmail, "administrator")
			return r
				.match(PersonEmail, { person, email })
				.where(Logic.in(email, ["administrator@example.org"]))
				.find({ person, capability: Capability.handle("administer") })
		})
)

/**
 * The installation of Granted, which a writer inserting grants and writing emails probes: compiled, or the refusal it
 * meets.
 */
const installedOverGrants = (): Result.Result<unknown, CompileError> => {
	const top = schema.extend([People], "LiteralHeadsGranted", [Granted], [])
	return installedAs(
		login(
			top,
			"desk",
			[
				role(
					top,
					"writer",
					{ Grant, PersonEmail },
					{ writes: { Grant: "insert", PersonEmail: "write" }, contexts: [], scope: {} }
				)
			],
			{ connections: 1000, sla: { millis: 600_000 }, workload: [] }
		)
	)
}

/** A tag an item may carry. */
const Tag = closed.unordered("Tag", ["plain", "bold"])

/** The tags an item may be listed under, a closed relation: no unit holds it, so a rule reading it alone binds none. */
const Listed = closed.relation("Listed", { tag: closedId(Tag) }, ["tag"], [{ tag: "plain" }])

/** An item's tag. */
const Tagged = relation("Tagged", { id: int4, tag: closedId(Tag) }, ["id"])

/** Tagged items, each item a unit of its own, sealed, which one transaction writes whole. */
const Sealed = schema(
	"LiteralHeadsSealed",
	[Tag, Listed, Tagged],
	[unit.sealed("Items", { id: int4 }, "keyed")]
)

/** Each item's tag, a query of the unit's own relation: a walk per unit reads it bound, which changes nothing in it. */
const tags = query(Sealed).rule((r) => {
	const { id, tag } = v(Tagged, "tagged")
	return r.match(Tagged, { id, tag }).find({ id, tag })
})

/** A derived relation of each item `tags` holds at a tag Listed holds, stored in the item's unit and checked. */
const sealedReaderOf = <const Name extends string>(name: RelationName<Name>) =>
	derived(
		name,
		query(Sealed).rule((r) => {
			const { id, tag } = v(tags, "tags")
			return r.match(tags, { id, tag }).match(Listed, { tag }).find({ id, tag })
		})
	)

const Sealed0 = sealedReaderOf("Sealed0")
const Sealed1 = sealedReaderOf("Sealed1")
const Sealed2 = sealedReaderOf("Sealed2")

/**
 * An installation of one or of three derived relations in the sealed unit Items, each reading Tagged at a tag `listed`
 * holds and checked, so each is stored and its upkeep's walk per unit reads its definition, whose outermost rule binds
 * the unit, and `listed`, which binds none: compiled, or the refusal it meets.
 */
export const installedSealedReaders = (
	readers: "one reader" | "three readers"
): Result.Result<unknown, CompileError> => {
	const top =
		readers === "one reader"
			? schema.extend(
					[Sealed],
					"LiteralHeadsSealedOne",
					[Sealed0],
					[check("Few0", Sealed0, (x) => Logic.lt(x.id, 1000))]
				)
			: schema.extend(
					[Sealed],
					"LiteralHeadsSealedThree",
					[Sealed0, Sealed1, Sealed2],
					[
						check("Few0", Sealed0, (x) => Logic.lt(x.id, 1000)),
						check("Few1", Sealed1, (x) => Logic.lt(x.id, 1000)),
						check("Few2", Sealed2, (x) => Logic.lt(x.id, 1000))
					]
				)
	return installedAs(
		login(
			top,
			"desk",
			[role(top, "writer", { Tagged }, { writes: { Tagged: "insert" }, contexts: [], scope: {} })],
			{ connections: 1000, sla: { millis: 600_000 }, workload: [] }
		)
	)
}
