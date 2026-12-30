/**
 * Cluster role-root isolation by construction across `test/pg/`, `packages/edge/test/pg/`,
 * `packages/run/test/fixtures/`, `test/fixtures/`, and `compiler/test/`.
 *
 * PostgreSQL roles are cluster-wide: a `Template.database` built once on a member leaves its roles on that cluster
 * member for every later property that shares it. If another `test/pg/` suite later runs `grizzle migrate` with the
 * same role root, migration fails with `GZ0935` (standing cluster roles), and `dropRoles` cannot drop roles still
 * owned by the template database.
 *
 * This gate check walks `test/pg/`, `packages/edge/test/pg/`, `packages/run/test/fixtures/`, `test/fixtures/`, and
 * `compiler/test/` using pure `directoryNames` and `fileText` (zero `stat()` calls so its verdict caches in 0 ms warm)
 * and asserts by construction:
 * 1. Every cluster role root owned by more than one persistent `Template.database` (including hand-written SQL install
 *    fixtures like `packages/run/test/fixtures/web.install.sql`) must match `documentedTemplateToTemplateExceptions`
 *    exactly (currently only `qti`, whose `web.install.sql` guards every `CREATE ROLE` with `IF NOT EXISTS` and is
 *    never dropped or migrated by any non-template suite).
 * 2. Zero unexpected overlap between any persistent `Template.database` (or non-dropped golden DDL) role root and any
 *    other `test/pg/` suite's claimed role roots. Documented exceptions require `pg.config.ts` `workersPerMember = 1`:
 *    - `Sets` & `Standards` with `test/pg/lower/pg19-qti.test.ts`: `pg19-qti.sh` wraps `CREATE ROLE` idempotently and
 *      leaves pre-existing cluster roles untouched on cleanup.
 *    - `Web` with `test/pg/reader/psql-reader.test.ts`: `psql-reader.test.ts`'s `Web__reader_owner` and `p__Web__ops`
 *      roles ARE in reach of `dropRoles(..., "Web")` called by the 7 overlapping `Web` suites (including
 *      `test/pg/cli/stamp.test.ts` and `test/pg/watch/writes.test.ts`); they survive only because `cli.fixtures.ts`'s
 *      `dropRoles` filters out any role with `pg_catalog.pg_shdepend` entries in another database (checked by this
 *      gate) and `pg.config.ts` holds `workersPerMember = 1`.
 * 3. Every non-template cluster role root shared by more than one `test/pg/` test suite matches an exact per-root file
 *    list documented as relying on `pg.config.ts`'s `workersPerMember = 1` (and/or `holdClusterRoles`), and
 *    `pg.config.ts` holds `workersPerMember = 1` while any shared or overlapping exception exists.
 * 4. Every `dropRoles(member, db, expr)` call importing `dropRoles` from `#test/pg/cli/cli.fixtures.ts` must resolve
 *    statically (string literal, local/imported `const` string or single/multi-line ternary, `rootForDb("Prefix", ...)`,
 *    or `Effect.forEach(constArray, (r) => dropRoles(..., r))`), or match the exact closed `documentedDynamicDropRoles`
 *    helper list. Any unresolved `dropRoles` third argument fails the gate, and no two files may reuse a `rootForDb`
 *    prefix.
 *
 * Oracle: the specification, cluster role-root disjointness across PostgreSQL test suites derived directly from source
 * files, SQL install fixtures, and golden DDLs.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { regex } from "arkregex"
import { Array as Arr, Effect, Record as Rec, String as Str } from "effect"
import { directoryNames, fileText, joinPath } from "#test/support/files.ts"

const createRoleRootPattern = regex('CREATE ROLE\\s+"(?:[rlwpo]__)?([A-Za-z][A-Za-z0-9_]*)__', "g")
const unquotedRoleRootPattern = regex("CREATE ROLE\\s+[rlwp]_([A-Za-z][A-Za-z0-9_]*)_", "g")
const schemaCallPattern = regex('g\\.schema\\(\\s*"([A-Za-z][A-Za-z0-9_]*)"', "g")
const constRootPattern = regex(
	'const\\s+([A-Za-z0-9_]*[Rr]oot[A-Za-z0-9_]*)\\s*=\\s*"([A-Za-z][A-Za-z0-9_]*)"',
	"g"
)
const anyConstExprPattern = regex(
	"(?:export\\s+)?const\\s+([A-Za-z_][A-Za-z0-9_]*)\\s*=\\s*([^;\\n]+)",
	"g"
)
const constMultilineTernaryPattern = regex(
	"(?:export\\s+)?const\\s+([A-Za-z_][A-Za-z0-9_]*)\\s*=\\s*\n((?:[^\\n]*[?:][^\\n]*\n)+[^\\n]+)",
	"g"
)
const constStringArrayPattern = regex(
	"(?:export\\s+)?const\\s+([A-Za-z_][A-Za-z0-9_]*)\\s*(?::[^=\\n]+)?=\\s*\\[([^\\]]+)\\]",
	"g"
)
const rootForDbPattern = regex('rootForDb\\(\\s*"([A-Za-z][A-Za-z0-9_]*)"')
const ternaryBranchLiteralPattern = regex('[?:]\\s*"([A-Za-z][A-Za-z0-9_]*)"', "g")
const ternaryBranchIdentPattern = regex("[?:]\\s*([A-Za-z_][A-Za-z0-9_]*)", "g")
const exactStringExprPattern = regex('^"([A-Za-z][A-Za-z0-9_]*)"$')
const exactIdentPattern = regex("^([A-Za-z_][A-Za-z0-9_]*)$")
const dropRolesCallPattern = regex("dropRoles\\([^,]+,\\s*[^,]+,\\s*([^)]+)\\)", "g")
const forEachDropRolesPattern = regex(
	"Effect\\.forEach\\(\\s*([A-Za-z_][A-Za-z0-9_]*)\\s*,\\s*\\(\\s*([A-Za-z_][A-Za-z0-9_]*)\\s*\\)\\s*=>\\s*dropRoles\\([^,]+,\\s*[^,]+,\\s*([A-Za-z_][A-Za-z0-9_]*)\\s*\\)",
	"g"
)
const importsCliDropRolesPattern = regex(
	'import\\s*\\{[^}]*\\bdropRoles\\b[^}]*\\}\\s*from\\s*"#test/pg/cli/cli\\.fixtures\\.ts"'
)
const namedPgImportPattern = regex(
	'import\\s*\\{([^}]*)\\}\\s*from\\s*"#(test/pg/[^"]+\\.ts)"',
	"g"
)
const fixtureRefPattern = regex("test/fixtures/([A-Za-z0-9_./-]+)", "g")
const compilerSqlRefPattern = regex("(compiler/test/[A-Za-z0-9_./-]+\\.sql)", "g")
const pkgSqlRefPattern = regex("(packages/[A-Za-z0-9_./-]+\\.sql)", "g")
const localDoorSqlRefPattern = regex('"(door\\.install\\.sql)"', "g")
const pgSchemaRefPattern = regex("(test/pg/[A-Za-z0-9_/-]+\\.schema\\.ts)", "g")
const pgFixtureImportPattern = regex('from\\s+"#(test/pg/[^"]+\\.ts)"', "g")
const pg19ScriptRefPattern = regex("(compiler/test/lower/pg19-[a-z]+\\.sh)", "g")
const goldenDirRefPattern = regex("golden/([a-z0-9_-]+)", "g")
const templateDbCallPattern = regex("Template\\.database\\s*\\(\\s*\\{", "g")
const emptyBuildPattern = regex("build:\\s*\\([^)]*\\)\\s*=>\\s*Effect\\.void")
const migrationsVarPattern = regex("migrations/\\$\\{([A-Za-z0-9_]+)\\}/", "g")
const rootOfTernaryPattern = regex(
	'const\\s+rootOf\\s*=[^\\n]*\\?\\s*"([A-Za-z][A-Za-z0-9_]*)"\\s*:\\s*"([A-Za-z][A-Za-z0-9_]*)"',
	"g"
)
const readerRootPropPattern = regex('root:\\s*"([A-Za-z][A-Za-z0-9_]*)"', "g")
const readerOwnerPattern = regex('"(?:p__)?([A-Za-z][A-Za-z0-9_]*)__reader_owner"', "g")
const touchesClusterRolesPattern = regex(
	"dropRoles|grizzle\\(|g\\.schema\\(|CREATE ROLE|holdClusterRoles|pg19-qti\\.sh|pg19-lets\\.sh|installable\\("
)
const replaceCallPattern = regex("Str\\.replace\\([^)]*\\)", "g")
const workersPerMemberPattern = regex("const\\s+workersPerMember\\s*=\\s*(\\d+)")
const shdependGuardPattern = regex("AND NOT EXISTS\\s*\\([\\s\\S]*?pg_catalog\\.pg_shdepend")
const trailingSlashPattern = regex("/+$")

/**
 * Known persistent template / non-dropped cluster role roots that must be extracted by the scanner so a pattern
 * regression can never silently empty the check and pass vacuously.
 */
