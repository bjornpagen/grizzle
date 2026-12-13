import { Array as Arr } from "effect"
import type { FenceStep } from "#adapter/wire/batch.ts"
import { type Driven, drive, type Interruption, type Timing } from "#test/support/flight/drive.ts"
import {
	beginRefusal,
	endRefusal,
	callAnswers,
	callOf,
	expected,
	type Failure,
	type FlightCase,
	fatalStates,
	fenceRefusal,
	flightPrologue,
	type Observation,
	observed,
	type Planned,
	prologueRefusal,
	roleOf,
	type CallStatements,
	type SqlOf,
	type StepAnswer,
	callStatements,
	stepAnswer,
	type Value
} from "#test/support/flight/model.ts"

import {
	refusedAnswer,
	rows,
	type ScriptedSession,
	type StatementAnswer,
	scriptedSession
} from "#test/support/flight/scripted.ts"
import { nothingReported, serverError } from "#test/support/server-error.ts"

/** The xid every scripted committing flight reads before its COMMIT (wire/batch.ts xidStep). */
const flightXid = "1"

/** What a planned statement answers on the scripted server: its label is its one row. */
const answerOf = (planned: Planned): StatementAnswer => {
	switch (planned.kind) {
		case "rows":
			return rows([[planned.label]])
		case "doomed":
			return { _tag: "doomed", rows: [[planned.label]] }
		case "refused":
			return refusedAnswer(planned.sqlstate)
		case "fatal":
			return {
				_tag: "fatal",
				error: serverError({ ...nothingReported, sqlstate: planned.sqlstate })
			}
		case "nullCell":
		case "hold":
		case "late":
		case "stuck":
		case "lose":
			return { _tag: planned.kind }
	}
}

/**
 * What a prologue step answers on the scripted server, a lock or the guard's statement: a lock no row, the guard's one
 * row when it takes on the role.
 */
const prologueAnswerOf = (step: FenceStep, answer: StepAnswer): StatementAnswer => {
	switch (answer) {
		case "answered":
			return step === "guard"
				? rows([["", flightPrologue.role, flightPrologue.claims.text]])
				: rows([])
		case "refused":
			return refusedAnswer(prologueRefusal)
		case "migrating":
		case "migrated":
			return refusedAnswer(fenceRefusal(step, answer))
		case "fatal":
			return { _tag: "fatal", error: serverError({ ...nothingReported, sqlstate: fatalStates[0] }) }
		case "lost":
			return { _tag: "lose" }
	}
}

/**
 * A stepped scripted session that answers the case, each statement by what it is (roleOf): one the case sends as its
 * plan says, and a step of the prologue as the case's prologue answer says.
 */
const sessionOf = (c: FlightCase, sent: CallStatements): ScriptedSession => {
	const call = c.call
	return scriptedSession(
		{
			statement: (query) => {
				const role = roleOf(sent)(query)
				if (role?.role === "statement") {
					return answerOf(role.planned)
				}
				if (role?.role === "xid") {
					return rows([[flightXid]])
				}
				if (call.kind === "framed" && role?.role === "prologue") {
					return prologueAnswerOf(role.step, stepAnswer(call.prologue, role.step))
				}
				throw new Error("the case sends no such statement")
			},
			begin: () =>
				c.begin === "refused"
					? serverError({ ...nothingReported, sqlstate: beginRefusal })
					: undefined,
			commit: () =>
				c.end === "lost"
					? "lose"
					: c.end === "refused"
						? serverError({ ...nothingReported, sqlstate: endRefusal })
						: undefined,
			rollback: () =>
				c.end === "refused" ? serverError({ ...nothingReported, sqlstate: endRefusal }) : undefined
		},
		{ delivery: "stepped" }
	)
}

interface ScriptedRun {
	readonly session: ScriptedSession
	/** The statements the case sends, each standing for its planned statement (CallStatements). */
	readonly sent: CallStatements
	readonly driven: Driven<Value, Failure>
}

/**
 * One run of a flight case on a scripted session (scripted.ts), driven at a timing (drive.ts), and what it observed.
 */
export const runScripted = (c: FlightCase, timing: Timing, sqlOf: SqlOf): ScriptedRun => {
	const sent = callStatements(c.call, sqlOf)
	const session = sessionOf(c, sent)
	return {
		session,
		sent,
		driven: drive(session, callOf(session, c.call, sent, flightPrologue), timing)
	}
}

/**
 * The run's observation and the model's prediction of it, or undefined for a run that blocked without an
 * interruption. A committed statement reads back as the label of the planned statement it stands for (roleOf). The
 * prologue enters a role and writes nothing, so what the run committed is the case's statements, as the model states
 * it.
 */
export const observationsOf = (
	c: FlightCase,
	run: ScriptedRun
):
	| {
			readonly model: Observation
			readonly run: Observation
			readonly interruption: Interruption
	  }
	| undefined => {
	const driven = run.driven
	if (driven.kind === "blocked") {
		return undefined
	}
	const session = run.session
	const interruption = driven.interruption
	const answers = callAnswers(c.call, session.flights(), interruption)
	return {
		model: expected(c, answers.delivered, answers.made, interruption, answers.endSent),
		run: observed(
			driven.exit,
			Arr.flatMap(session.committed(), (statement) => {
				const role = roleOf(run.sent)(statement)
				switch (role?.role) {
					case "statement":
						return [role.planned.label]
					case "prologue":
					case "xid":
						return []
					case "control":
					case undefined:
						throw new Error("the session committed a statement the case does not send")
				}
			}),
			session.state() !== "open",
			session.cancels()
		),
		interruption
	}
}
