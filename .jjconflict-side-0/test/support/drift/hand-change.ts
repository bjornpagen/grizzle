/**
 * The hand changes an operator makes to an installed schema between migrations, one tagged union (HandChange) whose
 * arms each carry exactly the names they change, read from the catalog where the change is made. A hand change persists
 * across every migrate until its repair runs, and the drift check names it by facts its arm states (changeFacts),
 * matched as an exact set: every mismatch the check reports is one fact of the change, and every fact of it is reported
 * once.
 *
 * - `grant`: TRUNCATE on a table of the schema granted to a role of the installation, which no snapshot grants.
 * - `default`: the migration identity's default privilege, in the schema, of TRUNCATE on the tables it creates later
 *   granted to such a role; so each table a later migration creates in the schema holds that grant too.
 * - `disabled trigger`: an immutability guard of a table of the schema disabled, an operator's `ALTER TABLE … DISABLE
 *   TRIGGER`, which PostgreSQL lets a table's owner run in production and which the drift check reports (pg_trigger
 *   tgenabled). This is the one module whose SQL text names DISABLE TRIGGER: the toolchain's lint
 *   (testing/no-trigger-switch) refuses it, and session_replication_role, the same switch, in every other test source,
 *   so no fixture lifts a guard or a capture by them, and a state no production path reaches stays unwritable.
 * - `function body`: a function of the installation's internals schema (core/identity.ts internalsSchema), of any
 *   language and body, created again under its own header with its
 *   body edited: a body PostgreSQL stores as text (pg_proc.prosrc) with a comment line added before it, a body it parses
 *   (pg_proc.prosqlbody, `RETURN <expr>`) returning COALESCE(<expr>, NULL), the same value.
 * - `constant`: a constant function the snapshot does not name created in the schema.
 * - `policy`: a permissive policy on a table of the schema naming a role of the installation, whose predicate reads a
 *   column of the table, which PostgreSQL then refuses to drop or retype under it (2BP01, 0A000).
 */

import { assert, defined, nonEmpty } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, Formatter, Option, String as Str } from "effect"
import type { DriftMismatch } from "#adapter/admission/drift.ts"
import { type InstallationKey, internalsSchema } from "#compiler/core/identity.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { trusted } from "#compiler/core/trusted.ts"
import { immutableTriggerName, truncateTriggerName } from "#compiler/physical/ddl/immutable.ts"
import { innerIdent, qualifiedIdent } from "#compiler/physical/obligations/graph.ts"
import type { AlterTableAction, GuardBracket, ObjectName, SqlStatement } from "#compiler/sql/ast.ts"
import { pickFrom } from "#test/support/pick.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** The statement disabling the trigger `trigger` of `table`, as an operator types it, each name quoted. */
export const triggerDisabled = (table: ObjectName, trigger: string): string =>
	`ALTER TABLE ${quoteIdent(table.schema)}.${quoteIdent(table.name)} DISABLE TRIGGER ${quoteIdent(trigger)}`

/** The hand changes' arms, in draw order. */
export const handChangeKinds = [
	"grant",
	"default",
	"disabled trigger",
	"function body",
	"constant",
	"policy"
] as const
export type HandChangeKind = (typeof handChangeKinds)[number]

/** A hand change made in an installed schema, each arm with the names it changes. */
export type HandChange =
	| { readonly kind: "grant"; readonly table: ObjectName; readonly role: string }
	| {
			readonly kind: "default"
			readonly schema: string
			readonly owner: string
			readonly role: string
			/** The tables the migrations since the hand change created in the schema, each of which the default privilege reaches,
			 * under the names later migrations left them, none a later migration dropped. */
			readonly reached: ReadonlyArray<ObjectName>
	  }
	| { readonly kind: "disabled trigger"; readonly table: ObjectName; readonly trigger: string }
	| {
			readonly kind: "function body"
			readonly function: ObjectName
			/** The form PostgreSQL stores its body in: text (pg_proc.prosrc) or parsed (pg_proc.prosqlbody). */
			readonly body: FunctionBody
			/** Its definition as PostgreSQL deparses it where the hand change was made: what the repair creates again. */
			readonly definition: string
	  }
	| { readonly kind: "constant"; readonly function: ObjectName }
	| {
			readonly kind: "policy"
			readonly table: ObjectName
			/** The column its predicate reads, so a migration that drops or retypes it meets the policy. */
			readonly column: string
			readonly policy: string
			readonly role: string
	  }