const expectedPersistentRoots: ReadonlyArray<string> = [
	"DagDiff",
	"Guarded",
	"KeyPermABC",
	"KeyPermACB",
	"KeyPermBAC",
	"KeyPermBCA",
	"KeyPermCAB",
	"KeyPermCBA",
	"LawDerived",
	"LawWritten",
	"Load",
	"Lookouts",
	"Mall",
	"Marks",
	"NGates",
	"NestedInline",
	"NestedNamed",
	"PerKeyBranches",
	"QtiSittings",
	"Review",
	"ScalarHex",
	"Sets",
	"Stamps",
	"Standards",
	"Vecs",
	"Web",
	"door",
	"qti"
]

/**
 * Documented exceptions where more than one persistent `Template.database` creates cluster roles under the same root:
 * - `qti`: all 15 suites build `packages/run/test/fixtures/web.install.sql`, which guards every `CREATE ROLE`
 *   (`l_qti_web`, `r_qti_author`, `w_qti_author`) with `IF NOT EXISTS` and is never dropped or migrated by any
 *   non-template suite.
 */
const documentedTemplateToTemplateExceptions: Readonly<Record<string, ReadonlyArray<string>>> = {
	qti: [
		"test/pg/den-model/worker.test.ts",
		"test/pg/run/call-gate.test.ts",
		"test/pg/run/den-lease.test.ts",
		"test/pg/run/hub.test.ts",
		"test/pg/run/lease-frozen.test.ts",
		"test/pg/run/lease.test.ts",
		"test/pg/run/measure.test.ts",
		"test/pg/run/nested.test.ts",
		"test/pg/run/reach.test.ts",
		"test/pg/run/replication-fence.test.ts",
		"test/pg/run/runtime.test.ts",
		"test/pg/run/snapshot.test.ts",
		"test/pg/run/verify-migrate.test.ts",
		"test/pg/run/warm-reuse.test.ts",
		"test/pg/run/watch.test.ts"
	]
}

/**
 * Documented exceptions where a persistent template root overlaps a non-template test file under `workersPerMember = 1`:
 * - `Sets` & `Standards` with `test/pg/lower/pg19-qti.test.ts`: `pg19-qti.sh` wraps `CREATE ROLE` idempotently and
 *   leaves pre-existing cluster roles untouched on cleanup.
 * - `Web` with `test/pg/reader/psql-reader.test.ts`: `psql-reader.test.ts`'s `Web__reader_owner` and `p__Web__ops`
 *   roles ARE matched by `dropRoles(..., "Web")` called by these 7 suites (including `stamp.test.ts` and
 *   `watch/writes.test.ts`); they survive only because `cli.fixtures.ts`'s `dropRoles` filters out roles referenced in
 *   `pg_catalog.pg_shdepend` by another database (asserted by this gate) and `pg.config.ts` holds
 *   `workersPerMember = 1`.
 */
const documentedTemplateOverlapExceptions: Readonly<Record<string, ReadonlyArray<string>>> = {
	Sets: ["test/pg/lower/pg19-qti.test.ts"],
	Standards: ["test/pg/lower/pg19-qti.test.ts"],
	Web: [
		"test/pg/claims/arms.test.ts",
		"test/pg/claims/claims.test.ts",
		"test/pg/cli/rows-binding.test.ts",
		"test/pg/cli/stamp.test.ts",
		"test/pg/cli/wide-write.test.ts",
		"test/pg/watch/installed-hub.test.ts",
		"test/pg/watch/writes.test.ts"
	]
}

/**
 * Exact per-root file allowlist of non-template cluster role roots currently shared by more than one `test/pg/` test
 * file. Every entry relies on `pg.config.ts`'s `workersPerMember = 1` (and `adopt` suites also take
 * `holdClusterRoles`). Adding a new shared root, adding a new claimant to a listed root, or leaving a stale file fails
 * the gate; give new suites a unique root instead.
 */
const sharedNonTemplateRootAllowlist: Readonly<Record<string, ReadonlyArray<string>>> = {
	Amounts: ["test/pg/cli/cross-precision.test.ts", "test/pg/cli/decimal-literal-bounds.test.ts"],
	Changes: [
		"test/pg/adopt/crossing-budget.test.ts",
		"test/pg/adopt/crossing-stamp.test.ts",
		"test/pg/adopt/crossing-throughput.test.ts"
	],
	CheckPulls: [
		"test/pg/adopt/crossing-budget.test.ts",
		"test/pg/adopt/crossing-checks.test.ts",
		"test/pg/adopt/crossing-throughput.test.ts",
		"test/pg/cli/law-migration.test.ts",
		"test/pg/lower/pg19-qti.test.ts"
	],
	Checks: [
		"test/pg/adopt/crossing-budget.test.ts",
		"test/pg/adopt/crossing-checks.test.ts",
		"test/pg/adopt/crossing-throughput.test.ts",
		"test/pg/cli/law-migration.test.ts"
	],
	Docs: ["test/pg/cli/stamp.test.ts", "test/pg/lower/pg19-qti.test.ts"],
	History: [
		"test/pg/adopt/crossing-budget.test.ts",
		"test/pg/adopt/crossing-stamp.test.ts",
		"test/pg/adopt/crossing-throughput.test.ts"
	],
	Ledger: [
		"test/pg/cli/access.test.ts",
		"test/pg/cli/accumulated-tuple.test.ts",
		"test/pg/lower/pg19-qti.test.ts"
	],
	Pair: ["test/pg/cli/breaking-retirement.test.ts", "test/pg/cli/plan-agrees.test.ts"],
	Pbx: ["test/pg/cli/bundle-apply.test.ts", "test/pg/cli/publication-migrate.test.ts"],
	Polar: ["test/pg/edge/den-wake.test.ts", "test/pg/run/den-wake.test.ts"],
	Shop: [
		"test/pg/admin/admin.test.ts",
		"test/pg/cli/internals-format-v2.test.ts",
		"test/pg/cli/upgrade-lifecycle.test.ts",
		"test/pg/edge/app-bytes.test.ts",
		"test/pg/edge/client-routes.test.ts",
		"test/pg/edge/grant.test.ts",
		"test/pg/lower/pg19-qti.test.ts"
	],
	Tallies: ["test/pg/cli/aggregate.test.ts", "test/pg/cli/retirement.test.ts"],
	TimebackLists: [
		"test/pg/adopt/crossing.test.ts",
		"test/pg/adopt/offline-adoption.test.ts",
		"test/pg/adopt/parallel-crossing.test.ts",
		"test/pg/cli/apply-lock-safety.test.ts",
		"test/pg/cli/apply.test.ts",
		"test/pg/cli/gate-one.test.ts",
		"test/pg/cli/internals-format-v2.test.ts",
		"test/pg/cli/migrate-invariants.test.ts",
		"test/pg/cli/migration-locks.test.ts",
		"test/pg/cli/retirement.test.ts",
		"test/pg/cli/upgrade-lifecycle.test.ts",
		"test/pg/lower/pg19-qti.test.ts"
	],
	TimebackStored: [
		"test/pg/adopt/crossing.test.ts",
		"test/pg/adopt/offline-adoption.test.ts",
		"test/pg/cli/apply-lock-safety.test.ts",
		"test/pg/cli/apply.test.ts",
		"test/pg/cli/gate-one.test.ts",
		"test/pg/cli/internals-format-v2.test.ts",
		"test/pg/cli/migrate-invariants.test.ts",
		"test/pg/cli/migration-locks.test.ts",
		"test/pg/cli/retirement.test.ts",
		"test/pg/cli/upgrade-lifecycle.test.ts"
	],
	Web: [
		"test/pg/claims/arms.test.ts",
		"test/pg/claims/claims.test.ts",
		"test/pg/cli/rows-binding.test.ts",
		"test/pg/cli/stamp.test.ts",
		"test/pg/cli/wide-write.test.ts",
		"test/pg/watch/installed-hub.test.ts",
		"test/pg/watch/writes.test.ts"
	]
}

