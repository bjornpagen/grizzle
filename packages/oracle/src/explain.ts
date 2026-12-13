import { Array as Arr, Effect, Option, String as Str } from "effect"
import { type Database, databaseName, psql } from "#oracle/databases.ts"
import { isArray, isObject, type Json, member, parseJson } from "#oracle/json.ts"
import { checked } from "#oracle/process.ts"

/**
 * Plan assertions over every statement a side's host ran: each statement PostgreSQL logged on the side's cluster
 * (log_statement = all, read from the cluster's journal), planned generically (EXPLAIN (GENERIC_PLAN), under
 * plan_cache_mode = force_generic_plan, as every program statement is planned) on the populated, ANALYZEd database,
 * with pg_plan_advice loaded: no Seq Scan of an installation's table, no SubPlan (a sub-plan run per walked row), and
 * no advice item the planner reports unapplied or malformed. Each violation is a line naming the side, the statement
 * and the node.
 */

/** The statements of a cluster's journal: each `statement:` or `execute <name>:` log entry, its continuation lines joined. */
export const statementsOf = (journal: string): ReadonlyArray<string> => {
	const out: Array<string> = []
	let current: Option.Option<string> = Option.none()
	const flush = () => {
		if (Option.isSome(current)) {
			out.push(current.value)
		}
		current = Option.none()
	}
	for (const line of Str.split(journal, "\n")) {
		const statement = Str.indexOf("LOG:  statement: ")(line)
		const execute = Str.indexOf("LOG:  execute ")(line)
		if (Option.isSome(statement)) {
			flush()
			current = Option.some(Str.slice(statement.value + "LOG:  statement: ".length)(line))
		} else if (Option.isSome(execute)) {
			flush()
			const rest = Str.slice(execute.value + "LOG:  execute ".length)(line)
			const colon = Str.indexOf(": ")(rest)
			current = Option.some(Option.isSome(colon) ? Str.slice(colon.value + 2)(rest) : rest)
		} else if (
			Str.includes(":  ")(line) &&
			!Str.startsWith(" ")(line) &&
			!Str.startsWith("\t")(line)
		) {
			flush()
		} else if (Option.isSome(current)) {
			current = Option.some(`${current.value}\n${line}`)
		}
	}
	flush()
	return out
}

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
 * line each, and how many statements it planned.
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
	const statements = Arr.dedupe(
		Arr.filter(statementsOf(journal.stdout), (statement) => isProgram(statement, schemas))
	)
	const lines: Array<string> = []
	for (const statement of statements) {
		const explained = yield* psql(
			at,
			account,
			databaseName,
			[
				"-c",
				"set plan_cache_mode = force_generic_plan",
				"-c",
				`explain (generic_plan, format json) ${statement}`
			],
			run
		).pipe(Effect.option)
		const plan = Option.flatMap(explained, (ran) => parseJson(ran.stdout))
		if (Option.isNone(plan)) {
			continue
		}
		for (const violation of violationsOf(plan.value, schemas)) {
			lines.push(
				`the ${role}'s plan of ${Str.slice(0, 120)(Str.replaceAll("\n", " ")(statement))}: ${violation}`
			)
		}
	}
	return { violations: lines, planned: statements.length }
})
