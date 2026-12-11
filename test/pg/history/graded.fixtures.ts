/**
 * The history invariant's world over qti-pie design T's graded history, in small (qti-pie packages/ledger/src
 * test-laws.ts ClosedSnapshot, part-ends.ts PartSnapshot): a package's members, each item in a part, in a unit sealed
 * at founding; a learner's response snapshots of an item, each a save or the attempt that closes it, at the item
 * session's instant; and the learner's end of a part. ClosedSnapshot is each snapshot of a member beside the member's
 * attempt, checked that no snapshot follows its attempt; PartSnapshot is each snapshot of a part's member beside the
 * part's end, checked that none follows the end. Each reads the package's members by reference, as qti-pie's read
 * SittingMember and TestMember, and only its law reads it, so the installation stores each as a relation read by
 * reference (analysis/derived/storage.ts), as qti-pie's does. Learner 1 is the unit history grows, by saves of item 1
 * (qti-pie's 300 prior saves of one response); learner 2 is the probe, and learner 3 the learner each call is made at
 * first.
 *
 * Its calls, each bounded at learner 1: a save of item 1, the attempt that closes it (qti-pie's answer), and the part's
 * end (submit). Stored, ClosedSnapshot gains a row at the attempt for every snapshot it closes, and PartSnapshot at the
 * end for every snapshot of the part, the item's whole history: the answer and submit cases are red while they are
 * stored so (docs/open-work.md HISTORY-CLOSED-SNAPSHOT and HISTORY-PART-SNAPSHOT, lane F-UPKEEP-2).
 */
import { Logic, Type } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { check, contained, derived, on, relation, schema, unit } from "#compiler/public/schema.ts"
import { changeSetOver as ChangeSet } from "#compiler/write/changeset/value.ts"
import type { HistoryCall, HistoryWorld } from "#test/support/history-invariant.ts"
import { fullWorld } from "#test/support/worlds.ts"

/** A snapshot's kind: the attempt that closes its item, or a save. */
const attempt = 0
const save = 1

/** The schema under `name`, its programs and its full world's login. */
const gradedAt = (name: string) => {
	const Member = relation("Member", { package: int4, item: int4, part: int4 }, ["package", "item"])
	const Snapshot = relation(
		"Snapshot",
		{ child: int4, package: int4, item: int4, at: int4, kind: int4 },
		["child", "package", "item", "at"]
	)
	const PartEnd = relation("PartEnd", { child: int4, package: int4, part: int4, at: int4 }, [
		"child",
		"package",
		"part"
	])
	const Base = schema(
		name,
		[Member, Snapshot, PartEnd],
		[
			unit("Learner", { child: int4 }, "keyed"),
			unit.sealed("Package", { package: int4 }, "keyed"),
			contained(on(Snapshot, "package", "item"), on(Member, "package", "item"))
		]
	)
	const ClosedSnapshot = derived(
		"ClosedSnapshot",
		query(Base).rule((r) => {
			const { child, package: p, item, at } = v(Snapshot, "closed")
			const { at: attempted } = v(Snapshot, "closing")
			const { part } = v(Member, "closedMember")
			return r
				.match(Snapshot, { child, package: p, item, at })
				.match(Snapshot, { child, package: p, item, at: attempted, kind: attempt })
				.match(Member, { package: p, item, part })
				.find({ child, package: p, item, saved: Type.base(at), attempted: Type.base(attempted) })
		})
	)
	const PartSnapshot = derived(
		"PartSnapshot",
		query(Base).rule((r) => {
			const { child, package: p, item, at } = v(Snapshot, "part")
			const { part } = v(Member, "partMember")
			const { at: ended } = v(PartEnd, "end")
			return r
				.match(Snapshot, { child, package: p, item, at })
				.match(Member, { package: p, item, part })
				.match(PartEnd, { child, package: p, part, at: ended })
				.find({ child, package: p, item, saved: Type.base(at), ended: Type.base(ended) })
		})
	)
	const Graded = schema.extend(
		[Base],
		`${name}_1`,
		[ClosedSnapshot, PartSnapshot],
		[
			check("ClosedAnswerNeverRewritten", ClosedSnapshot, (s) => Logic.le(s.saved, s.attempted)),
			check("NoSnapshotAfterTheEnd", PartSnapshot, (s) => Logic.le(s.saved, s.ended))
		]
	)
	const programs = {
		snapshots: query(Graded).rule((r) => {
			const { child, package: p, item, at, kind } = v(Snapshot, "s")
			return r.match(Snapshot, { child, package: p, item, at, kind }).find({ item, at, kind })
		}),
		found: ChangeSet.empty(Graded).insert(Member, []),
		snapshot: ChangeSet.empty(Graded).insert(Snapshot, []),
		end: ChangeSet.empty(Graded).insert(PartEnd, [])
	}
	return { schema: Graded, programs, world: fullWorld(Graded, programs, []) }
}

/** The insert of one snapshot of `kind` at `at`, of item 1 of package 1, by a learner. */
const snapshotAt = (at: number, kind: number): HistoryCall<number> => ({
	program: "snapshot",
	kind: "write",
	scope: "bounded",
	input: (child) => ({
		params: {},
		facts: { insert: { Snapshot: [{ child, package: 1, item: 1, at, kind }] } }
	})
})

/** The instant past every save the grow writes, where the judged calls stand. */
const judged = 1_000_000_000

/** The call a case judges: a save of the item, the attempt that closes it, or the part's end. */
export const gradedCalls = ["save", "answer", "submit"] as const
export type GradedCall = (typeof gradedCalls)[number]

/** Each case's judged call: a save, the attempt that closes the item, the part's end. */
const judgedCall: Readonly<Record<GradedCall, HistoryCall<number>>> = {
	save: snapshotAt(judged, save),
	answer: snapshotAt(judged, attempt),
	submit: {
		program: "end",
		kind: "write",
		scope: "bounded",
		input: (child) => ({
			params: {},
			facts: { insert: { PartEnd: [{ child, package: 1, part: 1, at: judged }] } }
		})
	}
}

/** The graded world (see the header) judging `call`. */
export const gradedWorld = (call: GradedCall): HistoryWorld<number> => ({
	built: (name) => {
		const b = gradedAt(name)
		return { schema: b.schema, login: b.world.server, programs: b.programs }
	},
	payload: {},
	units: { grown: 1, probe: 2, warm: 3 },
	founding: [
		{
			program: "found",
			kind: "write",
			scope: "bounded",
			input: () => ({
				params: {},
				facts: { insert: { Member: [{ package: 1, item: 1, part: 1 }] } }
			})
		}
	],
	baseline: () => [snapshotAt(1, save)],
	grow: (_, at) => snapshotAt(2 + at, save),
	calls: [judgedCall[call]]
})