/**
 * Exact closed allowlist of helper-parameter `dropRoles` third arguments that cannot be resolved locally at the
 * helper's own definition line:
 * - `adopt.fixtures.ts` (`spec.root`): callers pass `CrossingSpec` (`TimebackLists`, `Checks`, `History`);
 * - `migrate-invariants.test.ts` (`r`): `resetDatabase` callers pass `rootForDb("Inv" | "Diff", dbName)`;
 * - `multi-family-counted.test.ts` (`root`): `installMainSchema` callers pass `MultiFam*` roots unique to that file.
 * Any new unresolved `dropRoles` third argument (or stale entry here) fails the gate.
 */
const documentedDynamicDropRoles: Readonly<Record<string, ReadonlyArray<string>>> = {
	"test/pg/adopt/adopt.fixtures.ts": ["spec.root"],
	"test/pg/cli/internals-format-v2.test.ts": ["r"],
	"test/pg/cli/migrate-invariants.test.ts": ["r"],
	"test/pg/cli/multi-family-counted.test.ts": ["root"]
}

/**
 * Recursively lists files matching `extensions` under `dir` using pure `directoryNames` (no `stat()`).
 * Skips dot-entries and `build` directories (Idris build outputs).
 */
const collectFiles = (
	dir: string,
	prefix: string,
	extensions: ReadonlyArray<string>
): Effect.Effect<ReadonlyArray<string>> =>
	Effect.gen(function* () {
		const entries = yield* Effect.orDie(directoryNames(dir))
		const found: Array<string> = []
		for (const entry of entries) {
			if (entry === "build" || Str.startsWith(".")(entry)) {
				continue
			}
			const rel = `${prefix}/${entry}`
			if (Str.includes(".")(entry)) {
				if (Arr.some(extensions, (ext) => Str.endsWith(ext)(entry))) {
					found.push(rel)
				}
			} else {
				const nested = yield* collectFiles(joinPath(dir, entry), rel, extensions)
				for (const item of nested) {
					found.push(item)
				}
			}
		}
		return found
	})

/** Adds `value` into a `Map<string, Set<string>>` entry for `key`. */
const addToSetMap = (map: Map<string, Set<string>>, key: string, value: string): void => {
	const existing = map.get(key)
	if (existing !== undefined) {
		existing.add(value)
	} else {
		map.set(key, new Set([value]))
	}
}

/** Extracts capture group `groupIndex` across all regex matches in `text`. */
const captures = (text: string, pattern: RegExp, groupIndex: number): ReadonlyArray<string> => {
	const out: Array<string> = []
	for (const match of Str.matchAll(pattern)(text)) {
		const cap = match[groupIndex]
		if (cap !== undefined) {
			out.push(cap)
		}
	}
	return out
}

/** Extracts all cluster role roots created in `sql` (both quoted generated DDLs and unquoted hand-written fixtures). */
const sqlRoleRootsOf = (sql: string): ReadonlyArray<string> => [
	...captures(sql, createRoleRootPattern, 1),
	...captures(sql, unquotedRoleRootPattern, 1)
]

/** Whether `text` defines at least one `Template.database` with a non-empty `build`, returning their snippet windows. */
const nonEmptyTemplateWindows = (text: string): ReadonlyArray<string> => {
	const starts: Array<number> = []
	for (const match of Str.matchAll(templateDbCallPattern)(text)) {
		starts.push(match.index ?? 0)
	}
	const windows: Array<string> = []
	for (let i = 0; i < starts.length; i += 1) {
		const at = starts[i] ?? 0
		const nextAt = starts[i + 1]
		const end = nextAt !== undefined && nextAt < at + 1600 ? nextAt : at + 1600
		const window = Str.slice(at, end)(text)
		if (!emptyBuildPattern.test(window)) {
			windows.push(window)
		}
	}
	return windows
}

type ConstBinding =
	| { readonly kind: "strings"; readonly values: ReadonlyArray<string> }
	| { readonly kind: "perDb"; readonly prefixes: ReadonlyArray<string> }

const mergeBinding = (
	map: Map<string, ConstBinding>,
	ident: string,
	incoming: ConstBinding
): void => {
	const prior = map.get(ident)
	if (prior === undefined) {
		map.set(ident, incoming)
		return
	}
	if (prior.kind === "strings" && incoming.kind === "strings") {
		const merged = [...prior.values]
		for (const v of incoming.values) {
			if (!Arr.some(merged, (x) => x === v)) {
				merged.push(v)
			}
		}
		map.set(ident, { kind: "strings", values: merged })
	} else if (prior.kind === "perDb" && incoming.kind === "perDb") {
		const merged = [...prior.prefixes]
		for (const p of incoming.prefixes) {
			if (!Arr.some(merged, (x) => x === p)) {
				merged.push(p)
			}
		}
		map.set(ident, { kind: "perDb", prefixes: merged })
	}
}

/**
 * Maps every local `const` declaration in `text` whose RHS is a string literal, a single/multi-line ternary over string
 * literals, or `rootForDb("Prefix", ...)` to its resolved binding.
 */
const constBindingsOf = (text: string): ReadonlyMap<string, ConstBinding> => {
	const bindings = new Map<string, ConstBinding>()
	for (const match of Str.matchAll(anyConstExprPattern)(text)) {
		const ident = match[1]
		const rhs = match[2] === undefined ? "" : Str.trim(match[2])
		if (ident === undefined || rhs === "") {
			continue
		}
		const exact = exactStringExprPattern.exec(rhs)
		if (exact?.[1] !== undefined) {
			mergeBinding(bindings, ident, { kind: "strings", values: [exact[1]] })
			continue
		}
		const perDb = rootForDbPattern.exec(rhs)
		if (perDb?.[1] !== undefined) {
			mergeBinding(bindings, ident, { kind: "perDb", prefixes: [perDb[1]] })
			continue
		}
		if (Str.includes("?")(rhs) && Str.includes(":")(rhs)) {
			const branches = captures(rhs, ternaryBranchLiteralPattern, 1)
			if (branches.length > 0) {
				mergeBinding(bindings, ident, { kind: "strings", values: branches })
			}
		}
	}
	for (const match of Str.matchAll(constMultilineTernaryPattern)(text)) {
		const ident = match[1]
		const body = match[2]
		if (ident === undefined || body === undefined) {
			continue
		}
		const branches = captures(body, ternaryBranchLiteralPattern, 1)
		if (branches.length > 0) {
			mergeBinding(bindings, ident, { kind: "strings", values: branches })
		}
	}
	for (const match of Str.matchAll(anyConstExprPattern)(text)) {
		const ident = match[1]
		const rhs = match[2] === undefined ? "" : Str.trim(match[2])
		if (ident === undefined || !Str.includes("?")(rhs) || !Str.includes(":")(rhs)) {
			continue
		}
		const branchIdents = captures(rhs, ternaryBranchIdentPattern, 1)
		const resolvedValues: Array<string> = []
		let allResolved = branchIdents.length >= 2
		for (const branchIdent of branchIdents) {
			const bound = bindings.get(branchIdent)
			if (bound?.kind === "strings") {
				for (const v of bound.values) {
					resolvedValues.push(v)
				}
			} else {
				allResolved = false
				break
			}
		}
		if (allResolved && resolvedValues.length > 0) {
			mergeBinding(bindings, ident, { kind: "strings", values: resolvedValues })
		}
	}
	return bindings
}

/** Maps `const <arr> = ["A", "B", ...]` declarations in `text` whose every element is a string literal. */
const constStringArraysOf = (text: string): ReadonlyMap<string, ReadonlyArray<string>> => {
	const arrays = new Map<string, ReadonlyArray<string>>()
	for (const match of Str.matchAll(constStringArrayPattern)(text)) {
		const ident = match[1]
		const body = match[2]
		if (ident === undefined || body === undefined) {
			continue
		}
		const parts = Arr.filter(Arr.map(Str.split(",")(body), Str.trim), Str.isNonEmpty)
		if (parts.length === 0) {
			continue
		}
		const values: Array<string> = []
		let allLiterals = true
		for (const part of parts) {
			const exact = exactStringExprPattern.exec(part)
			if (exact?.[1] === undefined) {
				allLiterals = false
				break
			}
			values.push(exact[1])
		}
		if (allLiterals) {
			arrays.set(ident, values)
		}
	}
	return arrays
}