/** The privilege every privilege hand change grants: one no installation grants any role on a table. */
const granted = "TRUNCATE"

/** The name of the constant and the policy a hand change creates, which no installation names. */
const strayName = "__planted_by_hand"

const qualified = (n: ObjectName): string => `${quoteIdent(n.schema)}.${quoteIdent(n.name)}`

/** The rows of a catalog read of text columns, which must hold one at least. */
const textRows = (
	rows: ReadonlyArray<ReadonlyArray<unknown>>,
	what: string
): Arr.NonEmptyReadonlyArray<ReadonlyArray<string>> =>
	nonEmpty(trusted<ReadonlyArray<ReadonlyArray<string>>>(rows), what)

const column = (row: ReadonlyArray<string>, i: number): string => defined(row[i], "a column read")

/** The ordinary tables of `schema`, by name. */
const tablesQuery =
	"SELECT c.relname::text FROM pg_catalog.pg_class AS c JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace WHERE n.nspname = $1::text AND c.relkind = 'r' ORDER BY 1"

/** The ordinary columns of the ordinary tables of `schema`, by table and column. */
const columnsQuery =
	"SELECT c.relname::text, a.attname::text FROM pg_catalog.pg_attribute AS a JOIN pg_catalog.pg_class AS c ON c.oid = a.attrelid JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace WHERE n.nspname = $1::text AND c.relkind = 'r' AND a.attnum > 0 AND NOT a.attisdropped AND a.attgenerated = '' ORDER BY 1, 2"

/** The installation's roles that log in to nothing: each NOLOGIN role whose name its schema's word leads. */
const rolesQuery =
	"SELECT r.rolname::text FROM pg_catalog.pg_roles AS r WHERE starts_with(r.rolname, $1::text || '__') AND NOT r.rolcanlogin ORDER BY 1"

/**
 * The enabled immutability guards of the tables of `schema` ($2, their names), by table and trigger: the triggers a
 * disabled one changes no row a migration or a write keeps, since no write updates or removes a closed row.
 */
const triggersQuery =
	"SELECT c.relname::text, t.tgname::text FROM pg_catalog.pg_trigger AS t JOIN pg_catalog.pg_class AS c ON c.oid = t.tgrelid JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace WHERE n.nspname = $1::text AND t.tgname = ANY ($2::text[]) AND t.tgenabled = 'O' ORDER BY 1, 2"

/** The form PostgreSQL stores a function's body in: its text (pg_proc.prosrc), or the tree it parsed
 * (pg_proc.prosqlbody), its prosrc empty. */
type FunctionBody = "text" | "parsed"

/** The functions of `schema`, of every language, with the form of their bodies (FunctionBody) and their definitions, by
 * name. */
const functionsQuery =
	"SELECT p.proname::text, CASE WHEN p.prosrc = '' THEN 'parsed' ELSE 'text' END, pg_catalog.pg_get_functiondef(p.oid)::text FROM pg_catalog.pg_proc AS p JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace WHERE n.nspname = $1::text AND p.prokind = 'f' ORDER BY 1"

/** The owner of `schema`: the migration identity, which creates every object a migration adds to it. */
const ownerQuery =
	"SELECT n.nspowner::regrole::text FROM pg_catalog.pg_namespace AS n WHERE n.nspname = $1::text"

/**
 * `definition`, a function's as PostgreSQL deparses it (ruleutils.c pg_get_functiondef), with its body edited by its
 * form: a text body, which follows `AS <tag>` with its tag `$function` and `x`s then `$`, with a comment line added
 * before it; a parsed one, which follows `RETURN `, its expression returned through COALESCE(<expr>, NULL), whose
 * deparse is another text of the same value.
 */
