/**
 * A change's literal tuples (`g.tuples(R, [...])`), held by the type checker: each tuple states every attribute its
 * relation's caller writes, a host literal or a value of its type; each `@ts-expect-error` states a tuple tsc must
 * refuse (an unused directive is itself an error).
 */

import * as g from "@bjornpagen/grizzle-schema"

const Level = g.enumeration("Level", ["a", "b"])
const Grade = g.relation(
	"Grade",
	{ level: Level.one, points: g.int4, at: g.transactionTime(g.timestamp) },
	(r) => [r.level]
)
const L = g.schema("Grades", [Grade], [])

export const seed = g.updateProgram(
	"seedGrades",
	L,
	g.call,
	g.transition(L).changes((u) => [
		u.insert(
			Grade,
			g.tuples(Grade, [
				{ level: "a", points: 4n },
				{ level: Level.value.b, points: g.int4.of(3n) }
			])
		)
	]),
	[],
	[],
	() => []
)

// @ts-expect-error a tuple states every attribute its caller writes: points
export const refusedMissing = g.tuples(Grade, [{ level: "a" }])

// @ts-expect-error an attribute the database writes is no tuple's
export const refusedWritten = g.tuples(Grade, [{ level: "a", points: 1n, at: "now" }])

// @ts-expect-error c is no value of Level
export const refusedValue = g.tuples(Grade, [{ level: "c", points: 1n }])
