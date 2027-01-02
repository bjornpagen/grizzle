/**
 * Internals format v1 -> v2 detection, guard (`GZ0941` for `ready` on v1, `drain` on incomplete `v2DrainingState`,
 * and `migrate cross` on v1 or `v2DrainingState`), pre-lock applied-snapshot catalog verification (`GZ0917`, ignoring
 * extra DBA objects), and two-transaction format migration for `grizzle migrate`.
 *
 * Pending v1-drafted single-transaction and online folders run across the whole bundle in apply order on v1 internals
 * before any root upgrades to v2; pending v1-drafted parallel crossing folders are refused before any write (`GZ0917`,
 * finish with the v1 grizzle or redraft on v2).
 *
 * Protocol (two transactions separated by a lock-free pre-cutover `virtualxid` drain barrier):
 * - Pre-exclusive-lock (0 table locks held): takes transaction-scoped `pg_try_advisory_xact_lock('grizzle:online:<root>')`,
 *   reads format/state/generations, and runs `verifySnapshotCatalogMatch` in 2 pipelined flights.
 * - TX 1 (`ACCESS EXCLUSIVE` held for exactly 2 pipelined wire round trips):
 *   Flight A locks `v1Lock`, `retirement.lock`, and `installationLock` (`installation, generation`) NOWAIT and
 *   re-validates format, `ready` state, `advice_mode`, and generations;
 *   Flight B sends all Phase 1 compiler-printed DDL, backfill, `generation` renames, function body replacements,
 *   and `COMMIT` in one pipelined flight. `installation.state` stays alive for any already-entered pre-cutover frame.
 * - Lock-free drain barrier (0 table locks, zero `pg_read_all_stats` requirement): snapshots standing `(pid, virtualxid)`
 *   locks in `pg_locks` held by client sessions of explicit `EXECUTE` grantees (and their non-superuser inheriting or
 *   set-option members) of `<internals>.{fence, lease_binding, diagnose}`, excluding `walsender`, `autovacuum`, idle
 *   sessions, and unrelated queries, and waits on `pg_locks` until that fixed snapshot drains.
 * - TX 2 (`ACCESS EXCLUSIVE` held for exactly 2 pipelined wire round trips, crash-resumable from `v2DrainingState`):
 *   Flight 1 takes locks NOWAIT and confirms `v2DrainingState`;
 *   Flight 2 sends compiler-emitted `ddlPhase2` (`DROP COLUMN state`) and `COMMIT`.
 */

import {
	type Admin,
	type Answer,
	type Failure,
	type MeteredConnection,
	type PipelinedConnection,
	SqlStateCode,
	sqlStateText,
	type StatementOutcome
} from "@bjornpagen/grizzle-run"
import {
	Array as Arr,
	Clock,
	Duration,
	Effect,
	Number as Num,
	Option,
	Predicate,
	Result,
	String as Str
} from "effect"
import {
	Busy,
	type CliError,
	cliError,
	DatabaseFault,
	Diverged,
	FormatDrainBusy,
	InternalsFormatOutdated,
	type OutdatedInstallation,
	RetirementBusy
} from "#cli/errors.ts"

/** Observed internals schema format of one installation in PostgreSQL. */
export type InternalsFormat = "fresh" | "v1" | "v2DrainingState" | "v2" | "corrupt"

/** Internals format declared by one committed folder's own `snapshot.json` (`<internals>.installation` columns). */
export type SnapshotFormat = "v1" | "v2" | "unknown"

/** An installation root paired with its internals schema name. */
export interface FormatTarget {
	readonly root: string
	readonly internals: string
}

/** One committed migration folder's name and canonical snapshot JSON value for format-migration verification. */
export interface FormatMigrationFolder {
	readonly folder: string
	readonly snapshotValue: unknown
}

/** Whether a pending folder follows the latest applied folder when reporting a pre-upgrade catalog mismatch. */
export type PendingFolderState =
	| { readonly kind: "pending"; readonly folder: string }
	| { readonly kind: "none" }

/** One pipelined SQL step inside a format-migration wire flight. */
type FormatPipelineStep =
	| { readonly kind: "utility"; readonly sql: string }
	| { readonly kind: "statement"; readonly text: string; readonly values: ReadonlyArray<string> }

/** Query detecting whether `<internals>.installation` exists and holds v1 (`state`) or v2 (`internals_version`). */
export const detectInternalsFormatQuery = `SELECT
	EXISTS (
		SELECT 1 FROM pg_catalog.pg_class c
		JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
		WHERE n.nspname = $1 AND c.relname = 'installation' AND c.relkind = 'r'
	),
	EXISTS (
		SELECT 1 FROM pg_catalog.pg_attribute a
		JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
		JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
		WHERE n.nspname = $1 AND c.relname = 'installation' AND a.attname = 'state' AND a.attnum > 0 AND NOT a.attisdropped
	),
	EXISTS (
		SELECT 1 FROM pg_catalog.pg_attribute a
		JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
		JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
		WHERE n.nspname = $1 AND c.relname = 'installation' AND a.attname = 'internals_version' AND a.attnum > 0 AND NOT a.attisdropped
	)`

/** Classifies a `detectInternalsFormatQuery` answer row into the closed `InternalsFormat` union. */
export const classifyInternalsFormat = (row: ReadonlyArray<string>): InternalsFormat => {
	const [hasInstallation = "f", hasState = "f", hasVersion = "f"] = row
	if (hasInstallation !== "t") {
		return "fresh"
	}
	if (hasState === "t" && hasVersion !== "t") {
		return "v1"
	}
	if (hasState !== "t" && hasVersion === "t") {
		return "v2"
	}
	if (hasState === "t" && hasVersion === "t") {
		return "v2DrainingState"
	}
	return "corrupt"
}

/**
 * Reads the authoritative internals format (`"v1"` or `"v2"`) from a committed folder's own `snapshot.json` by
 * inspecting `<internals>.installation`'s declared columns; returns `"unknown"` (fail-closed) when `objects` is not
 * an array or `<internals>.installation` has neither a valid v1 nor v2 column set.
 */
export const snapshotInternalsFormat = (
	internals: string,
	snapshotValue: unknown
): SnapshotFormat => {
	const objects = memberOf(snapshotValue, "objects")
	if (!Arr.isArray(objects)) {
		return "unknown"
	}
	for (const obj of objects) {
		if (memberOf(obj, "kind") !== "table") {
			continue
		}
		const key = memberOf(obj, "key")
		const parts = memberOf(key, "parts")
		if (
			memberOf(key, "class") === "typeRel" &&
			Arr.isArray(parts) &&
			parts.length === 2 &&
			parts[0] === internals &&
			parts[1] === "installation"
		) {
			const cols = memberOf(memberOf(obj, "parts"), "columns")
			if (!Arr.isArray(cols)) {
				return "unknown"
			}
			const hasState = Arr.some(cols, (col) => memberOf(col, "name") === "state")
			const hasVersion = Arr.some(cols, (col) => memberOf(col, "name") === "internals_version")
			if (hasState && !hasVersion) {
				return "v1"
			}
			if (!hasState && hasVersion) {
				return "v2"
			}
			return "unknown"
		}
	}
	return "unknown"
}

const memberOf = (v: unknown, key: string): unknown =>
	Predicate.isObject(v) && Predicate.hasProperty(v, key) ? v[key] : undefined

const pgArrayLiteral = (items: ReadonlyArray<string>): string =>
	`{${Arr.join(
		Arr.map(items, (s) => `"${Str.replaceAll('"', '\\"')(Str.replaceAll("\\", "\\\\")(s))}"`),
		","
	)}}`

const quoteIdent = (name: string): string => `"${Str.replaceAll('"', '""')(name)}"`

const qualIdent = (schema: string, name: string): string =>
	`${quoteIdent(schema)}.${quoteIdent(name)}`

const sqlLiteral = (value: string): string => `'${Str.replaceAll("'", "''")(value)}'`

const faultOf = (what: string, failure: Failure): CliError =>
	cliError(
		new DatabaseFault({
			detail: `${what}: ${failure.tag === "Lost" ? failure.message : `${sqlStateText(failure.code)} ${failure.message}`}`
		})
	)

const settled = (run: () => Promise<StatementOutcome>): Effect.Effect<Answer, Failure> =>
	Effect.flatMap(Effect.promise(run), (outcome) =>
		outcome.tag === "Answered" ? Effect.succeed(outcome.answer) : Effect.fail(outcome.failure)
	)

const runUtility = (db: PipelinedConnection, what: string, text: string) =>
	settled(() => db.utility(text)).pipe(Effect.mapError((failure) => faultOf(what, failure)))

const runStatement = (
	db: PipelinedConnection,
	what: string,
	text: string,
	values: ReadonlyArray<string>
) =>
	settled(() => db.statement("", text, values)).pipe(
		Effect.mapError((failure) => faultOf(what, failure))
	)

/** Submits `steps` in ONE corked pipelined wire flight on `metered`, draining all outcomes in submission order. */
const runFormatFlight = (
	metered: MeteredConnection,
	steps: ReadonlyArray<FormatPipelineStep>
): Effect.Effect<ReadonlyArray<StatementOutcome>> =>
	Effect.gen(function* () {
		if (steps.length === 0) {
			return []
		}
		const queued: Array<Promise<StatementOutcome>> = []
		let index = 0
		while (index < steps.length) {
			metered.cork()
			try {
				while (index < steps.length) {
					const step = steps[index]
					if (step === undefined) {
						break
					}
					index += 1
					queued.push(
						step.kind === "utility"
							? metered.connection.utility(step.sql)
							: metered.connection.statement("", step.text, step.values)
					)
					if (index < steps.length && metered.writeBuffer() === "NeedsDrain") {
						break
					}
				}
			} finally {
				metered.uncork()
			}
			if (index < steps.length) {
				yield* metered.waitDrain
			}
		}
		return yield* Effect.forEach(queued, (promise) => Effect.promise(() => promise), {
			concurrency: "unbounded"
		})
	})

const outcomeAt = (
	outcomes: ReadonlyArray<StatementOutcome>,
	index: number,
	what: string
): Effect.Effect<Answer, CliError> => {
	const out = outcomes[index]
	if (out === undefined) {
		return new DatabaseFault({ detail: `${what}: missing pipelined statement outcome` }).pipe(
			cliError,
			Effect.fail
		)
	}
	return out.tag === "Answered"
		? Effect.succeed(out.answer)
		: Effect.fail(faultOf(what, out.failure))
}

const isLockNotAvailable = (failure: Failure): boolean =>
	failure.tag === "Server" && failure.code.tag === SqlStateCode.LockNotAvailable

const checkLockOutcome = (
	outcomes: ReadonlyArray<StatementOutcome>,
	index: number,
	what: string,
	onLockNotAvailable: () => CliError
): Effect.Effect<Answer, CliError> => {
	const outcome = outcomes[index]
	if (outcome === undefined) {
		return new DatabaseFault({ detail: `${what}: missing outcome` }).pipe(cliError, Effect.fail)
	}
	if (outcome.tag === "Answered") {
		return Effect.succeed(outcome.answer)
	}
	return isLockNotAvailable(outcome.failure)
		? Effect.fail(onLockNotAvailable())
		: Effect.fail(faultOf(what, outcome.failure))
}

/** Reads one installation's internals format from `pg_catalog`. */
export const detectInternalsFormat = (
	db: PipelinedConnection,
	root: string,
	internals: string
): Effect.Effect<InternalsFormat, CliError> =>
	Effect.map(
		runStatement(db, `${root}: detecting internals format version`, detectInternalsFormatQuery, [
			internals
		]),
		(answer) => classifyInternalsFormat(answer.rows[0] ?? [])
	)

/**
 * Guards `grizzle ready`, `grizzle drain`, and `grizzle migrate cross` against incompatible internals formats:
 * - `ready` passes once TX 1 has committed (`v2` or `v2DrainingState`, where all v2 columns, functions, and
 *   `generation_ordinal` are live and both runtimes serve), refusing `GZ0941` only on `v1`.
 * - `drain` operates on both `v1` (via `formatUpgrade.v1Lock`, since `binding_lease` is unchanged between v1 and v2,
 *   breaking the `GZ0918`/`GZ0941` loop when a pending v1 folder retires a leased contract) and `v2`, refusing
 *   `GZ0941` only on incomplete `v2DrainingState`.
 * - `migrate cross` refuses `GZ0941` on both `v1` and incomplete `v2DrainingState`, naming each root's observed format.
 * - Every command refuses `GZ0917` when an installation table matches neither v1 nor v2.
 * Returns the observed `InternalsFormat` per root.
 */
