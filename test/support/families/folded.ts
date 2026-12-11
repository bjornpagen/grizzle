/**
 * What test/unit/write/folded-owners.test.ts and test/pg/write/folded-owners read: a counted family's members inserted
 * by a query beside an owner its stratum writes some other way than a top-level insert, each owner written by the
 * family statement that appends its members (write/frontend/compile.ts strataScanned `folded`):
 * - `put`: a mutable tag set put from an array beside its tags, its facts at no stored key inserted by the family
 *   statement (write/frontend/schedule.ts PutInsert), a stored one's by its own UPDATE;
 * - `nesting`: a tag set inserted from an array nesting its notes, an ordered family of it, beside its tags, its row
 *   the family statement's insert;
 * - `nested`: a document nesting its nodes, each node the owner of a counted family of attributes the query inserts,
 *   each node drawn from its nested rows by the family statement that appends its attributes.
 * The tags and the attributes are each a query over a relation parameter of the call, so no host holds them.
 */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { drawn, int8, natural } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	counted,
	fin,
	mutable,
	on,
	ordered,
	relation,
	schema,
	unit
} from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import type { AnySchema } from "#compiler/types/schema/schema.ts"

const Key = str.and(str.bytes(64), str.regex("^[a-z0-9]+$", "u"))

/** A tag set, keyed by its key and number: its count of tags and its count of notes, each drawn from its members. */
export const TagSet = relation(
	"TagSet",
	{ k: Key, seq: natural, tags: drawn(natural), notes: drawn(natural) },
	["k", "seq"]
)

/** A tag of a set, counted by TagSet.tags. */
const Tag = relation("Tag", { k: Key, seq: natural, tag: Key }, ["k", "seq", "tag"])

/** A note of a set, the ordered family TagSet.notes. */
const Note = relation("Note", { k: Key, seq: natural, at: drawn(natural), text: Key }, [
	"k",
	"seq",
	"at"
])

/** A document, nesting its nodes, Doc.nodes. */
export const Doc = relation("Doc", { id: Key, nodes: drawn(natural) }, ["id"])

/** A node of a document, the owner of its attributes, counted by Node.attrs. */
export const Node = relation("Node", { doc: Key, at: drawn(natural), attrs: drawn(natural) }, [
	"doc",
	"at"
])

/** An attribute of a node. */
const Attr = relation("Attr", { doc: Key, at: natural, name: int8 }, ["doc", "at", "name"])

/** How a case writes the owner beside the members its query inserts (see the header). */
export type FoldedShape = "put" | "nesting" | "nested"

const foldedShapes = ["put", "nesting", "nested"] as const

export const foldedShapeGen: Gen<FoldedShape> = element(foldedShapes)

/** The schema, named `name`: the tag sets, mutable in their key's unit, with their tags and notes, and the documents
 * with their nodes and their attributes. */
const schemaOf = (name: string) =>
	schema(
		name,
		[TagSet, Tag, Note, Doc, Node, Attr],
		[
			counted(on(Tag, "k", "seq"), fin(TagSet, "tags")),
			ordered(on(Note, "k", "seq", "at"), fin(TagSet, "notes")),
			ordered(on(Node, "doc", "at"), fin(Doc, "nodes")),
			counted(on(Attr, "doc", "at"), fin(Node, "attrs")),
			unit("Key", { k: Key }, "keyed"),
			mutable(TagSet),
			unit("Docs", { id: Key }, "keyed")
		]
	)

/** A case's schema, named `name`, and the write of its shape: the tags of the call's relation parameter `tags` (k, seq,
 * tag) or the attributes of `attrs` (doc, at, name), each inserted by a query over it, beside the owner its shape
 * writes from the call's facts. */
export const foldedOf = (
	shape: FoldedShape,
	name: string
): { readonly schema: AnySchema; readonly changeSet: () => unknown } => {
	const s = schemaOf(name)
	const tags = query(s).rule((r) => {
		const given = r.relation("tags", { k: Tag.fields.k, seq: Tag.fields.seq, tag: Tag.fields.tag })
		const { k, seq, tag } = v(given, "t")
		return r.match(given, { k, seq, tag }).find({ k, seq, tag })
	})
	const attrs = query(s).rule((r) => {
		const given = r.relation("attrs", {
			doc: Attr.fields.doc,
			at: Attr.fields.at,
			name: Attr.fields.name
		})
		const { doc, at, name: attr } = v(given, "a")
		return r.match(given, { doc, at, name: attr }).find({ doc, at, name: attr })
	})
	return {
		schema: s,
		changeSet: () => {
			switch (shape) {
				case "put":
					return ChangeSet.empty(s).put(TagSet, []).insert(Tag, tags)
				case "nesting":
					return ChangeSet.empty(s).insert(TagSet, []).insert(Tag, tags)
				case "nested":
					return ChangeSet.empty(s).insert(Doc, []).insert(Attr, attrs)
			}
		}
	}
}
