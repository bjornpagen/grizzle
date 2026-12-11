/** What the properties of unit-recursion.test.ts read: the schemas of the box, and the verdict each states. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import type { CompileError } from "#compiler/core/errors.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, type Rule, type SelfSource, v } from "#compiler/public/query.ts"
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

/**
 * A document's nodes, each with its parent's place, keyed by its document first; a link from a node to a node of any
 * document; a document's claim of a node it reaches. The document is the unit every rule over a walk is judged in.
 */
const Node = relation("Node", { doc: int4, start: int4, parent: int4 }, ["doc", "start"])
const Link = relation("Link", { doc: int4, start: int4, toDoc: int4, toStart: int4 }, [
	"doc",
	"start"
])
const Claim = relation("Claim", { doc: int4, start: int4 }, ["doc", "start"])

/**
 * Where the walk's step reaches its next node:
 *
 * - `child`: a child of the node in its document, which carries the unit;
 * - `link`: the node a link of it names, in the document the link names, which leaves it;
 * - `other document`: a node of another document at the same place, which leaves it;
 * - `a fixed document`: a child whose document the step states as a literal, which leaves it;
 * - `swapped`: a child whose place takes the node's document and whose document takes the child's number, which moves
 *   the unit from the row's document to its node, where self reads it at the document, and so leaves it;
 * - `derived child`: the child through a derived relation of the node's parent links within its document, which
 *   carries it: stored where the document is a unit, which it is local to, and live otherwise;
 * - `derived link`: the node through a live derived relation of the links, which leaves it. A rule reads a live one
 *   through its definition, inside the recursion as anywhere, so its definition's matches are judged for the unit like
 *   the step's own, and a stored one as its table, whose rows sit in the declared unit its admission decided
 *   (analysis/theory/theory.ts regionFacts), a holder of the unit beside the step's own relations.
 */
export type Step =
	| "child"
	| "link"
	| "other document"
	| "a fixed document"
	| "swapped"
	| "derived child"
	| "derived link"

const steps = [
	"child",
	"link",
	"other document",
	"a fixed document",
	"swapped",
	"derived child",
	"derived link"
] as const satisfies ReadonlyArray<Step>

/** What the walk starts from: every root of a document, at its document, or at a document the base states. */
type Seed = "roots" | "a fixed document"

/**
 * The rule over the walk: a claim of a reached node (a containment into it); the parent of each claimed node reached (a
 * containment into it of a join of Claim and Node, whose every-row check reads its side as a chain and the walk, which
 * imports the recursion, as the chain's condition as written: analysis/theory/navigate.ts Navigator #chain
 * `asWritten`); a check over it; or a key over it.
 */
export type Law = "contained" | "parent contained" | "check" | "key"

/**
 * Where the walk's relations sit: immutable in no unit; immutable in the sealed unit of their document, every row of a
 * document inserted by the one transaction that founds it; or Node mutable, in the unit of its document, every
 * relation's key leading with it, so every write of their rows borrows the document the walk stays in, or in the unit
 * of a node's place, (doc, start), every relation's whole key, which no borrow of one place covers a walk of the
 * document by.
 */
type Mutability =
	| "immutable"
	| "sealed in its document"
	| "Node mutable in its document"
	| "Node mutable in its place"

interface WalkCase {
	readonly seed: Seed
	readonly step: Step
	readonly law: Law
	readonly mutability: Mutability
}

export const walkCase: Gen<WalkCase> = (s) => ({
	seed: s.draw(element<Seed>(["roots", "a fixed document"])),
	step: s.draw(element(steps)),
	law: s.draw(element<Law>(["contained", "parent contained", "check", "key"])),
	mutability: s.draw(
		element<Mutability>([
			"immutable",
			"sealed in its document",
			"Node mutable in its document",
			"Node mutable in its place"
		])
	)
})

/**
 * The rule (analysis/theory/unit.ts unitLocalRecursion, wholeRule, analysis/derived/storage.ts): a rule over a recursion
 * compiles exactly when every relation it reads sits in one sealed declared unit no wider than the walk's, the
 * document, the base delivers its unit from a stored relation's leading key field, and every step carries it from self
 * through every match into its head, a derived relation a step reads read through its definition: the walk is then
 * stored, founded with its document, and the rule reads its rows; it is refused otherwise, since no probe reads a
 * recursion and a whole read of a unit that grows across transactions is no rule's strategy.
 */
export const localWalk = (c: WalkCase): boolean =>
	c.mutability === "sealed in its document" &&
	c.seed === "roots" &&
	(c.step === "child" || c.step === "derived child")

const Base = (mutability: Mutability) => {
	switch (mutability) {
		case "immutable":
			return schema("UnitWalk", [Node, Link, Claim], [])
		case "sealed in its document":
			return schema(
				"UnitWalk",
				[Node, Link, Claim],
				[unit.sealed("Document", { doc: int4 }, "keyed")]
			)
		case "Node mutable in its document":
			return schema(
				"UnitWalk",
				[Node, Link, Claim],
				[unit("Document", { doc: int4 }, "keyed"), mutable(Node)]
			)
		case "Node mutable in its place":
			return schema(
				"UnitWalk",
				[Node, Link, Claim],
				[unit("Place", { doc: int4, start: int4 }, "keyed"), mutable(Node)]
			)
	}
}