export const assertInternalsV2 = (
	db: PipelinedConnection,
	configFile: string,
	command: "ready" | "drain" | "cross",
	targets: ReadonlyArray<FormatTarget>
): Effect.Effect<ReadonlyMap<string, InternalsFormat>, CliError> =>
	Effect.gen(function* () {
		const observed = new Map<string, InternalsFormat>()
		const outdated: Array<OutdatedInstallation> = []
		for (const target of targets) {
			const fmt = yield* detectInternalsFormat(db, target.root, target.internals)
			observed.set(target.root, fmt)
			if (
				(fmt === "v1" && command !== "drain") ||
				(fmt === "v2DrainingState" && command !== "ready")
			) {
				outdated.push({ root: target.root, format: fmt })
			} else if (fmt === "corrupt") {
				return yield* cliError(
					new Diverged({
						at: target.root,
						detail:
							"installation table matches neither internals format v1 (state) nor v2 (internals_version)"
					})
				)
			}
		}
		if (Arr.isReadonlyArrayNonEmpty(outdated)) {
			return yield* cliError(
				new InternalsFormatOutdated({
					configFile,
					command,
					installations: outdated
				})
			)
		}
		return observed
	})

interface ExpectedColumn {
	readonly name: string
	readonly generated: boolean
}

interface ExpectedTable {
	readonly schema: string
	readonly name: string
	readonly logged: boolean
	readonly columns: ReadonlyArray<ExpectedColumn>
	readonly primaryKey: string
	readonly constraints: ReadonlyArray<string>
}

interface ExpectedDomainCheck {
	readonly name: string
	readonly definition: string
}

interface ExpectedDomain {
	readonly schema: string
	readonly name: string
	readonly base: string
	readonly checks: ReadonlyArray<ExpectedDomainCheck>
}

interface ExpectedIndex {
	readonly schema: string
	readonly name: string
	readonly tableSchema: string
	readonly tableName: string
	readonly unique: boolean
}

type ExpectedForeignKeyTarget =
	| { readonly kind: "target"; readonly refSchema: string; readonly refTable: string }
	| { readonly kind: "unspecified" }

interface ExpectedForeignKey {
	readonly schema: string
	readonly table: string
	readonly name: string
	readonly target: ExpectedForeignKeyTarget
}

interface ExpectedFunction {
	readonly schema: string
	readonly name: string
	readonly arity: number
}

type ExpectedPolicyMeta =
	| { readonly kind: "checked"; readonly cmd: string; readonly role: string }
	| { readonly kind: "unspecified" }

interface ExpectedPolicy {
	readonly schema: string
	readonly table: string
	readonly name: string
	readonly meta: ExpectedPolicyMeta
}

type ExpectedGrant =
	| { readonly kind: "connect"; readonly role: string }
	| { readonly kind: "usage"; readonly role: string; readonly schema: string }
	| {
			readonly kind: "column"
			readonly role: string
			readonly privilege: string
			readonly schema: string
			readonly rel: string
			readonly column: string
	  }
	| {
			readonly kind: "table"
			readonly role: string
			readonly privilege: string
			readonly schema: string
			readonly rel: string
	  }

interface ExpectedCatalog {
	readonly schemas: ReadonlyArray<string>
	readonly roles: ReadonlyArray<string>
	readonly memberships: ReadonlyArray<readonly [string, string]>
	readonly domains: ReadonlyArray<ExpectedDomain>
	readonly composites: ReadonlyArray<readonly [string, string]>
	readonly tables: ReadonlyArray<ExpectedTable>
	readonly views: ReadonlyArray<readonly [string, string]>
	readonly foreignKeys: ReadonlyArray<ExpectedForeignKey>
	readonly indexes: ReadonlyArray<ExpectedIndex>
	readonly functions: ReadonlyArray<ExpectedFunction>
	readonly rlsEnabled: ReadonlyArray<readonly [string, string]>
	readonly policies: ReadonlyArray<ExpectedPolicy>
	readonly grants: ReadonlyArray<ExpectedGrant>
}

const stringList = (v: unknown): ReadonlyArray<string> =>
	Arr.isArray(v) ? Arr.filter(v, (item): item is string => typeof item === "string") : []

interface ParsedSqlIdent {
	readonly ident: string
	readonly nextPos: number
}

const isAsciiIdentCode = (code: number): boolean =>
	Num.between({ minimum: 97, maximum: 122 })(code) ||
	Num.between({ minimum: 65, maximum: 90 })(code) ||
	Num.between({ minimum: 48, maximum: 57 })(code) ||
	code === 95 ||
	code === 36

const readSqlIdent = (sql: string, start: number): Result.Result<ParsedSqlIdent, void> => {
	if (start >= sql.length) {
		return Result.failVoid
	}
	if (sql[start] === '"') {
		let pos = start + 1
		let out = ""
		while (pos < sql.length) {
			const ch = sql[pos] ?? ""
			if (ch === '"') {
				if (sql[pos + 1] === '"') {
					out += '"'
					pos += 2
					continue
				}
				return Result.succeed({ ident: out, nextPos: pos + 1 })
			}
			out += ch
			pos += 1
		}
		return Result.failVoid
	}
	let pos = start
	while (pos < sql.length) {
		const codeOpt = Str.charCodeAt(pos)(sql)
		if (Option.isNone(codeOpt) || !isAsciiIdentCode(codeOpt.value)) {
			break
		}
		pos += 1
	}
	if (pos === start) {
		return Result.failVoid
	}
	return Result.succeed({ ident: Str.slice(start, pos)(sql), nextPos: pos })
}

const parsePolicyMeta = (statements: ReadonlyArray<string>): ExpectedPolicyMeta => {
	const stmt = statements[0]
	if (stmt === undefined) {
		return { kind: "unspecified" }
	}
	const marker = " AS PERMISSIVE FOR "
	const idxOpt = Str.indexOf(marker)(stmt)
	if (Option.isNone(idxOpt)) {
		return { kind: "unspecified" }
	}
	const afterFor = idxOpt.value + marker.length
	const restAfterFor = Str.slice(afterFor)(stmt)
	const spaceOpt = Str.indexOf(" ")(restAfterFor)
	if (Option.isNone(spaceOpt)) {
		return { kind: "unspecified" }
	}
	const cmdSpace = afterFor + spaceOpt.value
	const cmdWord = Str.slice(afterFor, cmdSpace)(stmt)
	const cmd =
		cmdWord === "SELECT"
			? "r"
			: cmdWord === "INSERT"
				? "a"
				: cmdWord === "UPDATE"
					? "w"
					: cmdWord === "DELETE"
						? "d"
						: ""
	if (cmd === "") {
		return { kind: "unspecified" }
	}
	const toMarker = " TO "
	if (!Str.startsWith(toMarker)(Str.slice(cmdSpace)(stmt))) {
		return { kind: "unspecified" }
	}
	const roleRead = readSqlIdent(stmt, cmdSpace + toMarker.length)
	if (Result.isFailure(roleRead)) {
		return { kind: "unspecified" }
	}
	return { kind: "checked", cmd, role: roleRead.success.ident }
}

const parseForeignKeyTarget = (statements: ReadonlyArray<string>): ExpectedForeignKeyTarget => {
	const stmt = statements[0]
	if (stmt === undefined) {
		return { kind: "unspecified" }
	}
	const marker = " REFERENCES "
	const idxOpt = Str.indexOf(marker)(stmt)
	if (Option.isNone(idxOpt)) {
		return { kind: "unspecified" }
	}
	const schemaRead = readSqlIdent(stmt, idxOpt.value + marker.length)
	if (Result.isFailure(schemaRead) || stmt[schemaRead.success.nextPos] !== ".") {
		return { kind: "unspecified" }
	}
	const tableRead = readSqlIdent(stmt, schemaRead.success.nextPos + 1)
	if (Result.isFailure(tableRead)) {
		return { kind: "unspecified" }
	}
	return {
		kind: "target",
		refSchema: schemaRead.success.ident,
		refTable: tableRead.success.ident
	}
}

const parseExpectedCatalog = (snapshotValue: unknown): Result.Result<ExpectedCatalog, string> => {
	const schemas: Array<string> = []
	const roles: Array<string> = []
	const memberships: Array<readonly [string, string]> = []
	const domains: Array<ExpectedDomain> = []
	const composites: Array<readonly [string, string]> = []
	const tables: Array<ExpectedTable> = []
	const views: Array<readonly [string, string]> = []
	const foreignKeys: Array<ExpectedForeignKey> = []
	const indexes: Array<ExpectedIndex> = []
	const functions: Array<ExpectedFunction> = []
	const rlsEnabled: Array<readonly [string, string]> = []
	const policies: Array<ExpectedPolicy> = []
	const grants: Array<ExpectedGrant> = []

	const objects = memberOf(snapshotValue, "objects")
	if (!Arr.isArray(objects)) {
		return Result.fail("applied snapshot JSON lacks an objects array")
	}

	for (const obj of objects) {
		const kind = memberOf(obj, "kind")
		const keyParts = stringList(memberOf(memberOf(obj, "key"), "parts"))
		const parts = memberOf(obj, "parts")
		const owner = memberOf(obj, "owner")
		const statements = stringList(memberOf(obj, "statements"))
		switch (kind) {
			case "schema": {
				const s = keyParts[0]
				if (s !== undefined) {
					schemas.push(s)
				}
				break
			}
			case "role": {
				const r = keyParts[0]
				if (r !== undefined) {
					roles.push(r)
				}
				break
			}
			case "membership": {
				const r = keyParts[0]
				const m = keyParts[1]
				if (r !== undefined && m !== undefined) {
					memberships.push([r, m])
				}
				break
			}
			case "domain": {
				const s = keyParts[0]
				const n = keyParts[1]
				if (s !== undefined && n !== undefined) {
					const rawBase = memberOf(parts, "base")
					const base = typeof rawBase === "string" ? rawBase : ""
					const rawChecks = memberOf(parts, "checks")
					const checks = Arr.isArray(rawChecks)
						? Arr.filterMap(rawChecks, (c) => {
								const cname = memberOf(c, "name")
								if (typeof cname !== "string") {
									return Result.failVoid
								}
								const cdef = memberOf(c, "definition")
								return Result.succeed<ExpectedDomainCheck>({
									name: cname,
									definition: typeof cdef === "string" ? cdef : ""
								})
							})
						: []
					domains.push({ schema: s, name: n, base, checks })
				}
				break
			}
			case "composite": {
				const s = keyParts[0]
				const n = keyParts[1]
				if (s !== undefined && n !== undefined) {
					composites.push([s, n])
				}
				break
			}
			case "table": {
				const s = keyParts[0]
				const n = keyParts[1]
				if (s !== undefined && n !== undefined) {
					const rawCols = memberOf(parts, "columns")
					const columns = Arr.isArray(rawCols)
						? Arr.filterMap(rawCols, (col) => {
								const cname = memberOf(col, "name")
								const fillKind = memberOf(memberOf(col, "fill"), "kind")
								return typeof cname === "string"
									? Result.succeed<ExpectedColumn>({
											name: cname,
											generated: fillKind === "generated"
										})
									: Result.failVoid
							})
						: []
					const pkName = memberOf(memberOf(parts, "primaryKey"), "name")
					const rawCons = memberOf(parts, "constraints")
					const constraints = Arr.isArray(rawCons)
						? Arr.filterMap(rawCons, (con) => {
								const cname = memberOf(con, "name")
								return typeof cname === "string" ? Result.succeed(cname) : Result.failVoid
							})
						: []
					tables.push({
						schema: s,
						name: n,
						logged: memberOf(parts, "logged") !== false,
						columns,
						primaryKey: typeof pkName === "string" ? pkName : "",
						constraints
					})
				}
				break
			}
			case "view": {
				const s = keyParts[0]
				const n = keyParts[1]
				if (s !== undefined && n !== undefined) {
					views.push([s, n])
				}
				break
			}
			case "foreignKey": {
				const s = keyParts[0]
				const t = keyParts[1]
				const n = keyParts[2]
				if (s !== undefined && t !== undefined && n !== undefined) {
					foreignKeys.push({
						schema: s,
						table: t,
						name: n,
						target: parseForeignKeyTarget(statements)
					})
				}
				break
			}
			case "index": {
				const s = keyParts[0]
				const n = keyParts[1]
				const ownerParts = stringList(memberOf(memberOf(owner, "key"), "parts"))
				const ts = ownerParts[0]
				const tn = ownerParts[1]
				if (s !== undefined && n !== undefined && ts !== undefined && tn !== undefined) {
					indexes.push({
						schema: s,
						name: n,
						tableSchema: ts,
						tableName: tn,
						unique: Str.startsWith("CREATE UNIQUE INDEX ")(statements[0] ?? "")
					})
				}
				break
			}
			case "function":
			case "writeFunction": {
				const s = keyParts[0]
				const n = keyParts[1]
				if (s !== undefined && n !== undefined) {
					const paramTypes = stringList(memberOf(parts, "paramTypes"))
					functions.push({ schema: s, name: n, arity: paramTypes.length })
				}
				break
			}
			case "rlsEnable": {
				const s = keyParts[0]
				const t = keyParts[1]
				if (s !== undefined && t !== undefined) {
					rlsEnabled.push([s, t])
				}
				break
			}
			case "policy": {
				const s = keyParts[0]
				const t = keyParts[1]
				const p = keyParts[2]
				if (s !== undefined && t !== undefined && p !== undefined) {
					policies.push({
						schema: s,
						table: t,
						name: p,
						meta: parsePolicyMeta(statements)
					})
				}
				break
			}
			case "grant": {
				const role = keyParts[0]
				const priv = keyParts[1]
				if (role === undefined || priv === undefined) {
					break
				}
				if (priv === "CONNECT") {
					grants.push({ kind: "connect", role })
				} else if (priv === "USAGE" && keyParts[2] === "0" && keyParts[3] !== undefined) {
					grants.push({ kind: "usage", role, schema: keyParts[3] })
				} else if (
					priv === "DELETE" &&
					keyParts[2] === "3" &&
					keyParts[3] !== undefined &&
					keyParts[4] !== undefined
				) {
					grants.push({
						kind: "table",
						role,
						privilege: "DELETE",
						schema: keyParts[3],
						rel: keyParts[4]
					})
				} else if (
					priv === "SELECT TABLE" &&
					keyParts[2] === "3" &&
					keyParts[3] !== undefined &&
					keyParts[4] !== undefined
				) {
					grants.push({
						kind: "table",
						role,
						privilege: "SELECT",
						schema: keyParts[3],
						rel: keyParts[4]
					})
				} else if (
					(priv === "SELECT" || priv === "INSERT" || priv === "UPDATE") &&
					keyParts[2] === "3" &&
					keyParts[3] !== undefined &&
					keyParts[4] !== undefined &&
					keyParts[5] !== undefined
				) {
					grants.push({
						kind: "column",
						role,
						privilege: priv,
						schema: keyParts[3],
						rel: keyParts[4],
						column: keyParts[5]
					})
				}
				break
			}
			default:
				return Result.fail(`applied snapshot declares unsupported object kind ${String(kind)}`)
		}
	}

	return Result.succeed({
		schemas,
		roles,
		memberships,
		domains,
		composites,
		tables,
		views,
		foreignKeys,
		indexes,
		functions,
		rlsEnabled,
		policies,
		grants
	})
}