/** Maps imported identifiers in `src` from `#test/pg/...` modules to their resolved `ConstBinding` in the target module. */
const importedBindingsOf = (
	src: string,
	pgConstTables: ReadonlyMap<string, ReadonlyMap<string, ConstBinding>>
): ReadonlyMap<string, ConstBinding> => {
	const imported = new Map<string, ConstBinding>()
	for (const match of Str.matchAll(namedPgImportPattern)(src)) {
		const specList = match[1]
		const targetPath = match[2]
		if (specList === undefined || targetPath === undefined) {
			continue
		}
		const table = pgConstTables.get(targetPath)
		if (table === undefined) {
			continue
		}
		for (const rawItem of Str.split(",")(specList)) {
			const item = Str.trim(rawItem)
			if (item === "" || Str.startsWith("type ")(item)) {
				continue
			}
			const asParts = Arr.map(Str.split(" as ")(item), Str.trim)
			const exportedName = asParts[0]
			const localName = asParts[1] ?? exportedName
			const binding = table.get(exportedName)
			if (binding !== undefined && localName !== "") {
				mergeBinding(imported, localName, binding)
			}
		}
	}
	return imported
}

interface DropRolesExtraction {
	readonly roots: ReadonlySet<string>
	readonly perDbPrefixes: ReadonlySet<string>
	readonly unresolved: ReadonlyArray<string>
}

/**
 * Resolves every `dropRoles(member, db, expr)` call in `src` (only for files importing `dropRoles` from
 * `#test/pg/cli/cli.fixtures.ts`). Any third argument that cannot be statically resolved to string literal(s),
 * local/imported `const` string/ternary, `rootForDb("Prefix", ...)`, or `Effect.forEach(constArray, (r) => dropRoles(..., r))`
 * is recorded in `unresolved` so the policy judge fails closed.
 */
const extractDropRoles = (
	src: string,
	localBindings: ReadonlyMap<string, ConstBinding>,
	importedBindings: ReadonlyMap<string, ConstBinding>,
	constArrays: ReadonlyMap<string, ReadonlyArray<string>>
): DropRolesExtraction => {
	const roots = new Set<string>()
	const perDbPrefixes = new Set<string>()
	const unresolved: Array<string> = []
	if (!importsCliDropRolesPattern.test(src)) {
		return { roots, perDbPrefixes, unresolved }
	}

	const forEachParams = new Map<string, ReadonlyArray<string>>()
	for (const match of Str.matchAll(forEachDropRolesPattern)(src)) {
		const arrName = match[1]
		const paramName = match[2]
		const argName = match[3]
		if (arrName !== undefined && paramName !== undefined && paramName === argName) {
			const values = constArrays.get(arrName)
			if (values !== undefined) {
				forEachParams.set(paramName, values)
			}
		}
	}

	const recordBinding = (binding: ConstBinding): void => {
		if (binding.kind === "strings") {
			for (const v of binding.values) {
				roots.add(v)
			}
		} else {
			for (const p of binding.prefixes) {
				perDbPrefixes.add(p)
			}
		}
	}

	for (const rawExpr of captures(src, dropRolesCallPattern, 1)) {
		const expr = Str.trim(rawExpr)
		const exact = exactStringExprPattern.exec(expr)
		if (exact?.[1] !== undefined) {
			roots.add(exact[1])
			continue
		}
		const perDb = rootForDbPattern.exec(expr)
		if (perDb?.[1] !== undefined) {
			perDbPrefixes.add(perDb[1])
			continue
		}
		if (Str.includes("?")(expr) && Str.includes(":")(expr)) {
			const branches = captures(expr, ternaryBranchLiteralPattern, 1)
			if (branches.length > 0) {
				for (const lit of branches) {
					roots.add(lit)
				}
				continue
			}
		}
		const identMatch = exactIdentPattern.exec(expr)
		if (identMatch?.[1] !== undefined) {
			const ident = identMatch[1]
			const local = localBindings.get(ident)
			if (local !== undefined) {
				recordBinding(local)
				continue
			}
			const imp = importedBindings.get(ident)
			if (imp !== undefined) {
				recordBinding(imp)
				continue
			}
			const arrValues = forEachParams.get(ident)
			if (arrValues !== undefined) {
				for (const v of arrValues) {
					roots.add(v)
				}
				continue
			}
		}
		unresolved.push(expr)
	}
	return { roots, perDbPrefixes, unresolved }
}

interface RoleRootAudit {
	readonly templateRoleOwners: ReadonlyMap<string, ReadonlySet<string>>
	readonly nonTemplateOwners: ReadonlyMap<string, ReadonlySet<string>>
	readonly perDbRootOwners: ReadonlyMap<string, ReadonlySet<string>>
	readonly unresolvedDropRoles: ReadonlyMap<string, ReadonlyArray<string>>
	readonly dropRolesHasShdependGuard: boolean
	readonly workersPerMember: number
}

interface RoleRootPolicy {
	readonly expectedPersistentRoots: ReadonlyArray<string>
	readonly documentedTemplateOverlapExceptions: Readonly<Record<string, ReadonlyArray<string>>>
	readonly documentedTemplateToTemplateExceptions: Readonly<Record<string, ReadonlyArray<string>>>
	readonly sharedNonTemplateRootAllowlist: Readonly<Record<string, ReadonlyArray<string>>>
	readonly documentedDynamicDropRoles: Readonly<Record<string, ReadonlyArray<string>>>
}

/** Maps `const <*root*> = "<Root>"` declarations in `text` from identifier to root string. */
const constRootBindingsOf = (text: string): ReadonlyMap<string, string> => {
	const bindings = new Map<string, string>()
	for (const match of Str.matchAll(constRootPattern)(text)) {
		const ident = match[1]
		const value = match[2]
		if (ident !== undefined && value !== undefined) {
			bindings.set(ident, value)
		}
	}
	return bindings
}