export const editedDefinition = (definition: string, body: FunctionBody): string => {
	switch (body) {
		case "text": {
			const opener = "\nAS $function"
			const at = Str.indexOf(opener)(definition)
			assert.ok(Option.isSome(at), "a text body follows AS and its dollar-quote tag")
			const tagEnd = Str.indexOf("$")(Str.slice(at.value + opener.length)(definition))
			assert.ok(Option.isSome(tagEnd), "a dollar-quote tag ends in $")
			const cut = at.value + opener.length + tagEnd.value + 1
			return `${Str.slice(0, cut)(definition)}-- planted by hand\n${Str.slice(cut)(definition)}`
		}
		case "parsed": {
			const returned = "\nRETURN "
			const at = Str.indexOf(returned)(definition)
			assert.ok(Option.isSome(at), "a parsed body is RETURN and its expression")
			const cut = at.value + returned.length
			return `${Str.slice(0, cut)(definition)}COALESCE(${Str.trimEnd(Str.slice(cut)(definition))}, NULL)\n`
		}
	}
}

/**
 * Every hand change the installed schema `schema` holds a target for, by arm, in handChangeKinds' order, each arm's in its
 * targets' order: a grant of each table, a policy over each column, a disabled trigger of each immutability guard, a
 * body edit of each function its internals schema holds, a default privilege, each naming the role `grantee` picks among the
 * installation's, whose names its word `word` leads (none where it holds no role), and a stray constant. Read as the
 * cluster's superuser.
 */
export const handChangesOf = (
	key: InstallationKey,
	schema: string,
	word: string,
	grantee: number
) =>
	Effect.gen(function* () {
		const admin = (yield* Substrate).admin
		const read = (sql: string, params: ReadonlyArray<unknown>) =>
			Effect.map(admin.queryValues(sql, params), (rows) =>
				trusted<ReadonlyArray<ReadonlyArray<string>>>(rows)
			)
		const roles = yield* read(rolesQuery, [word])
		const tables = yield* read(tablesQuery, [schema])
		const columns = yield* read(columnsQuery, [schema])
		const guards = yield* read(triggersQuery, [schema, [immutableTriggerName, truncateTriggerName]])
		const functions = yield* read(functionsQuery, [internalsSchema(key)])
		const owner = column(defined((yield* read(ownerQuery, [schema]))[0], "the schema's owner"), 0)
		/** Each role-naming arm's hand changes over `rows`: none where the installation holds no role. */
		const naming = (
			rows: ReadonlyArray<ReadonlyArray<string>>,
			change: (row: ReadonlyArray<string>, role: string) => HandChange
		): ReadonlyArray<HandChange> =>
			roles.length === 0
				? []
				: Arr.map(rows, (row) =>
						change(row, column(pickFrom(textRows(roles, "a role"), grantee), 0))
					)
		const byArm: Readonly<Record<HandChangeKind, ReadonlyArray<HandChange>>> = {
			grant: naming(tables, (row, role) => ({
				kind: "grant",
				table: { schema, name: column(row, 0) },
				role
			})),
			default: naming([[owner]], (row, role) => ({
				kind: "default",
				schema,
				owner: column(row, 0),
				role,
				reached: []
			})),
			"disabled trigger": Arr.map(guards, (row) => ({
				kind: "disabled trigger",
				table: { schema, name: column(row, 0) },
				trigger: column(row, 1)
			})),
			"function body": Arr.map(functions, (row) => ({
				kind: "function body",
				function: { schema: internalsSchema(key), name: column(row, 0) },
				body: column(row, 1) === "parsed" ? "parsed" : "text",
				definition: column(row, 2)
			})),
			constant: [{ kind: "constant", function: { schema, name: strayName } }],
			policy: naming(columns, (row, role) => ({
				kind: "policy",
				table: { schema, name: column(row, 0) },
				column: column(row, 1),
				policy: strayName,
				role
			}))
		}
		return Arr.map(handChangeKinds, (kind) => byArm[kind])
	})