interface UnvalidatedDomainCheck {
	readonly domain: ExpectedDomain
	readonly oid: string
	readonly baseFormat: string
	readonly check: ExpectedDomainCheck
}

interface CatalogTypeNode {
	readonly oid: string
	readonly typtype: string
	readonly baseOid: string
	readonly baseFormat: string
	readonly elemOid: string
	readonly rangeSubOid: string
	readonly multirangeRangeOid: string
}

interface StoredDomainScanPath {
	readonly tableSchema: string
	readonly tableName: string
	readonly colName: string
	readonly domainSchema: string
	readonly domainName: string
	readonly domainBaseFormat: string
	readonly expr: string
	readonly laterals: ReadonlyArray<string>
	readonly guards: ReadonlyArray<string>
}

const domainHolderUpCte = `WITH RECURSIVE up(typ) AS (
	SELECT unnest($1::oid[])
	UNION
	SELECT x.typ
	FROM up h
	CROSS JOIN LATERAL (
		SELECT dt.oid AS typ
		FROM pg_catalog.pg_type dt
		WHERE dt.typtype = 'd' AND dt.typbasetype = h.typ
		UNION ALL
		SELECT dt.typarray AS typ
		FROM pg_catalog.pg_type dt
		WHERE dt.oid = h.typ AND dt.typarray <> 0
		UNION ALL
		SELECT r.rngtypid AS typ
		FROM pg_catalog.pg_range r
		WHERE r.rngsubtype = h.typ
		UNION ALL
		SELECT r.rngmultitypid AS typ
		FROM pg_catalog.pg_range r
		WHERE r.rngtypid = h.typ
		UNION ALL
		SELECT cl.reltype AS typ
		FROM pg_catalog.pg_attribute a
		JOIN pg_catalog.pg_class cl ON cl.oid = a.attrelid
		WHERE a.atttypid = h.typ AND a.attnum > 0 AND NOT a.attisdropped
			AND cl.relkind = 'c' AND cl.reltype <> 0
	) x
)`

/**
 * Verifies domain CHECK constraints that stand `NOT VALID` in PostgreSQL:
 * 1. The domain must be embedded inside a composite type held by an expected snapshot table (the exact shape where
 *    PostgreSQL 19 refuses `ALTER DOMAIN ... VALIDATE CONSTRAINT` with `0A000` and Grizzle emits
 *    `AlterDomainAddWidenedInComposite`).
 * 2. The domain's base type and the live constraint's expression must match the snapshot definition identically via
 *    PostgreSQL's own parser/deparser (`pg_temp.__grizzle_vfy_dom`).
 * 3. Reading every stored occurrence of each verified domain across all tables (direct columns, composites, domains,
 *    arrays, and ranges/multiranges to arbitrary nesting depth) must prove that no stored value breaks its checks.
 */