/** Pure scanner over pre-loaded file maps, so synthetic failing fixtures exercise the exact production logic. */
const scanRoleRoots = (
	pgFiles: ReadonlyArray<string>,
	fixtureFiles: ReadonlyArray<string>,
	pgTexts: ReadonlyMap<string, string>,
	dataTexts: ReadonlyMap<string, string>,
	pgConfigText: string
): RoleRootAudit => {
	const templateRoleOwners = new Map<string, Set<string>>()
	const importedPgModules = new Map<string, Set<string>>()
	const pgConstTables = new Map<string, ReadonlyMap<string, ConstBinding>>()
	const perDbRootOwners = new Map<string, Set<string>>()
	const unresolvedDropRoles = new Map<string, Array<string>>()

	for (const file of pgFiles) {
		const src = pgTexts.get(file) ?? ""
		pgConstTables.set(file, constBindingsOf(src))
	}

	for (const file of pgFiles) {
		const src = pgTexts.get(file) ?? ""
		for (const imp of captures(src, pgFixtureImportPattern, 1)) {
			addToSetMap(importedPgModules, file, imp)
		}

		const templateWindows = nonEmptyTemplateWindows(src)
		const nonEmptyTemplate = templateWindows.length > 0
		const isInternalsOnly = Str.includes("internalsDdl")(src)
		const rootBindings = constRootBindingsOf(src)
		const localBindings = pgConstTables.get(file) ?? new Map<string, ConstBinding>()
		const importedBindings = importedBindingsOf(src, pgConstTables)
		const constArrays = constStringArraysOf(src)
		const dropExtraction = extractDropRoles(src, localBindings, importedBindings, constArrays)
		for (const prefix of dropExtraction.perDbPrefixes) {
			addToSetMap(perDbRootOwners, prefix, file)
		}
		if (dropExtraction.unresolved.length > 0) {
			unresolvedDropRoles.set(file, Arr.sort(Arr.dedupe(dropExtraction.unresolved), Str.Order))
		}

		const referencedSqlPaths: Array<string> = [
			...captures(src, compilerSqlRefPattern, 1),
			...captures(src, pkgSqlRefPattern, 1)
		]
		if (Str.startsWith("packages/edge/test/pg/")(file)) {
			for (const localSql of captures(src, localDoorSqlRefPattern, 1)) {
				referencedSqlPaths.push(`packages/edge/test/pg/${localSql}`)
			}
		}

		if (nonEmptyTemplate && !isInternalsOnly) {
			for (const sqlPath of referencedSqlPaths) {
				const sql = dataTexts.get(sqlPath)
				if (sql === undefined) {
					continue
				}
				for (const root of sqlRoleRootsOf(sql)) {
					addToSetMap(templateRoleOwners, root, file)
				}
			}
		}

		if (!nonEmptyTemplate && !isInternalsOnly && Str.includes("installable(")(src)) {
			for (const sqlPath of referencedSqlPaths) {
				const sql = dataTexts.get(sqlPath)
				if (sql === undefined) {
					continue
				}
				for (const root of sqlRoleRootsOf(sql)) {
					if (!dropExtraction.roots.has(root)) {
						addToSetMap(templateRoleOwners, root, file)
					}
				}
			}
		}

		if (
			nonEmptyTemplate &&
			(Str.includes("installable(")(src) ||
				Str.includes("makeInstallable(")(src) ||
				Str.includes("standingRoles(")(src) ||
				Str.includes("withoutStanding(")(src))
		) {
			for (const varName of captures(src, migrationsVarPattern, 1)) {
				const bound = localBindings.get(varName)
				if (bound?.kind === "strings") {
					for (const value of bound.values) {
						addToSetMap(templateRoleOwners, value, file)
					}
				}
			}
			for (const bound of rootBindings.values()) {
				if (Arr.some(templateWindows, (w) => Str.includes(bound)(w))) {
					addToSetMap(templateRoleOwners, bound, file)
				}
			}
			for (const match of Str.matchAll(rootOfTernaryPattern)(src)) {
				if (match[1] !== undefined) {
					addToSetMap(templateRoleOwners, match[1], file)
				}
				if (match[2] !== undefined) {
					addToSetMap(templateRoleOwners, match[2], file)
				}
			}
			for (const root of captures(src, readerRootPropPattern, 1)) {
				addToSetMap(templateRoleOwners, root, file)
			}
			for (const root of captures(src, readerOwnerPattern, 1)) {
				addToSetMap(templateRoleOwners, root, file)
			}
		}
	}

	const nonTemplateOwners = new Map<string, Set<string>>()

	for (const file of pgFiles) {
		if (!Str.endsWith(".test.ts")(file)) {
			continue
		}
		const src = pgTexts.get(file) ?? ""
		const imports = importedPgModules.get(file) ?? new Set<string>()
		const ownedByTemplateHere = new Set<string>()
		for (const [root, owners] of templateRoleOwners.entries()) {
			if (owners.has(file)) {
				ownedByTemplateHere.add(root)
			} else {
				for (const imp of imports) {
					if (owners.has(imp)) {
						ownedByTemplateHere.add(root)
					}
				}
			}
		}

		const claimed = new Set<string>()
		const cleanedSrc = Str.replace(replaceCallPattern, "")(src)
		for (const root of captures(cleanedSrc, schemaCallPattern, 1)) {
			claimed.add(root)
		}

		const localBindings = pgConstTables.get(file) ?? new Map<string, ConstBinding>()
		const importedBindings = importedBindingsOf(src, pgConstTables)
		const constArrays = constStringArraysOf(src)
		if (touchesClusterRolesPattern.test(src)) {
			for (const root of constRootBindingsOf(src).values()) {
				claimed.add(root)
			}
		}

		const dropExtraction = extractDropRoles(src, localBindings, importedBindings, constArrays)
		for (const root of dropExtraction.roots) {
			claimed.add(root)
		}

		for (const root of sqlRoleRootsOf(src)) {
			claimed.add(root)
		}

		for (const rawRef of captures(src, fixtureRefPattern, 1)) {
			const ref = `test/fixtures/${Str.replace(trailingSlashPattern, "")(rawRef)}`
			for (const fixtureFile of fixtureFiles) {
				if (fixtureFile === ref || Str.startsWith(`${ref}/`)(fixtureFile)) {
					const fixtureText = dataTexts.get(fixtureFile) ?? ""
					if (Str.endsWith(".ts")(fixtureFile)) {
						for (const root of captures(fixtureText, schemaCallPattern, 1)) {
							claimed.add(root)
						}
					} else if (Str.endsWith(".sql")(fixtureFile)) {
						for (const root of sqlRoleRootsOf(fixtureText)) {
							claimed.add(root)
						}
					}
				}
			}
		}

		for (const imp of imports) {
			if (imp === "test/pg/cli/cli.fixtures.ts") {
				if (Str.includes("gateProjectAt")(src)) {
					claimed.add("TimebackLists")
					claimed.add("TimebackStored")
				}
				continue
			}
			if (
				imp === "test/pg/adopt/checks.fixtures.ts" &&
				(Str.includes("c4ChecksTemplate")(src) ||
					Str.includes("crossArgv")(src) ||
					Str.includes("nextFixture")(src) ||
					Str.includes("v1ChecksDir")(src) ||
					Str.includes("installV1")(src) ||
					Str.includes("preparedChecksCrossing")(src))
			) {
				claimed.add("CheckPulls")
				claimed.add("Checks")
			}
			if (imp === "test/pg/adopt/history.fixtures.ts") {
				claimed.add("Changes")
				claimed.add("History")
			}
		}

		for (const schemaRef of captures(src, pgSchemaRefPattern, 1)) {
			const schemaText = pgTexts.get(schemaRef)
			if (schemaText === undefined) {
				continue
			}
			for (const root of captures(schemaText, schemaCallPattern, 1)) {
				if (
					Str.includes(`Str.replace('g.schema("${root}",'`)(src) ||
					Str.includes(`Str.replace('\\t"${root}",\\n'`)(src)
				) {
					continue
				}
				claimed.add(root)
			}
		}

		if (Str.includes("test/pg/cli/access/")(src)) {
			for (const accessFile of pgFiles) {
				if (
					Str.startsWith("test/pg/cli/access/")(accessFile) &&
					Str.endsWith(".schema.ts")(accessFile)
				) {
					const accessText = pgTexts.get(accessFile) ?? ""
					for (const root of captures(accessText, schemaCallPattern, 1)) {
						claimed.add(root)
					}
				}
			}
		}

		if (!Str.includes("internalsDdl")(src)) {
			for (const sqlPath of captures(src, compilerSqlRefPattern, 1)) {
				const sql = dataTexts.get(sqlPath)
				if (sql === undefined) {
					continue
				}
				for (const root of sqlRoleRootsOf(sql)) {
					claimed.add(root)
				}
			}
		}

		for (const scriptPath of captures(src, pg19ScriptRefPattern, 1)) {
			const scriptText = dataTexts.get(scriptPath)
			if (scriptText === undefined) {
				continue
			}
			for (const goldenDir of captures(scriptText, goldenDirRefPattern, 1)) {
				const prefix = `compiler/test/lower/golden/${goldenDir}/`
				for (const [dataPath, dataText] of dataTexts.entries()) {
					if (Str.startsWith(prefix)(dataPath) && Str.endsWith(".ddl.sql")(dataPath)) {
						for (const root of sqlRoleRootsOf(dataText)) {
							claimed.add(root)
						}
					}
				}
			}
		}

		for (const ownRoot of ownedByTemplateHere) {
			claimed.delete(ownRoot)
		}

		for (const root of claimed) {
			addToSetMap(nonTemplateOwners, root, file)
		}
	}

	const cliFixturesSrc = pgTexts.get("test/pg/cli/cli.fixtures.ts")
	const dropRolesHasShdependGuard =
		cliFixturesSrc === undefined ? true : shdependGuardPattern.test(cliFixturesSrc)

	const workersMatch = workersPerMemberPattern.exec(pgConfigText)
	const workersPerMember = workersMatch?.[1] === undefined ? -1 : Number(workersMatch[1])

	return {
		templateRoleOwners,
		nonTemplateOwners,
		perDbRootOwners,
		unresolvedDropRoles,
		dropRolesHasShdependGuard,
		workersPerMember
	}
}