/**
 * The hand change `arm` and `target` pick among `hand changes` (handChangesOf): the arm among those holding a hand change `aimed` keeps, the
 * target among its hand changes kept; or, where no hand change is kept, among every arm holding a hand change, which the stray constant
 * always does.
 */
export const chosenChange = (
	changes: ReadonlyArray<ReadonlyArray<HandChange>>,
	aimed: (p: HandChange) => boolean,
	[arm, target]: readonly [number, number]
): HandChange => {
	const holding = (lists: ReadonlyArray<ReadonlyArray<HandChange>>) =>
		Arr.filter(lists, Arr.isReadonlyArrayNonEmpty)
	const kept = holding(Arr.map(changes, (each) => Arr.filter(each, aimed)))
	const arms = Arr.isReadonlyArrayNonEmpty(kept) ? kept : nonEmpty(holding(changes), "a change")
	return pickFrom(pickFrom(arms, arm), target)
}

/** The statements that hand change `p`, as the cluster's superuser. */
export const changeStatements = (p: HandChange): Arr.NonEmptyReadonlyArray<string> => {
	switch (p.kind) {
		case "grant":
			return [`GRANT ${granted} ON ${qualified(p.table)} TO ${quoteIdent(p.role)}`]
		case "default":
			return [
				`ALTER DEFAULT PRIVILEGES FOR ROLE ${quoteIdent(p.owner)} IN SCHEMA ${quoteIdent(p.schema)} GRANT ${granted} ON TABLES TO ${quoteIdent(p.role)}`
			]
		case "disabled trigger":
			return [triggerDisabled(p.table, p.trigger)]
		case "function body":
			return [editedDefinition(p.definition, p.body)]
		case "constant":
			return [
				`CREATE FUNCTION ${qualified(p.function)}() RETURNS integer[] LANGUAGE sql IMMUTABLE PARALLEL SAFE RETURN '{}'::integer[]`
			]
		case "policy":
			return [
				`CREATE POLICY ${quoteIdent(p.policy)} ON ${qualified(p.table)} AS PERMISSIVE FOR SELECT TO ${quoteIdent(p.role)} USING (${quoteIdent(p.column)} IS NOT NULL)`
			]
	}
}

/**
 * The statements that repair `p` wherever the migrations since its making left it: each undoes the hand change and what
 * it reached, so the drift check of the schema finds nothing of it after them. A default privilege's repair revokes it
 * and its grant on every table of the schema, which holds every table created since.
 */
export const repairStatements = (p: HandChange): Arr.NonEmptyReadonlyArray<string> => {
	switch (p.kind) {
		case "grant":
			return [`REVOKE ${granted} ON ${qualified(p.table)} FROM ${quoteIdent(p.role)}`]
		case "default":
			return [
				`ALTER DEFAULT PRIVILEGES FOR ROLE ${quoteIdent(p.owner)} IN SCHEMA ${quoteIdent(p.schema)} REVOKE ${granted} ON TABLES FROM ${quoteIdent(p.role)}`,
				`REVOKE ${granted} ON ALL TABLES IN SCHEMA ${quoteIdent(p.schema)} FROM ${quoteIdent(p.role)}`
			]
		case "disabled trigger":
			return [`ALTER TABLE ${qualified(p.table)} ENABLE TRIGGER ${quoteIdent(p.trigger)}`]
		case "function body":
			return [p.definition]
		case "constant":
			return [`DROP FUNCTION ${qualified(p.function)}()`]
		case "policy":
			return [`DROP POLICY ${quoteIdent(p.policy)} ON ${qualified(p.table)}`]
	}
}

/** One fact the drift check must report of a hand change: what it is, in words, and which mismatch reports it. */
interface ChangeFact {
	readonly what: string
	readonly reports: (m: DriftMismatch) => boolean
}

/** Whether `object`, a privilege fact's object as the check names it, is the table `table`. */
const namesTable = (object: string, table: ObjectName): boolean =>
	Str.endsWith(`.${quoteIdent(table.name)}`)(object) || Str.endsWith(`.${table.name}`)(object)