const verifyUnvalidatedCompositeDomainChecks = (
	metered: MeteredConnection,
	root: string,
	expectedTables: ReadonlyArray<ExpectedTable>,
	unvalidated: ReadonlyArray<UnvalidatedDomainCheck>
): Effect.Effect<ReadonlyArray<string>, CliError> =>
	Effect.gen(function* () {
		const mismatches: Array<string> = []
		const targetOids = Arr.dedupe(Arr.map(unvalidated, (u) => u.oid))
		const oidParam = pgArrayLiteral(targetOids)

		const graphOutcomes = yield* runFormatFlight(metered, [
			{
				kind: "statement",
				text: `WITH RECURSIVE holder(domain_oid, typ, in_composite) AS (
					SELECT u.oid, u.oid, false
					FROM unnest($1::oid[]) AS u(oid)
					UNION
					SELECT h.domain_oid, x.typ, x.in_composite
					FROM holder h
					CROSS JOIN LATERAL (
						SELECT dt.oid AS typ, h.in_composite AS in_composite
						FROM pg_catalog.pg_type dt
						WHERE dt.typtype = 'd' AND dt.typbasetype = h.typ
						UNION ALL
						SELECT dt.typarray AS typ, h.in_composite AS in_composite
						FROM pg_catalog.pg_type dt
						WHERE dt.oid = h.typ AND dt.typarray <> 0
						UNION ALL
						SELECT r.rngtypid AS typ, h.in_composite AS in_composite
						FROM pg_catalog.pg_range r
						WHERE r.rngsubtype = h.typ
						UNION ALL
						SELECT r.rngmultitypid AS typ, h.in_composite AS in_composite
						FROM pg_catalog.pg_range r
						WHERE r.rngtypid = h.typ
						UNION ALL
						SELECT cl.reltype AS typ, true AS in_composite
						FROM pg_catalog.pg_attribute a
						JOIN pg_catalog.pg_class cl ON cl.oid = a.attrelid
						WHERE a.atttypid = h.typ AND a.attnum > 0 AND NOT a.attisdropped
							AND cl.relkind = 'c' AND cl.reltype <> 0
					) x
				)
				SELECT DISTINCT h.domain_oid::text, tn.nspname::text, tc.relname::text
				FROM holder h
				JOIN pg_catalog.pg_attribute a ON a.atttypid = h.typ AND a.attnum > 0 AND NOT a.attisdropped
				JOIN pg_catalog.pg_class tc ON tc.oid = a.attrelid
				JOIN pg_catalog.pg_namespace tn ON tn.oid = tc.relnamespace
				WHERE h.in_composite AND tc.relkind IN ('r', 'p')`,
				values: [oidParam]
			},
			{
				kind: "statement",
				text: `${domainHolderUpCte}
				SELECT t.oid::text,
					t.typtype::text,
					t.typbasetype::text,
					CASE WHEN t.typtype = 'd' THEN pg_catalog.format_type(t.typbasetype, t.typtypmod) ELSE '' END,
					CASE WHEN t.typlen = -1 AND t.typelem <> 0
						AND EXISTS (SELECT 1 FROM pg_catalog.pg_type elem WHERE elem.oid = t.typelem AND elem.typarray = t.oid)
						THEN t.typelem::text ELSE '' END,
					coalesce(r.rngsubtype::text, ''),
					coalesce(mr.rngtypid::text, '')
				FROM up u
				JOIN pg_catalog.pg_type t ON t.oid = u.typ
				LEFT JOIN pg_catalog.pg_range r ON r.rngtypid = t.oid
				LEFT JOIN pg_catalog.pg_range mr ON mr.rngmultitypid = t.oid`,
				values: [oidParam]
			},
			{
				kind: "statement",
				text: `${domainHolderUpCte}
				SELECT t.oid::text, a.attname::text, a.atttypid::text
				FROM up u
				JOIN pg_catalog.pg_type t ON t.oid = u.typ AND t.typtype = 'c'
				JOIN pg_catalog.pg_attribute a ON a.attrelid = t.typrelid
				WHERE a.attnum > 0 AND NOT a.attisdropped AND a.atttypid IN (SELECT typ FROM up)
				ORDER BY t.oid, a.attnum`,
				values: [oidParam]
			},
			{
				kind: "statement",
				text: `${domainHolderUpCte}
				SELECT tn.nspname::text, tc.relname::text, a.attname::text, a.atttypid::text
				FROM pg_catalog.pg_attribute a
				JOIN pg_catalog.pg_class tc ON tc.oid = a.attrelid
				JOIN pg_catalog.pg_namespace tn ON tn.oid = tc.relnamespace
				WHERE a.atttypid IN (SELECT typ FROM up)
					AND a.attnum > 0 AND NOT a.attisdropped
					AND tc.relkind IN ('r', 'm')
					AND tn.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
					AND tn.nspname NOT LIKE 'pg_temp_%'
					AND tn.nspname NOT LIKE 'pg_toast_temp_%'
				ORDER BY tn.nspname, tc.relname, a.attnum`,
				values: [oidParam]
			}
		])

		const compHoldersRes = yield* outcomeAt(
			graphOutcomes,
			0,
			`${root}: verifying composite-embedded table holders of unvalidated domains`
		)
		const typeNodesRes = yield* outcomeAt(
			graphOutcomes,
			1,
			`${root}: reading type graph for unvalidated domains`
		)
		const compAttrsRes = yield* outcomeAt(
			graphOutcomes,
			2,
			`${root}: reading composite attributes for unvalidated domains`
		)
		const storedColsRes = yield* outcomeAt(
			graphOutcomes,
			3,
			`${root}: reading stored table columns holding unvalidated domains`
		)

		const expectedTableKeys = new Set(Arr.map(expectedTables, (t) => `${t.schema}\0${t.name}`))
		const compositeTableHeld = new Set<string>()
		for (const [domOid = "", tn = "", tc = ""] of compHoldersRes.rows) {
			if (expectedTableKeys.has(`${tn}\0${tc}`)) {
				compositeTableHeld.add(domOid)
			}
		}

		const exprCandidates: Array<UnvalidatedDomainCheck> = []
		const failedDomainOids = new Set<string>()
		for (const item of unvalidated) {
			if (!compositeTableHeld.has(item.oid)) {
				failedDomainOids.add(item.oid)
				mismatches.push(
					`domain constraint ${item.domain.schema}.${item.domain.name}.${item.check.name} is not valid (domain is not embedded in a composite type held by a table)`
				)
			} else if (item.domain.base === "" || item.check.definition === "") {
				failedDomainOids.add(item.oid)
				mismatches.push(
					`domain constraint ${item.domain.schema}.${item.domain.name}.${item.check.name} is not valid and lacks a snapshot definition`
				)
			} else {
				exprCandidates.push(item)
			}
		}

		if (Arr.isReadonlyArrayNonEmpty(exprCandidates)) {
			const exprChecksSql = Arr.map(exprCandidates, (item, idx) => {
				const createSql = `CREATE DOMAIN pg_temp.__grizzle_vfy_dom AS ${item.domain.base}`
				const alterSql = `ALTER DOMAIN pg_temp.__grizzle_vfy_dom ADD ${item.check.definition} NOT VALID`
				return `v_ok := false;
				BEGIN
					IF pg_catalog.pg_my_temp_schema() <> 0
						AND EXISTS (
							SELECT 1 FROM pg_catalog.pg_type
							WHERE typnamespace = pg_catalog.pg_my_temp_schema()
								AND typname = '__grizzle_vfy_dom'
						)
					THEN
						DROP DOMAIN pg_temp.__grizzle_vfy_dom;
					END IF;
					EXECUTE ${sqlLiteral(createSql)};
					EXECUTE ${sqlLiteral(alterSql)};
					SELECT (
						e.typbasetype = c.typbasetype
						AND e.typtypmod = c.typtypmod
						AND pg_catalog.pg_get_constraintdef(ec.oid) = pg_catalog.pg_get_constraintdef(cc.oid)
						AND (SELECT count(*) FROM pg_catalog.pg_constraint x WHERE x.contypid = c.oid AND x.contype = 'c') = 1
					)
					INTO v_ok
					FROM pg_catalog.pg_type e
					JOIN pg_catalog.pg_constraint ec
						ON ec.contypid = e.oid AND ec.contype = 'c' AND ec.conname = ${sqlLiteral(item.check.name)}
					JOIN pg_catalog.pg_type c
						ON c.typnamespace = pg_catalog.pg_my_temp_schema()
						AND c.typname = '__grizzle_vfy_dom'
					JOIN pg_catalog.pg_constraint cc
						ON cc.contypid = c.oid AND cc.contype = 'c' AND cc.conname = ${sqlLiteral(item.check.name)}
					WHERE e.oid = ${sqlLiteral(item.oid)}::oid;
					DROP DOMAIN pg_temp.__grizzle_vfy_dom;
				EXCEPTION WHEN OTHERS THEN
					v_ok := false;
				END;
				IF NOT coalesce(v_ok, false) THEN
					v_bad := v_bad || CASE WHEN v_bad = '' THEN '' ELSE ',' END || ${sqlLiteral(String(idx))};
				END IF;`
			})
			const exprDoSql = `DO $$
			DECLARE
				v_ok boolean;
				v_bad text := '';
			BEGIN
				${Arr.join(exprChecksSql, "\n")}
				PERFORM pg_catalog.set_config('grizzle.vfy_dom_expr', v_bad, false);
			END
			$$`
			const exprOutcomes = yield* runFormatFlight(metered, [
				{ kind: "utility", sql: exprDoSql },
				{
					kind: "statement",
					text: "SELECT coalesce(pg_catalog.current_setting('grizzle.vfy_dom_expr', true), '')",
					values: []
				}
			])
			yield* outcomeAt(
				exprOutcomes,
				0,
				`${root}: comparing unvalidated domain constraint expressions against snapshot`
			)
			const exprRes = yield* outcomeAt(
				exprOutcomes,
				1,
				`${root}: reading unvalidated domain constraint comparison result`
			)
			const badRaw = exprRes.rows[0]?.[0] ?? ""
			if (badRaw !== "") {
				for (const idxStr of Str.split(",")(badRaw)) {
					const idx = Number(idxStr)
					const item = exprCandidates[idx]
					if (item !== undefined) {
						failedDomainOids.add(item.oid)
						mismatches.push(
							`domain constraint ${item.domain.schema}.${item.domain.name}.${item.check.name} is not valid and its expression differs from the snapshot`
						)
					}
				}
			}
		}

		const verifiedDomains = new Map<
			string,
			Readonly<{ schema: string; name: string; baseFormat: string }>
		>()
		for (const item of exprCandidates) {
			if (!failedDomainOids.has(item.oid) && !verifiedDomains.has(item.oid)) {
				verifiedDomains.set(item.oid, {
					schema: item.domain.schema,
					name: item.domain.name,
					baseFormat: item.baseFormat
				})
			}
		}

		if (verifiedDomains.size === 0) {
			return mismatches
		}

		const typeNodes = new Map<string, CatalogTypeNode>()
		for (const [
			oid = "",
			typtype = "",
			baseOid = "",
			baseFormat = "",
			elemOid = "",
			rangeSubOid = "",
			multirangeRangeOid = ""
		] of typeNodesRes.rows) {
			typeNodes.set(oid, {
				oid,
				typtype,
				baseOid,
				baseFormat,
				elemOid,
				rangeSubOid,
				multirangeRangeOid
			})
		}

		const compAttrs = new Map<string, Array<readonly [string, string]>>()
		for (const [compOid = "", attname = "", atttypid = ""] of compAttrsRes.rows) {
			const list = compAttrs.get(compOid) ?? []
			list.push([attname, atttypid])
			compAttrs.set(compOid, list)
		}

		const scanPaths: Array<StoredDomainScanPath> = []
		const addGuard = (guards: ReadonlyArray<string>, g: string): ReadonlyArray<string> =>
			Arr.contains(guards, g) ? guards : [...guards, g]

		const collectPaths = (
			tableSchema: string,
			tableName: string,
			colName: string,
			curTypeOid: string,
			expr: string,
			laterals: ReadonlyArray<string>,
			guards: ReadonlyArray<string>,
			lateralSeq: number,
			visited: ReadonlySet<string>
		): void => {
			if (visited.has(curTypeOid)) {
				return
			}
			const nextVisited = new Set(visited)
			nextVisited.add(curTypeOid)

			const targetDom = verifiedDomains.get(curTypeOid)
			if (targetDom !== undefined) {
				scanPaths.push({
					tableSchema,
					tableName,
					colName,
					domainSchema: targetDom.schema,
					domainName: targetDom.name,
					domainBaseFormat: targetDom.baseFormat,
					expr,
					laterals,
					guards
				})
			}

			const node = typeNodes.get(curTypeOid)
			if (node === undefined) {
				return
			}

			if (node.typtype === "d" && node.baseOid !== "" && typeNodes.has(node.baseOid)) {
				collectPaths(
					tableSchema,
					tableName,
					colName,
					node.baseOid,
					`(${expr})::${node.baseFormat}`,
					laterals,
					addGuard(guards, `${expr} IS DISTINCT FROM NULL`),
					lateralSeq,
					nextVisited
				)
			} else if (node.typtype === "c") {
				const attrs = compAttrs.get(curTypeOid) ?? []
				const nextGuards = addGuard(guards, `${expr} IS DISTINCT FROM NULL`)
				for (const [attname, atttypid] of attrs) {
					collectPaths(
						tableSchema,
						tableName,
						colName,
						atttypid,
						`(${expr}).${quoteIdent(attname)}`,
						laterals,
						nextGuards,
						lateralSeq,
						nextVisited
					)
				}
			} else if (node.elemOid !== "" && typeNodes.has(node.elemOid)) {
				const alias = `__grizzle_el_${String(lateralSeq)}`
				const nextLaterals = [
					...laterals,
					`CROSS JOIN LATERAL (SELECT pg_catalog.unnest(${expr}) AS v) AS ${alias}`
				]
				collectPaths(
					tableSchema,
					tableName,
					colName,
					node.elemOid,
					`${alias}.v`,
					nextLaterals,
					addGuard(guards, `${expr} IS DISTINCT FROM NULL`),
					lateralSeq + 1,
					nextVisited
				)
			} else if (
				node.typtype === "r" &&
				node.rangeSubOid !== "" &&
				typeNodes.has(node.rangeSubOid)
			) {
				const nonEmptyGuards = addGuard(
					addGuard(guards, `${expr} IS DISTINCT FROM NULL`),
					`NOT pg_catalog.isempty(${expr})`
				)
				collectPaths(
					tableSchema,
					tableName,
					colName,
					node.rangeSubOid,
					`pg_catalog.lower(${expr})`,
					laterals,
					addGuard(nonEmptyGuards, `NOT pg_catalog.lower_inf(${expr})`),
					lateralSeq,
					nextVisited
				)
				collectPaths(
					tableSchema,
					tableName,
					colName,
					node.rangeSubOid,
					`pg_catalog.upper(${expr})`,
					laterals,
					addGuard(nonEmptyGuards, `NOT pg_catalog.upper_inf(${expr})`),
					lateralSeq,
					nextVisited
				)
			} else if (
				node.typtype === "m" &&
				node.multirangeRangeOid !== "" &&
				typeNodes.has(node.multirangeRangeOid)
			) {
				const alias = `__grizzle_el_${String(lateralSeq)}`
				const nextLaterals = [
					...laterals,
					`CROSS JOIN LATERAL (SELECT pg_catalog.unnest(${expr}) AS v) AS ${alias}`
				]
				collectPaths(
					tableSchema,
					tableName,
					colName,
					node.multirangeRangeOid,
					`${alias}.v`,
					nextLaterals,
					addGuard(guards, `${expr} IS DISTINCT FROM NULL`),
					lateralSeq + 1,
					nextVisited
				)
			}
		}

		for (const [ts = "", tn = "", col = "", typeOid = ""] of storedColsRes.rows) {
			collectPaths(
				ts,
				tn,
				col,
				typeOid,
				`__grizzle_t.${quoteIdent(col)}`,
				[],
				[],
				0,
				new Set<string>()
			)
		}

		if (Arr.isReadonlyArrayNonEmpty(scanPaths)) {
			const scanBlocks = Arr.map(scanPaths, (p) => {
				const fromSql = `FROM ONLY ${qualIdent(p.tableSchema, p.tableName)} AS __grizzle_t${
					p.laterals.length > 0 ? ` ${Arr.join(p.laterals, " ")}` : ""
				}`
				const whereSql = p.guards.length > 0 ? ` WHERE ${Arr.join(p.guards, " AND ")}` : ""
				const castExpr = `((${p.expr})::${p.domainBaseFormat})::${qualIdent(p.domainSchema, p.domainName)}`
				const label = `${p.tableSchema}.${p.tableName}.${p.colName} contains a stored value violating domain ${p.domainSchema}.${p.domainName}: `
				return `BEGIN
					PERFORM count(${castExpr}) ${fromSql}${whereSql};
				EXCEPTION WHEN check_violation OR not_null_violation THEN
					GET STACKED DIAGNOSTICS v_msg = MESSAGE_TEXT;
					v_bad := v_bad || CASE WHEN v_bad = '' THEN '' ELSE E'\\n' END || ${sqlLiteral(label)} || v_msg;
				END;`
			})
			const dataDoSql = `DO $$
			DECLARE
				v_msg text;
				v_bad text := '';
			BEGIN
				${Arr.join(scanBlocks, "\n")}
				PERFORM pg_catalog.set_config('grizzle.vfy_dom_data', v_bad, false);
			END
			$$`
			const dataOutcomes = yield* runFormatFlight(metered, [
				{ kind: "utility", sql: dataDoSql },
				{
					kind: "statement",
					text: "SELECT coalesce(pg_catalog.current_setting('grizzle.vfy_dom_data', true), '')",
					values: []
				}
			])
			yield* outcomeAt(
				dataOutcomes,
				0,
				`${root}: verifying stored values satisfy unvalidated composite-embedded domain checks`
			)
			const dataRes = yield* outcomeAt(
				dataOutcomes,
				1,
				`${root}: reading stored-value verification result for unvalidated domain checks`
			)
			const dataBad = dataRes.rows[0]?.[0] ?? ""
			if (dataBad !== "") {
				for (const line of Str.split("\n")(dataBad)) {
					if (line !== "") {
						mismatches.push(line)
					}
				}
			}
		}

		return mismatches
	})