/** Collects every persistent template / non-dropped cluster role root and every non-template test root claim. */
const auditRoleRoots = (checkout: string) =>
	Effect.gen(function* () {
		const [
			pgFilesRaw,
			edgePgFilesRaw,
			edgeSqlFilesRaw,
			runFixtureSqlRaw,
			fixtureFilesRaw,
			compilerFilesRaw,
			pgConfigText
		] = yield* Effect.all([
			collectFiles(joinPath(checkout, "test/pg"), "test/pg", [".ts"]),
			collectFiles(joinPath(checkout, "packages/edge/test/pg"), "packages/edge/test/pg", [".ts"]),
			collectFiles(joinPath(checkout, "packages/edge/test/pg"), "packages/edge/test/pg", [".sql"]),
			collectFiles(joinPath(checkout, "packages/run/test/fixtures"), "packages/run/test/fixtures", [
				".sql"
			]),
			collectFiles(joinPath(checkout, "test/fixtures"), "test/fixtures", [".ts", ".sql"]),
			collectFiles(joinPath(checkout, "compiler/test"), "compiler/test", [".sql", ".sh"]),
			fileText(joinPath(checkout, "pg.config.ts"))
		])

		const pgFiles = Arr.sort([...pgFilesRaw, ...edgePgFilesRaw], Str.Order)
		const fixtureFiles = Arr.sort(fixtureFilesRaw, Str.Order)
		const dataFiles = Arr.sort(
			[...fixtureFilesRaw, ...compilerFilesRaw, ...runFixtureSqlRaw, ...edgeSqlFilesRaw],
			Str.Order
		)

		const [pgEntries, dataEntries] = yield* Effect.all([
			Effect.forEach(pgFiles, (rel) =>
				Effect.map(fileText(joinPath(checkout, rel)), (text) => [rel, text] as const)
			),
			Effect.forEach(dataFiles, (rel) =>
				Effect.map(fileText(joinPath(checkout, rel)), (text) => [rel, text] as const)
			)
		])

		return scanRoleRoots(
			pgFiles,
			fixtureFiles,
			new Map<string, string>(pgEntries),
			new Map<string, string>(dataEntries),
			pgConfigText
		)
	})

/** Judges a scanned audit against `policy`, returning all violations (empty iff every invariant holds). */
const judgeRoleRoots = (audit: RoleRootAudit, policy: RoleRootPolicy): ReadonlyArray<string> => {
	const violations: Array<string> = []

	for (const knownRoot of policy.expectedPersistentRoots) {
		if (!audit.templateRoleOwners.has(knownRoot)) {
			violations.push(
				`missing expected persistent template role root "${knownRoot}"; check scanner patterns`
			)
		}
	}

	const actualTemplateDuplicates: Record<string, ReadonlyArray<string>> = {}
	for (const templateRoot of Arr.sort(
		Arr.fromIterable(audit.templateRoleOwners.keys()),
		Str.Order
	)) {
		const owners = audit.templateRoleOwners.get(templateRoot)
		if (owners === undefined || owners.size <= 1) {
			continue
		}
		const sortedOwners = Arr.sort(Arr.fromIterable(owners), Str.Order)
		actualTemplateDuplicates[templateRoot] = sortedOwners
		const allowed = policy.documentedTemplateToTemplateExceptions[templateRoot]
		if (allowed === undefined || Arr.join(sortedOwners, ",") !== Arr.join(allowed, ",")) {
			violations.push(
				`duplicate persistent Template.database owners for "${templateRoot}": [${Arr.join(sortedOwners, ", ")}]`
			)
		}
	}
	for (const listed of Rec.keys(policy.documentedTemplateToTemplateExceptions)) {
		if (actualTemplateDuplicates[listed] === undefined) {
			violations.push(`stale template-to-template exception for "${listed}" (no longer duplicated)`)
		}
	}

	const actualExceptions: Record<string, ReadonlyArray<string>> = {}
	for (const templateRoot of Arr.sort(
		Arr.fromIterable(audit.templateRoleOwners.keys()),
		Str.Order
	)) {
		const others = audit.nonTemplateOwners.get(templateRoot)
		if (others === undefined || others.size === 0) {
			continue
		}
		const sortedOthers = Arr.sort(Arr.fromIterable(others), Str.Order)
		const allowed = policy.documentedTemplateOverlapExceptions[templateRoot]
		if (allowed === undefined) {
			const templateFiles = Arr.sort(
				Arr.fromIterable(audit.templateRoleOwners.get(templateRoot) ?? []),
				Str.Order
			)
			violations.push(
				`template-vs-suite overlap for "${templateRoot}": persistent template [${Arr.join(templateFiles, ", ")}] collides with [${Arr.join(sortedOthers, ", ")}]`
			)
		} else {
			actualExceptions[templateRoot] = sortedOthers
			const disallowed = Arr.filter(sortedOthers, (f) => !Arr.some(allowed, (a) => a === f))
			if (disallowed.length > 0) {
				violations.push(
					`undocumented template-vs-suite overlap for "${templateRoot}": [${Arr.join(disallowed, ", ")}]`
				)
			}
			const stale = Arr.filter(allowed, (a) => !Arr.some(sortedOthers, (f) => f === a))
			if (stale.length > 0) {
				violations.push(
					`stale template-vs-suite exception files for "${templateRoot}": [${Arr.join(stale, ", ")}]`
				)
			}
		}
	}
	for (const listed of Rec.keys(policy.documentedTemplateOverlapExceptions)) {
		if (actualExceptions[listed] === undefined) {
			violations.push(`stale template-vs-suite exception for "${listed}" (no longer overlapping)`)
		}
	}

	if (actualExceptions["Web"] !== undefined && !audit.dropRolesHasShdependGuard) {
		violations.push(
			'documented "Web" template-vs-suite overlap requires cli.fixtures.ts dropRoles to guard on pg_catalog.pg_shdepend so psql-reader roles survive dropRoles(..., "Web")'
		)
	}

	const actualShared: Record<string, ReadonlyArray<string>> = {}
	for (const nonTplRoot of Arr.sort(Arr.fromIterable(audit.nonTemplateOwners.keys()), Str.Order)) {
		const owners = audit.nonTemplateOwners.get(nonTplRoot)
		if (owners === undefined || owners.size <= 1) {
			continue
		}
		const sortedOwners = Arr.sort(Arr.fromIterable(owners), Str.Order)
		actualShared[nonTplRoot] = sortedOwners
		const allowed = policy.sharedNonTemplateRootAllowlist[nonTplRoot]
		if (allowed === undefined) {
			violations.push(
				`unlisted shared non-template root "${nonTplRoot}" (${String(sortedOwners.length)} files): [${Arr.join(sortedOwners, ", ")}]`
			)
		} else {
			const extra = Arr.filter(sortedOwners, (f) => !Arr.some(allowed, (a) => a === f))
			const stale = Arr.filter(allowed, (a) => !Arr.some(sortedOwners, (f) => f === a))
			if (extra.length > 0) {
				violations.push(
					`unlisted claimant(s) on allowlisted shared root "${nonTplRoot}": [${Arr.join(extra, ", ")}]`
				)
			}
			if (stale.length > 0) {
				violations.push(
					`stale file(s) in allowlist for shared root "${nonTplRoot}": [${Arr.join(stale, ", ")}]`
				)
			}
		}
	}
	for (const listed of Rec.keys(policy.sharedNonTemplateRootAllowlist)) {
		if (actualShared[listed] === undefined) {
			violations.push(`stale shared non-template allowlist entry "${listed}" (no longer shared)`)
		}
	}

	for (const prefix of Arr.sort(Arr.fromIterable(audit.perDbRootOwners.keys()), Str.Order)) {
		const owners = audit.perDbRootOwners.get(prefix)
		if (owners !== undefined && owners.size > 1) {
			const sortedOwners = Arr.sort(Arr.fromIterable(owners), Str.Order)
			violations.push(
				`duplicate rootForDb prefix "${prefix}" across files: [${Arr.join(sortedOwners, ", ")}]`
			)
		}
	}

	const actualDynamic: Record<string, ReadonlyArray<string>> = {}
	for (const file of Arr.sort(Arr.fromIterable(audit.unresolvedDropRoles.keys()), Str.Order)) {
		const exprs = audit.unresolvedDropRoles.get(file) ?? []
		if (exprs.length === 0) {
			continue
		}
		actualDynamic[file] = exprs
		const allowed = policy.documentedDynamicDropRoles[file]
		if (allowed === undefined) {
			violations.push(`unresolved dropRoles third argument in ${file}: [${Arr.join(exprs, ", ")}]`)
		} else {
			const extra = Arr.filter(exprs, (e) => !Arr.some(allowed, (a) => a === e))
			const stale = Arr.filter(allowed, (a) => !Arr.some(exprs, (e) => e === a))
			if (extra.length > 0) {
				violations.push(
					`unresolved dropRoles third argument in ${file}: [${Arr.join(extra, ", ")}]`
				)
			}
			if (stale.length > 0) {
				violations.push(
					`stale documentedDynamicDropRoles entry in ${file}: [${Arr.join(stale, ", ")}]`
				)
			}
		}
	}
	for (const listed of Rec.keys(policy.documentedDynamicDropRoles)) {
		if (actualDynamic[listed] === undefined) {
			violations.push(
				`stale documentedDynamicDropRoles file "${listed}" (no unresolved dropRoles calls remain)`
			)
		}
	}

	if (
		(Rec.keys(actualShared).length > 0 || Rec.keys(actualExceptions).length > 0) &&
		audit.workersPerMember !== 1
	) {
		violations.push(
			`shared non-template roots and template overlaps require pg.config.ts workersPerMember = 1 (found ${String(audit.workersPerMember)})`
		)
	}

	return violations
}