/** The case's schema: the derived relations its step reads, the walk, and the rule over it. */
export const walkSchemaOf = (c: WalkCase) => {
	const B = Base(c.mutability)
	const parentLinks = query(B).rule((r) => {
		const n = v(Node, "n")
		return r
			.match(Node, { doc: n.doc, start: n.start, parent: n.parent })
			.find({ doc: n.doc, from: n.parent, to: n.start })
	})
	const Within =
		c.mutability === "Node mutable in its document"
			? derived("Within", parentLinks)
			: derived("Within", parentLinks)
	const Across = derived(
		"Across",
		query(B).rule((r) => {
			const l = v(Link, "l")
			return r
				.match(Link, { doc: l.doc, start: l.start, toDoc: l.toDoc, toStart: l.toStart })
				.find({ doc: l.doc, from: l.start, toDoc: l.toDoc, to: l.toStart })
		})
	)
	const Edges = schema.extend([B], "UnitWalkEdges", [Within, Across], [])
	const row = { doc: int4, node: int4 }
	type Walk = SelfSource<typeof row>
	const stepOf = (r: Rule<typeof Edges>, self: Walk) => {
		const s = v(self, "s")
		const n = v(Node, "n")
		const l = v(Link, "l")
		const w = v(Within, "w")
		const a = v(Across, "a")
		const fed = r.match(self, { doc: s.doc, node: s.node })
		switch (c.step) {
			case "child":
				return fed
					.match(Node, { doc: s.doc, parent: s.node, start: n.start })
					.find({ doc: s.doc, node: n.start })
			case "link":
				return fed
					.match(Link, { doc: s.doc, start: s.node, toDoc: l.toDoc, toStart: l.toStart })
					.find({ doc: l.toDoc, node: l.toStart })
			case "other document":
				return fed
					.match(Node, { doc: n.doc, start: s.node, parent: n.parent })
					.where(Logic.ne(n.doc, s.doc))
					.find({ doc: n.doc, node: s.node })
			case "a fixed document":
				return fed
					.match(Node, { doc: s.doc, parent: s.node, start: n.start })
					.find({ doc: 1, node: n.start })
			case "swapped":
				return fed
					.match(Node, { doc: s.doc, parent: s.node, start: n.start })
					.find({ doc: n.start, node: s.doc })
			case "derived child":
				return fed
					.match(Within, { doc: s.doc, from: s.node, to: w.to })
					.find({ doc: s.doc, node: w.to })
			case "derived link":
				return fed
					.match(Across, { doc: s.doc, from: s.node, toDoc: a.toDoc, to: a.to })
					.find({ doc: a.toDoc, node: a.to })
		}
	}
	const walk = query(Edges).recursive("Walk", {
		row,
		base: [
			(r) => {
				const n = v(Node, "n")
				return r
					.match(Node, { doc: n.doc, start: n.start, parent: n.start })
					.find({ doc: c.seed === "roots" ? n.doc : 1, node: n.start })
			}
		],
		rec: [stepOf]
	})
	const Reached = derived("Reached", walk)
	const ClaimedParent = derived(
		"ClaimedParent",
		query(Edges).rule((r) => {
			const cl = v(Claim, "claim")
			const n = v(Node, "n")
			return r
				.match(Claim, { doc: cl.doc, start: cl.start })
				.match(Node, { doc: cl.doc, start: cl.start, parent: n.parent })
				.find({ doc: cl.doc, node: n.parent })
		})
	)
	const law =
		c.law === "contained"
			? contained(on(Claim, "doc", "start"), on(Reached, "doc", "node"))
			: c.law === "parent contained"
				? contained(on(ClaimedParent, "doc", "node"), on(Reached, "doc", "node"))
				: c.law === "check"
					? check("Positive", Reached, (x) => Logic.ge(x.node, 0))
					: key(on(Reached, "doc"))
	return schema.extend([Edges], "UnitWalkTop", [Reached, ClaimedParent], [law])
}

/** How a case's compile ended: compiled, or refused for a reason named by its tag (and refusal). */
type Ended = "compiled" | `refused ${string}`

export const endedOf = (
	r: { readonly ok: true } | { readonly ok: false; readonly error: CompileError }
): Ended =>
	r.ok
		? "compiled"
		: `refused ${r.error.reason._tag === "Refused" ? `Refused: ${r.error.reason.refusal}` : r.error.reason._tag}`

/** The refusal a rule over a recursion that is not unit-local meets: no probe reads a recursion. */
export const notLocalRefusal: Ended =
	"refused Refused: a rule reads a recursion only where every relation it reads sits in one sealed declared unit, every match of it within one unit and every step carrying the unit from self into its head, so the founding write that writes the unit reads it whole: declare the unit sealed (unit.sealed) where one transaction founds its rows"