/**
 * Verifies in 2 pipelined flights (with zero table locks held) that every object declared in the latest applied
 * snapshot `P` stands in `pg_catalog` with matching structural metadata: existence, persistence, column presence /
 * NOT NULL / generated flags, primary key and validated constraint names (plus PG19-unvalidatable composite-embedded
 * domain checks verified for exact snapshot expression and zero violating stored values), foreign-key target table
 * and validity, index attachment / validity / readiness / uniqueness, RLS enablement, policy command and target role,
 * function arity, and required grants. Extra objects (such as DBA-created indexes or views) are ignored, and printed
 * SQL expressions for validated objects (view text, policy quals/with_check, validated CHECK expressions, function
 * bodies) are not text-compared so PostgreSQL deparse-spelling differences cannot cause false refusals.
 */
export const verifySnapshotCatalogMatch = (
	metered: MeteredConnection,
	root: string,
	appliedFolder: string,
	snapshotValue: unknown,
	pending: PendingFolderState
): Effect.Effect<void, CliError> =>
	Effect.gen(function* () {
		const parsed = parseExpectedCatalog(snapshotValue)
		if (Result.isFailure(parsed)) {
			return yield* cliError(
				new Diverged({
					at: `migrations/${root}/${appliedFolder}`,
					detail: `cannot upgrade internals v1 -> v2: ${parsed.failure}`
				})
			)
		}
		const expected = parsed.success
		const mismatches: Array<string> = []
		const allSchemas = Arr.dedupe([
			...expected.schemas,
			...Arr.map(expected.domains, (d) => d.schema),
			...Arr.map(expected.composites, ([s]) => s),
			...Arr.map(expected.tables, (t) => t.schema),
			...Arr.map(expected.views, ([s]) => s),
			...Arr.map(expected.foreignKeys, (fk) => fk.schema),
			...Arr.map(expected.indexes, (i) => i.schema),
			...Arr.map(expected.functions, (fn) => fn.schema),
			...Arr.map(expected.policies, (p) => p.schema)
		])
		const schemaParam = pgArrayLiteral(allSchemas)

		const catalogSteps: Array<FormatPipelineStep> = []
		const addCatalogStep = (text: string, values: ReadonlyArray<string>): number => {
			const idx = catalogSteps.length
			catalogSteps.push({ kind: "statement", text, values })
			return idx
		}

		const schemasIdx = Arr.isReadonlyArrayNonEmpty(allSchemas)
			? addCatalogStep(
					"SELECT nspname::text FROM pg_catalog.pg_namespace WHERE nspname = ANY ($1::text[])",
					[schemaParam]
				)
			: -1
		const rolesIdx = Arr.isReadonlyArrayNonEmpty(expected.roles)
			? addCatalogStep(
					"SELECT rolname::text FROM pg_catalog.pg_roles WHERE rolname = ANY ($1::text[])",
					[pgArrayLiteral(expected.roles)]
				)
			: -1
		const membershipsIdx = Arr.isReadonlyArrayNonEmpty(expected.memberships)
			? addCatalogStep(
					`SELECT r.rolname::text, m.rolname::text
					FROM pg_catalog.pg_auth_members am
					JOIN pg_catalog.pg_roles r ON r.oid = am.roleid
					JOIN pg_catalog.pg_roles m ON m.oid = am.member
					WHERE r.rolname = ANY ($1::text[])`,
					[pgArrayLiteral(Arr.dedupe(Arr.map(expected.memberships, ([r]) => r)))]
				)
			: -1
		const domainsIdx =
			Arr.isReadonlyArrayNonEmpty(expected.domains) && Arr.isReadonlyArrayNonEmpty(allSchemas)
				? addCatalogStep(
						`SELECT n.nspname::text, t.typname::text, t.oid::text,
							pg_catalog.format_type(t.typbasetype, t.typtypmod),
							coalesce(c.conname::text, ''),
							coalesce(c.convalidated, false)
						FROM pg_catalog.pg_type t
						JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace
						LEFT JOIN pg_catalog.pg_constraint c ON c.contypid = t.oid AND c.contype = 'c'
						WHERE n.nspname = ANY ($1::text[]) AND t.typtype = 'd'`,
						[schemaParam]
					)
				: -1
		const compositesIdx =
			Arr.isReadonlyArrayNonEmpty(expected.composites) && Arr.isReadonlyArrayNonEmpty(allSchemas)
				? addCatalogStep(
						`SELECT n.nspname::text, t.typname::text
						FROM pg_catalog.pg_type t
						JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace
						WHERE n.nspname = ANY ($1::text[]) AND t.typtype = 'c'`,
						[schemaParam]
					)
				: -1
		const relsIdx = Arr.isReadonlyArrayNonEmpty(allSchemas)
			? addCatalogStep(
					`SELECT n.nspname::text, c.relname::text, c.relkind::text, c.relpersistence::text, c.relrowsecurity
					FROM pg_catalog.pg_class c
					JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
					WHERE n.nspname = ANY ($1::text[]) AND c.relkind IN ('r', 'p', 'v')`,
					[schemaParam]
				)
			: -1
		const colsIdx = Arr.isReadonlyArrayNonEmpty(allSchemas)
			? addCatalogStep(
					`SELECT n.nspname::text, c.relname::text, a.attname::text, a.attnotnull, a.attgenerated::text
					FROM pg_catalog.pg_attribute a
					JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
					JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
					WHERE n.nspname = ANY ($1::text[]) AND c.relkind IN ('r', 'p', 'v') AND a.attnum > 0 AND NOT a.attisdropped`,
					[schemaParam]
				)
			: -1
		const consIdx = Arr.isReadonlyArrayNonEmpty(allSchemas)
			? addCatalogStep(
					`SELECT n.nspname::text, c.relname::text, con.conname::text, con.contype::text, con.convalidated,
						coalesce(rn.nspname::text, ''), coalesce(rc.relname::text, '')
					FROM pg_catalog.pg_constraint con
					JOIN pg_catalog.pg_class c ON c.oid = con.conrelid
					JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
					LEFT JOIN pg_catalog.pg_class rc ON rc.oid = con.confrelid
					LEFT JOIN pg_catalog.pg_namespace rn ON rn.oid = rc.relnamespace
					WHERE n.nspname = ANY ($1::text[])`,
					[schemaParam]
				)
			: -1
		const idxsIdx =
			Arr.isReadonlyArrayNonEmpty(expected.indexes) && Arr.isReadonlyArrayNonEmpty(allSchemas)
				? addCatalogStep(
						`SELECT in_n.nspname::text, ic.relname::text, tn.nspname::text, tc.relname::text, ix.indisvalid, ix.indisready, ix.indisunique
						FROM pg_catalog.pg_index ix
						JOIN pg_catalog.pg_class ic ON ic.oid = ix.indexrelid
						JOIN pg_catalog.pg_namespace in_n ON in_n.oid = ic.relnamespace
						JOIN pg_catalog.pg_class tc ON tc.oid = ix.indrelid
						JOIN pg_catalog.pg_namespace tn ON tn.oid = tc.relnamespace
						WHERE in_n.nspname = ANY ($1::text[])`,
						[schemaParam]
					)
				: -1
		const fnsIdx =
			Arr.isReadonlyArrayNonEmpty(expected.functions) && Arr.isReadonlyArrayNonEmpty(allSchemas)
				? addCatalogStep(
						`SELECT n.nspname::text, p.proname::text, p.pronargs::text
						FROM pg_catalog.pg_proc p
						JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
						WHERE n.nspname = ANY ($1::text[]) AND p.prokind = 'f'`,
						[schemaParam]
					)
				: -1
		const polsIdx =
			Arr.isReadonlyArrayNonEmpty(expected.policies) && Arr.isReadonlyArrayNonEmpty(allSchemas)
				? addCatalogStep(
						`SELECT n.nspname::text, c.relname::text, p.polname::text, p.polcmd::text,
							coalesce((SELECT string_agg(r.rolname::text, ',' ORDER BY r.rolname) FROM unnest(p.polroles) AS rid JOIN pg_catalog.pg_roles r ON r.oid = rid), '')
						FROM pg_catalog.pg_policy p
						JOIN pg_catalog.pg_class c ON c.oid = p.polrelid
						JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
						WHERE n.nspname = ANY ($1::text[])`,
						[schemaParam]
					)
				: -1

		const catalogOutcomes = yield* runFormatFlight(metered, catalogSteps)

		const foundSchemas = new Set<string>()
		if (schemasIdx >= 0) {
			const res = yield* outcomeAt(
				catalogOutcomes,
				schemasIdx,
				`${root}: verifying applied snapshot schemas`
			)
			for (const [name = ""] of res.rows) {
				foundSchemas.add(name)
			}
		}
		for (const s of expected.schemas) {
			if (!foundSchemas.has(s)) {
				mismatches.push(`schema ${s} is missing`)
			}
		}

		const foundRoles = new Set<string>()
		if (rolesIdx >= 0) {
			const res = yield* outcomeAt(
				catalogOutcomes,
				rolesIdx,
				`${root}: verifying applied snapshot roles`
			)
			for (const [name = ""] of res.rows) {
				foundRoles.add(name)
			}
		}
		for (const r of expected.roles) {
			if (!foundRoles.has(r)) {
				mismatches.push(`role ${r} is missing`)
			}
		}

		if (membershipsIdx >= 0) {
			const res = yield* outcomeAt(
				catalogOutcomes,
				membershipsIdx,
				`${root}: verifying applied snapshot role memberships`
			)
			const foundMemberships = new Set(Arr.map(res.rows, ([r = "", m = ""]) => `${r}\0${m}`))
			for (const [r, m] of expected.memberships) {
				if (!foundMemberships.has(`${r}\0${m}`)) {
					mismatches.push(`role membership ${m} -> ${r} is missing`)
				}
			}
		}

		const unvalidatedDomainChecks: Array<UnvalidatedDomainCheck> = []
		if (domainsIdx >= 0) {
			const res = yield* outcomeAt(
				catalogOutcomes,
				domainsIdx,
				`${root}: verifying applied snapshot domains`
			)
			const domainInfo = new Map<
				string,
				{
					readonly oid: string
					readonly baseFormat: string
					readonly checks: Map<string, boolean>
				}
			>()
			for (const [
				s = "",
				n = "",
				oid = "",
				baseFormat = "",
				cname = "",
				validated = "f"
			] of res.rows) {
				const key = `${s}\0${n}`
				let info = domainInfo.get(key)
				if (info === undefined) {
					info = { oid, baseFormat, checks: new Map<string, boolean>() }
					domainInfo.set(key, info)
				}
				if (cname !== "") {
					info.checks.set(cname, validated === "t")
				}
			}
			for (const d of expected.domains) {
				const info = domainInfo.get(`${d.schema}\0${d.name}`)
				if (info === undefined) {
					mismatches.push(`domain ${d.schema}.${d.name} is missing`)
				} else {
					for (const ck of d.checks) {
						const validated = info.checks.get(ck.name)
						if (validated === undefined) {
							mismatches.push(
								`domain constraint ${d.schema}.${d.name}.${ck.name} is missing or not valid`
							)
						} else if (!validated) {
							unvalidatedDomainChecks.push({
								domain: d,
								oid: info.oid,
								baseFormat: info.baseFormat,
								check: ck
							})
						}
					}
				}
			}
		}

		if (Arr.isReadonlyArrayNonEmpty(unvalidatedDomainChecks)) {
			const unvalMismatches = yield* verifyUnvalidatedCompositeDomainChecks(
				metered,
				root,
				expected.tables,
				unvalidatedDomainChecks
			)
			for (const m of unvalMismatches) {
				mismatches.push(m)
			}
		}

		if (compositesIdx >= 0) {
			const res = yield* outcomeAt(
				catalogOutcomes,
				compositesIdx,
				`${root}: verifying applied snapshot composite types`
			)
			const foundComposites = new Set(Arr.map(res.rows, ([s = "", n = ""]) => `${s}\0${n}`))
			for (const [s, n] of expected.composites) {
				if (!foundComposites.has(`${s}\0${n}`)) {
					mismatches.push(`composite type ${s}.${n} is missing`)
				}
			}
		}

		const relMeta = new Map<
			string,
			Readonly<{ relkind: string; persistence: string; rls: boolean }>
		>()
		const tableColumns = new Map<
			string,
			Map<string, Readonly<{ notNull: boolean; generated: boolean }>>
		>()
		const tableConstraints = new Map<
			string,
			Map<
				string,
				Readonly<{ contype: string; validated: boolean; refSchema: string; refTable: string }>
			>
		>()

		if (relsIdx >= 0) {
			const relRes = yield* outcomeAt(
				catalogOutcomes,
				relsIdx,
				`${root}: verifying applied snapshot relations`
			)
			for (const [s = "", n = "", relkind = "", persistence = "", rls = "f"] of relRes.rows) {
				relMeta.set(`${s}\0${n}`, { relkind, persistence, rls: rls === "t" })
			}
		}
		if (colsIdx >= 0) {
			const colRes = yield* outcomeAt(
				catalogOutcomes,
				colsIdx,
				`${root}: verifying applied snapshot columns`
			)
			for (const [s = "", r = "", col = "", nn = "f", gen = ""] of colRes.rows) {
				const key = `${s}\0${r}`
				const cols =
					tableColumns.get(key) ??
					new Map<string, Readonly<{ notNull: boolean; generated: boolean }>>()
				cols.set(col, { notNull: nn === "t", generated: gen === "s" })
				tableColumns.set(key, cols)
			}
		}
		if (consIdx >= 0) {
			const conRes = yield* outcomeAt(
				catalogOutcomes,
				consIdx,
				`${root}: verifying applied snapshot constraints`
			)
			for (const [
				s = "",
				r = "",
				cname = "",
				contype = "",
				validated = "f",
				refSchema = "",
				refTable = ""
			] of conRes.rows) {
				const key = `${s}\0${r}`
				const cons =
					tableConstraints.get(key) ??
					new Map<
						string,
						Readonly<{
							contype: string
							validated: boolean
							refSchema: string
							refTable: string
						}>
					>()
				cons.set(cname, { contype, validated: validated === "t", refSchema, refTable })
				tableConstraints.set(key, cons)
			}
		}

		for (const t of expected.tables) {
			const key = `${t.schema}\0${t.name}`
			const meta = relMeta.get(key)
			if (meta === undefined || (meta.relkind !== "r" && meta.relkind !== "p")) {
				mismatches.push(`table ${t.schema}.${t.name} is missing`)
				continue
			}
			const wantPers = t.logged ? "p" : "u"
			if (meta.persistence !== wantPers) {
				mismatches.push(
					`table ${t.schema}.${t.name} has persistence ${meta.persistence}, expected ${wantPers}`
				)
			}
			const cols =
				tableColumns.get(key) ??
				new Map<string, Readonly<{ notNull: boolean; generated: boolean }>>()
			for (const col of t.columns) {
				const actual = cols.get(col.name)
				if (actual === undefined) {
					mismatches.push(`column ${t.schema}.${t.name}.${col.name} is missing`)
				} else if (!actual.notNull || actual.generated !== col.generated) {
					mismatches.push(
						`column ${t.schema}.${t.name}.${col.name} shape differs (notNull=${String(actual.notNull)}, generated=${String(actual.generated)})`
					)
				}
			}
			const cons =
				tableConstraints.get(key) ??
				new Map<
					string,
					Readonly<{ contype: string; validated: boolean; refSchema: string; refTable: string }>
				>()
			if (t.primaryKey !== "") {
				const pk = cons.get(t.primaryKey)
				if (pk?.contype !== "p") {
					mismatches.push(`primary key ${t.schema}.${t.name}.${t.primaryKey} is missing`)
				}
			}
			for (const conName of t.constraints) {
				const c = cons.get(conName)
				if (c === undefined || !c.validated) {
					mismatches.push(`constraint ${t.schema}.${t.name}.${conName} is missing or not valid`)
				}
			}
		}

		for (const [s, v] of expected.views) {
			const meta = relMeta.get(`${s}\0${v}`)
			if (meta?.relkind !== "v") {
				mismatches.push(`view ${s}.${v} is missing`)
			}
		}

		for (const [s, t] of expected.rlsEnabled) {
			const meta = relMeta.get(`${s}\0${t}`)
			if (meta === undefined || !meta.rls) {
				mismatches.push(`row security on ${s}.${t} is disabled or table is missing`)
			}
		}

		for (const fk of expected.foreignKeys) {
			const cons = tableConstraints.get(`${fk.schema}\0${fk.table}`)
			const actual = cons?.get(fk.name)
			if (actual?.contype !== "f" || !actual.validated) {
				mismatches.push(`foreign key ${fk.schema}.${fk.table}.${fk.name} is missing or not valid`)
			} else if (
				fk.target.kind === "target" &&
				(actual.refSchema !== fk.target.refSchema || actual.refTable !== fk.target.refTable)
			) {
				mismatches.push(
					`foreign key ${fk.schema}.${fk.table}.${fk.name} references ${actual.refSchema}.${actual.refTable}, expected ${fk.target.refSchema}.${fk.target.refTable}`
				)
			}
		}

		if (idxsIdx >= 0) {
			const idxRes = yield* outcomeAt(
				catalogOutcomes,
				idxsIdx,
				`${root}: verifying applied snapshot indexes`
			)
			const foundIndexes = new Map<
				string,
				Readonly<{
					tableSchema: string
					tableName: string
					valid: boolean
					ready: boolean
					unique: boolean
				}>
			>()
			for (const [
				is = "",
				iname = "",
				ts = "",
				tname = "",
				valid = "f",
				ready = "f",
				unique = "f"
			] of idxRes.rows) {
				foundIndexes.set(`${is}\0${iname}`, {
					tableSchema: ts,
					tableName: tname,
					valid: valid === "t",
					ready: ready === "t",
					unique: unique === "t"
				})
			}
			for (const idx of expected.indexes) {
				const actual = foundIndexes.get(`${idx.schema}\0${idx.name}`)
				if (actual === undefined) {
					mismatches.push(`index ${idx.schema}.${idx.name} is missing`)
				} else if (
					actual.tableSchema !== idx.tableSchema ||
					actual.tableName !== idx.tableName ||
					!actual.valid ||
					!actual.ready ||
					actual.unique !== idx.unique
				) {
					mismatches.push(
						`index ${idx.schema}.${idx.name} is invalid or differs on ${actual.tableSchema}.${actual.tableName} (valid=${String(actual.valid)}, ready=${String(actual.ready)}, unique=${String(actual.unique)})`
					)
				}
			}
		}

		if (fnsIdx >= 0) {
			const fnRes = yield* outcomeAt(
				catalogOutcomes,
				fnsIdx,
				`${root}: verifying applied snapshot functions`
			)
			const foundFns = new Set(
				Arr.map(fnRes.rows, ([s = "", n = "", arity = ""]) => `${s}\0${n}\0${arity}`)
			)
			for (const fn of expected.functions) {
				if (!foundFns.has(`${fn.schema}\0${fn.name}\0${String(fn.arity)}`)) {
					mismatches.push(`function ${fn.schema}.${fn.name}/${String(fn.arity)} is missing`)
				}
			}
		}

		if (polsIdx >= 0) {
			const polRes = yield* outcomeAt(
				catalogOutcomes,
				polsIdx,
				`${root}: verifying applied snapshot policies`
			)
			const foundPolicies = new Map<string, Readonly<{ cmd: string; roles: string }>>()
			for (const [s = "", t = "", p = "", cmd = "", polRoles = ""] of polRes.rows) {
				foundPolicies.set(`${s}\0${t}\0${p}`, { cmd, roles: polRoles })
			}
			for (const pol of expected.policies) {
				const actual = foundPolicies.get(`${pol.schema}\0${pol.table}\0${pol.name}`)
				if (actual === undefined) {
					mismatches.push(`policy ${pol.name} on ${pol.schema}.${pol.table} is missing`)
				} else if (
					pol.meta.kind === "checked" &&
					(actual.cmd !== pol.meta.cmd || actual.roles !== pol.meta.role)
				) {
					mismatches.push(
						`policy ${pol.name} on ${pol.schema}.${pol.table} differs (cmd=${actual.cmd}, roles=${actual.roles})`
					)
				}
			}
		}

		const connectRoles: Array<string> = []
		const usageRoles: Array<string> = []
		const usageSchemas: Array<string> = []
		const colRoles: Array<string> = []
		const colTables: Array<string> = []
		const colNames: Array<string> = []
		const colPrivs: Array<string> = []
		const tblRoles: Array<string> = []
		const tblRels: Array<string> = []
		const tblPrivs: Array<string> = []

		for (const g of expected.grants) {
			if (!foundRoles.has(g.role)) {
				continue
			}
			switch (g.kind) {
				case "connect":
					connectRoles.push(g.role)
					break
				case "usage":
					if (foundSchemas.has(g.schema)) {
						usageRoles.push(g.role)
						usageSchemas.push(g.schema)
					}
					break
				case "column": {
					const relKey = `${g.schema}\0${g.rel}`
					if (relMeta.has(relKey) && tableColumns.get(relKey)?.has(g.column) === true) {
						colRoles.push(g.role)
						colTables.push(qualIdent(g.schema, g.rel))
						colNames.push(g.column)
						colPrivs.push(g.privilege)
					}
					break
				}
				case "table": {
					const relKey = `${g.schema}\0${g.rel}`
					if (relMeta.has(relKey)) {
						tblRoles.push(g.role)
						tblRels.push(qualIdent(g.schema, g.rel))
						tblPrivs.push(g.privilege)
					}
					break
				}
			}
		}

		const grantSteps: Array<FormatPipelineStep> = []
		const addGrantStep = (text: string, values: ReadonlyArray<string>): number => {
			const idx = grantSteps.length
			grantSteps.push({ kind: "statement", text, values })
			return idx
		}

		const connectIdx = Arr.isReadonlyArrayNonEmpty(connectRoles)
			? addGrantStep(
					`SELECT u.r, pg_catalog.has_database_privilege(u.r, pg_catalog.current_database(), 'CONNECT')
					FROM unnest($1::text[]) AS u(r)`,
					[pgArrayLiteral(connectRoles)]
				)
			: -1
		const usageIdx = Arr.isReadonlyArrayNonEmpty(usageRoles)
			? addGrantStep(
					`SELECT u.r, u.s, pg_catalog.has_schema_privilege(u.r, u.s, 'USAGE')
					FROM unnest($1::text[], $2::text[]) AS u(r, s)`,
					[pgArrayLiteral(usageRoles), pgArrayLiteral(usageSchemas)]
				)
			: -1
		const colPrivIdx = Arr.isReadonlyArrayNonEmpty(colRoles)
			? addGrantStep(
					`SELECT u.r, u.t, u.c, u.p, pg_catalog.has_column_privilege(u.r, u.t, u.c, u.p)
					FROM unnest($1::text[], $2::text[], $3::text[], $4::text[]) AS u(r, t, c, p)`,
					[
						pgArrayLiteral(colRoles),
						pgArrayLiteral(colTables),
						pgArrayLiteral(colNames),
						pgArrayLiteral(colPrivs)
					]
				)
			: -1
		const tblPrivIdx = Arr.isReadonlyArrayNonEmpty(tblRoles)
			? addGrantStep(
					`SELECT u.r, u.t, u.p, pg_catalog.has_table_privilege(u.r, u.t, u.p)
					FROM unnest($1::text[], $2::text[], $3::text[]) AS u(r, t, p)`,
					[pgArrayLiteral(tblRoles), pgArrayLiteral(tblRels), pgArrayLiteral(tblPrivs)]
				)
			: -1

		if (Arr.isReadonlyArrayNonEmpty(grantSteps)) {
			const grantOutcomes = yield* runFormatFlight(metered, grantSteps)
			if (connectIdx >= 0) {
				const res = yield* outcomeAt(
					grantOutcomes,
					connectIdx,
					`${root}: verifying applied snapshot CONNECT grants`
				)
				for (const [role = "", ok = "f"] of res.rows) {
					if (ok !== "t") {
						mismatches.push(`CONNECT privilege for role ${role} is missing`)
					}
				}
			}
			if (usageIdx >= 0) {
				const res = yield* outcomeAt(
					grantOutcomes,
					usageIdx,
					`${root}: verifying applied snapshot schema USAGE grants`
				)
				for (const [role = "", schema = "", ok = "f"] of res.rows) {
					if (ok !== "t") {
						mismatches.push(`USAGE privilege on schema ${schema} for role ${role} is missing`)
					}
				}
			}
			if (colPrivIdx >= 0) {
				const res = yield* outcomeAt(
					grantOutcomes,
					colPrivIdx,
					`${root}: verifying applied snapshot column privileges`
				)
				for (const [role = "", rel = "", col = "", priv = "", ok = "f"] of res.rows) {
					if (ok !== "t") {
						mismatches.push(`${priv} privilege on ${rel}(${col}) for role ${role} is missing`)
					}
				}
			}
			if (tblPrivIdx >= 0) {
				const res = yield* outcomeAt(
					grantOutcomes,
					tblPrivIdx,
					`${root}: verifying applied snapshot table privileges`
				)
				for (const [role = "", rel = "", priv = "", ok = "f"] of res.rows) {
					if (ok !== "t") {
						mismatches.push(`${priv} privilege on ${rel} for role ${role} is missing`)
					}
				}
			}
		}

		if (Arr.isReadonlyArrayNonEmpty(mismatches)) {
			const targetAt =
				pending.kind === "pending"
					? `migrations/${root}/${pending.folder}`
					: `migrations/${root}/${appliedFolder}`
			const remedy =
				pending.kind === "pending"
					? `finish folder ${pending.folder} with the grizzle that started it (or restore the named objects)`
					: "no folder is pending; restore the named objects (or restore the database from backup) before retrying grizzle migrate"
			return yield* cliError(
				new Diverged({
					at: targetAt,
					detail: `cannot upgrade internals v1 -> v2 because applied snapshot ${appliedFolder} objects are missing or misshapen (${Arr.join(mismatches, "; ")}): ${remedy}`
				})
			)
		}
	})

