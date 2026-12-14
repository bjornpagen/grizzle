/**
 * What variant-heads.test.ts reads: qti-pie's states as variants that no stored field holds, each made in a query's head
 * by the rules of a union, one rule per arm: an attempt is pending or processed with its completion status; an item's
 * save is submitted with its instant and its count of values, left at its default, or posted; and a document's XML
 * declaration is none, declared of no encoding, or declared of a named one, an arm of a refined text no stored field
 * holds.
 */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { closedId, instant, int4, variant } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { closed, relation, schema } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { fixtureTemplate } from "#test/support/pg/reads/support.ts"

/** An attempt's completion status, QTI's. */
const Completion = closed.unordered("Completion", [
	"completed",
	"incomplete",
	"notAttempted",
	"unknown"
])

/** An attempt's processing: its roster, then its state, pending or processed with its completion status. */
const ProcessingKind = closed.unordered("ProcessingKind", ["pending", "processed"])
const Processing = variant("Processing", ProcessingKind, {
	pending: {},
	processed: { completionStatus: closedId(Completion) }
})

/** A save's state: submitted at an instant with its count of values, left at its default, or posted. */
const SaveKind = closed.unordered("SaveKind", ["submitted", "default", "posted"])
const Save = variant("Save", SaveKind, {
	submitted: { at: instant.stored, values: int4 },
	default: {},
	posted: {}
})

/**
 * An encoding's name, a refined text no stored field holds, so the installation holds its text domain for the arm alone,
 * which its domain's CHECK casts the arm's field to.
 */
const EncodingName = str.regex("^[A-Za-z][A-Za-z0-9._-]{0,39}$")

/** A document's XML declaration, pantry's: none, declared of no encoding, or declared of a named one. */
const DeclarationKind = closed.unordered("DeclarationKind", ["none", "undeclared", "named"])
const Declaration = variant("Declaration", DeclarationKind, {
	none: {},
	undeclared: {},
	named: { name: EncodingName }
})

/** A remark's text, a refined text nothing but Remark's arm holds. */
const RemarkText = str.regex("^[a-z ]{1,40}$")

/**
 * A remark, unwritten or written: a variant the level lists that no field holds and no query reads, installed all the
 * same, its domain's CHECK casting its written arm's text to a text domain the installation holds for it alone.
 */
const RemarkKind = closed.unordered("RemarkKind", ["unwritten", "written"])
const Remark = variant("Remark", RemarkKind, { unwritten: {}, written: { text: RemarkText } })

/** A document, by its number. */
const Document = relation("Document", { document: int4 }, ["document"])

/** A document's declaration that names no encoding. */
const Declared = relation("Declared", { document: int4 }, ["document"])

/** A document declared in UTF-8. */
const Encoded = relation("Encoded", { document: int4 }, ["document"])

/** An attempt, by its number. */
const Attempt = relation("Attempt", { attempt: int4 }, ["attempt"])

/** A processed attempt and its completion status. */
const Processed = relation("Processed", { attempt: int4, completionStatus: closedId(Completion) }, [
	"attempt"
])

/** An item whose save is read. */
const Item = relation("Item", { item: int4 }, ["item"])

/** An item's submission: its instant, stamped by the insert, and its count of values. */
const Submitted = relation("Submitted", { item: int4, at: instant, values: int4 }, ["item", "at"])

/** An item posted. */
const Posted = relation("Posted", { item: int4 }, ["item"])

/** No relation holds Processing, Save, Declaration or Remark: the level lists them, and the queries' heads alone name the
 * first three. */
export const Heads = schema(
	"Heads",
	[
		Completion,
		ProcessingKind,
		SaveKind,
		DeclarationKind,
		RemarkKind,
		Processing,
		Save,
		Declaration,
		Remark,
		Attempt,
		Processed,
		Item,
		Submitted,
		Posted,
		Document,
		Declared,
		Encoded
	],
	[]
)

