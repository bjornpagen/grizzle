/**
 * QTI's filter-driver shapes (qti-pie qti-history/src/filters.ts:701 ownerMeets, 1178 its reader): a query of a text
 * clause relation parameter, bound to its reader's own clauses (`ownerMeets.bind({ clauses })`) and read as an atom;
 * and a writer storing the rows they read. Its readers under an antijoin (r.not) and a semijoin (r.exists) join when
 * the planner plans an existence test over a region of several atoms (N-PLANAUTH).
 */

import * as g from "@bjornpagen/grizzle/schema"
import { DocumentOwner, FilterStored, LiveEntry } from "./FilterStored.schema.ts"

export const FilterReads = g.layer("FilterReads", [FilterStored], [], [])

const within = (bytes: number) => g.str.matchingWithin(g.regexDotAll("^.*$"), bytes)

/** A text clause: its field, its operator and its value (filters.ts textClause). */
const textClause = { field: within(16), op: within(4), value: within(64) } as const

/**
 * filters.ts:701 each owner value of a key's change and each `owner` clause it meets. It reads DocumentOwner whole, as
 * QTI's filter does: a clause's operator chooses between equality and a lower bound on `owner`, which no key orders.
 */
export const ownerMeets = g
	.query("ownerMeets", FilterReads)
	.scans(DocumentOwner)
	.params({ clauses: g.relationParam(textClause) })
	.rule((r, p) => {
		const { c, d } = r.vars({ c: p.clauses, d: DocumentOwner })
		return r
			.atom(p.clauses, { field: "owner", op: c.op, value: c.value })
			.select(r.semijoin(p.clauses, { field: "owner" }))
			.atom(DocumentOwner, { identifier: d.identifier, owner: d.owner, seq: d.seq })
			.select(
				g.or(
					g.and(g.eq(c.op, "eq"), g.eq(d.owner, c.value)),
					g.and(g.eq(c.op, "ge"), g.ge(d.owner, c.value))
				)
			)
			.project({ identifier: d.identifier, op: c.op, seq: d.seq, value: c.value })
	})

/**
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
 * Each live key whose owner at its owner change meets an `owner` clause: ownerMeets read as an atom. Its matches are
=======
 * Each live key whose owner at its owner change meets an `owner` clause: ownerMeets read as an atom, over its reader's
 * own clauses (`.over`, the one way to read a served query at the reader's parameters of its names). Its matches are
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
 * Each live key whose owner at its owner change meets an `owner` clause: ownerMeets read as an atom, over its reader's
 * own clauses (`.over`, the one way to read a served query at the reader's parameters of its names). Its matches are
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
 * Each live key whose owner at its owner change meets an `owner` clause: ownerMeets read as an atom, over its reader's
 * own clauses (`.over`, the one way to read a served query at the reader's parameters of its names). Its matches are
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * any number of keys, so it reads LiveEntry whole beside ownerMeets' whole read of DocumentOwner.
 */
export const ownedMeeting = g
	.query("ownedMeeting", FilterReads)
	.scans(DocumentOwner, LiveEntry)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	.params({ clauses: g.relationParam(textClause) })
	.rule((r, p) => {
		const met = ownerMeets.bind({ clauses: p.clauses })
=======
	.over([ownerMeets], {})
	.rule((r, _p, [met]) => {
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	.over([ownerMeets], {})
	.rule((r, _p, [met]) => {
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	.over([ownerMeets], {})
	.rule((r, _p, [met]) => {
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		const { e, m } = r.vars({ e: LiveEntry, m: met })
		return r
			.atom(LiveEntry, { identifier: e.identifier, ownerSeq: e.ownerSeq })
			.atom(met, { identifier: e.identifier, seq: e.ownerSeq, op: m.op, value: m.value })
			.project({ identifier: e.identifier })
	})

/**
 * Each key's change whose owner is the given one, its parameter named as a binding row names an atom's attribute
 * (`a0_1`): a bound query's argument is substituted, never a column of a synthesized row, so no author name meets a
 * name the engine makes (B23).
 */
export const ownerIs = g
	.query("ownerIs", FilterReads)
	.params({ a0_1: within(64) })
	.rule((r, p) => {
		const { d } = r.vars({ d: DocumentOwner })
		return r
			.atom(DocumentOwner, { identifier: d.identifier, owner: p.a0_1, seq: d.seq })
			.project({ identifier: d.identifier, seq: d.seq })
	})

/** Each live key whose owner at its owner change is the given one: ownerIs read as an atom, its `a0_1` the caller's. */
export const ownedBy = g
	.query("ownedBy", FilterReads)
	.params({ who: within(64) })
	.rule((r, p) => {
		const owned = ownerIs.bind({ a0_1: p.who })
		const { e } = r.vars({ e: LiveEntry })
		return r
			.atom(LiveEntry, { identifier: e.identifier, ownerSeq: e.ownerSeq })
			.atom(owned, { identifier: e.identifier, seq: e.ownerSeq })
			.project({ identifier: e.identifier })
	})

/** The loader's write of the rows the reads read, every row the caller's. */
export const filterRowsWrite = g.updateProgram(
	"filterRowsWrite",
	FilterReads,
	g.call,
	g
		.transition(FilterReads)
		.params({ DocumentOwner: g.tuplesOf(DocumentOwner), LiveEntry: g.tuplesOf(LiveEntry) })
		.changes((u, p) => [
			u.insert(DocumentOwner, p.DocumentOwner),
			u.insert(LiveEntry, p.LiveEntry)
		]),
	[],
	[],
	() => []
)

const reads = [DocumentOwner, LiveEntry, ownerMeets, ownedMeeting, ownerIs, ownedBy] as const

export const filters_app_reader = g.principal(
	"filters_app_reader",
	FilterReads,
	[],
	[...reads],
	[filterRowsWrite],
	[],
	[],
	[g.policy(DocumentOwner, g.allTuples), g.policy(LiveEntry, g.allTuples)],
	[],
	[]
)
export const filters_app = g.loginRole("filters_app", FilterReads, [filters_app_reader], 8, 10_000)