const sameRows = (
	a: ReadonlyArray<ReadonlyArray<string>>,
	b: ReadonlyArray<ReadonlyArray<string>>
): boolean =>
	a.length === b.length &&
	Arr.every(
		Arr.zip(a, b),
		([ra, rb]) => ra.length === rb.length && Arr.every(Arr.zip(ra, rb), ([x, y]) => x === y)
	)

/**
 * Snapshots standing `(pid, virtualxid)` locks in `pg_locks` held by client sessions whose role holds explicit
 * `EXECUTE` privilege on `<internals>.{fence, lease_binding, diagnose}` (or inherits/may set such a role as a
 * non-superuser). Uses only `PUBLIC`-readable catalog columns (`pg_locks`, `pg_stat_activity.{pid, datname,
 * usesysid}`, `pg_proc.proacl`, `pg_auth_members`) so a `LOGIN CREATEROLE NOSUPERUSER` installer without
 * `pg_read_all_stats` sees every active pre-cutover login transaction while excluding `walsender`, `autovacuum`,
 * idle connections, and unrelated sessions.
 */
const snapshotPreCutoverLoginVxidsQuery = `WITH RECURSIVE grantees AS (
	SELECT acl.grantee AS role_oid
	FROM pg_catalog.pg_proc p
	JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
	CROSS JOIN LATERAL pg_catalog.aclexplode(p.proacl) AS acl
	WHERE n.nspname = $1
		AND p.proname IN ('fence', 'lease_binding', 'diagnose')
		AND acl.privilege_type = 'EXECUTE'
	UNION
	SELECT m.member AS role_oid
	FROM pg_catalog.pg_auth_members m
	JOIN grantees g ON g.role_oid = m.roleid
	JOIN pg_catalog.pg_roles r ON r.oid = m.member
	WHERE (m.inherit_option OR m.set_option)
		AND NOT r.rolsuper
)
SELECT DISTINCT l.pid::text, l.virtualxid::text
FROM pg_catalog.pg_locks l
JOIN pg_catalog.pg_stat_activity a ON a.pid = l.pid
WHERE l.locktype = 'virtualxid'
	AND l.mode = 'ExclusiveLock'
	AND l.granted
	AND l.pid <> pg_catalog.pg_backend_pid()
	AND a.datname = pg_catalog.current_database()
	AND (a.backend_type IS NULL OR a.backend_type = 'client backend')
	AND a.usesysid IN (SELECT role_oid FROM grantees)`

