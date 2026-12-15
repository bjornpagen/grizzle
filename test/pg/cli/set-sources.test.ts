/**
 * The set-returning builtins on stock PostgreSQL 19 (test/fixtures/set-sources): the project generated, its first
 * migration drafted and applied to a fresh database with `grizzle migrate`, Line loaded with each case's rows, and each
 * read's statement, as the generated module prepares it, run: `rests` (r.rest), `startingWith` (r.rest bound to
 * nothing, a filter, its prefix a parameter), `halves` (r.splitLast), `pieces` (r.split), `tokens` (r.tokens) and
 * `series` (r.series), each builtin reading the Line atom before it, and `steps`, a read of the derived relation LineSteps
 * whose body is a series (metis's ScoreInstant shape). Each answer equals the model's.
 *
 * Oracle: a second implementation, each builtin over the rows in JavaScript: String.prototype.startsWith and slice,
 * lastIndexOf, split (n separators n + 1 pieces, the empty text one empty piece), the XML whitespace collapse split at
 * its spaces (none of whitespace alone), and the integers from low to high (none where low lies above high).
 *
 * Features: a prefix absent, a text equal to its prefix, the empty prefix, a separator absent, the empty text, a text
 * of separators alone, a text of whitespace alone, multibyte characters, low above high, low equal to high, no line.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { regex } from "arkregex"
import { Array as Arr, Effect, FileSystem, Option, String as Str } from "effect"
import {
	asSuperuser,
	copied,
	dropRoles,
	generatedReads,
	grizzle,
	rows
} from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the set-sources test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "set-sources",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "Lines"

/** Runs of blanks, each one space in a token's text. */
const BLANKS = regex("[\\t\\n\\r ]+", "gu")

/** A text's one leading space. */
const LEADING_SPACE = regex("^ ", "u")

/** A text's one trailing space. */
const TRAILING_SPACE = regex(" $", "u")

/** One row of Line. */
interface Line {
	readonly id: number
	readonly text: string
	readonly low: number
	readonly high: number
}

const line = (id: number, text: string, low: number, high: number): Line => ({
	id,
	text,
	low,
	high
})

/** Lines holding every edge each builtin has. */
const edges: ReadonlyArray<Line> = [
	line(0, "a/b/c", 1, 3),
	line(1, "", 5, 2),
	line(2, "x,y,,z", 0, 0),
	line(3, "a/", -2, 1),
	line(4, "  lead \t mid\n\ntrail  ", 7, 7),
	line(5, " \t\n\r ", 3, 2),
	line(6, "é/ü,ö", -1, -1),
	line(7, ",", 10, 12),
	line(8, "no separators", 1, 1),
	line(9, "a/b,c d/e", 0, 2)
]

type Situation = "lines of every edge" | "no line"

const situations = ["lines of every edge", "no line"] as const

const drawn: Readonly<Record<Situation, ReadonlyArray<Line>>> = {
	"lines of every edge": edges,
	"no line": []
}

/** The prefixes `startingWith` is read with: present, the empty prefix, absent, multibyte. */
const prefixes = ["a/", "", "zz", "é"] as const

/**
 * The model, each builtin as JavaScript states it, its rows in the read's order (by id, then place): `t` past `p`, where
 * it starts with it.
 */
const restOf = (t: string, p: string): ReadonlyArray<string> =>
	Str.startsWith(p)(t) ? [Str.slice(p.length)(t)] : []
const halvesOf = (t: string, s: string): ReadonlyArray<readonly [string, string]> =>
	Option.match(Str.lastIndexOf(s)(t), {
		onNone: () => [],
		onSome: (i) => [[Str.slice(0, i)(t), Str.slice(i + s.length)(t)] as const]
	})
const piecesOf = (t: string, s: string): ReadonlyArray<string> => Str.split(s)(t)
const tokensOf = (t: string): ReadonlyArray<string> => {
	const collapsed = Str.replace(
		TRAILING_SPACE,
		""
	)(Str.replace(LEADING_SPACE, "")(Str.replaceAll(BLANKS, " ")(t)))
	return collapsed === "" ? [] : Str.split(" ")(collapsed)
}
const seriesOf = (low: number, high: number): ReadonlyArray<number> =>
	Array.from({ length: high - low + 1 }, (_, k) => low + k)

/** A text as PostgreSQL's to_json(text)::text prints it: quoted, its backslashes, quotes, tabs, line feeds and carriage
 * returns escaped (the lines hold no other control character). */
const json = (t: string): string =>
	`"${Str.replaceAll("\r", "\\r")(Str.replaceAll("\n", "\\n")(Str.replaceAll("\t", "\\t")(Str.replaceAll('"', '\\"')(Str.replaceAll("\\", "\\\\")(t)))))}"`

const insertOf = (l: Line): string =>
	`(${l.id}, '${Str.replaceAll("'", "''")(l.text)}', ${l.low}, ${l.high})`

