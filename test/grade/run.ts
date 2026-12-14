/**
 * GRADE, CUTOVER-3's one rehearsal of one PostgreSQL 19 database holding three independent installations, qti (PS-1280's
 * timeback history, converted with its data), metis and analytics (fresh Next installs), on synthetic populated data
 * only:
 *
 *   node test/grade/run.ts <run directory> <status directory> <sealed migrations/qti> <grizzle main worktree>
 *
 * Its cases (mechanics.ts, crossing.ts, next.ts) each name the lane that owns them: GRADE's run on PostgreSQL 19 and
 * the sealed v1 catalog alone; CUTOVER-CONVERT's drive the crossing (crossing/cross.sh in the main worktree);
 * C-MAIN+NEXT-TOOLS's, MIGRATE-GATE's, GENERATIONS's, CLOCK's and NEXT-RUN's drive the packed public command line and
 * the applications' programs. A case runs when every case it needs passed; otherwise it is not reached, naming the need.
 * A case that runs passes with what it measured or is RED with its exact error and its owner. Each case's commands are
 * logged under the run directory's logs/. The verdicts go to <status directory>/status.txt and status-<commit>.txt; the
 * run writes <run directory>/verdict last ("pass" only when every case passed) and drops every database and role it
 * made, whatever ended it.
 */

import { DevtoolFailure } from "@bjornpagen/devtools/devtool"
import { runDevtool } from "@bjornpagen/devtools/run"
import {
	Array as Arr,
	Cause,
	Config,
	Console,
	Effect,
	FileSystem,
	Path,
	String as Str
} from "effect"
import { exec, fail, oneLine, repository, type Run } from "#test/e2e/harness.ts"
import { type Context, type GradeCase } from "#test/grade/cases.ts"
import { lockCases } from "#test/grade/locks.ts"
import { mechanicsCases } from "#test/grade/mechanics.ts"
import { throughComponents } from "#test/grade/next.ts"
import { session, timed } from "#test/grade/pg.ts"

type Outcome =
	| { readonly tag: "Passed"; readonly detail: string; readonly ms: number }
	| { readonly tag: "Red"; readonly detail: string; readonly ms: number }
	| { readonly tag: "NotReached"; readonly need: string }

/** The table's own fault: a name twice, or a need naming no earlier case. */
const tableFault = (cases: ReadonlyArray<GradeCase>): string | undefined => {
	const seen = new Set<string>()
	for (const c of cases) {
		if (seen.has(c.name)) {
			return `the case ${c.name} is declared twice`
		}
		const unknown = Arr.filter(c.needs, (n) => !seen.has(n))
		if (Arr.isArrayNonEmpty(unknown)) {
			return `the case ${c.name} needs ${Arr.join(unknown, ", ")}, no earlier case`
		}
		seen.add(c.name)
	}
	return undefined
}

const statusLine = (c: GradeCase, o: Outcome): string => {
	switch (o.tag) {
		case "Passed":
			return `PASS        ${c.name} [${c.owner}] ${o.ms} ms  ${o.detail}`
		case "Red":
			return `RED         ${c.name} [${c.owner}] ${o.ms} ms  ${o.detail}`
		case "NotReached":
			return `NOT-REACHED ${c.name} [${c.owner}]  needs ${o.need}, which did not pass`
	}
}

/** Drops every database and role a run of key `key` made: grizzle_grade_<key>_* and g<key6>*. */
const sweep = (ctx: Context) =>
	Effect.scoped(
		Effect.gen(function* () {
			const s = yield* session(ctx.server, "postgres", ctx.server.superuser)
			const dbs = yield* s.rows("SELECT datname FROM pg_database WHERE starts_with(datname, $1)", [
				`grizzle_grade_${ctx.run.key}_`
			])
			yield* Effect.forEach(dbs, ([d]) =>
				s.run(`DROP DATABASE IF EXISTS "${String(d)}" WITH (FORCE)`, [])
			)
			const roles = yield* s.rows(
				"SELECT rolname FROM pg_roles WHERE starts_with(rolname, $1) ORDER BY pg_has_role(rolname, 'MEMBER') DESC, rolcanlogin DESC",
				[`g${Str.slice(0, 6)(ctx.run.key)}`]
			)
			yield* Effect.forEach(roles, ([r]) => s.run(`DROP ROLE IF EXISTS "${String(r)}"`, []))
			return `${dbs.length} databases, ${roles.length} roles dropped`
		})
	).pipe(Effect.orElseSucceed(() => "the sweep found no server"))

