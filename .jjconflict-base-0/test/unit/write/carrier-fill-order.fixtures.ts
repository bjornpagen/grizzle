/**
 * What the property of carrier-fill-order.test.ts reads: its schema, its box, a case's ChangeSet, and its statements
 * and faults as generate compiles them.
 */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { int8, natural } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import {
	derived,
	login,
	mutable,
	relation,
	role,
	schema,
	unit,
	wholeEntriesOf
} from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import type { ArtifactStatement } from "#compiler/write/program/artifact.ts"
import { changeLogin, compiledMembers } from "#test/support/change-login.ts"

/** The stop's own facts, each read where the open sittings hold the call's: the stop alone, or the stop and its proctor,
 * two statements' reads of the open sittings, which the stop's stratum shares. */
type Stopped = "the stop alone" | "the stop and its proctor"

/** What reads the sittings the abandonment binds `acting` to: its event alone, or its event and, a stratum after, its
 * stamp, two readers, so `acting` is carried (write/frontend/compile.ts). */
type Acting = "its event alone" | "its event and its stamp after it"

/** What the abandonment binds `acting` to: the sitting the call names, or the stop the stop's own facts just wrote at
 * it, a relation the stop's stratum writes, read in the state the stop leaves. */
type Bound = "the named sitting" | "the named stop"

export type Feature = `${Stopped}, ${Acting}, ${Bound}`

export interface Drawn {
	readonly stopped: Stopped
	readonly acting: Acting
	readonly bound: Bound
}

export const drawnGen: Gen<Drawn> = element<Drawn>(
	Arr.flatMap(["the stop alone", "the stop and its proctor"] as const, (stopped) =>
		Arr.flatMap(["its event alone", "its event and its stamp after it"] as const, (acting) =>
			Arr.map(["the named sitting", "the named stop"] as const, (bound) => ({
				stopped,
				acting,
				bound
			}))
		)
	)
)

const Sitting = relation("Sitting", { child: int8, n: natural }, ["child", "n"])
const Ended = relation("Ended", { child: int8, n: natural, step: natural }, ["child", "n"])
const Stop = relation("Stop", { child: int8, n: natural }, ["child", "n"])
const Proctor = relation("Proctor", { child: int8, n: natural, by: int8 }, ["child", "n"])
const Stamp = relation("Stamp", { child: int8, n: natural }, ["child", "n"])
const Base = schema(
	"carrier_fill_order",
	[Sitting, Ended, Stop, Proctor, Stamp],
	[
		unit("Learner", { child: int8 }, "keyed"),
		mutable(Sitting),
		mutable(Ended),
		mutable(Stop),
		mutable(Proctor),
		mutable(Stamp)
	]
)
/** The sittings no end closes, a derived relation, as metis's assignment Open. */
const Open = derived(
	"Open",
	query(Base).rule((r) => {
		const { child, n } = v(Sitting, "sitting")
		return r.match(Sitting, { child, n }).where(r.not(Ended, { child, n })).find({ child, n })
	})
)
const Views = schema.extend([Base], "carrier_fill_order_views", [Open], [])
const actingHeading = { child: int8, n: natural } as const

/** The stop, at the open sitting the call's parameters name. */
const stop = ChangeSet.empty(Views).insert(
	Stop,
	query(Views).rule((r) => {
		const n = param("n", natural)
		const child = param("child", int8)
		return r.match(Open, { child, n }).find({ child, n })
	})
)

/** The stop and its proctor, the call's `by`, each at the open sitting the call's parameters name. */
const stopAndProctor = stop.insert(
	Proctor,
	query(Views).rule((r) => {
		const n = param("n", natural)
		const child = param("child", int8)
		return r.match(Open, { child, n }).find({ child, n, by: param("by", int8) })
	})
)

/** The abandonment's end of each open sitting `acting` binds. */
const ended = ChangeSet.empty(Views).insert(
	Ended,
	query(Views).rule((r) => {
		const sittings = r.relation("acting", actingHeading)
		const { child, n } = v(sittings, "acting")
		return r
			.match(sittings, { child, n })
			.match(Sitting, { child, n })
			.match(Open, { child, n })
			.find({ child, n, step: 0n })
	})
)

/** The abandonment's end of each open sitting `acting` binds, then, sequenced after it, its stamp: `acting` read twice. */
const endedThenStamped = ChangeSet.sequence(
	ended,
	ChangeSet.empty(Views).insert(
		Stamp,
		query(Views).rule((r) => {
			const sittings = r.relation("acting", actingHeading)
			const { child, n } = v(sittings, "acting")
			const { step } = v(Ended, "ended")
			return r.match(sittings, { child, n }).match(Ended, { child, n, step }).find({ child, n })
		})
	)
)

/** The sitting the call names by its child and number, what the abandonment binds `acting` to, as metis's namedSitting. */
const namedSitting = query(Views).rule((r) => {
	const n = param("n", natural)
	const child = param("child", int8)
	return r.match(Sitting, { child, n }).find({ child, n })
})

/** The stop the call names by its child and number, which the stop's own facts write a stratum before the abandonment. */
const namedStop = query(Views).rule((r) => {
	const n = param("n", natural)
	const child = param("child", int8)
	return r.match(Stop, { child, n }).find({ child, n })
})

/** The case's ChangeSet, metis's proctoring stop: its own facts, then, sequenced after them, the abandonment. */
const changeOf = (drawn: Drawn) => {
	const acting = drawn.bound === "the named sitting" ? namedSitting : namedStop
	if (drawn.stopped === "the stop alone") {
		return drawn.acting === "its event alone"
			? ChangeSet.sequence(stop, ended.bind({ acting }))
			: ChangeSet.sequence(stop, endedThenStamped.bind({ acting }))
	}
	return drawn.acting === "its event alone"
		? ChangeSet.sequence(stopAndProctor, ended.bind({ acting }))
		: ChangeSet.sequence(stopAndProctor, endedThenStamped.bind({ acting }))
}

/** What generate compiles of the case's change: its statements in their order and its faults, `statement, relation|kind`. */
interface Compiled {
	readonly statements: ReadonlyArray<ArtifactStatement>
	readonly faults: ReadonlyArray<string>
}

/** The case's change compiled as generate compiles it, its login's role `proctor` writing each stored relation. */
export const compiledOf = (drawn: Drawn): Compiled => {
	const proctor = role(Views, "proctor", wholeEntriesOf(Views), {
		writes: { Sitting: "write", Ended: "write", Stop: "write", Proctor: "write", Stamp: "write" },
		contexts: [],
		scope: {}
	})
	const [member, ...rest] = compiledMembers(
		changeLogin(
			login(Views, "app", [proctor], {
				connections: 1000,
				sla: { millis: 600_000 },
				workload: [workload(proctor, { stop: changeOf(drawn) })]
			})
		)
	)
	if (member === undefined || rest.length > 0) {
		throw new Error("the login compiles its one change member once")
	}
	return {
		statements: member.entry.compiled.artifact.statements,
		faults: Arr.map(
			member.entry.compiled.locks.faults,
			(f) => `statement ${f.statement}, ${f.relation}|${f.kind}`
		)
	}
}