const sequence = (
	checkoutRoot: string,
	member: PgMember,
	database: string,
	ls: ReadonlyArray<Line>
) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-set-sources-" })
			const fixture = `${checkoutRoot}/test/fixtures/set-sources`
			yield* copied(`${fixture}/grizzle.config.ts`, `${dir}/grizzle.config.ts`)
			yield* copied(`${fixture}/lines.schema.ts`, `${dir}/lines.schema.ts`)
			yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
			const generated = yield* run(["generate", "grizzle.config.ts"])
			assert.equal(generated.status, 0, `generate: ${Arr.join(generated.lines, "; ")}`)
			const drafted = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
			assert.equal(drafted.status, 0, `migrate new: ${Arr.join(drafted.lines, "; ")}`)
			const applied = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
			assert.equal(applied.status, 0, `migrate: ${Arr.join(applied.lines, "; ")}`)
			const q = (sql: string) => rows(member, database, sql)
			if (Arr.isReadonlyArrayNonEmpty(ls)) {
				yield* q(
					`INSERT INTO "${root}"."Line" (id, text, low, high) VALUES ${Arr.join(Arr.map(ls, insertOf), ", ")}`
				)
			}
			const read = yield* generatedReads(
				dir,
				"lines.schema.g.js",
				["rests", "startingWith", "halves", "pieces", "tokens", "series", "steps"],
				member,
				database
			)
			const statement = (name: string): string => read(name).statement.text
			const restsRead = yield* q(
				`SELECT id, to_json(rest)::text FROM (${statement("rests")}) AS r ORDER BY id`
			)
			assert.deepEqual(
				restsRead,
				Arr.flatMap(ls, (l) => Arr.map(restOf(l.text, "a/"), (rest) => `${l.id}|${json(rest)}`)),
				"rests: the text past `a/` where it starts with it, none elsewhere"
			)
			for (const prefix of prefixes) {
				const filtered = yield* q(
					`SELECT id FROM (${Str.replaceAll("$1", `('${prefix}')`)(statement("startingWith"))}) AS r ORDER BY id`
				)
				assert.deepEqual(
					filtered,
					Arr.flatMap(ls, (l) => (restOf(l.text, prefix).length > 0 ? [String(l.id)] : [])),
					`startingWith ${json(prefix)}: a rest bound to nothing filters the lines`
				)
			}
			const halvesRead = yield* q(
				`SELECT id, to_json(before)::text, to_json(after)::text FROM (${statement("halves")}) AS r ORDER BY id`
			)
			assert.deepEqual(
				halvesRead,
				Arr.flatMap(ls, (l) =>
					Arr.map(
						halvesOf(l.text, "/"),
						([before, after]) => `${l.id}|${json(before)}|${json(after)}`
					)
				),
				"halves: the text before and after its last `/`, none where it holds none"
			)
			const piecesRead = yield* q(
				`SELECT id, at, to_json(piece)::text FROM (${statement("pieces")}) AS r ORDER BY id, at`
			)
			assert.deepEqual(
				piecesRead,
				Arr.flatMap(ls, (l) =>
					Arr.map(piecesOf(l.text, ","), (piece, at) => `${l.id}|${at}|${json(piece)}`)
				),
				"pieces: n commas n + 1 pieces from place 0, the empty text one empty piece"
			)
			const tokensRead = yield* q(
				`SELECT id, at, to_json(token)::text FROM (${statement("tokens")}) AS r ORDER BY id, at`
			)
			assert.deepEqual(
				tokensRead,
				Arr.flatMap(ls, (l) =>
					Arr.map(tokensOf(l.text), (token, at) => `${l.id}|${at}|${json(token)}`)
				),
				"tokens: the collapsed text's tokens from place 0, none of whitespace alone"
			)
			const seriesRead = yield* q(
				`SELECT id, at FROM (${statement("series")}) AS r ORDER BY id, at`
			)
			assert.deepEqual(
				seriesRead,
				Arr.flatMap(ls, (l) => Arr.map(seriesOf(l.low, l.high), (at) => `${l.id}|${at}`)),
				"series: each integer from low to high, none where low lies above high"
			)
			const stepsRead = yield* q(`SELECT id, at FROM (${statement("steps")}) AS r ORDER BY id, at`)
			assert.deepEqual(
				stepsRead,
				Arr.flatMap(ls, (l) =>
					Arr.map(seriesOf(l.low, Math.min(l.high, 99)), (at) => `${l.id}|${at}`)
				),
				"steps: the derived relation over a series, read by a program, its body unfolded"
			)
		})
	)

export const eachBuiltinAnswersItsRowsOnPostgres = property.exhaust(
	finite((source) => source.draw(element(situations))),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [...situations] satisfies ReadonlyArray<Reached<Situation>>,
		check:
			({ db, checkout }, c: Case<Situation>) =>
			(which) =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const clone = yield* db
						yield* dropRoles(clone.member, clone.name, root)
						yield* sequence(checkoutRoot, clone.member, clone.name, drawn[which]).pipe(
							Effect.ensuring(dropRoles(clone.member, clone.name, root))
						)
						c.note(which)
					})
				),
		oracle: { kind: "second-implementation", name: "each builtin over the rows in JavaScript" },
		box: "rest, rest as a filter, splitLast, split, tokens and series over lines of every edge and over no line",
		kept: [],
		kills: [
			{
				file: "compiler/plan/src/Grizzle/Plan/Project.idr",
				original:
					'      placed pieceName (ECase ((EBinOp OpEq x (builtinText ""), EArray (TyBuiltin TText) [builtinText ""]) ::: [])',
				replacement:
					'      placed pieceName (ECase ((EBinOp OpEq x (builtinText ""), ELit (LitEmptyArray (TyBuiltin TText))) ::: [])',
				why: "The empty text splits into no piece, where JavaScript's split reads one empty piece."
			},
			{
				file: "compiler/plan/src/Grizzle/Plan/Project.idr",
				original: "(builtinFn FnSubstr [x, EBinOp OpAdd (EBinOp OpSub len i) (builtinInt 2)])",
				replacement: "(builtinFn FnSubstr [x, EBinOp OpAdd (EBinOp OpSub len i) (builtinInt 1)])",
				why: "A split at the last separator keeps the separator in its after part."
			}
		]
	}
)
