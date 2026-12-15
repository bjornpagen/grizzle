/**
 * qti-pie's document history at grizzle C4 (644629db, qti_history.document_change) as Next holds it: every column v1
 * declares, so the crossing carries v1's rows as they are, and `at` a clock stamp: it stands in the key after the
 * document (identifier, kind), so it is stamped on DocumentChange's own clock at that key, each write's stamp past every
 * stamp the key holds (Check.Schema.Stamp). `prior` is v1's generated column, recomputed by Next and held equal.
 */

import * as g from "@bjornpagen/grizzle/schema"

const DocumentRoot = g.unorderedEnumeration("DocumentRoot", ["item", "stimulus", "test"])
const ChangeSource = g.unorderedEnumeration("ChangeSource", ["store", "timeback"])
const Standing = g.unorderedEnumeration("Standing", ["live", "withdrawn"])

/** A document identifier: v1's text of at most 512 bytes. */
const identifierText = g.str.matchingWithin(g.regexDotAll("^.*$"), 512)

/** A change of a document: its stamp, its sequence number, and the state the change left. */
export const DocumentChange = g.relation(
	"DocumentChange",
	g.withComputed(
		{
			identifier: identifierText,
			kind: DocumentRoot.one,
			at: g.stamp(g.int8),
			createdAt: g.natural,
			floor: g.natural,
			hasMetadata: g.bool,
			hasOwner: g.bool,
			hasTools: g.bool,
			metadataSeq: g.natural,
			ownerSeq: g.natural,
			seq: g.natural,
			source: ChangeSource.one,
			standing: Standing.one,
			toolsSeq: g.natural,
			updatedAt: g.natural,
			version: g.natural
		},
		(r) => ({ prior: g.computed(g.int8, g.sub(r.seq, 1n)) })
	),
	(c) => [c.identifier, c.kind, c.at]
)

export const History = g.schema("History", [DocumentChange], [])