const pollStandingVxidsQuery = `SELECT l.pid::text, l.virtualxid::text
FROM pg_catalog.pg_locks l
JOIN unnest($1::int4[], $2::text[]) AS target(pid, vxid)
	ON l.pid = target.pid AND l.virtualxid = target.vxid
WHERE l.locktype = 'virtualxid'
	AND l.mode = 'ExclusiveLock'
	AND l.granted`

interface StandingVxid {
	readonly pid: string
	readonly vxid: string
}

const parseStandingVxids = (
	rows: ReadonlyArray<ReadonlyArray<string>>
): ReadonlyArray<StandingVxid> =>
	Arr.filterMap(rows, ([pid, vxid]) =>
		pid !== undefined && pid !== "" && vxid !== undefined && vxid !== ""
			? Result.succeed({ pid, vxid })
			: Result.failVoid
	)

/**
 * Validates that a v1 installation's recorded `generation` rows form a non-empty contiguous prefix (`0 .. k - 1`) of
 * `folders`, returning the latest applied folder and the optional pending next folder for drift reporting.
 */
export const validateV1Generations = (
	root: string,
	folders: ReadonlyArray<FormatMigrationFolder>,
	rows: ReadonlyArray<ReadonlyArray<string>>
): Effect.Effect<
	{ readonly latestApplied: FormatMigrationFolder; readonly pending: PendingFolderState },
	CliError
> =>
	Effect.gen(function* () {
		if (rows.length === 0 || rows.length > folders.length) {
			return yield* cliError(
				new Diverged({
					at: root,
					detail: `v1 installation holds ${String(rows.length)} generations, which is not a non-empty prefix of the ${String(folders.length)} committed folders`
				})
			)
		}
		for (let i = 0; i < rows.length; i += 1) {
			const [, folderName = "", ordinal = ""] = rows[i] ?? []
			const committed = folders[i]
			if (ordinal !== String(i) || committed === undefined || committed.folder !== folderName) {
				return yield* cliError(
					new Diverged({
						at: root,
						detail: `v1 generation ${String(i)} (${folderName}, ordinal ${ordinal}) does not match committed folder ${committed?.folder ?? "<none>"}`
					})
				)
			}
		}
		const latestApplied = folders[rows.length - 1]
		if (latestApplied === undefined) {
			return yield* cliError(
				new Diverged({
					at: root,
					detail: "v1 installation has no applied generation snapshot to verify"
				})
			)
		}
		const nextFolder = folders[rows.length]
		const pending: PendingFolderState =
			nextFolder !== undefined ? { kind: "pending", folder: nextFolder.folder } : { kind: "none" }
		return { latestApplied, pending }
	})

/** Outcome of running `migrateInternalsV1ToV2` for one installation. */
export type FormatMigrationOutcome = "migrated" | "alreadyV2"

/**
 * Upgrades one v1 installation to internals format v2 in two transactions separated by a lock-free `virtualxid`
 * drain barrier (zero table rewrite, zero runtime errors for live gated calls and booting handshakes):
 *
 * - Pre-exclusive-lock (0 table locks): takes `pg_try_advisory_xact_lock('grizzle:online:<root>')`, checks format/
 *   state/generations, and runs `verifySnapshotCatalogMatch` in 2 pipelined flights.
 * - TX 1 (`ACCESS EXCLUSIVE` window = 2 pipelined RTTs):
 *   Flight A acquires `v1Lock`, `retirement.lock`, and `installationLock` (`installation, generation`) NOWAIT and
 *   cheaply re-validates format, `state = 'ready'`, `advice_mode`, and generations;
 *   Flight B runs `ddlBeforeUpdate`, `updateRow`, `ddlAfterUpdate`, `functionsOff`/`functionsOn`, `invokerFunctions`,
 *   and `COMMIT` in one pipelined flight.
 * - Drain barrier (0 table locks, zero `pg_read_all_stats` requirement): snapshots standing `(pid, virtualxid)` locks
 *   of active login transactions that may still hold a pre-TX1 `pg_proc` body and waits on `pg_locks` until that
 *   fixed set drains.
 * - TX 2 (`ACCESS EXCLUSIVE` window = 2 pipelined RTTs, crash-resumable from `v2DrainingState`):
 *   Flight 1 acquires `h.lock`, `retirement.lock`, and `installationLock` NOWAIT and confirms `v2DrainingState`;
 *   Flight 2 runs compiler-emitted `ddlPhase2` (`DROP COLUMN state`) and `COMMIT`.
 */