const programs = Object.freeze({
	write: ChangeSet.empty(Heads)
		.insert(Attempt, [])
		.insert(Processed, [])
		.insert(Item, [])
		.insert(Submitted, [])
		.insert(Posted, [])
		.insert(Document, [])
		.insert(Declared, [])
		.insert(Encoded, []),
	/** Each document's declaration: none, declared of no encoding, or declared in UTF-8. */
	declarations: query(Heads)
		.rule((r) => {
			const { document } = v(Document, "d")
			return r
				.match(Document, { document })
				.where(r.not(Declared, { document }))
				.where(r.not(Encoded, { document }))
				.find({ document, declaration: Declaration.make("none", {}) })
		})
		.rule((r) => {
			const { document } = v(Declared, "d")
			return r
				.match(Document, { document })
				.match(Declared, { document })
				.find({ document, declaration: Declaration.make("undeclared", {}) })
		})
		.rule((r) => {
			const { document } = v(Encoded, "e")
			return r
				.match(Document, { document })
				.match(Encoded, { document })
				.where(r.not(Declared, { document }))
				.find({ document, declaration: Declaration.make("named", { name: "UTF-8" }) })
		}),
	/** Each attempt's processing: pending where no processed row holds it, else processed with its status. */
	processing: query(Heads)
		.rule((r) => {
			const { attempt } = v(Attempt, "a")
			return r
				.match(Attempt, { attempt })
				.where(r.not(Processed, { attempt }))
				.find({ attempt, state: Processing.make("pending", {}) })
		})
		.rule((r) => {
			const { attempt, completionStatus } = v(Processed, "p")
			return r
				.match(Attempt, { attempt })
				.match(Processed, { attempt, completionStatus })
				.find({ attempt, state: Processing.make("processed", { completionStatus }) })
		}),
	/** Each item's save: submitted where a submission holds it, posted where it is posted, else its default. */
	saves: query(Heads)
		.rule((r) => {
			const { item, at, values } = v(Submitted, "s")
			return r
				.match(Item, { item })
				.match(Submitted, { item, at, values })
				.find({ item, save: Save.make("submitted", { at, values }) })
		})
		.rule((r) => {
			const { item } = v(Posted, "p")
			return r
				.match(Item, { item })
				.match(Posted, { item })
				.where(r.not(Submitted, { item }))
				.find({ item, save: Save.make("posted", {}) })
		})
		.rule((r) => {
			const { item } = v(Item, "i")
			return r
				.match(Item, { item })
				.where(r.not(Submitted, { item }))
				.where(r.not(Posted, { item }))
				.find({ item, save: Save.make("default", {}) })
		})
})

/** How the module's fixture is installed: its label and the programs its login's workload holds. */
export const headsInstall = Object.freeze({ label: "variant_heads", programs })

/** Heads installed as `grizzle generate` drafts it, once per member: the template every case clones. */
export const headsTemplate = fixtureTemplate(import.meta, Heads, headsInstall)

/** An attempt's drawn state: none processed, or processed of a status. */
type AttemptDrawn =
	| { readonly tag: "pending" }
	| {
			readonly tag: "processed"
			readonly completionStatus: "completed" | "incomplete" | "notAttempted" | "unknown"
	  }

/** An item's drawn save, before its instant: submitted with a count, posted, or neither. */
type SaveDrawn =
	| { readonly tag: "submitted"; readonly values: number }
	| { readonly tag: "posted" }
	| { readonly tag: "default" }

const attemptGen: Gen<AttemptDrawn> = element<AttemptDrawn>([
	{ tag: "pending" },
	{ tag: "processed", completionStatus: "completed" },
	{ tag: "processed", completionStatus: "incomplete" }
])

const saveGen: Gen<SaveDrawn> = element<SaveDrawn>([
	{ tag: "submitted", values: 0 },
	{ tag: "submitted", values: 3 },
	{ tag: "posted" },
	{ tag: "default" }
])

/** A document's drawn declaration: none, declared of no encoding, or declared of a named one. */
type DeclarationDrawn =
	| { readonly tag: "none" }
	| { readonly tag: "undeclared" }
	| { readonly tag: "named"; readonly name: string }

const declarationGen: Gen<DeclarationDrawn> = element<DeclarationDrawn>([
	{ tag: "none" },
	{ tag: "undeclared" },
	{ tag: "named", name: "UTF-8" }
])

/** A case: the states of attempts 0, 1, 2, the saves of items 0, 1, 2 and the declarations of documents 0, 1, 2. */
export interface HeadsDrawn {
	readonly attempts: ReadonlyArray<AttemptDrawn>
	readonly saves: ReadonlyArray<SaveDrawn>
	readonly declarations: ReadonlyArray<DeclarationDrawn>
}

export const headsGen: Gen<HeadsDrawn> = (s) => ({
	attempts: [s.draw(attemptGen), s.draw(attemptGen), s.draw(attemptGen)],
	saves: [s.draw(saveGen), s.draw(saveGen), s.draw(saveGen)],
	declarations: [s.draw(declarationGen), s.draw(declarationGen), s.draw(declarationGen)]
})
