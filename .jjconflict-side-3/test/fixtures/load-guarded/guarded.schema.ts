/**
 * A load guarded by a claim, as den commits a kind's attempt through the app's load (lane LOAD-GUARDED): `commit` takes
 * a task and its holder as scalar parameters beside its relation input `rows`, and writes the task's End and the rows
 * only while the holder's Claim on the task lasts (its `until` not passed) and the task has no End. Its End reads no
 * relation input, so the load writes it once (its write function's own change); each row is staged, and the guards
 * (the Claim by its key, Ended's absence by its key) are read in the state before the load, one seek each. A stale
 * holder's commit writes nothing and answers every document applied.
 */
import * as g from "@bjornpagen/grizzle/schema"

const Name = g.str.bytes(64)

/** A holder's claim on a task, live until `until`. */
const Claim = g.relation("Claim", { task: Name, holder: Name, until: g.timestamp }, (c) => [c.task])
/** A task's end, written once by its committing holder. */
const Ended = g.relation("Ended", { task: Name, holder: Name }, (e) => [e.task])
/** The rows a task's commit loads. */
const Rows = g.relation("Rows", { release: Name, standard: Name }, (r) => [r.release, r.standard])

export const Guarded = g.schema("Guarded", [Claim, Ended, Rows], [])

/** Claims written as given. */
export const claim = g.updateProgram(
	"claim",
	Guarded,
	g.call,
	g
		.transition(Guarded)
		.params({ claims: g.tuplesOf(Claim) })
		.changes((u, p) => [u.insert(Claim, p.claims)]),
	[],
	[],
	() => []
)

/** The task's End and its rows, written only under the holder's live claim on an unended task. */
export const commit = g.updateProgram(
	"commit",
	Guarded,
	g.load,
	g
		.transition(Guarded)
		.params({ task: Name, holder: Name, rows: g.tuplesOf(Rows) })
		.changes((u, p) => [
			u.insert(Ended, (r) => {
				const { c } = r.vars({ c: Claim })
				return r
					.atom(Claim, { task: p.task, holder: p.holder, until: c.until })
					.select(g.and(g.ge(c.until, g.transactionTimestamp), r.antijoin(Ended, { task: p.task })))
					.project({ task: p.task, holder: p.holder })
			}),
			u.insert(Rows, (r) => {
				const { q, c } = r.vars({ q: p.rows, c: Claim })
				return r
					.atom(p.rows, { release: q.release, standard: q.standard })
					.atom(Claim, { task: p.task, holder: p.holder, until: c.until })
					.select(g.and(g.ge(c.until, g.transactionTimestamp), r.antijoin(Ended, { task: p.task })))
					.project({ release: q.release, standard: q.standard })
			})
		]),
	[],
	[],
	() => []
)

export const Committer = g.principal(
	"committer",
	Guarded,
	[],
	[],
	[claim, commit],
	[],
	[],
	[g.policy(Claim, g.allTuples), g.policy(Ended, g.allTuples), g.policy(Rows, g.allTuples)],
	[],
	[]
)

export const committers = g.loginRole("committers", Guarded, [Committer], 8, 10_000)
