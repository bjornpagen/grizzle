/** What the properties of filter-write.test.ts read: its spaces, models and helpers. */

import { constant, element, type Gen, int, weighted } from "@bjornpagen/testing/gen"
import {
	act,
	claimsOf,
	doc1,
	doc7,
	docOf,
	type DrawnRace,
	endGen,
	exhaustive,
	memberClaims,
	memberToken,
	openDb,
	orgA,
	poolSizeGen,
	setRole,
	tenantOf
} from "#test/schedules/worlds/support.ts"
import type { RaceSession } from "#test/support/schedules/worlds.ts"

/** A case: the environment's pool size and the rival's ending and kind, and the values the race writes. */
interface Case {
	readonly pool: 1 | 2
	readonly rival: "db" | "direct"
	readonly end: "commit" | "rollback"
	readonly words: number
	readonly no: number
	readonly reader: "none" | "cat reads MyNote"
}

export const caseGen: Gen<Case> = (source) => ({
	pool: source.draw(poolSizeGen),
	rival: source.draw(
		weighted<Case["rival"]>([
			[1, constant("db")],
			[2, constant("direct")]
		])
	),
	end: source.draw(endGen),
	words: source.draw(int(0, 9)),
	no: source.draw(int(1, 9)),
	reader: source.draw(element<Case["reader"]>(["none", "cat reads MyNote"]))
})

/** The third member's read of MyNote, when the case draws one. */
const reader = (c: Case): ReadonlyArray<RaceSession> =>
	c.reader === "cat reads MyNote"
		? [
				{
					kind: "db",
					name: "cat",
					session: 2,
					ops: [act({ kind: "read", session: 2, relation: "MyNote", via: { kind: "execute" } })]
				}
			]
		: []

/**
 * An insert through a writable entry races a write to the relation its filter reads: ann's note on a document of her
 * tenant goes through MyNote, whose filter reads Doc (the document's organization is the claimed tenant), while bob,
 * a member of the same tenant, writes that document. Through his Doc entry he deletes it: notes need their document
 * (a containment), so serially either the note lands and the deletion is refused by that law, or the deletion lands
 * and the note is outside ann's world. As a direct writer who sets his role and claims by hand he inserts it, a fresh
 * document doc7, which the note names: a direct writer takes no borrow, so nothing orders it against ann's call, and a
 * deletion beside her note could break the containment with both committing, as docs/errors-and-concurrency.md
 * "READ COMMITTED writes" says. A target's new row breaks no containment, so no interleaving of his insertion and
 * ann's note breaks a law, and serially either the document lands and the note with it, or the note is outside ann's
 * world. A third member may read MyNote meanwhile. ann's write reads nothing back: Note's `no` is serial, so an array
 * of MyNote is two insertions, of the notes that state it and of those that leave it out, whose delta no one statement
 * makes, and a read-back of it is refused when the ChangeSet compiles (docs/reads-and-writes.md "Where a read-back
 * runs"; model/session/apply.ts sideCrosses), which would leave ann's note out of the race. Every order of the moves is
 * explored, with reduction.
 */
export const race = (c: Case): DrawnRace => {
	const noted = c.rival === "db" ? doc1 : doc7
	const rival: RaceSession =
		c.rival === "db"
			? {
					kind: "db",
					name: "bob",
					session: 1,
					ops: [
						act({
							kind: "apply",
							session: 1,
							strata: [
								[
									{
										relation: "Doc",
										kind: "delete",
										facts: [{ doc: doc1, owner: "u_ann", words: c.words }]
									}
								]
							],
							reads: []
						})
					]
				}
			: {
					kind: "direct",
					name: "bob",
					login: "web",
					isolation: "serializable",
					statements: [
						setRole("member"),
						claimsOf(memberClaims("u_bob", tenantOf(orgA))),
						{
							kind: "insert",
							relation: "Doc",
							fact: docOf(doc7, orgA, "u_bob", (c.words + 1) % 10)
						}
					],
					end: c.end
				}
	return {
		name: "a note through MyNote races a write of its document",
		reality: new Map([
			["Org", [{ id: orgA, plan: 1 }]],
			["Doc", [docOf(doc1, orgA, "u_ann", c.words)]],
			["Share", []],
			["Note", []]
		]),
		setup: [
			openDb("member", memberToken("u_ann", tenantOf(orgA))),
			openDb("member", memberToken("u_bob", tenantOf(orgA))),
			openDb("member", memberToken("u_cat", tenantOf(orgA)))
		],
		sessions: [
			{
				kind: "db",
				name: "ann",
				session: 0,
				ops: [
					act({
						kind: "apply",
						session: 0,
						strata: [
							[
								{
									relation: "MyNote",
									kind: "insert",
									facts: [{ no: c.no, doc: noted, author: "u_ann" }]
								}
							]
						],
						reads: []
					})
				]
			},
			rival,
			...reader(c)
		],
		poolSize: c.pool,
		strategy: exhaustive
	}
}
