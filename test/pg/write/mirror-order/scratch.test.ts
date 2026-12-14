import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect, Formatter } from "effect"
import { Logic } from "#compiler/public/compute.ts"
import { closedId, int8 } from "#compiler/public/fields.ts"
import { closed, mirrors, on, relation, schema, select } from "#compiler/public/schema.ts"
import { changeSetOver as ChangeSet } from "#compiler/write/changeset/value.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { writeAnswerOf, writeOnce } from "#test/support/calls.ts"
import { bounded } from "#test/support/deadline.ts"
import { installFullWorld } from "#test/support/installed.ts"
import { opened } from "#test/support/open.ts"
import { member, withServedDb } from "#test/support/served-db.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"
import { fullWorld } from "#test/support/worlds.ts"

const Kind = closed.unordered("Kind", ["catalog", "suppressed"])
const State = relation("State", { course: int8, component: int8, kind: closedId(Kind) }, ["course", "component"])
const Title = relation("Title", { course: int8, component: int8, title: int8 }, ["course", "component"])
const build = (name: string) =>
	schema(name, [Kind, State, Title], [
		mirrors(on(Title, "course", "component"), on(select(State, (s) => Logic.eq(s.kind, "catalog")), "course", "component")),
		...opened([State, Title])
	])

export const scratch = property.exhaust(finite(() => 0), {
	box: "scratch",
	needs: { substrate: Substrate.fresh(baseSubstrate) },
	situations: [],
	check: ({ substrate }) => () =>
		Effect.provideServiceEffect(
			Effect.gen(function* () {
				const declared = build("Mir")
				const done = yield* installFullWorld(declared, {}, [], { ambient: ordinarySession, label: "mir" })
				const value = build(done.schema)
				const world = fullWorld(value, {}, [])
				const cs = ChangeSet.empty(value).put(State, []).put(Title, []).delete(Title, []).delete(State, [])
				yield* withServedDb(done, world.server.roles.app, {}, ({ serve }) =>
					Effect.gen(function* () {
						const served = yield* serve({ w: cs })
						const outcome = yield* writeAnswerOf(
							writeOnce(member(served, "w"))({
								params: {},
								facts: {
									put: { State: [{ course: 1n, component: 1n, kind: "catalog" }], Title: [{ course: 1n, component: 1n, title: 5n }] },
									delete: { State: [], Title: [] }
								}
							})
						)
						console.log("OUTCOME", Formatter.format(outcome))
					})
				).pipe(Effect.scoped)
			}).pipe(Effect.scoped),
			Substrate,
			Effect.map(substrate, (taken) => taken.substrate)
		).pipe(bounded),
	oracle: { kind: "specification", name: "scratch" },
	kept: [],
	kills: []
})