/** The unexpected privilege of `role` on `table` a grant of TRUNCATE leaves. */
const truncateOn = (table: ObjectName, role: string): ChangeFact => ({
	what: `role ${role} privilege ${granted} on ${table.schema}.${table.name}`,
	reports: (m) =>
		m.kind === "unexpected" &&
		m.fact.kind === "privilege" &&
		m.fact.role === role &&
		m.fact.privilege === granted &&
		namesTable(m.fact.object, table)
})

/** The facts the drift check reports of `p` where it survives, every one of them. */
export const changeFacts = (p: HandChange): Arr.NonEmptyReadonlyArray<ChangeFact> => {
	switch (p.kind) {
		case "grant":
			return [truncateOn(p.table, p.role)]
		case "default":
			return [
				{
					what: `default privilege ${granted} on tables in ${p.schema} to ${p.role}`,
					reports: (m) =>
						m.kind === "unexpected" &&
						m.fact.kind === "defaultPrivilege" &&
						m.fact.grant.grantee === p.role &&
						m.fact.grant.privilege === granted
				},
				...Arr.map(p.reached, (t) => truncateOn(t, p.role))
			]
		case "disabled trigger":
			return [
				{
					what: `trigger ${p.trigger} on ${p.table.name} disabled`,
					reports: (m) =>
						m.kind === "differs" &&
						m.subject.kind === "object" &&
						m.subject.object === innerIdent("trigger", p.table.schema, p.table.name, p.trigger)
				}
			]
		case "function body":
			switch (p.body) {
				case "text":
					return [
						{
							what: `the source of ${p.function.schema}.${p.function.name}`,
							reports: (m) =>
								m.kind === "source" &&
								m.function.schema === p.function.schema &&
								m.function.name === p.function.name
						}
					]
				case "parsed":
					return [
						{
							what: `the definition of ${p.function.schema}.${p.function.name}`,
							reports: (m) =>
								m.kind === "differs" &&
								m.subject.kind === "object" &&
								m.subject.object === qualifiedIdent("function", p.function.schema, p.function.name)
						}
					]
			}
		case "constant":
			return [
				{
					what: `the stray function ${p.function.name}`,
					reports: (m) =>
						m.kind === "unexpected" &&
						m.fact.kind === "object" &&
						m.fact.object === qualifiedIdent("function", p.function.schema, p.function.name)
				}
			]
		case "policy":
			return [
				{
					what: `policy ${p.policy} on ${p.table.name} naming ${p.role}`,
					reports: (m) =>
						m.kind === "unexpected" &&
						m.fact.kind === "policy" &&
						m.fact.policy === p.policy &&
						m.fact.role === p.role
				},
				{
					what: `the described policy ${p.policy} on ${p.table.name}`,
					reports: (m) =>
						m.kind === "unexpected" &&
						m.fact.kind === "object" &&
						m.fact.object === innerIdent("policy", p.table.schema, p.table.name, p.policy)
				}
			]
	}
}

/**
 * The faults of `mismatches` as the exact set of `facts`: each mismatch no fact reports, and each fact reported by no
 * mismatch or by more than one. None when the check reports the hand change's facts and nothing else.
 */
export const exactFaults = (
	mismatches: ReadonlyArray<DriftMismatch>,
	facts: ReadonlyArray<ChangeFact>
): ReadonlyArray<string> => [
	...Arr.flatMap(mismatches, (m): ReadonlyArray<string> =>
		Arr.some(facts, (f) => f.reports(m))
			? []
			: [`a mismatch no fact of the change reports: ${Formatter.format(m)}`]
	),
	...Arr.flatMap(facts, (f): ReadonlyArray<string> => {
		const n = Arr.filter(mismatches, f.reports).length
		return n === 1 ? [] : [`${f.what}: reported ${n} times`]
	})
]

/**
 * What one statement of a migration does to a hand change, as PostgreSQL runs it over the changed catalog: meets it, so
 * PostgreSQL refuses the statement; heals it, dropping or creating again what the hand change changed; or keeps it, under
 * the names the statement leaves it, a table it creates in a default privilege's schema among what the hand change reaches.
 */
