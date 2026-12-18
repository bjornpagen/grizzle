/**
 * A nested read's round trips and assembly, over a scripted server: courseTree (courses, each with its units, Many, each
 * unit with its lead, One) runs in exactly three round trips from its BEGIN, the first BEGIN, the prologue and the
 * courses' statement, the second the units' statement over the courses' ids, the third the leads' over the units' keys
 * and COMMIT, whatever its rows, and answers each course with exactly its own units in their order, each with its own
 * lead. A round trip is the messages queued before the runtime awaits: one synchronous turn.
 *
 * @unit the runtime's nested reads (packages/run/src/run.ts readTree, kit.grouped, kit.many, kit.single, c.parents)
 */
import { Deadline, principal, QueryDb, read, wire } from "@bjornpagen/grizzle-run"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Duration, Effect, String as Str } from "effect"
import { author, courseTree, web } from "#run-fixtures/web.schema.g.js"
import type { Lease, Session } from "#run/session.ts"

/**
 * The handshake's row: modes Off and Off, PostgreSQL 19, generic plans, JIT off, GEQO at 12, collapse limits 8, and a
 * transaction's share of the lock table, 64 entries.
 */
const handshakeRow: ReadonlyArray<string> = Object.freeze([
	"Off",
	"Off",
	"190000",
	"force_generic_plan",
	"f",
	"t",
	"12",
	"8",
	"8",
	"",
	"64"
])

/** A course's id, by its position. */
const courseId = (c: number): string => `c_${c}`

/** A course's units' numbers, 1 to n (none for 0). */
const unitsOf = (n: number): ReadonlyArray<number> => Array.from({ length: n }, (_, i) => i + 1)

/** One message the runtime sent, and the round trip it went out in (counted from 1). */
interface Sent {
	readonly round: number
	readonly name: string
	readonly text: string
}

/**
 * A server holding courses with `units[c]` units each, every unit with its lead, answering the courseTree statements
 * from the parameters they bind (the units' and the leads' parents' columns as array literals, in their order).
 */
const serverOf = (units: ReadonlyArray<number>) => {
	const statement = (
		name: string,
		values: ReadonlyArray<string | Uint8Array>
	): ReadonlyArray<ReadonlyArray<string>> => {
		const texts = Arr.map(values, (v) => (typeof v === "string" ? v : ""))
		switch (name) {
			case courseTree.prepared.statement.name:
				return Arr.map(units, (_, c) => [courseId(c), `course ${c}`])
			case "s_coursetree_units":
				return Arr.flatMap(wire.array(texts[1] ?? "{}"), (course, p) =>
					Arr.map(unitsOf(units[Number(Str.slice(2)(course))] ?? 0), (u) => [
						String(p + 1),
						`u_${u}`,
						course,
						`unit ${u}`
					])
				)
			case "s_coursetree_lead": {
				const courses = wire.array(texts[1] ?? "{}")
				return Arr.map(wire.array(texts[2] ?? "{}"), (unit, p) => [
					String(p + 1),
					`t_${courses[p] ?? ""}_${unit}`
				])
			}
			case "s_dcrn7o6hamnxyvbgmzchhxvtqeoqzzexjolwmzr3c4oqvbhdegkq":
				return [handshakeRow]
			case "s_7weg3iguotj6u4yozu6vtqcjtuuncpzrdr3rsars4jee7mwqfyuq":
				return [["t"]]
			default:
				return [[""]]
		}
	}
	return statement
}

