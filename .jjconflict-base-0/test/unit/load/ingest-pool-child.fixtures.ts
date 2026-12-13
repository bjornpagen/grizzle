/**
 * What ingest-pool.test.ts and its stand-in child (ingest-pool-child.ts) share. The child stands in for
 * adapter/load/ingest-worker.ts: it answers the pool's protocol
 * (adapter/load/ingest-pool.ts IngestRequest, IngestMessage) without binding anything. Its start (`ChildStart`) says how
 * much heap each document of a run reports beyond its heap once loaded (`perDocument`), and the text of a document that
 * ends it with exit code 7 (`dies`); each document's answer is a refusal naming the child (`pid`) and the heap limit it
 * runs under (`limit`, its --max-old-space-size), which the test reads the pool's children by.
 *
 * @module
 */
/** What the stand-in child starts with: each document's reported heap, and the text that ends it. */
export interface ChildStart {
	readonly perDocument: number
	readonly dies: string
}

/** What the stand-in child refuses each document by: itself and its heap limit. */
export interface ChildRefusal {
	readonly pid: number
	readonly limit: string
}

/** The exit code a dying stand-in child exits with. */
export const diedCode = 7