const main = Effect.gen(function* () {
	const fs = yield* FileSystem.FileSystem
	const path = yield* Path.Path
	const [dirArg, statusArg, sealedArg, crossingArg, ...rest] = yield* Effect.sync(
		(): ReadonlyArray<string> => process.argv.slice(2)
	)
	if (
		dirArg === undefined ||
		statusArg === undefined ||
		sealedArg === undefined ||
		crossingArg === undefined ||
		Arr.isArrayNonEmpty(rest)
	) {
		return yield* fail(
			"node test/grade/run.ts <run directory> <status directory> <sealed migrations/qti> <grizzle main worktree>"
		)
	}
	const repo = path.resolve(import.meta.dirname, "..", "..")
	const dir = path.resolve(dirArg)
	const statusDir = path.resolve(statusArg)
	const runtime = yield* Config.String("XDG_RUNTIME_DIR")
	const superuser = yield* Config.String("USER")
	const run: Run = {
		repo,
		dir,
		key: path.basename(dir),
		packs: `${dir}/packs`,
		logs: `${dir}/logs`,
		socket: `${runtime}/postgresql`,
		superuser,
		path: yield* Config.String("PATH"),
		home: yield* Config.String("HOME")
	}
	const ctx: Context = {
		run,
		server: { socket: run.socket, superuser },
		sealed: path.resolve(sealedArg),
		crossing: path.resolve(crossingArg)
	}
	const io = (d: string) => (e: { readonly message: string }) =>
		DevtoolFailure.make({ detail: `${d}: ${e.message}` })
	yield* fs.remove(dir, { recursive: true, force: true }).pipe(Effect.mapError(io(dir)))
	yield* Effect.forEach([run.packs, run.logs, statusDir], (d) =>
		fs.makeDirectory(d, { recursive: true }).pipe(Effect.mapError(io(d)))
	)
	const head = yield* exec(run, "head", repository, "git", ["log", "-1", "--format=%H %s"])
	const crossingHead = yield* exec(
		run,
		"head",
		{ side: "consumer", dir: ctx.crossing, database: "postgres" },
		"git",
		["log", "-1", "--format=%H"]
	)
	const commit = Str.slice(0, 12)(head.stdout)
	const cases: ReadonlyArray<GradeCase> = [
		...mechanicsCases(ctx),
		...lockCases(ctx),
		...throughComponents(ctx)
	]
	const fault = tableFault(cases)
	if (fault !== undefined) {
		return yield* fail(`GRADE's case table is malformed: ${fault}`)
	}
	yield* sweep(ctx)
	const outcomes = new Map<string, Outcome>()
	const lines: Array<string> = []
	for (const c of cases) {
		const blocked = Arr.findFirst(c.needs, (n) => outcomes.get(n)?.tag !== "Passed")
		const outcome: Outcome =
			blocked._tag === "Some"
				? { tag: "NotReached", need: blocked.value }
				: yield* c.body.pipe(
						Effect.map((detail) => ({ tag: "Passed" as const, detail })),
						Effect.catchTag("DevtoolFailure", (e) =>
							Effect.succeed({ tag: "Red" as const, detail: e.detail })
						),
						Effect.catchCause((cause) =>
							Effect.succeed({
								tag: "Red" as const,
								detail: `a defect, not the case's verdict: ${cause.pipe(Cause.pretty, oneLine)}`
							})
						),
						timed,
						Effect.map(([ran, ms]): Outcome => ({ ...ran, ms }))
					)
		outcomes.set(c.name, outcome)
		const line = statusLine(c, outcome)
		lines.push(line)
		yield* Console.log(line)
	}
	const swept = yield* sweep(ctx)
	const count = (tag: Outcome["tag"]) =>
		Arr.filter(cases, (c) => outcomes.get(c.name)?.tag === tag).length
	const passed = count("Passed")
	const owners = Arr.dedupe(
		Arr.map(
			Arr.filter(cases, (c) => outcomes.get(c.name)?.tag !== "Passed"),
			(c) => c.owner
		)
	)
	const text = `GRADE of next ${Str.trim(head.stdout)}\ncrossing at main ${Str.trim(crossingHead.stdout)} (${ctx.crossing}), sealed v1 ${ctx.sealed}\nrun directory ${dir}, logs ${run.logs}\n${Arr.join(lines, "\n")}\n${passed} passed, ${count("Red")} red, ${count("NotReached")} not reached, of ${cases.length} cases; owners of the rest: ${Arr.join(owners, ", ")}; ${swept}\n`
	yield* fs
		.writeFileString(`${statusDir}/status-${commit}.txt`, text)
		.pipe(Effect.mapError(io("status")))
	yield* fs.writeFileString(`${statusDir}/status.txt`, text).pipe(Effect.mapError(io("status")))
	const all = passed === cases.length
	yield* fs
		.writeFileString(
			`${dir}/verdict`,
			`${all ? "pass" : "fail"} ${passed} of ${cases.length} cases passed\n`
		)
		.pipe(Effect.mapError(io("verdict")))
	return all ? 0 : 1
})

runDevtool(main)
