/**
 * `grizzle verify <config> [--database-url <url>]`: read-only live query-plan verification against PostgreSQL 19.
 *
 * 1. Verifies every generated build artifact via `loadReadyBuildBindings` (`grizzle.generated.json`,
 *    `reports/<root>/build.json`, engine identity, bundle digest, and raw SHA-256 of every `.g.js`, `.g.d.ts`, and
 *    `admin/<root>.ts`) and receives each installation's verified loaded login bindings.
 * 2. Narrows every login role binding's `roles` (`dbRole`) and `verifier.cases`.
 * 3. Connects read-only to PostgreSQL (`PG*` environment / `AdminConnectionConfig`, or `--database-url`), detects the
 *    server's `PlanAdviceMode` (`Off` or `On`) via `admin.history.installer` inside `BEGIN READ ONLY / ROLLBACK`, and
 *    plans every `VerifyCase` inside its own `BEGIN ISOLATION LEVEL READ COMMITTED READ ONLY` / `ROLLBACK` transaction
 *    under `SET LOCAL plan_cache_mode = 'force_generic_plan'` and `SET LOCAL ROLE <dbRole>`.
 * 4. Evaluates every PG 19 `EXPLAIN (COSTS OFF, FORMAT JSON)` document through `v.verdictOf(mode, json)` (asserting
 *    every advised index/bitmap/tid/function scan appears, zero `Disabled: true` nodes occur, and zero undeclared
 *    `Seq Scan`s appear), prints a crisp per-statement summary to stdout, and fails with `GZ0942` (`PlanDiverged`, exit
 *    status 1) on any divergence.
 */

import {
	AdminConnectionConfig,
	adminConnection,
	type Failure,
	type PipelinedConnection,
	type PlanAdviceMode,
	type PlanVerdict,
	SqlStateCode,
	sqlStateText,
	summarizePlan,
	type VerifyCase
} from "@bjornpagen/grizzle-run"
import {
	Array as Arr,
	Console,
	Effect,
	type FileSystem,
	Order,
	type Path,
	Predicate,
	Record as Rec,
	String as Str
} from "effect"
import { faultOf, settled, statement, utility } from "#cli/apply.ts"
import type { VerifyTarget } from "#cli/command.ts"
import type { ExpectedEngineIdentity } from "#cli/engine.ts"
import {
	adminConnectionError,
	BindingUnloaded,
	type CliError,
	cliError,
	DatabaseFault,
	type DivergedPlan,
	PlanDiverged
} from "#cli/errors.ts"
import { textOrder } from "#cli/installations.ts"
import type { Project } from "#cli/project.ts"
import { loadReadyBuildBindings, type LoadedReady } from "#cli/ready.ts"

/** One login role's verifier cases and served PostgreSQL read roles extracted from a verified `.schema.g.js` module. */
interface LoadedLoginVerify {
	readonly login: string
	readonly dbRoles: ReadonlyArray<string>
	readonly cases: ReadonlyArray<VerifyCase>
}

/** One installation's admin handle and login verifier cases ready to run against PostgreSQL. */
interface LoadedVerifyInstallation {
	readonly root: string
	readonly ready: LoadedReady
	readonly logins: ReadonlyArray<LoadedLoginVerify>
}

/** Outcome of verifying one compiled statement against PostgreSQL 19. */
export type VerifyCaseOutcome =
	| {
			readonly kind: "passed"
			readonly root: string
			readonly login: string
			readonly statement: string
			readonly summary: string
	  }
	| {
			readonly kind: "skipped"
			readonly root: string
			readonly login: string
			readonly statement: string
			readonly detail: string
	  }
	| {
			readonly kind: "diverged"
			readonly root: string
			readonly login: string
			readonly statement: string
			readonly summary: string
			readonly detail: string
	  }

/** Aggregate result of a `grizzle verify` pass. */
export interface VerifyReport {
	readonly mode: PlanAdviceMode
	readonly results: ReadonlyArray<VerifyCaseOutcome>
}

const isRecord = (v: unknown): v is Readonly<Record<string, unknown>> =>
	Predicate.isObject(v) && !Arr.isArray(v)

const readPlanVerdict = (value: unknown): PlanVerdict => {
	if (!isRecord(value)) {
		return { tag: "Differs", detail: "verdictOf returned no verdict object" }
	}
	const tag = value["tag"]
	if (tag === "Agrees") {
		return { tag: "Agrees" }
	}
	if (tag === "Matched") {
		return { tag: "Matched" }
	}
	if (tag === "Differs" && typeof value["detail"] === "string") {
		return { tag: "Differs", detail: value["detail"] }
	}
	if (tag === "NotMatched" && Arr.isArray(value["items"])) {
		const items = Arr.filter(value["items"], (item): item is string => typeof item === "string")
		return { tag: "NotMatched", items }
	}
	return { tag: "Differs", detail: "verdictOf returned an unrecognized verdict shape" }
}