export const pgRoleRootsAreIsolatedAcrossTemplatesAndSuites = property.exhaust(
	finite(() => "pg-role-roots"),
	{
		box: "every persistent Template.database role root, SQL install fixture, and dropRoles call across test/pg, packages/edge/test/pg, packages/run/test/fixtures, test/fixtures, and compiler/test",
		needs: { checkout: Checkout.dir },
		situations: [],
		check:
			({ checkout }) =>
			() =>
				Effect.gen(function* () {
					const root = yield* checkout
					const audit = yield* auditRoleRoots(root)
					const violations = judgeRoleRoots(audit, {
						expectedPersistentRoots,
						documentedTemplateOverlapExceptions,
						documentedTemplateToTemplateExceptions,
						sharedNonTemplateRootAllowlist,
						documentedDynamicDropRoles
					})
					assert.deepEqual(
						violations,
						[],
						`pg role-root isolation violations:\n${Arr.join(violations, "\n")}`
					)
				}),
		oracle: {
			kind: "specification",
			name: "persistent Template.database role roots (including SQL install fixtures) and non-template claims match exact allowlists under workersPerMember = 1 + pg_shdepend guard, and every dropRoles argument resolves statically"
		},
		kept: [],
		kills: [
			{
				file: "test/fixtures/den-load-release/load-release.schema.ts",
				original:
					'export const Standards = g.schema("DenFlowStandards", [LoadRequested, ReleaseRows], [])',
				replacement:
					'export const Standards = g.schema("Standards", [LoadRequested, ReleaseRows], [])',
				why: "A non-template test fixture claims Standards, which unique-refusal.test.ts holds in a persistent Template.database on the shared cluster, causing GZ0935."
			},
			{
				file: "test/fixtures/den-load-release/load-release.schema.ts",
				original:
					'export const Standards = g.schema("DenFlowStandards", [LoadRequested, ReleaseRows], [])',
				replacement: 'export const Standards = g.schema("Busy", [LoadRequested, ReleaseRows], [])',
				why: "A second test suite silently claims Busy, introducing a new unlisted shared cluster-role root across test/pg/."
			},
			{
				file: "test/fixtures/den-load-release/load-release.schema.ts",
				original:
					'export const Standards = g.schema("DenFlowStandards", [LoadRequested, ReleaseRows], [])',
				replacement: 'export const Standards = g.schema("Shop", [LoadRequested, ReleaseRows], [])',
				why: "A new suite silently claims the already-allowlisted shared root Shop without being listed in Shop's exact file allowlist."
			},
			{
				file: "test/pg/cli/partial-key.test.ts",
				original: 'dropRoles(clone.member, clone.name, "Renames")',
				replacement: "dropRoles(clone.member, clone.name, clone.name)",
				why: "Passing an unresolvable expression as dropRoles's third argument must fail the gate rather than being silently ignored."
			},
			{
				file: "test/pg/cli/cli.fixtures.ts",
				original: "    SELECT FROM pg_catalog.pg_shdepend AS sd",
				replacement: "    SELECT FROM pg_catalog.pg_roles AS sd WHERE false AND",
				why: "Removing dropRoles's pg_shdepend cross-database guard allows Web suites like stamp.test.ts and watch/writes.test.ts to drop psql-reader's persistent Web roles."
			}
		]
	}
)

const cliDropImport = 'import { dropRoles } from "#test/pg/cli/cli.fixtures.ts"\n'

const syntheticCases = [
	"non-root-const-and-full-fixture-path",
	"ternary-drop-roles-template-overlap",
	"unresolved-drop-roles-argument",
	"new-claimant-on-allowlisted-shared-root",
	"stale-allowlist-file-and-root",
	"duplicate-persistent-template-owners",
	"web-overlap-without-shdepend-guard",
	"shared-root-with-multiple-workers"
] as const

type SyntheticCase = (typeof syntheticCases)[number]

/**
 * Synthetic failing-fixture verification for `scanRoleRoots` + `judgeRoleRoots`: proves each scanner extraction rule
 * and policy check rejects the exact violation classes it claims to guard.
 */