type Next<P extends HandChange> =
	| { readonly kind: "refused"; readonly sqlstate: string }
	| { readonly kind: "healed" }
	| { readonly kind: "kept"; readonly change: P }

/**
 * What a migration does to a hand change, each statement in turn (fateOf): the first that meets or heals it decides. A hand change
 * met is refused with the hand change as the committed statements before the refusal leave it, which its repair names: a
 * transactional file's from its start, as its transaction rolls back, a no-transaction file's from the refused
 * statement on.
 */
export type Fate =
	| { readonly kind: "refused"; readonly sqlstate: string; readonly change: HandChange }
	| { readonly kind: "healed" }
	| { readonly kind: "survives"; readonly change: HandChange }

/** A migration's file as its fate reads it: whether it runs in one transaction, and its statements in order. */
export interface FateFile {
	readonly transaction: boolean
	readonly statements: ReadonlyArray<SqlStatement>
}

const sameName = (a: ObjectName, b: ObjectName): boolean =>
	a.schema === b.schema && a.name === b.name

/** What `s` does to the table `table` a hand change is on: drops it, renames it, or leaves it as it is. */
const tableAfter = (
	table: ObjectName,
	s: SqlStatement
): { readonly kind: "dropped" } | { readonly kind: "named"; readonly table: ObjectName } => {
	if (s.kind === "drop" && s.object === "TABLE" && sameName(s.name, table)) {
		return { kind: "dropped" }
	}
	if (s.kind === "rename" && s.object === "TABLE" && sameName(s.name, table)) {
		return { kind: "named", table: { schema: table.schema, name: s.to } }
	}
	return { kind: "named", table }
}

/**
 * What `s` does to the role `role` a hand change names: drops it, which PostgreSQL refuses (2BP01) while the change, a
 * privilege, a default privilege or a policy of the role, depends on it, since a migration's DROP ROLE drops nothing it
 * does not own (no DROP OWNED: that is uninstall's); renames it; or leaves it as it is.
 */
const roleAfter = (
	role: string,
	s: SqlStatement
): { readonly kind: "dropped" } | { readonly kind: "named"; readonly role: string } => {
	if (s.kind === "drop" && s.object === "ROLE" && s.name === role) {
		return { kind: "dropped" }
	}
	if (s.kind === "rename" && s.object === "ROLE" && s.name === role) {
		return { kind: "named", role: s.to }
	}
	return { kind: "named", role }
}

/**
 * Whether a bracket's `unguard` drops the guard `trigger` of `table`: one of its guards' names, on a table in its
 * scope, which its `reguard` then creates again enabled (sql/catalog.ts guardBracketBlock).
 */
const liftsGuard = (bracket: GuardBracket, table: ObjectName, trigger: string): boolean =>
	Arr.some(bracket.guards, (g) => g.name === trigger) &&
	(bracket.scope.kind === "tables"
		? Arr.some(bracket.scope.tables, (t) => sameName(t, table))
		: Arr.contains(bracket.scope.schemas, table.schema))

/**
 * What PostgreSQL refuses a migration's change of a column a policy's predicate reads by: a drop, 2BP01 (the policy
 * depends on the column); a retype, 0A000 (a column used in a policy definition).
 */
const policyRefusal = { dropColumn: "2BP01", alterColumnType: "0A000" } as const

/** A role's DROP ROLE refused while a hand change of the role depends on it (roleAfter). */
const roleHeld = { kind: "refused", sqlstate: "2BP01" } as const

type Arm<K extends HandChangeKind> = Extract<HandChange, { readonly kind: K }>

/** A hand change on a table and naming a role, kept under both names `s` leaves: healed where it drops the table,
 * refused where it drops the role (roleHeld). */
const onTableAndRole = <P extends Arm<"grant" | "policy">>(p: P, s: SqlStatement): Next<P> => {
	const table = tableAfter(p.table, s)
	const role = roleAfter(p.role, s)
	return table.kind === "dropped"
		? { kind: "healed" }
		: role.kind === "dropped"
			? roleHeld
			: { kind: "kept", change: { ...p, table: table.table, role: role.role } }
}