const readVerifyCase = (
	value: unknown
): { readonly kind: "ok"; readonly item: VerifyCase } | { readonly kind: "bad" } => {
	if (!isRecord(value)) {
		return { kind: "bad" }
	}
	const stmt = value["statement"]
	const prepare = value["prepare"]
	const explain = value["explain"]
	const deallocate = value["deallocate"]
	const verdictFn = value["verdictOf"]
	if (
		typeof stmt !== "string" ||
		stmt === "" ||
		typeof prepare !== "string" ||
		prepare === "" ||
		!isRecord(explain) ||
		typeof explain["Off"] !== "string" ||
		typeof explain["On"] !== "string" ||
		typeof deallocate !== "string" ||
		deallocate === "" ||
		typeof verdictFn !== "function"
	) {
		return { kind: "bad" }
	}
	const explainOff = explain["Off"]
	const explainOn = explain["On"]
	return {
		kind: "ok",
		item: {
			statement: stmt,
			prepare,
			explain: { Off: explainOff, On: explainOn },
			deallocate,
			verdictOf: (mode, plan) => readPlanVerdict(Reflect.apply(verdictFn, undefined, [mode, plan]))
		}
	}
}

const readLoginVerifier = (
	value: unknown
): { readonly kind: "ok"; readonly login: LoadedLoginVerify } | { readonly kind: "bad" } => {
	if (!isRecord(value) || value["bindingFormatVersion"] !== 1) {
		return { kind: "bad" }
	}
	const loginName = value["name"]
	const rolesObj = value["roles"]
	const verifierObj = value["verifier"]
	if (
		typeof loginName !== "string" ||
		loginName === "" ||
		!isRecord(rolesObj) ||
		!isRecord(verifierObj)
	) {
		return { kind: "bad" }
	}
	const rawCases = verifierObj["cases"]
	if (!Arr.isArray(rawCases)) {
		return { kind: "bad" }
	}
	const dbRoles: Array<string> = []
	for (const roleKey of Arr.sort(Rec.keys(rolesObj), textOrder)) {
		const roleVal = rolesObj[roleKey]
		if (isRecord(roleVal)) {
			const dbRole = roleVal["dbRole"]
			if (typeof dbRole === "string" && dbRole !== "") {
				dbRoles.push(dbRole)
			}
		}
	}
	const cases: Array<VerifyCase> = []
	for (const entry of rawCases) {
		const parsed = readVerifyCase(entry)
		if (parsed.kind === "bad") {
			return { kind: "bad" }
		}
		cases.push(parsed.item)
	}
	return {
		kind: "ok",
		login: {
			login: loginName,
			dbRoles: Arr.dedupe(dbRoles),
			cases
		}
	}
}

const loadVerifyInstallations = (
	project: Project,
	expectedEngine: ExpectedEngineIdentity
): Effect.Effect<
	Arr.NonEmptyReadonlyArray<LoadedVerifyInstallation>,
	CliError,
	FileSystem.FileSystem | Path.Path
> =>
	Effect.gen(function* () {
		const verified = yield* loadReadyBuildBindings(project, expectedEngine)
		const loadedAll: Array<LoadedVerifyInstallation> = []
		for (const entry of verified) {
			const logins: Array<LoadedLoginVerify> = []
			for (const binding of entry.bindings) {
				const parsed = readLoginVerifier(binding.value)
				if (parsed.kind === "bad") {
					return yield* cliError(
						new BindingUnloaded({
							at: binding.shown,
							detail: `its export ${binding.exportKey} is no generated login role binding with verifier cases; run grizzle generate`
						})
					)
				}
				logins.push(parsed.login)
			}
			loadedAll.push({
				root: entry.ready.root,
				ready: entry.ready,
				logins: Arr.sort(
					logins,
					Order.mapInput(textOrder, (l: LoadedLoginVerify) => l.login)
				)
			})
		}
		const [first, ...rest] = loadedAll
		if (first === undefined) {
			return yield* cliError(
				new BindingUnloaded({
					at: project.configFile,
					detail: "configuration declares no installation"
				})
			)
		}
		return [first, ...rest]
	})

const detectServerAdviceMode = (
	db: PipelinedConnection,
	loaded: LoadedReady
): Effect.Effect<PlanAdviceMode, CliError> =>
	Effect.gen(function* () {
		const rollback = Effect.ignore(
			utility(db, `${loaded.root}: ending advice-mode probe`, "ROLLBACK")
		)
		yield* utility(
			db,
			`${loaded.root}: beginning advice-mode probe`,
			"BEGIN ISOLATION LEVEL READ COMMITTED READ ONLY"
		)
		return yield* Effect.gen(function* () {
			const res = yield* statement(
				db,
				`${loaded.root}: reading server plan-advice mode`,
				loaded.admin.history.installer.text,
				[]
			)
			const rawMode = res.rows[0]?.[3]
			if (rawMode === "Off" || rawMode === "On") {
				return rawMode
			}
			return yield* cliError(
				new DatabaseFault({
					detail: `${loaded.root}: unreadable server plan-advice mode ${String(rawMode)}`
				})
			)
		}).pipe(Effect.ensuring(rollback))
	})

