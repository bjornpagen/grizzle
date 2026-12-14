/**
 * metis's Sitting level, which version B adds over A: a learner's sitting of a delivered test, by its key alone, with
 * its write. A relation of metis alone, so moving metis's train from A to B touches no other installation.
 */

import * as g from "@bjornpagen/grizzle-schema"

export const Sitting = g.schema("Sitting")

export const SittingId = Sitting.refinement("SittingId", g.str.bytes(64))

export const Seat = Sitting.relation(
	"Seat",
	{ sitting: SittingId, learner: SittingId, test: g.sha256 },
	["sitting", "learner"]
)

export const seats = Sitting.query("seats", (q) => {
	const s = q.atom(Seat)
	return { sitting: s.sitting, learner: s.learner, test: s.test }
})

export const seat = Sitting.updateProgram(
	"seat",
	"call",
	(u) => [u.insert(Seat).fromInput("seats")],
	[]
)

export const Proctor = Sitting.principal("proctor", [], [seats], [seat], [], [])
export const proctorReadsSeat = Sitting.readPolicy(
	Proctor,
	Seat,
	["sitting", "learner", "test"],
	g.allTuples
)
export const proctorAddsSeat = Sitting.insertPolicy(Proctor, Seat, g.allTuples)
export const SittingApp = Sitting.loginRole("sitting_app", [Proctor], 8, 1_000)