/** Each arm's step: what one statement does to a hand change of the arm. */
const follow: { readonly [K in HandChangeKind]: (p: Arm<K>, s: SqlStatement) => Next<Arm<K>> } = {
	grant: onTableAndRole,
	default: (p, s) => {
		const role = roleAfter(p.role, s)
		if (role.kind === "dropped") {
			return roleHeld
		}
		const made =
			s.kind === "createTable" ? [s.table] : s.kind === "createStoredTable" ? [s.name] : []
		const still = Arr.flatMap(p.reached, (t) => {
			const after = tableAfter(t, s)
			return after.kind === "dropped" ? [] : [after.table]
		})
		return {
			kind: "kept",
			change: {
				...p,
				role: role.role,
				reached: [...still, ...Arr.filter(made, (t) => t.schema === p.schema)]
			}
		}
	},
	"disabled trigger": (p, s) => {
		const table = tableAfter(p.table, s)
		return table.kind === "dropped" ||
			(s.kind === "dropTrigger" && sameName(s.table, p.table) && s.name === p.trigger) ||
			(s.kind === "guardBracket" && s.side === "unguard" && liftsGuard(s, p.table, p.trigger))
			? { kind: "healed" }
			: { kind: "kept", change: { ...p, table: table.table } }
	},
	"function body": (p, s) =>
		((s.kind === "createFunction" || s.kind === "dropFunction") && sameName(s.name, p.function)) ||
		(s.kind === "replaceConstant" && sameName(s.constant.name, p.function))
			? { kind: "healed" }
			: { kind: "kept", change: p },
	constant: (p) => ({ kind: "kept", change: p }),
	policy: (p, s) => {
		const met =
			s.kind === "alterTable" && sameName(s.table, p.table)
				? Arr.findFirst(
						s.actions,
						(a): a is Extract<AlterTableAction, { readonly kind: keyof typeof policyRefusal }> =>
							(a.kind === "dropColumn" || a.kind === "alterColumnType") && a.column === p.column
					)
				: Option.none()
		if (Option.isSome(met)) {
			return { kind: "refused", sqlstate: policyRefusal[met.value.kind] }
		}
		const next = onTableAndRole(p, s)
		return next.kind === "kept" &&
			s.kind === "renameColumn" &&
			sameName(s.table, p.table) &&
			s.from === p.column
			? { kind: "kept", change: { ...next.change, column: s.to } }
			: next
	}
}

/** The fate of a hand change of one arm under `files`, run by the arm's step. */
const fateBy = <P extends HandChange>(
	step: (p: P, s: SqlStatement) => Next<P>,
	p: P,
	files: ReadonlyArray<FateFile>
): Fate => {
	let change = p
	for (const file of files) {
		const committed = change
		for (const s of file.statements) {
			const next = step(change, s)
			switch (next.kind) {
				case "refused":
					return {
						kind: "refused",
						sqlstate: next.sqlstate,
						change: file.transaction ? committed : change
					}
				case "healed":
					return next
				case "kept":
					change = next.change
			}
		}
	}
	return { kind: "survives", change }
}

/**
 * The fate of `p` under a migration's files `files`, each statement in order, as PostgreSQL runs each over the changed
 * catalog (each arm's step, `follow`): refused by the first that meets it, healed by the first that heals it, or
 * surviving under the names they leave it.
 */
export const fateOf = (p: HandChange, files: ReadonlyArray<FateFile>): Fate => {
	switch (p.kind) {
		case "grant":
			return fateBy(follow.grant, p, files)
		case "default":
			return fateBy(follow.default, p, files)
		case "disabled trigger":
			return fateBy(follow["disabled trigger"], p, files)
		case "function body":
			return fateBy(follow["function body"], p, files)
		case "constant":
			return fateBy(follow.constant, p, files)
		case "policy":
			return fateBy(follow.policy, p, files)
	}
}
