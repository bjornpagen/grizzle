/**
 * An update program's outcome, held by the type checker: each arm is a read over the program's own parameters; each
 * `@ts-expect-error` states an outcome tsc must refuse (an unused directive is itself an error).
 */

import * as g from "@bjornpagen/grizzle-schema"

const Binding = g.relation("Binding", { clerk: g.int8, person: g.int8 }, (b) => [b.clerk])
const L = g.schema("Bindings", [Binding], [])
const bind = g
	.transition(L)
	.params({ clerk: g.int8, rows: g.tuplesOf(Binding) })
	.changes((u, p) => [u.insert(Binding, p.rows)])

/** The bound person of the call's clerk, else none. */
export const signIn = g.updateProgram("signIn", L, g.call, bind, [], [], (q) => [
	g.outcomeArm(
		"bound",
		q.rule((r, p) => {
			const { b } = r.vars({ b: Binding })
			return r.atom(Binding, { clerk: p.clerk, person: b.person }).project({ person: b.person })
		})
	),
	g.outcomeArm(
		"unknown",
		q.rule((r) => r.project({ none: g.bool.of(true) }))
	)
])

/** An arm reading a parameter the program has not. */
export const refusedForeignParam = g.updateProgram("signIn2", L, g.call, bind, [], [], (q) => [
	g.outcomeArm(
		"bound",
		q.rule((r, p) => {
			const { b } = r.vars({ b: Binding })
			// @ts-expect-error the program has no parameter person
			return r.atom(Binding, { clerk: p.person, person: b.person }).project({ person: b.person })
		})
	)
])

/** An arm whose body is no read. */
export const refusedNoRead = g.updateProgram("signIn3", L, g.call, bind, [], [], () => [
	// @ts-expect-error an arm's body is a read
	g.outcomeArm("bound", true)
])