export const migrateInternalsV1ToV2 = (
	metered: MeteredConnection,
	root: string,
	admin: Admin,
	folders: ReadonlyArray<FormatMigrationFolder>,
	until: bigint,
	attemptLockTimeoutMillis: (remainingNanos: bigint) => number,
	retryPauseNanos: (refusals: number, remainingNanos: bigint) => bigint
): Effect.Effect<FormatMigrationOutcome, CliError> => {
	const db = metered.connection
	const h = admin.history
	const u = h.formatUpgrade
	const rollback = Effect.ignore(
		runUtility(db, `${root}: rolling back internals v1 -> v2 migration`, "ROLLBACK")
	)

	const waitForStandingVxids = (
		standing: ReadonlyArray<StandingVxid>,
		refusals: number
	): Effect.Effect<void, CliError> =>
		Effect.gen(function* () {
			if (standing.length === 0) {
				return
			}
			const now = yield* Clock.monotonicTimeNanos
			if (now >= until) {
				return yield* cliError(
					new FormatDrainBusy({ root, remaining: standing.length, refusals: refusals + 1 })
				)
			}
			yield* Effect.sleep(Duration.nanos(retryPauseNanos(refusals, until - now)))
			const poll = yield* runStatement(
				db,
				`${root}: waiting for pre-cutover login transactions to end before dropping state`,
				pollStandingVxidsQuery,
				[
					pgArrayLiteral(Arr.map(standing, (s) => s.pid)),
					pgArrayLiteral(Arr.map(standing, (s) => s.vxid))
				]
			)
			const remaining = parseStandingVxids(poll.rows)
			if (remaining.length === 0) {
				return
			}
			return yield* waitForStandingVxids(remaining, refusals + 1)
		})

	const drainPreCutoverLoginTransactions = (): Effect.Effect<void, CliError> =>
		Effect.gen(function* () {
			const snap = yield* runStatement(
				db,
				`${root}: snapshotting active pre-cutover login transactions`,
				snapshotPreCutoverLoginVxidsQuery,
				[admin.internals]
			)
			const standing = parseStandingVxids(snap.rows)
			if (standing.length === 0) {
				return
			}
			yield* waitForStandingVxids(standing, 0)
		})

	const runDropStateTx = (refusals: number): Effect.Effect<FormatMigrationOutcome, CliError> =>
		Effect.gen(function* () {
			const remainingMillis = attemptLockTimeoutMillis(until - (yield* Clock.monotonicTimeNanos))
			const advOutcomes = yield* runFormatFlight(metered, [
				{ kind: "utility", sql: "BEGIN ISOLATION LEVEL READ COMMITTED" },
				{ kind: "utility", sql: `SET LOCAL lock_timeout = '${String(remainingMillis)}ms'` },
				{
					kind: "statement",
					text: "SELECT pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended($1, 0))",
					values: [`grizzle:online:${root}`]
				}
			])

			const phase2Decision = yield* Effect.result(
				Effect.gen(function* () {
					yield* outcomeAt(advOutcomes, 0, `${root}: beginning internals v2 state-column drop`)
					yield* outcomeAt(advOutcomes, 1, `${root}: bounding internals v2 drop-state lock wait`)
					const advLock = yield* outcomeAt(
						advOutcomes,
						2,
						`${root}: acquiring online migration lock for state-column drop`
					)
					if (advLock.rows[0]?.[0] !== "t") {
						return yield* cliError(new Busy({ root, refusals: refusals + 1 }))
					}
					const lockOutcomes = yield* runFormatFlight(metered, [
						{ kind: "utility", sql: h.lock.utility },
						{ kind: "utility", sql: h.retirement.lock.utility },
						{ kind: "utility", sql: u.installationLock.utility },
						{ kind: "statement", text: detectInternalsFormatQuery, values: [admin.internals] }
					])
					yield* checkLockOutcome(
						lockOutcomes,
						0,
						`${root}: taking v2 history lock for state-column drop`,
						() => cliError(new Busy({ root, refusals: refusals + 1 }))
					)
					yield* checkLockOutcome(
						lockOutcomes,
						1,
						`${root}: taking retirement barrier for state-column drop`,
						() =>
							cliError(
								new RetirementBusy({
									at: root,
									contracts: ["internals-format-v2"]
								})
							)
					)
					yield* checkLockOutcome(
						lockOutcomes,
						2,
						`${root}: taking installation exclusive lock for state-column drop`,
						() => cliError(new Busy({ root, refusals: refusals + 1 }))
					)
					const fmtAns = yield* outcomeAt(
						lockOutcomes,
						3,
						`${root}: re-checking internals format before state-column drop`
					)
					const lockedFmt = classifyInternalsFormat(fmtAns.rows[0] ?? [])
					if (lockedFmt === "v2") {
						return "alreadyV2" as const
					}
					if (lockedFmt !== "v2DrainingState") {
						return yield* cliError(
							new Diverged({
								at: root,
								detail: `installation internals format changed to ${lockedFmt} before dropping v1 state column`
							})
						)
					}
					return "dropNow" as const
				}).pipe(Effect.tapError(() => rollback))
			)

			if (Result.isFailure(phase2Decision)) {
				const err = phase2Decision.failure
				if (err.reason._tag === "Busy" || err.reason._tag === "RetirementBusy") {
					const now = yield* Clock.monotonicTimeNanos
					if (now < until) {
						yield* Effect.sleep(Duration.nanos(retryPauseNanos(refusals, until - now)))
						return yield* runDropStateTx(refusals + 1)
					}
					if (err.reason._tag === "Busy") {
						return yield* cliError(new Busy({ root, refusals: refusals + 1 }))
					}
				}
				return yield* err
			}

			if (phase2Decision.success === "alreadyV2") {
				yield* runUtility(db, `${root}: ending no-op state-column drop`, "ROLLBACK")
				return "alreadyV2" as const
			}

			const commitSteps: ReadonlyArray<FormatPipelineStep> = [
				...Arr.map(u.ddlPhase2, (stmt): FormatPipelineStep => ({
					kind: "utility",
					sql: stmt.utility
				})),
				{ kind: "utility", sql: "COMMIT" }
			]
			return yield* Effect.gen(function* () {
				const commitOutcomes = yield* runFormatFlight(metered, commitSteps)
				for (let i = 0; i < u.ddlPhase2.length; i += 1) {
					yield* outcomeAt(
						commitOutcomes,
						i,
						`${root}: dropping retired v1 installation.state column`
					)
				}
				const committed = yield* outcomeAt(
					commitOutcomes,
					u.ddlPhase2.length,
					`${root}: committing internals v2 state-column drop`
				)
				if (committed.command !== "COMMIT") {
					return yield* cliError(
						new DatabaseFault({
							detail: `${root}: committing internals v2 state-column drop: COMMIT answered ${committed.command}`
						})
					)
				}
				return "migrated" as const
			}).pipe(Effect.tapError(() => rollback))
		})

	const resumeFromDraining = (): Effect.Effect<FormatMigrationOutcome, CliError> =>
		Effect.gen(function* () {
			yield* drainPreCutoverLoginTransactions()
			return yield* runDropStateTx(0)
		})

	const validateGenerations = (
		rows: ReadonlyArray<ReadonlyArray<string>>
	): Effect.Effect<
		{ readonly latestApplied: FormatMigrationFolder; readonly pending: PendingFolderState },
		CliError
	> => validateV1Generations(root, folders, rows)

	const attempt = (refusals: number): Effect.Effect<FormatMigrationOutcome, CliError> =>
		Effect.gen(function* () {
			const remainingMillis = attemptLockTimeoutMillis(until - (yield* Clock.monotonicTimeNanos))
			const preOutcomes = yield* runFormatFlight(metered, [
				{ kind: "utility", sql: "BEGIN ISOLATION LEVEL READ COMMITTED" },
				{ kind: "utility", sql: `SET LOCAL lock_timeout = '${String(remainingMillis)}ms'` },
				{
					kind: "statement",
					text: "SELECT pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended($1, 0))",
					values: [`grizzle:online:${root}`]
				},
				{ kind: "statement", text: detectInternalsFormatQuery, values: [admin.internals] }
			])

			const preResult = yield* Effect.result(
				Effect.gen(function* () {
					yield* outcomeAt(preOutcomes, 0, `${root}: beginning internals v1 -> v2 migration`)
					yield* outcomeAt(preOutcomes, 1, `${root}: bounding internals format migration lock wait`)
					const advLock = yield* outcomeAt(
						preOutcomes,
						2,
						`${root}: acquiring online migration lock for format upgrade`
					)
					if (advLock.rows[0]?.[0] !== "t") {
						return yield* cliError(new Busy({ root, refusals: refusals + 1 }))
					}
					const preFmtAns = yield* outcomeAt(
						preOutcomes,
						3,
						`${root}: detecting internals format version`
					)
					const preFmt = classifyInternalsFormat(preFmtAns.rows[0] ?? [])
					if (preFmt === "v2") {
						return { kind: "alreadyV2" as const }
					}
					if (preFmt === "v2DrainingState") {
						return { kind: "resumeDraining" as const }
					}
					if (preFmt !== "v1") {
						return yield* cliError(
							new Diverged({
								at: root,
								detail: `cannot upgrade internals format from unexpected state ${preFmt}`
							})
						)
					}
					const v1ReadOutcomes = yield* runFormatFlight(metered, [
						{ kind: "statement", text: u.v1Installation.text, values: [] },
						{ kind: "statement", text: u.v1Generations.text, values: [] }
					])
					const preInst = yield* checkLockOutcome(
						v1ReadOutcomes,
						0,
						`${root}: reading v1 installation state`,
						() => cliError(new Busy({ root, refusals: refusals + 1 }))
					)
					if (preInst.rows.length !== 1) {
						return yield* cliError(
							new Diverged({
								at: root,
								detail: `v1 installation table holds ${String(preInst.rows.length)} rows, expected 1`
							})
						)
					}
					const [preState = "", preAdvice = ""] = preInst.rows[0] ?? []
					if (preState === "migrating") {
						return yield* cliError(
							new Diverged({
								at: root,
								detail:
									"installation is in v1 migrating state; finish or roll back the interrupted migration with the v1 grizzle that started it"
							})
						)
					}
					if (preState !== "ready") {
						return yield* cliError(
							new Diverged({
								at: root,
								detail: `installation is in v1 ${preState} state; finish or roll back the interrupted migration with the v1 grizzle that started it`
							})
						)
					}
					if (preAdvice !== "Off" && preAdvice !== "On") {
						return yield* cliError(
							new Diverged({
								at: root,
								detail: `installation holds unexpected advice_mode ${preAdvice}`
							})
						)
					}
					const preGens = yield* checkLockOutcome(
						v1ReadOutcomes,
						1,
						`${root}: reading v1 generations`,
						() => cliError(new Busy({ root, refusals: refusals + 1 }))
					)
					const { latestApplied, pending } = yield* validateGenerations(preGens.rows)

					yield* verifySnapshotCatalogMatch(
						metered,
						root,
						latestApplied.folder,
						latestApplied.snapshotValue,
						pending
					)

					const lockOutcomes = yield* runFormatFlight(metered, [
						{ kind: "utility", sql: u.v1Lock.utility },
						{ kind: "utility", sql: h.retirement.lock.utility },
						{ kind: "utility", sql: u.installationLock.utility },
						{ kind: "statement", text: detectInternalsFormatQuery, values: [admin.internals] },
						{ kind: "statement", text: u.v1Installation.text, values: [] },
						{ kind: "statement", text: u.v1Generations.text, values: [] }
					])

					yield* checkLockOutcome(lockOutcomes, 0, `${root}: taking v1 history lock`, () =>
						cliError(new Busy({ root, refusals: refusals + 1 }))
					)
					yield* checkLockOutcome(
						lockOutcomes,
						1,
						`${root}: taking retirement barrier for format upgrade`,
						() =>
							cliError(
								new RetirementBusy({
									at: root,
									contracts: ["internals-format-v2"]
								})
							)
					)
					yield* checkLockOutcome(
						lockOutcomes,
						2,
						`${root}: taking installation exclusive lock for format upgrade`,
						() => cliError(new Busy({ root, refusals: refusals + 1 }))
					)

					const lockedFmtAns = yield* outcomeAt(
						lockOutcomes,
						3,
						`${root}: re-checking internals format under lock`
					)
					const lockedFmt = classifyInternalsFormat(lockedFmtAns.rows[0] ?? [])
					if (lockedFmt === "v2") {
						return { kind: "alreadyV2" as const }
					}
					if (lockedFmt === "v2DrainingState") {
						return { kind: "resumeDraining" as const }
					}
					if (lockedFmt !== "v1") {
						return yield* cliError(
							new Diverged({
								at: root,
								detail: `installation internals format changed to ${lockedFmt} while acquiring format upgrade locks`
							})
						)
					}

					const lockedInst = yield* outcomeAt(
						lockOutcomes,
						4,
						`${root}: re-reading v1 installation state under lock`
					)
					if (lockedInst.rows.length !== 1) {
						return yield* cliError(
							new Diverged({
								at: root,
								detail: `v1 installation table holds ${String(lockedInst.rows.length)} rows, expected 1`
							})
						)
					}
					const [lockedState = "", lockedAdvice = ""] = lockedInst.rows[0] ?? []
					if (lockedState !== "ready") {
						return yield* cliError(
							new Diverged({
								at: root,
								detail: `installation is in v1 ${lockedState} state; finish or roll back the interrupted migration with the v1 grizzle that started it`
							})
						)
					}
					const lockedGens = yield* outcomeAt(
						lockOutcomes,
						5,
						`${root}: re-reading v1 generations under lock`
					)
					if (lockedAdvice !== preAdvice || !sameRows(lockedGens.rows, preGens.rows)) {
						return { kind: "retryChanged" as const }
					}

					const upgradeStmts = [
						...u.ddlBeforeUpdate,
						...u.updateRow,
						...u.ddlAfterUpdate,
						...(lockedAdvice === "On" ? u.functionsOn : u.functionsOff),
						...u.invokerFunctions
					]
					const commitSteps: ReadonlyArray<FormatPipelineStep> = [
						...Arr.map(upgradeStmts, (stmt): FormatPipelineStep => ({
							kind: "utility",
							sql: stmt.utility
						})),
						{ kind: "utility", sql: "COMMIT" }
					]
					const commitOutcomes = yield* runFormatFlight(metered, commitSteps)
					for (let i = 0; i < upgradeStmts.length; i += 1) {
						yield* outcomeAt(
							commitOutcomes,
							i,
							`${root}: applying internals v1 -> v2 format upgrade`
						)
					}
					const committed = yield* outcomeAt(
						commitOutcomes,
						upgradeStmts.length,
						`${root}: committing internals v1 -> v2 migration`
					)
					if (committed.command !== "COMMIT") {
						return yield* cliError(
							new DatabaseFault({
								detail: `${root}: committing internals v1 -> v2 migration: COMMIT answered ${committed.command}`
							})
						)
					}
					return { kind: "phase1Committed" as const }
				}).pipe(Effect.tapError(() => rollback))
			)

			if (Result.isFailure(preResult)) {
				const err = preResult.failure
				if (err.reason._tag === "Busy" || err.reason._tag === "RetirementBusy") {
					const now = yield* Clock.monotonicTimeNanos
					if (now < until) {
						yield* Effect.sleep(Duration.nanos(retryPauseNanos(refusals, until - now)))
						return yield* attempt(refusals + 1)
					}
					if (err.reason._tag === "Busy") {
						return yield* cliError(new Busy({ root, refusals: refusals + 1 }))
					}
				}
				return yield* err
			}

			switch (preResult.success.kind) {
				case "alreadyV2":
					yield* runUtility(db, `${root}: ending no-op format check`, "ROLLBACK")
					return "alreadyV2" as const
				case "resumeDraining":
					yield* runUtility(db, `${root}: ending format check before draining state`, "ROLLBACK")
					return yield* resumeFromDraining()
				case "retryChanged": {
					yield* runUtility(
						db,
						`${root}: retrying format upgrade after concurrent folder`,
						"ROLLBACK"
					)
					const now = yield* Clock.monotonicTimeNanos
					if (now < until) {
						yield* Effect.sleep(Duration.nanos(retryPauseNanos(refusals, until - now)))
						return yield* attempt(refusals + 1)
					}
					return yield* cliError(new Busy({ root, refusals: refusals + 1 }))
				}
				case "phase1Committed":
					yield* drainPreCutoverLoginTransactions()
					yield* runDropStateTx(0)
					return "migrated" as const
			}
		})

	return attempt(0)
}
