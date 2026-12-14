import { Distance } from "#compiler/public/compute.ts"
import { int8, vector } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import {
	contained,
	login,
	on,
	relation,
	role,
	type Schema,
	schema,
	type StatementsByName,
	wholeEntriesOf,
	wholeWritesOf
} from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { Id } from "#test/support/ids.ts"

/** The dimension count of the Search schema's vectors. */
export const documentDimensions = 4
export const DocumentVector = vector(documentDimensions)
const Title = str.regex("^.+$", "su")
export const Document = relation("Document", { id: Id, account: Id, title: Title }, ["id"])
export const DocumentCurrent = relation("DocumentCurrent", { document: Id, revision: int8 }, [
	"document"
])

export const DocumentEmbedding = relation(
	"DocumentEmbedding",
	{ document: Id, revision: int8, value: DocumentVector },
	["document", "revision"]
)

/**
 * Vector search in public-API form: the Search schema over a vector field, the exact cosine-distance scoring query and
 * its ordered form, and the explicit approximate retrieval over it. The dimension is 4 rather than a production
 * embedding's 1536, so facts stay small; nothing here depends on it.
 */
export const Search = schema(
	"Search",
	[Document, DocumentCurrent, DocumentEmbedding],
	[
		contained(on(DocumentCurrent, "document"), on(Document, "id")),
		contained(on(DocumentEmbedding, "document"), on(Document, "id"))
	]
)

/** Search under another name, as an installation under a unique schema name opens it. */
export type SearchNamed<N extends string> = Schema<
	N,
	(typeof Search)["relations"],
	StatementsByName<(typeof Search)["statements"], (typeof Search)["relations"]>
>

/**
 * Search's worlds over the schema they are given: a searcher, a writer of every relation, and the login holding both.
 */
export const searchWorlds = (installed: SearchNamed<string>) => {
	const searcher = role(installed, "searcher", wholeEntriesOf(installed), {
		writes: {},
		contexts: [],
		scope: {}
	})
	const writer = role(installed, "writer", wholeEntriesOf(installed), {
		writes: wholeWritesOf(installed),
		contexts: [],
		scope: {}
	})
	return {
		searcher,
		writer,
		server: login(installed, "server", [searcher, writer], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: []
		})
	}
}

/** Exact scoring of the current revisions of an account's documents, and its ordered form. */
export const scoredDocuments = query(Search).rule((r) => {
	const { document, revision, value } = v(DocumentEmbedding, "documentEmbedding")
	return r
		.match(DocumentEmbedding, { document, revision, value })
		.match(DocumentCurrent, { document, revision })
		.match(Document, { id: document, account: param("account", Document.fields.account) })
		.find({
			document,
			revision,
			distance: Distance.cosine(value, param("vector", DocumentEmbedding.fields.value))
		})
})

export const byDistance = scoredDocuments.orderBy(["distance", "asc"])

/** Approximate retrieval is explicit, and its candidates are matched like any relation. */
export const candidates = scoredDocuments.approximateNearest({ by: "distance", take: 20 })

export const titles = query(Search).rule((r) => {
	const source = candidates.bind({
		account: param("account", Document.fields.account),
		vector: param("vector", DocumentEmbedding.fields.value)
	})
	const { document, distance } = v(source, "source")
	const { title } = v(Document, "document")
	return r
		.match(source, { document, distance })
		.match(Document, { id: document, title })
		.find({ document, title, distance })
})