/** Runs courseTree for o_1 against a server of `units`, recording each message with its round trip. */
const runTree = (units: ReadonlyArray<number>) =>
	Effect.gen(function* () {
		const sent: Array<Sent> = []
		let rounds = 0
		let open = false
		const note = (name: string, text: string): void => {
			if (!open) {
				rounds += 1
				open = true
				queueMicrotask(() => {
					open = false
				})
			}
			sent.push({ round: rounds, name, text })
		}
		const answerOf = serverOf(units)
		const lease: Lease = {
			origin: "Fresh",
			connection: {
				statement: (name, text, values) => {
					note(name, text)
					return Promise.resolve({
						tag: "Answered" as const,
						answer: { command: "SELECT", rows: answerOf(name, values) }
					})
				},
				utility: (text) => {
					note("", text)
					const command =
						text === "COMMIT"
							? "COMMIT"
							: Str.startsWith("BEGIN")(text)
								? "BEGIN"
								: Str.startsWith("LOCK TABLE")(text)
									? "LOCK"
									: "SELECT"
					return Promise.resolve({ tag: "Answered" as const, answer: { command, rows: [] } })
				},
				copyIn: () => Effect.void,
				key: { tag: "Backend", key: { pid: 7, secret: 11 } }
			},
			release: () => Effect.void
		}
		const session: Session = {
			login: web,
			transport: {
				mode: { tag: "Direct", cancel: () => Effect.void },
				acquire: Effect.succeed(lease),
				acquireFresh: Effect.succeed(lease),
				background: () => Effect.void,
				deploymentId: "d_1"
			},
			state: { scope: "Shared", facts: { tag: "Unknown" } }
		}
		const out = yield* read(courseTree, { org: "o_1" }, principal(author, { sub: "user_1" })).pipe(
			Deadline.within(Duration.seconds(5)),
			Effect.provideService(QueryDb.of(author.login), session),
			Effect.orDie
		)
		return { out, sent }
	})

/** courseTree runs in three round trips from its BEGIN, and answers each course with its own units and leads. */
export const aNestedReadTakesOneRoundTripADepthAndAssemblesItsTree = property.exhaust(
	finite((source) =>
		source.draw(
			element<ReadonlyArray<number>>([
				[],
				[0],
				[1],
				[2, 0, 3],
				[0, 0],
				Array.from({ length: 12 }, () => 4)
			])
		)
	),
	{
		needs: {},
		situations: [],
		check: () => (units) =>
			Effect.gen(function* () {
				const { out, sent } = yield* runTree(units)
				const opened = Arr.findFirst(sent, (s) => Str.startsWith("BEGIN")(s.text))
				assert.ok(opened._tag === "Some", "the read opens its transaction")
				const begin = opened.value
				const fromBegin = Arr.filter(sent, (s) => s.round >= begin.round)
				const rounds = new Set(Arr.map(fromBegin, (s) => s.round)).size
				assert.equal(rounds, 3, "one round trip for the courses and one for each depth of children")
				assert.equal(
					begin.text,
					"BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY",
					"a read of children reads every statement at one snapshot"
				)
				assert.equal(
					Arr.last(fromBegin).pipe((l) => (l._tag === "Some" ? l.value.text : "")),
					"COMMIT",
					"the last round ends with COMMIT"
				)
				assert.deepEqual(
					out,
					Arr.map(units, (n, c) => ({
						id: courseId(c),
						title: `course ${c}`,
						units: Arr.map(unitsOf(n), (u) => ({
							id: `u_${u}`,
							course: courseId(c),
							title: `unit ${u}`,
							lead: { teacher: `t_${courseId(c)}_u_${u}` }
						}))
					})),
					"each course holds exactly its own units in order, each unit its own lead"
				)
			}),
		oracle: { kind: "specification", name: "the scripted server's rows, grouped by hand" },
		box: "courseTree over a scripted server, from no course to twelve courses of four units",
		kept: [],
		kills: [
			{
				file: "packages/run/src/run.ts",
				original: 'depth > 0 || snapshot || roots.length > 1 ? "snapshot" : "read"',
				replacement: 'snapshot || roots.length > 1 ? "snapshot" : "read"',
				why: "A nested read's children would each read their own snapshot, so a child could miss a row its parent read."
			},
			{
				file: "packages/run/src/kit.ts",
				original: "Arr.map(columns, (j) => wire.arrayLiteral(Arr.map(rows, (row) => at(row, j)))),",
				replacement:
					"Arr.map(columns, (j) => wire.arrayLiteral(Arr.map(rows, (row) => at(row, 0)))),",
				why: "A child reading two parent columns would bind the first twice, so the leads would be read by the wrong course."
			}
		]
	}
)
