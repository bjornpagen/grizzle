/**
 * metis's own Qti and Rubrics levels as GRADE's synthetic metis installation states them: the two relations metis
 * shares by table name with QTI/Timeback (parity/inventory/adoption.md: Document keyed by package and path,
 * RubricVersion by family and version), restated from metis 3e6661a83d's shapes, with metis's own write and read.
 * Their rows collide by natural key with qti's on purpose: GRADE holds them distinct by owner.
 */

import * as g from "@bjornpagen/grizzle-schema"

export const Qti = g.schema("Qti")

export const DocumentPath = Qti.refinement("DocumentPath", g.str.bytes(790))
export const Identifier = Qti.refinement("Identifier", g.str.bytes(503))

/** A document of a package, by the package's digest and the document's path (Timeback's schema.ts:2529 shape). */
export const Document = Qti.relation(
	"Document",
	{ package: g.sha256, path: DocumentPath, identifier: Identifier, digest: g.sha256 },
	["package", "path"]
)

/** A rubric's versions, by family and version (the rubric_version(family, version) pair adoption.md names). */
export const RubricVersion = Qti.relation(
	"RubricVersion",
	{ family: Identifier, version: g.int8, body: g.str.bytes(4000) },
	["family", "version"]
)

/** Every document of one package. */
export const documentsOf = Qti.query("documentsOf", (q) => {
	const d = q.atom(Document)
	q.select(g.eq(d.package, q.param("package", g.sha256)))
	return { path: d.path, identifier: d.identifier, digest: d.digest }
})

/** Every version of one rubric family. */
export const versionsOf = Qti.query("versionsOf", (q) => {
	const r = q.atom(RubricVersion)
	q.select(g.eq(r.family, q.param("family", Identifier)))
	return { version: r.version, body: r.body }
})

/** metis publishes documents and rubric versions; a key taken is refused by the relation's key. */
export const publish = Qti.updateProgram(
	"publish",
	"call",
	(u) => [u.insert(Document).fromInput("documents"), u.insert(RubricVersion).fromInput("rubrics")],
	[]
)

export const Publisher = Qti.principal(
	"publisher",
	[],
	[documentsOf, versionsOf],
	[publish],
	[],
	[]
)
export const publisherReadsDocument = Qti.readPolicy(
	Publisher,
	Document,
	["package", "path", "identifier", "digest"],
	g.allTuples
)
export const publisherAddsDocument = Qti.insertPolicy(Publisher, Document, g.allTuples)
export const publisherReadsRubric = Qti.readPolicy(
	Publisher,
	RubricVersion,
	["family", "version", "body"],
	g.allTuples
)
export const publisherAddsRubric = Qti.insertPolicy(Publisher, RubricVersion, g.allTuples)
export const MetisApp = Qti.loginRole("metis_app", [Publisher], 8, 1_000)