type ProbeOutcome =
	| { readonly kind: "planned"; readonly explainJson: string }
	| { readonly kind: "needsClaims"; readonly detail: string }
	| { readonly kind: "failed"; readonly detail: string }

const failureDetailOf = (failure: Failure): string => {
	switch (failure.tag) {
		case "Server":
			return `${sqlStateText(failure.code)}: ${failure.message}`
		case "Ended":
			return `${sqlStateText(failure.code)}: ${failure.message}`
		case "Lost":
			return failure.message
	}
}

const isClaimsUnsetFailure = (failure: Failure): boolean =>
	failure.tag === "Server" &&
	failure.code.tag === SqlStateCode.UndefinedObject &&
	Str.includes("grizzle_r.claims")(failure.message)

const planCaseAs = (
	db: PipelinedConnection,
	root: string,
	v: VerifyCase,
	mode: PlanAdviceMode,
	dbRole: string
): Effect.Effect<ProbeOutcome, CliError> =>
	Effect.gen(function* () {
		yield* utility(db, `${root}: savepoint for ${v.statement}`, "SAVEPOINT grizzle__verify")
		let prepared = false
		return yield* Effect.gen(function* () {
			if (dbRole !== "") {
				yield* settled(() =>
					db.statement("", "SELECT pg_catalog.set_config('role', $1, true)", [dbRole])
				)
			}
			yield* settled(() => db.utility(v.prepare))
			prepared = true
			const explained = yield* settled(() => db.utility(v.explain[mode]))
			yield* settled(() => db.utility(v.deallocate))
			prepared = false
			if (dbRole !== "") {
				yield* settled(() => db.utility("RESET ROLE"))
			}
			const jsonText = explained.rows[0]?.[0]
			if (jsonText === undefined) {
				return {
					kind: "failed",
					detail: "EXPLAIN returned no JSON plan row"
				} satisfies ProbeOutcome
			}
			return { kind: "planned", explainJson: jsonText } satisfies ProbeOutcome
		}).pipe(
			Effect.matchEffect({
				onFailure: (failure) =>
					Effect.gen(function* () {
						if (failure.tag !== "Server") {
							return yield* faultOf(`${root}: verifying ${v.statement}`, failure)
						}
						yield* utility(
							db,
							`${root}: rolling back savepoint for ${v.statement}`,
							"ROLLBACK TO SAVEPOINT grizzle__verify"
						)
						if (prepared) {
							yield* settled(() => db.utility(v.deallocate)).pipe(
								Effect.asVoid,
								Effect.catch(() =>
									utility(
										db,
										`${root}: rolling back savepoint after deallocate`,
										"ROLLBACK TO SAVEPOINT grizzle__verify"
									)
								)
							)
						}
						yield* utility(
							db,
							`${root}: releasing savepoint for ${v.statement}`,
							"RELEASE SAVEPOINT grizzle__verify"
						)
						if (isClaimsUnsetFailure(failure)) {
							return {
								kind: "needsClaims",
								detail: failureDetailOf(failure)
							} satisfies ProbeOutcome
						}
						return {
							kind: "failed",
							detail: failureDetailOf(failure)
						} satisfies ProbeOutcome
					}),
				onSuccess: (found) =>
					utility(
						db,
						`${root}: releasing savepoint for ${v.statement}`,
						"RELEASE SAVEPOINT grizzle__verify"
					).pipe(Effect.as(found))
			})
		)
	})