export const roleRootScannerAndPolicyJudgeCatchEveryOverlapClass = property.exhaust(
	finite((source) => source.draw(element(syntheticCases))),
	{
		box: "synthetic test/pg and test/fixtures source trees covering non-*root* constants, full fixture file paths, ternary dropRoles, unresolved dropRoles arguments, new claimants on allowlisted roots, stale allowlist entries, duplicate persistent Template.database owners, missing pg_shdepend guard, and workersPerMember > 1",
		needs: {},
		situations: [],
		check: () => (which: SyntheticCase) =>
			Effect.sync(() => {
				const baseConfig = "const workersPerMember = 1\n"
				if (which === "non-root-const-and-full-fixture-path") {
					const audit = scanRoleRoots(
						["test/pg/cli/a.test.ts", "test/pg/cli/b.test.ts"],
						["test/fixtures/aggregate/tally.schema.ts"],
						new Map([
							[
								"test/pg/cli/a.test.ts",
								`${cliDropImport}const root = "Tallies"\nconst d = dropRoles(m, n, root)\n`
							],
							[
								"test/pg/cli/b.test.ts",
								`${cliDropImport}const tally = "Tallies"\nconst p = "test/fixtures/aggregate/tally.schema.ts"\nconst d = dropRoles(m, n, tally)\n`
							]
						]),
						new Map([
							[
								"test/fixtures/aggregate/tally.schema.ts",
								'export const T = g.schema("Tallies", [])'
							]
						]),
						baseConfig
					)
					const violations = judgeRoleRoots(audit, {
						expectedPersistentRoots: [],
						documentedTemplateOverlapExceptions: {},
						documentedTemplateToTemplateExceptions: {},
						sharedNonTemplateRootAllowlist: {},
						documentedDynamicDropRoles: {}
					})
					assert.ok(
						Arr.some(violations, (v) =>
							Str.includes('unlisted shared non-template root "Tallies"')(v)
						),
						`expected Tallies violation, got: ${Arr.join(violations, "; ")}`
					)
					return
				}

				if (which === "ternary-drop-roles-template-overlap") {
					const audit = scanRoleRoots(
						["test/pg/reader/r.test.ts", "test/pg/cli/stamp.test.ts", "test/pg/cli/other.test.ts"],
						[],
						new Map([
							[
								"test/pg/reader/r.test.ts",
								'const t = Template.database({ build: () => installable(x) })\nconst cfg = { root: "Web" }\n'
							],
							[
								"test/pg/cli/stamp.test.ts",
								`${cliDropImport}const root = w === "a" ? "Web" : w === "b" ? "Docs" : "Snaps"\nconst d = dropRoles(m, n, root)\n`
							],
							["test/pg/cli/other.test.ts", `${cliDropImport}const d = dropRoles(m, n, "Docs")\n`]
						]),
						new Map(),
						baseConfig
					)
					const violations = judgeRoleRoots(audit, {
						expectedPersistentRoots: ["Web"],
						documentedTemplateOverlapExceptions: {},
						documentedTemplateToTemplateExceptions: {},
						sharedNonTemplateRootAllowlist: {},
						documentedDynamicDropRoles: {}
					})
					assert.ok(
						Arr.some(violations, (v) => Str.includes('template-vs-suite overlap for "Web"')(v)),
						`expected Web template overlap, got: ${Arr.join(violations, "; ")}`
					)
					assert.ok(
						Arr.some(violations, (v) =>
							Str.includes('unlisted shared non-template root "Docs"')(v)
						),
						`expected Docs shared root, got: ${Arr.join(violations, "; ")}`
					)
					return
				}

				if (which === "unresolved-drop-roles-argument") {
					const audit = scanRoleRoots(
						["test/pg/cli/opaque.test.ts"],
						[],
						new Map([
							[
								"test/pg/cli/opaque.test.ts",
								`${cliDropImport}let dynamicRoot = "Shop"\nconst d = dropRoles(m, n, dynamicRoot)\n`
							]
						]),
						new Map(),
						baseConfig
					)
					const violations = judgeRoleRoots(audit, {
						expectedPersistentRoots: [],
						documentedTemplateOverlapExceptions: {},
						documentedTemplateToTemplateExceptions: {},
						sharedNonTemplateRootAllowlist: {},
						documentedDynamicDropRoles: {}
					})
					assert.ok(
						Arr.some(
							violations,
							(v) =>
								Str.includes("unresolved dropRoles third argument in test/pg/cli/opaque.test.ts")(
									v
								) && Str.includes("dynamicRoot")(v)
						),
						`expected unresolved dropRoles violation, got: ${Arr.join(violations, "; ")}`
					)
					return
				}

				if (which === "new-claimant-on-allowlisted-shared-root") {
					const audit = scanRoleRoots(
						["test/pg/a.test.ts", "test/pg/b.test.ts", "test/pg/c.test.ts"],
						[],
						new Map([
							["test/pg/a.test.ts", `${cliDropImport}const d = dropRoles(m, n, "Shop")\n`],
							["test/pg/b.test.ts", `${cliDropImport}const d = dropRoles(m, n, "Shop")\n`],
							["test/pg/c.test.ts", `${cliDropImport}const d = dropRoles(m, n, "Shop")\n`]
						]),
						new Map(),
						baseConfig
					)
					const violations = judgeRoleRoots(audit, {
						expectedPersistentRoots: [],
						documentedTemplateOverlapExceptions: {},
						documentedTemplateToTemplateExceptions: {},
						sharedNonTemplateRootAllowlist: {
							Shop: ["test/pg/a.test.ts", "test/pg/b.test.ts"]
						},
						documentedDynamicDropRoles: {}
					})
					assert.ok(
						Arr.some(
							violations,
							(v) =>
								Str.includes('unlisted claimant(s) on allowlisted shared root "Shop"')(v) &&
								Str.includes("test/pg/c.test.ts")(v)
						),
						`expected unlisted Shop claimant, got: ${Arr.join(violations, "; ")}`
					)
					return
				}

				if (which === "stale-allowlist-file-and-root") {
					const audit = scanRoleRoots(
						["test/pg/a.test.ts", "test/pg/b.test.ts"],
						[],
						new Map([
							["test/pg/a.test.ts", `${cliDropImport}const d = dropRoles(m, n, "Shop")\n`],
							["test/pg/b.test.ts", `${cliDropImport}const d = dropRoles(m, n, "Shop")\n`]
						]),
						new Map(),
						baseConfig
					)
					const violations = judgeRoleRoots(audit, {
						expectedPersistentRoots: [],
						documentedTemplateOverlapExceptions: {},
						documentedTemplateToTemplateExceptions: {},
						sharedNonTemplateRootAllowlist: {
							Shop: ["test/pg/a.test.ts", "test/pg/b.test.ts", "test/pg/gone.test.ts"],
							Retired: ["test/pg/x.test.ts", "test/pg/y.test.ts"]
						},
						documentedDynamicDropRoles: {}
					})
					assert.ok(
						Arr.some(violations, (v) =>
							Str.includes('stale file(s) in allowlist for shared root "Shop"')(v)
						),
						`expected stale Shop file, got: ${Arr.join(violations, "; ")}`
					)
					assert.ok(
						Arr.some(violations, (v) =>
							Str.includes('stale shared non-template allowlist entry "Retired"')(v)
						),
						`expected stale Retired entry, got: ${Arr.join(violations, "; ")}`
					)
					return
				}

				if (which === "duplicate-persistent-template-owners") {
					const audit = scanRoleRoots(
						["test/pg/run/first.test.ts", "test/pg/run/second.test.ts"],
						[],
						new Map([
							[
								"test/pg/run/first.test.ts",
								'const t = Template.database({ build: () => run("packages/run/test/fixtures/web.install.sql") })\n'
							],
							[
								"test/pg/run/second.test.ts",
								'const t = Template.database({ build: () => run("packages/run/test/fixtures/web.install.sql") })\n'
							]
						]),
						new Map([
							[
								"packages/run/test/fixtures/web.install.sql",
								"CREATE ROLE l_qti_web LOGIN;\nCREATE ROLE r_qti_author NOLOGIN;\n"
							]
						]),
						baseConfig
					)
					const violations = judgeRoleRoots(audit, {
						expectedPersistentRoots: ["qti"],
						documentedTemplateOverlapExceptions: {},
						documentedTemplateToTemplateExceptions: {},
						sharedNonTemplateRootAllowlist: {},
						documentedDynamicDropRoles: {}
					})
					assert.ok(
						Arr.some(violations, (v) =>
							Str.includes('duplicate persistent Template.database owners for "qti"')(v)
						),
						`expected duplicate persistent template violation for qti, got: ${Arr.join(violations, "; ")}`
					)
					return
				}

				if (which === "web-overlap-without-shdepend-guard") {
					const audit = scanRoleRoots(
						[
							"test/pg/cli/cli.fixtures.ts",
							"test/pg/reader/r.test.ts",
							"test/pg/cli/stamp.test.ts"
						],
						[],
						new Map([
							["test/pg/cli/cli.fixtures.ts", "export const dropRoles = () => 'DROP ROLE'\n"],
							[
								"test/pg/reader/r.test.ts",
								'const t = Template.database({ build: () => installable(x) })\nconst cfg = { root: "Web" }\n'
							],
							["test/pg/cli/stamp.test.ts", `${cliDropImport}const d = dropRoles(m, n, "Web")\n`]
						]),
						new Map(),
						baseConfig
					)
					const violations = judgeRoleRoots(audit, {
						expectedPersistentRoots: ["Web"],
						documentedTemplateOverlapExceptions: { Web: ["test/pg/cli/stamp.test.ts"] },
						documentedTemplateToTemplateExceptions: {},
						sharedNonTemplateRootAllowlist: {},
						documentedDynamicDropRoles: {}
					})
					assert.ok(
						Arr.some(violations, (v) => Str.includes("pg_catalog.pg_shdepend")(v)),
						`expected pg_shdepend guard violation, got: ${Arr.join(violations, "; ")}`
					)
					return
				}

				const audit = scanRoleRoots(
					["test/pg/a.test.ts", "test/pg/b.test.ts"],
					[],
					new Map([
						["test/pg/a.test.ts", `${cliDropImport}const d = dropRoles(m, n, "Shop")\n`],
						["test/pg/b.test.ts", `${cliDropImport}const d = dropRoles(m, n, "Shop")\n`]
					]),
					new Map(),
					"const workersPerMember = 2\n"
				)
				const violations = judgeRoleRoots(audit, {
					expectedPersistentRoots: [],
					documentedTemplateOverlapExceptions: {},
					documentedTemplateToTemplateExceptions: {},
					sharedNonTemplateRootAllowlist: {
						Shop: ["test/pg/a.test.ts", "test/pg/b.test.ts"]
					},
					documentedDynamicDropRoles: {}
				})
				assert.ok(
					Arr.some(violations, (v) => Str.includes("workersPerMember = 1")(v)),
					`expected workersPerMember violation, got: ${Arr.join(violations, "; ")}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "role-root scanner and policy judge catch non-*root* constants, full fixture paths, ternary dropRoles, unresolved dropRoles arguments, unlisted claimants on allowlisted roots, stale allowlist entries, duplicate persistent templates (including SQL install fixtures), missing pg_shdepend guard, and workersPerMember > 1"
		},
		kept: [],
		kills: []
	}
)
