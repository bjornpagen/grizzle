/**
 * qti-pie's checks pulls and subjects as QTI-E1 states them on Next (lead-approved 15 Dec): each owner keeps its
 * members' count in an accumulator the programs inserting members advance (g.counted), and each stated count is held
 * equal to its stored one ("stated equals stored"). The relations and columns are v1's (qti-pie checks at grizzle C4,
 * 644629db: checks_checks), so the crossing carries v1's rows into them and folds each accumulator from the carried
 * members. Refusal and RefusedRecord are left out: the crossing's fuzz seeds none.
 */

import * as g from "@bjornpagen/grizzle/schema"

const PullKind = g.unorderedEnumeration("PullKind", ["plan", "subset-reading", "whole-reading"])
const Check = g.unorderedEnumeration("Check", [
	"gate-allow-review",
	"gate-part-modes",
	"record-no-custom-keys",
	"record-readable",
	"test-part-modes"
])
const GateGrade = g.unorderedEnumeration("GateGrade", ["K", "1", "2", "3", "4", "5", "6", "7", "8"])

/** Any text of at most `bytes` bytes. */
const anyWithin = (bytes: number) => g.str.matchingWithin(g.regexDotAll("^.*$"), bytes)

/** A pull of a store's source: its kind, its registry, and its tests counted. */
export const Pull = g.relation(
	"Pull",
	{
		kind: PullKind.one,
		registry: g.sha256,
		source: g.natural,
		store: anyWithin(256),
		tests: g.accumulated(g.natural, g.Monoid.count)
	},
	(p) => [p.store, p.source]
)

/** A test a pull read. */
export const PullTest = g.relation(
	"PullTest",
	{
		digest: g.sha256,
		registry: g.sha256,
		source: g.natural,
		store: anyWithin(256),
		test: anyWithin(512)
	},
	(t) => [t.store, t.source, t.test]
)

/** A closed pull: the tests and refusals its close stated. */
export const PullDone = g.relation(
	"PullDone",
	{ refused: g.natural, source: g.natural, store: anyWithin(256), tests: g.natural },
	(d) => [d.store, d.source]
)

/** A test's subject: its stated counts, and the counts its members hold. */
export const Subject = g.relation(
	"Subject",
	{
		digest: g.sha256,
		gated: g.natural,
		ran: g.natural,
		refusals: g.natural,
		registry: g.sha256,
		test: anyWithin(512),
		runsHeld: g.accumulated(g.natural, g.Monoid.count),
		gatesHeld: g.accumulated(g.natural, g.Monoid.count)
	},
	(s) => [s.digest]
)

/** A check run on a subject. */
export const Ran = g.relation("Ran", { check: Check.one, digest: g.sha256 }, (x) => [
	x.digest,
	x.check
])

/** A subject's gate. */
export const SubjectGate = g.relation(
	"SubjectGate",
	{ digest: g.sha256, grade: GateGrade.one },
	(x) => [x.digest]
)

export const Checks = g.schema(
	"Checks",
	[Pull, PullTest, PullDone, Subject, Ran, SubjectGate],
	[
		g.counted(
			"PullTests",
			g.hidden,
			g.on(PullTest, (t) => [t.store, t.source]),
			g.slots(Pull, (p) => p.tests)
		),
		g.counted(
			"SubjectRuns",
			g.hidden,
			g.on(Ran, (x) => [x.digest]),
			g.slots(Subject, (s) => s.runsHeld)
		),
		g.counted(
			"SubjectGates",
			g.hidden,
			g.on(SubjectGate, (x) => [x.digest]),
			g.slots(Subject, (s) => s.gatesHeld)
		),
		g.inclusion(
			"PullDone_in_Pull",
			g.hidden,
			g.on(PullDone, (d) => [d.store, d.source]),
			g.on(Pull, (p) => [p.store, p.source])
		),
		g.inclusion(
			"PullDone_tests_held",
			g.hidden,
			g.on(PullDone, (d) => [d.store, d.source, d.tests]),
			g.on(Pull, (p) => [p.store, p.source, p.tests])
		),
		g.inclusion(
			"Subject_ran_held",
			g.hidden,
			g.on(Subject, (s) => [s.digest, s.ran]),
			g.on(Subject, (s) => [s.digest, s.runsHeld])
		),
		g.inclusion(
			"Subject_gated_held",
			g.hidden,
			g.on(Subject, (s) => [s.digest, s.gated]),
			g.on(Subject, (s) => [s.digest, s.gatesHeld])
		)
	]
)
