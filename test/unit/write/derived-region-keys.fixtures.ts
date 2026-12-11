/** What the property of derived-region-keys.test.ts reads: its schema, its box, a case's ChangeSet and its faults. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int8, natural } from "#compiler/public/fields.ts"
import { param, query, type Rule, v } from "#compiler/public/query.ts"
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
import { changeLogin, compiledMembers } from "#test/support/change-login.ts"

/** Where the call's sittings come from: its parameters, or the account at its user. */
type Sittings = "named by the call's parameters" | "learned through the call's account"

/** How many rules read the negation of RunOut: one, or two, a node the statement reads twice and shares. */
type Negation = "read once" | "read by two rules"

export type Feature = `sittings ${Sittings}, the negation ${Negation}`

export interface Drawn {
	readonly sittings: Sittings
	readonly negation: Negation
}

export const drawnGen: Gen<Drawn> = element<Drawn>(
	Arr.flatMap(
		["named by the call's parameters", "learned through the call's account"] as const,
		(sittings) =>
			Arr.map(["read once", "read by two rules"] as const, (negation) => ({ sittings, negation }))
	)
)

const Account = relation("Account", { child: int8, user: int8 }, ["user"])
const Clock = relation(
	"Clock",
	{ child: int8, stage: natural, part: natural, banked: natural, window: natural },
	["child", "stage", "part"]
)
const Budget = relation("Budget", { child: int8, stage: natural, part: natural, micros: natural }, [
	"child",
	"stage",
	"part"
])
const Win = relation("Win", { child: int8, stage: natural, n: natural }, ["child", "stage"])
const Base = schema(
	"derived_region_keys",
	[Account, Clock, Budget, Win],
	[
		unit("Learner", { child: int8 }, "keyed"),
		unit("User", { user: int8 }, "keyed"),
		mutable(Account),
		mutable(Clock),
		mutable(Budget),
		mutable(Win)
	]
)
/** Each part whose budget its banked time reaches, a derived relation over two stored ones, as qti-pie's PartRunOut. */
const RunOut = derived(
	"RunOut",
	query(Base).rule((r) => {
		const { child, stage, part, banked } = v(Clock, "runOutClock")
		const { micros } = v(Budget, "runOutBudget")
		return r
			.match(Clock, { child, stage, part, banked })
			.match(Budget, { child, stage, part, micros })
			.where(Logic.le(micros, banked))
			.find({ child, stage, part })
	})
)
const School = schema.extend([Base], "derived_region_keys_school", [RunOut], [])
const sittingHeading = { child: int8, stage: natural } as const

/** Each sitting's window and its clock at that window, the clock of each part of a sitting RunOut holds none of. */
const clockAt = (r: Rule<typeof School>, at: "the window" | "another window") => {
	const sittings = r.relation("sittings", sittingHeading)
	const { child, stage } = v(sittings, "sitting")
	const { n } = v(Win, "win")
	const { part, banked, window } = v(Clock, "clock")
	const read = r
		.match(sittings, { child, stage })
		.match(Win, { child, stage, n })
		.match(Clock, { child, stage, part, banked, window: at === "the window" ? n : window })
	return (
		at === "the window"
			? read.where(r.not(RunOut, { child, stage, part }))
			: read.where(Logic.ne(window, n), r.not(RunOut, { child, stage, part }))
	).find({ child, stage, part, banked, window: n })
}

/**
 * The case's ChangeSet: a put of the window of each of the call's sittings and of the clock of each part of theirs
 * RunOut holds no row at, by one rule or two (`negation`), the sittings named by the call's parameters or learned, the
 * child the account at the call's user holds (`sittings`).
 */
const changeOf = (drawn: Drawn) => {
	const clocks =
		drawn.negation === "read once"
			? query(School).rule((r) => clockAt(r, "the window"))
			: query(School)
					.rule((r) => clockAt(r, "the window"))
					.rule((r) => clockAt(r, "another window"))
	const wins = query(School).rule((r) => {
		const sittings = r.relation("sittings", sittingHeading)
		const { child, stage } = v(sittings, "sitting")
		const { n } = v(Win, "win")
		return r
			.match(sittings, { child, stage })
			.match(Win, { child, stage, n })
			.find({ child, stage, n })
	})
	const sittings =
		drawn.sittings === "named by the call's parameters"
			? query(School).rule((r) =>
					r.find({ child: param("child", int8), stage: param("stage", natural) })
				)
			: query(School).rule((r) => {
					const { child } = v(Account, "account")
					return r
						.match(Account, { child, user: param("user", int8) })
						.find({ child, stage: param("stage", natural) })
				})
	return ChangeSet.empty(School).put(Win, wins).put(Clock, clocks).bind({ sittings })
}

/**
 * Every site of the case's ChangeSet no borrow proves, by its statement, its relation and its fault's kind, its login's
 * role `runner` writing each stored relation.
 */
export const faultsOf = (drawn: Drawn): ReadonlyArray<string> => {
	const runner = role(School, "runner", wholeEntriesOf(School), {
		writes: { Account: "write", Clock: "write", Budget: "write", Win: "write" },
		contexts: [],
		scope: {}
	})
	return Arr.flatMap(
		compiledMembers(
			changeLogin(
				login(School, "app", [runner], {
					connections: 1000,
					sla: { millis: 600_000 },
					workload: [workload(runner, { sign: changeOf(drawn) })]
				})
			)
		),
		({ entry }) =>
			Arr.map(
				entry.compiled.locks.faults,
				(f) => `statement ${f.statement}, ${f.relation}|${f.kind}`
			)
	)
}
