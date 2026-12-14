import { Array as Arr, Effect, Option, String as Str } from "effect"
import { type Database, databaseName, psql } from "#oracle/databases.ts"
import { isArray, isObject, type Json, member, parseJson } from "#oracle/json.ts"
import { checked } from "#oracle/process.ts"

/**
 * Plan assertions over every statement a side's host ran: each statement PostgreSQL logged on the side's cluster
 * (log_statement = all, read from the cluster's journal), planned generically (EXPLAIN (GENERIC_PLAN, VERBOSE), under
 * plan_cache_mode = force_generic_plan, as every program statement is planned) on the populated, ANALYZEd database,
 * with pg_plan_advice loaded: no Seq Scan of an installation's table, no SubPlan (a sub-plan run per walked row), and
 * no advice item the planner reports unapplied or malformed. Each violation is a line naming the side, the statement
 * and the node.
 */

/** A statement a cluster ran, and the plan advice its session had set when it ran (the empty text where none). */
interface Logged {
	readonly statement: string
	readonly advice: string
}

/** The backend process id a log line carries (`[pid]` after its timestamp), or the empty text. */
const pidOf = (line: string): string => {
	const open = Str.indexOf(" [")(line)
	const close = Str.indexOf("] ")(line)
	return Option.isSome(open) && Option.isSome(close) && close.value > open.value
		? Str.slice(open.value + 2, close.value)(line)
		: ""
}

/** The first parameter's text of a `DETAIL:  Parameters: $1 = '...'` line, its doubled quotes undone. */
const firstParameter = (line: string): Option.Option<string> => {
	const at = Str.indexOf("Parameters: $1 = '")(line)
	if (Option.isNone(at)) {
		return Option.none()
	}
	const rest = Str.slice(at.value + "Parameters: $1 = '".length)(line)
	let out = ""
	for (let i = 0; i < rest.length; i++) {
		const ch = rest[i] ?? ""
		if (ch === "'") {
			if (rest[i + 1] === "'") {
				out += "'"
				i++
			} else {
				return Option.some(out)
			}
		} else {
			out += ch
		}
	}
	return Option.none()
}

/**
 * The statements of a cluster's journal, each `statement:` or `execute <name>:` log entry with its continuation lines
 * joined, and the plan advice its session had set when it ran: each session's (by its backend pid) last
 * `set_config('pg_plan_advice.advice', $1, ...)`, its value read from the parameters the log states beside it.
 */
export const loggedOf = (journal: string): ReadonlyArray<Logged> => {
	const out: Array<Logged> = []
	const advice = new Map<string, string>()
	let current: Option.Option<{ readonly pid: string; readonly text: string }> = Option.none()
	let setting: Option.Option<string> = Option.none()
	const flush = () => {
		if (Option.isSome(current)) {
			out.push({ statement: current.value.text, advice: advice.get(current.value.pid) ?? "" })
		}
		current = Option.none()
	}
	for (const line of Str.split(journal, "\n")) {
		const statement = Str.indexOf("LOG:  statement: ")(line)
		const execute = Str.indexOf("LOG:  execute ")(line)
		if (Option.isSome(statement)) {
			flush()
			setting = Option.none()
			current = Option.some({
				pid: pidOf(line),
				text: Str.slice(statement.value + "LOG:  statement: ".length)(line)
			})
		} else if (Option.isSome(execute)) {
			flush()
			const rest = Str.slice(execute.value + "LOG:  execute ".length)(line)
			const colon = Str.indexOf(": ")(rest)
			const text = Option.isSome(colon) ? Str.slice(colon.value + 2)(rest) : rest
			setting = Str.includes("'pg_plan_advice.advice'")(text)
				? Option.some(pidOf(line))
				: Option.none()
			current = Option.some({ pid: pidOf(line), text })
		} else if (
			Str.includes(":  ")(line) &&
			!Str.startsWith(" ")(line) &&
			!Str.startsWith("\t")(line)
		) {
			flush()
			const value = firstParameter(line)
			if (Option.isSome(setting) && Option.isSome(value)) {
				advice.set(setting.value, value.value)
			}
			setting = Option.none()
		} else if (Option.isSome(current)) {
			current = Option.some({ pid: current.value.pid, text: `${current.value.text}\n${line}` })
		}
	}
	flush()
	return out
}

/** The statements of a cluster's journal, in order (loggedOf, without the advice). */
export const statementsOf = (journal: string): ReadonlyArray<string> =>
	Arr.map(loggedOf(journal), (logged) => logged.statement)

/**
 * Whether a logged statement is one a host's program ran: a query or a write that names a table of an installation's
 * own schema (its quoted schema name, as the compiler prints every name), never a session's setup or a catalog read.
 */
const isProgram = (statement: string, schemas: ReadonlyArray<string>): boolean => {
	const head = Str.toLowerCase(Str.trim(statement))
	return (
		Arr.some(["select", "with", "insert", "update", "delete", "call"], (word) =>
			Str.startsWith(word)(head)
		) && Arr.some(schemas, (schema) => Str.includes(`"${schema}".`)(statement))
	)
}

