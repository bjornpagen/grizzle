/**
 * Every program the README serves holds at most the SQL its bound states: the bytes of every statement text its
 * served member carries (its statements', parts' and read-backs' SQL, never its pinned plan advice), read off each
 * login's served file `grizzle generate` writes over the README's configuration (generates.fixtures.ts readmeGenerated).
 *
 * A statement costs a backend that has run it about 47 bytes of memory per byte of its SQL, held for the session's life
 * across its three plan-cache contexts (CachedPlanSource, the raw parse tree and the text; CachedPlanQuery, the analyzed
 * query tree; CachedPlan, the generic plan): measured on qti-pie's catInputs, 234,878 bytes of SQL holding 11.06 MB
 * (used bytes of pg_backend_memory_contexts, PostgreSQL 19.0, force_generic_plan), where a session's whole budget is
 * 64 MB. A statement's trees grow with how its lowering nests and repeats derivations, never with rows, so its text is
 * the compile-time measure of what it holds.
 *
 * The bound is a ratchet (served-bytes.fixtures.ts servedBoundsItems): each program holds at most the bytes its bound
 * states, so no change grows a program's SQL unseen, and a landing that shrinks one lowers its bound in the same commit;
 * a program the README serves with no bound fails every case, so every served program is held.
 *
 * Oracle: the specification, the bound, read over the served files the README's generate run writes.
 */
import { assert } from "@bjornpagen/testing/assert"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Record as Rec, String as Str } from "effect"
import { servedFile } from "#compiler/served/json.ts"
import { succeeded } from "#test/support/assert.ts"
import { chunked, jsonOf } from "#test/support/chunked.ts"
import { readmeGenerated } from "#test/types/examples/generates.fixtures.ts"
import { servedBounds } from "#test/types/examples/served-bytes.dictionary.ts"
import { servedBoundsItems } from "#test/types/examples/served-bytes.fixtures.ts"

/** Whether `value` is a record a served member's form holds. */
const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
	typeof value === "object" && value !== null

/** Every text `value` holds, at any depth of its lists, maps and records. */
const textsIn = (value: unknown): ReadonlyArray<string> => {
	if (typeof value === "string") {
		return [value]
	}
	if (value instanceof Map) {
		return Arr.flatMap(Arr.fromIterable(value.values()), textsIn)
	}
	if (Arr.isArray(value)) {
		return Arr.flatMap(value, textsIn)
	}
	return isRecord(value) ? Arr.flatMap(Rec.values(value), textsIn) : []
}

/** The words a statement's text, or a part of one, opens with: a statement's keyword, or a CTE's name in a WITH. */
const sqlOpenings: ReadonlyArray<string> = [
	"WITH ",
	"SELECT ",
	"INSERT ",
	"UPDATE ",
	"DELETE ",
	"MERGE ",
	"SET ",
	'"r'
]

/** Whether a text is a statement's SQL, or a part of one: it opens with one of `sqlOpenings`. */
const isSql = (text: string): boolean =>
	Arr.some(sqlOpenings, (opening) => Str.startsWith(opening)(Str.trimStart(text)))

/** Every served program of the README's generate run, by `<login>.<role>.<member>`, with its SQL bytes. */
const servedBytes = (served: ReadonlyArray<Readonly<{ file: string; text: string }>>) =>
	Arr.flatMap(served, ({ file, text }) => {
		const form = succeeded(servedFile(jsonOf(chunked(text))), `${file}, a served file`)
		return Arr.flatMap(form.roles, (role) =>
			Arr.map(role.members, (member) => ({
				program: `${form.login}.${role.name}.${member.name}`,
				bytes: Arr.reduce(Arr.filter(textsIn(member), isSql), 0, (n, t) => n + t.length)
			}))
		)
	})

/** Every program the README serves holds at most the SQL bytes its bound states. */
export const everyProgramTheReadmeServesHoldsAtMostTheSqlBytesItsBoundStates = property.exhaust(
	servedBounds,
	{
		box: "every program of every login the README's generate run serves, with its bound",
		needs: { readmeGenerated },
		situations: [],
		check:
			({ readmeGenerated: generated }) =>
			(bound) =>
				Effect.gen(function* () {
					const { served } = yield* generated
					const measured = servedBytes(served)
					assert.deepEqual(
						Arr.filter(
							measured,
							(m) => !Arr.some(servedBoundsItems, (b) => b.program === m.program)
						),
						[],
						"every program the README serves has a bound"
					)
					const own = Arr.findFirst(measured, (m) => m.program === bound.program)
					assert.ok(own._tag === "Some", `${bound.program} is served`)
					assert.ok(
						own.value.bytes <= bound.bytes,
						`${bound.program} holds ${own.value.bytes} bytes of SQL, past its bound of ${bound.bytes}`
					)
				}),
		oracle: { kind: "specification", name: "the bound each served program's SQL bytes hold to" },
		show: (bound) => bound.program,
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/print.ts",
				original: '\t\t\tconst lateral = item.lateral !== false ? "LATERAL " : ""\n',
				replacement: '\t\t\tconst lateral = item.lateral !== false ? "LATERAL  " : ""\n',
				why: "Every LATERAL derived table printed a byte longer: a program's SQL grows past its bound unseen but for the ratchet."
			}
		]
	}
)