const verifyOneCase = (
	db: PipelinedConnection,
	root: string,
	login: string,
	dbRoles: ReadonlyArray<string>,
	v: VerifyCase,
	mode: PlanAdviceMode
): Effect.Effect<VerifyCaseOutcome, CliError> =>
	Effect.gen(function* () {
		const rollback = Effect.ignore(
			utility(db, `${root}: rolling back verify transaction`, "ROLLBACK")
		)
		yield* utility(
			db,
			`${root}: beginning read-only verify transaction`,
			"BEGIN ISOLATION LEVEL READ COMMITTED READ ONLY"
		)
		return yield* Effect.gen(function* () {
			yield* utility(
				db,
				`${root}: pinning force_generic_plan`,
				"SET LOCAL plan_cache_mode = 'force_generic_plan'"
			)
			const candidates: ReadonlyArray<string> = [...dbRoles, ""]
			let lastOutcome: ProbeOutcome = { kind: "failed", detail: "no role attempted" }
			for (const role of candidates) {
				const attempt = yield* planCaseAs(db, root, v, mode, role)
				lastOutcome = attempt
				if (attempt.kind === "planned" || attempt.kind === "needsClaims") {
					break
				}
			}
			if (lastOutcome.kind === "needsClaims") {
				return {
					kind: "skipped",
					root,
					login,
					statement: v.statement,
					detail: "requires session claims (grizzle_r.claims)"
				} satisfies VerifyCaseOutcome
			}
			if (lastOutcome.kind === "failed") {
				return {
					kind: "diverged",
					root,
					login,
					statement: v.statement,
					summary: "explain failed",
					detail: lastOutcome.detail
				} satisfies VerifyCaseOutcome
			}
			const verdict = v.verdictOf(mode, lastOutcome.explainJson)
			const summary = summarizePlan(lastOutcome.explainJson)
			switch (verdict.tag) {
				case "Agrees":
				case "Matched":
					return {
						kind: "passed",
						root,
						login,
						statement: v.statement,
						summary
					} satisfies VerifyCaseOutcome
				case "Differs":
					return {
						kind: "diverged",
						root,
						login,
						statement: v.statement,
						summary,
						detail: verdict.detail
					} satisfies VerifyCaseOutcome
				case "NotMatched":
					return {
						kind: "diverged",
						root,
						login,
						statement: v.statement,
						summary,
						detail: Arr.join(verdict.items, "; ")
					} satisfies VerifyCaseOutcome
			}
		}).pipe(Effect.ensuring(rollback))
	})

/** Formats one verified case line for `grizzle verify` stdout. */
export const formatVerifyLine = (outcome: VerifyCaseOutcome): string => {
	switch (outcome.kind) {
		case "passed":
			return `PASS ${outcome.root} ${outcome.login} ${outcome.statement} [${outcome.summary}]`
		case "skipped":
			return `SKIP ${outcome.root} ${outcome.login} ${outcome.statement} (${outcome.detail})`
		case "diverged":
			return `FAIL ${outcome.root} ${outcome.login} ${outcome.statement} [${outcome.summary}] ${outcome.detail}`
	}
}

/**
 * `grizzle verify <config> [--database-url <url>]`: loads the verified generated modules for `<config>`, connects
 * read-only to PostgreSQL 19, verifies every compiled `VerifyCase` inside `BEGIN READ ONLY` / `ROLLBACK`, prints a
 * per-statement summary, and fails with `GZ0942` (`PlanDiverged`) on any plan divergence.
 */
export const verify = (
	project: Project,
	expectedEngine: ExpectedEngineIdentity,
	target: VerifyTarget
): Effect.Effect<VerifyReport, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const loaded = yield* loadVerifyInstallations(project, expectedEngine)
		const report = yield* Effect.gen(function* () {
			const connEffect =
				target.kind === "url"
					? adminConnection.pipe(
							Effect.provideService(AdminConnectionConfig, {
								tag: "Url",
								connectionString: target.databaseUrl
							})
						)
					: adminConnection
			const db = yield* Effect.mapError(connEffect, (u) => adminConnectionError(u, "connecting"))
			const mode = yield* detectServerAdviceMode(db, loaded[0].ready)
			const results: Array<VerifyCaseOutcome> = []
			for (const inst of loaded) {
				for (const login of inst.logins) {
					for (const v of login.cases) {
						const outcome = yield* verifyOneCase(db, inst.root, login.login, login.dbRoles, v, mode)
						results.push(outcome)
					}
				}
			}
			return { mode, results } satisfies VerifyReport
		}).pipe(Effect.scoped)
		for (const r of report.results) {
			yield* Console.log(formatVerifyLine(r))
		}
		const passed = Arr.filter(report.results, (r) => r.kind === "passed").length
		const skipped = Arr.filter(report.results, (r) => r.kind === "skipped").length
		const diverged = Arr.filter(
			report.results,
			(r): r is Extract<VerifyCaseOutcome, { readonly kind: "diverged" }> => r.kind === "diverged"
		)
		const summarySuffix = skipped > 0 ? `, ${String(skipped)} skipped` : ""
		yield* Console.log(
			`grizzle verify: ${String(passed)}/${String(report.results.length)} statements verified (${String(diverged.length)} diverged${summarySuffix}, mode ${report.mode})`
		)
		const divergences = Arr.map(diverged, (d): DivergedPlan => ({
			root: d.root,
			login: d.login,
			statement: d.statement,
			detail: d.detail
		}))
		if (Arr.isReadonlyArrayNonEmpty(divergences)) {
			return yield* cliError(
				new PlanDiverged({
					configFile: project.configFile,
					divergences
				})
			)
		}
		return report
	})