/** Whether an advice report's text says an item went unapplied or was malformed. */
const adviceFailed = (text: string): boolean =>
	Arr.some(["not matched", "failed", "conflict", "invalid", "error"], (word) =>
		Str.includes(word)(Str.toLowerCase(text))
	)

/** A plan node's member `key` as text, where it is one; else "?". */
const textAt = (node: Json, key: string): string =>
	Option.match(member(node, key), {
		onNone: () => "?",
		onSome: (v) => (typeof v === "string" ? v : "?")
	})

/** Every violation a plan's nodes hold, by node, depth first. */
const violationsOf = (plan: Json, schemas: ReadonlyArray<string>): ReadonlyArray<string> => {
	const out: Array<string> = []
	const walk = (node: Json): void => {
		const type = member(node, "Node Type")
		const schema = member(node, "Schema")
		const parent = member(node, "Parent Relationship")
		if (
			Option.contains(type, "Seq Scan") &&
			Option.isSome(schema) &&
			typeof schema.value === "string" &&
			Arr.contains(schemas, schema.value)
		) {
			out.push(`a Seq Scan of ${textAt(node, "Relation Name")}`)
		}
		if (Option.contains(parent, "SubPlan")) {
			out.push(`a SubPlan under ${textAt(node, "Node Type")}`)
		}
		if (isObject(node)) {
			for (const [key, value] of node.members) {
				if (Str.includes("Advice")(key) && typeof value === "string" && adviceFailed(value)) {
					out.push(`advice ${key}: ${value}`)
				}
			}
		}
		const children = member(node, "Plans")
		if (Option.isSome(children) && isArray(children.value)) {
			for (const child of children.value.items) {
				walk(child)
			}
		}
	}
	if (isArray(plan)) {
		for (const item of plan.items) {
			walk(member(item, "Plan").pipe(Option.getOrElse(() => item)))
			if (isObject(item)) {
				for (const [key, value] of item.members) {
					if (Str.includes("Advice")(key) && typeof value === "string" && adviceFailed(value)) {
						out.push(`advice ${key}: ${value}`)
					}
				}
			}
		}
	}
	return out
}

/**
 * The installations' own schemas of a database: every schema but PostgreSQL's and the installations' internals
 * (`__grizzle_<root>`), whose tables are the runtime's own bookkeeping.
 */
const schemasSql = `select nspname from pg_namespace where nspname not in ('pg_catalog', 'information_schema', 'pg_toast', 'public') and nspname not like 'pg\\_%' and nspname not like '\\_\\_grizzle\\_%' order by nspname collate "C"`

/**
 * The plan assertions of one side: its cluster's logged statements since `since` (a journalctl time, the workloads'
 * start), each distinct one of an installation's planned generically on the ANALYZEd database. Its violations, a
 * line each; how many statements it planned; and each violating statement whole, with its advice and its plan.
 */
export const planAssertions = Effect.fn("planAssertions")(function* (
	role: string,
	cluster: string,
	at: Database,
	account: string,
	run: string,
	since: string
) {
	yield* psql(at, account, databaseName, ["-c", "analyze"], run)
	const journal = yield* checked(
		`read ${cluster}'s statements`,
		"journalctl",
		["--user", "-u", `postgres@${cluster}`, "-o", "cat", "--no-pager", "--since", since],
		{ cwd: run, env: {} }
	)
	const schemas = Arr.filter(
		Str.split((yield* psql(at, account, databaseName, ["-c", schemasSql], run)).stdout, "\n"),
		Str.isNonEmpty
	)
	const statements = Arr.dedupeWith(
		Arr.filter(loggedOf(journal.stdout), (logged) => isProgram(logged.statement, schemas)),
		(a: Logged, b: Logged) => a.statement === b.statement && a.advice === b.advice
	)
	const lines: Array<string> = []
	const flagged: Array<string> = []
	for (const { statement, advice } of statements) {
		const explained = yield* psql(
			at,
			account,
			databaseName,
			[
				"-c",
				`set pg_plan_advice.advice = '${Str.replaceAll("'", "''")(advice)}'`,
				"-c",
				"set plan_cache_mode = force_generic_plan",
				"-c",
				`explain (generic_plan, verbose, format json) ${statement}`
			],
			run
		).pipe(Effect.option)
		const plan = Option.flatMap(explained, (ran) => parseJson(ran.stdout))
		if (Option.isNone(plan)) {
			continue
		}
		const violations = violationsOf(plan.value, schemas)
		for (const violation of violations) {
			lines.push(
				`the ${role}'s plan of ${Str.slice(0, 120)(Str.replaceAll("\n", " ")(statement))}: ${violation}`
			)
		}
		if (violations.length > 0) {
			flagged.push(
				`-- ${Arr.join(violations, "; ")}\n-- under the advice: ${advice}\n${statement};\n-- its generic plan:\n${Option.match(explained, { onNone: () => "", onSome: (ran) => ran.stdout })}`
			)
		}
	}
	return { violations: lines, planned: statements.length, flagged }
})
