/** analytics's Snapshot level, which version B adds: a published generation of the warehouse, by its number. */

import * as g from "@bjornpagen/grizzle-schema"

export const Snapshot = g.schema("Snapshot")

export const Generation = Snapshot.relation(
	"Generation",
	{ generation: g.int8, publishedAt: g.transactionTime },
	["generation"]
)

export const generations = Snapshot.query("generations", (q) => {
	const s = q.atom(Generation)
	return { generation: s.generation, publishedAt: s.publishedAt }
})

export const publishGeneration = Snapshot.updateProgram(
	"publishGeneration",
	"call",
	(u) => [u.insert(Generation).fromInput("generations")],
	[]
)

export const Publisher = Snapshot.principal(
	"publisher",
	[],
	[generations],
	[publishGeneration],
	[],
	[]
)
export const publisherReadsGeneration = Snapshot.readPolicy(
	Publisher,
	Generation,
	["generation", "publishedAt"],
	g.allTuples
)
export const publisherAddsGeneration = Snapshot.insertPolicy(Publisher, Generation, g.allTuples)
export const SnapshotApp = Snapshot.loginRole("snapshot_app", [Publisher], 8, 1_000)
