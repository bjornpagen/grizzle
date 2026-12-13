import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import { isNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import type { RegexNode } from "@bjornpagen/grizzle-text/regex/ir"
import { parsePattern } from "@bjornpagen/grizzle-text/regex/parse"
import { type CompileError, malformedArtifact } from "#compiler/core/errors.ts"
import { formatOf } from "#compiler/core/format-version.ts"
import { conversionOf } from "#compiler/core/identity.ts"
import { compareStrings } from "#compiler/core/order.ts"
import { isList, isPlainRecord } from "#compiler/core/record.ts"
import { sha256Base32 } from "#compiler/core/sha256.ts"
import { alphabetNfc, type NfcProof, wellFormed } from "#compiler/core/text.ts"
import { trusted } from "#compiler/core/trusted.ts"

/**
 * The crossings of a committed snapshot from a format an installation holding data was drafted at to the next one,
 * oldest first, each stepping to another one's format or to this grizzle's own (core/format-version.ts formatOf
 * `snapshot`). A format starts one crossing at most and this grizzle's none (crossingChains, refused as this module
 * loads), so a change whose record shape is an earlier format's again, the same type as a revert restores it, reads
 * that format as current and removes the crossing from it; and the unit test crossing.test.ts holds the roster whole. A change of what snapshot.json or
 * manifest.json holds is a change of their shape (recordShapes `snapshot`), so it adds, in the same change, the
 * crossing from the format it leaves: the one step that reads that format again, run once, by `grizzle generate` alone
 * (deploy/snapshot/read.ts crossSnapshot), and never by any reader of this format. So an installation drafted at an
 * older format is carried, never purged: generate steps its committed record to this format, keeping its stored
 * fingerprint, which the ledger names as the database's snapshot, and drafts from it the ordinary migration to what the
 * schema compiles to now, which `grizzle migrate` applies in its transactions and the ledger records like any other.
 * What the compiler installs differently for the same schema is that migration's, carrying the rows; a crossing only
 * re-expresses records, and is O(the records).
 *
 * The roster starts at grizzle 95f9bdfb, metis production's last reinstall: an installation at an older format holds no
 * data and is purged and regenerated (core/format.ts formatRefusal).
 */
export interface Crossing {
	/** The grizzle commit that first wrote `from`: the pin an installation at that format was drafted at. */
	readonly pin: string
	/** The format a committed snapshot.json of that pin records (core/format-version.ts formatOf `snapshot` there). */
	readonly from: string
	/** The format the step's record is of: another crossing's `from`, or this grizzle's (crossingChains). */
	readonly to: string
	/** What changed, in words: the commit that moved the shape, and what the step does about it. */
	readonly change: string
	/** The record of a committed snapshot at `from` (CrossedRecord), as `to` states it: it rewrites each node of `from`'s
	 * shape and keeps each node of `to`'s as it stands, so a record already at `to` is its own crossing, and the chain
	 * steps this grizzle's record (but for the derived facts, which reach every step as the oldest format's) to itself
	 * (manifest.test.ts, a crossed draft). */
	readonly step: (record: CrossedRecord) => Result.Result<CrossedRecord, CompileError>
}

/**
 * What a crossing reads and writes of a committed snapshot: its two files' members, their canonical tags revived, but
 * snapshot.json's `format` and `derived` and manifest.json's `seal` and `report`. Those are the files' and the
 * compile's: `grizzle generate` reads none of them of the snapshot it drafts from, and writes them again from its
 * compile, so no crossing restates them. A step may read the old compile's derived facts (`derived`), as recorded, where
 * the history a new format records was a derived fact before it, never write them.
 */
export interface CrossedRecord {
	readonly snapshot: Readonly<Record<string, unknown>>
	readonly manifest: Readonly<Record<string, unknown>>
	readonly derived: Readonly<Record<string, unknown>>
}

/** `value` with every plain record `rewrite` takes rewritten, its members and items first: a step's one walk. */
const rewritten = (
	value: unknown,
	rewrite: (record: Readonly<Record<string, unknown>>) => Readonly<Record<string, unknown>>
): unknown => {
	if (isList(value)) {
		return value.map((item) => rewritten(item, rewrite))
	}
	if (isPlainRecord(value)) {
		return rewrite(
			Object.fromEntries(Object.entries(value).map(([k, v]) => [k, rewritten(v, rewrite)]))
		)
	}
	return value
}

/** A record's every node rewritten by `rewrite` (rewritten), both files. */
const everyNode =
	(rewrite: (node: Readonly<Record<string, unknown>>) => Readonly<Record<string, unknown>>) =>
	(record: CrossedRecord): Result.Result<CrossedRecord, CompileError> =>
		Result.ok({
			snapshot: trusted<CrossedRecord["snapshot"]>(rewritten(record.snapshot, rewrite)),
			manifest: trusted<CrossedRecord["manifest"]>(rewritten(record.manifest, rewrite)),
			derived: record.derived
		})

/** A crossing whose record is the same at both formats: the shape moved only in what it never reads (CrossedRecord), or
 * in what no committed record holds. */
const unchanged = (record: CrossedRecord): Result.Result<CrossedRecord, CompileError> =>
	Result.ok(record)

/**
 * Each recorded CREATE EXTENSION states its version (sql/ast.ts ExtensionVersion): its control file's default, which
 * every CREATE EXTENSION a format before it left unstated, and each recorded GIN match's access names the columns it
 * reads (sql/ast.ts LevelAccess `search` `columns`), the one column a search document's match read. A node of this
 * format, which states them, as it stands.
 */
const extensionsVersioned = everyNode((node) => {
	if (node["kind"] === "createExtension" && !Object.hasOwn(node, "version")) {
		return { ...node, version: { kind: "controlDefault" } }
	}
	if (
		node["kind"] === "search" &&
		typeof node["column"] === "string" &&
		Object.hasOwn(node, "condition")
	) {
		const { column, ...search } = node
		return { ...search, columns: [column] }
	}
	return node
})

/** Each recorded CREATE ROLE states what it makes the role (sql/ast.ts RoleAttributes): a login, where its `login` held
 * true, at the connection limit PostgreSQL gave it, unbounded, since no CREATE ROLE grizzle ran before stated one; a
 * theory role, NOLOGIN, where it held false. The migration generate drafts from the crossed record sets each login's
 * declared limit (deploy/diff/diff.ts roleKept). */
const rolesAttributed = everyNode((node) => {
	if (node["kind"] !== "createRole" || !Object.hasOwn(node, "login")) {
		return node
	}
	const { login, ...role } = node
	return {
		...role,
		attributes:
			login === true ? { kind: "login", connections: { kind: "unbounded" } } : { kind: "nologin" }
	}
})

/** Each recorded CREATE TABLE states its persistence (sql/ast.ts TablePersistence): logged, every table a format before it
 * created, a place's head among them, whose table the migration generate drafts from the crossed record makes again,
 * unlogged, its head's DDL changed (deploy/diff/diff.ts head). A node of this format, which states it, as it stands. */
const tablesLogged = everyNode((node) =>
	node["kind"] !== "createTable" || Object.hasOwn(node, "persistence")
		? node
		: { ...node, persistence: "logged" }
)

/** Each recorded call of array_agg names it by its own reference (sql/ast.ts ArrayAggregateRef), where its `fn` was the
 * builtin of that name, which the builtin roster no longer holds; every other node, a type's among them, as it stands. */
const arrayAggregates = everyNode((node) => {
	const fn = node["fn"]
	return node["kind"] === "call" &&
		isPlainRecord(fn) &&
		fn["kind"] === "builtin" &&
		fn["name"] === "array_agg"
		? { ...node, fn: { kind: "arrayAgg" } }
		: node
})

/**
 * The normal form a recorded language proves (core/text.ts NfcProof), from its patterns, each parsed again as the text
 * analysis parsed it (grizzle-text parse.ts parsePattern): its patterns' alphabet's proof (alphabetNfc), which states
 * no more than the analysis's own over the language's automaton (dfaNfc). Undefined where a pattern is no
 * recorded pattern grizzle admitted.
 */
const recordedNfc = (patterns: unknown): NfcProof | undefined => {
	if (!isList(patterns)) {
		return undefined
	}
	const nodes: Array<RegexNode> = []
	for (const p of patterns) {
		const source = isPlainRecord(p) ? p["source"] : undefined
		const flags = isPlainRecord(p) ? p["flags"] : undefined
		if (typeof source !== "string" || (flags !== "u" && flags !== "su")) {
			return undefined
		}
		const parsed = parsePattern(source, flags)
		if (!parsed.ok) {
			return undefined
		}
		nodes.push(parsed.value)
	}
	if (!isNonEmpty(nodes)) {
		return undefined
	}
	return alphabetNfc(nodes)
}

/**
 * Each refined language a record holds states the normal form the text analysis proves of it (core/text.ts NfcProof),
 * which it was recorded before stating: a text descriptor's (ir/desc.ts FieldDesc `text`), from the patterns beside
 * it, and a regex reference's (ir/scalar.ts RegexRef), from its own (recordedNfc), each node stating one already kept.
 * The migration generate drafts from the crossed record adds the NFC CHECK of each stored column of a language proved
 * in none (physical/text/storage.ts nfcText).
 */
const languagesNfc = (record: CrossedRecord): Result.Result<CrossedRecord, CompileError> => {
	/** The patterns of each refined language the walk met that are no patterns grizzle admitted. */
	const unread: Array<unknown> = []
	const nfcOf = (patterns: unknown): NfcProof => {
		const nfc = recordedNfc(patterns)
		if (nfc === undefined) {
			unread.push(patterns)
			return "unproved"
		}
		return nfc
	}
	const step = everyNode((node) => {
		const language = node["language"]
		if (
			node["kind"] === "text" &&
			isPlainRecord(language) &&
			language["kind"] === "refined" &&
			!Object.hasOwn(language, "nfc")
		) {
			return { ...node, language: { ...language, nfc: nfcOf(node["patterns"]) } }
		}
		if (
			Object.hasOwn(node, "patterns") &&
			Object.hasOwn(node, "key") &&
			Object.hasOwn(node, "check") &&
			!Object.hasOwn(node, "nfc")
		) {
			return { ...node, nfc: nfcOf(node["patterns"]) }
		}
		return node
	})
	const stepped = step(record)
	return unread.length > 0
		? Result.err(
				malformedArtifact(
					"snapshot",
					[],
					"a refined language's patterns as grizzle admitted them, each its source and flags"
				)
			)
		: stepped
}

/** Each declared function's header, recorded before it stated its plan advice, states the empty advice, as its CREATE
 * FUNCTION set it (sql/ast.ts CreateDeclaredFunction `advice`). */
const declaredAdvised = everyNode((node) =>
	node["kind"] === "createDeclaredFunction" && !Object.hasOwn(node, "advice")
		? { ...node, advice: "" }
		: node
)

/** A record drafted before the configuration's planAdvice, its database's advice `pinned`, as every installation was
 * (deploy/snapshot/types.ts SnapshotMembers `planAdvice`), each declared function's header its empty advice. */
const advicePinned = (record: CrossedRecord): Result.Result<CrossedRecord, CompileError> =>
	Result.map(declaredAdvised(record), (stepped) => ({
		...stepped,
		snapshot: { ...stepped.snapshot, planAdvice: "pinned" }
	}))

/** Each rule capture's trigger, recorded before it named a twin, names none: it runs its own function alone
 * (sql/ast.ts TriggerTwin `alone`), as the installation holds it; the migration generate drafts from the crossed
 * record creates each holder's twin and its trigger again over it. */
const capturesAlone = everyNode((node) =>
	node["kind"] === "createTransitionTrigger" && !Object.hasOwn(node, "twin")
		? { ...node, twin: { kind: "alone" } }
		: node
)

/** Whether a recorded expression is the literal integer 0, the OFFSET of a fence before sql/ast.ts Fence. */
const literalZero = (e: unknown): boolean =>
	isPlainRecord(e) &&
	e["kind"] === "literal" &&
	isPlainRecord(e["value"]) &&
	e["value"]["kind"] === "int" &&
	e["value"]["value"] === 0n

/**
 * Each query whose OFFSET is the literal 0 is fenced by a barrier, its OFFSET none: before sql/ast.ts Fence, a literal
 * OFFSET 0 was the one spelling of a fence, which every reader took for none (sql/bind.ts fenceOnly, the isolation
 * extract's keepsEveryRow), and the barrier prints it as it printed.
 */
const offsetZeroIsBarrier = everyNode((node) => {
	if (node["kind"] !== "select" || !literalZero(node["offset"])) {
		return node
	}
	const { offset: _, ...query } = node
	return { ...query, fence: "barrier" }
})

/** A recorded WITH, LIMIT or OFFSET as sql/ast.ts names its states: an absent member the state it stood for, a count
 * naming its state already (no Expr is of kind `all`, `none` or `count`) kept, as a WITH naming its own keeps its kind
 * over the `ctes` it is spread on. */
const withNamed = (w: unknown): unknown =>
	w === undefined ? { kind: "none" } : isPlainRecord(w) ? { kind: "ctes", ...w } : w

const countNamed = (count: unknown, absent: "all" | "none"): unknown =>
	count === undefined
		? { kind: absent }
		: isPlainRecord(count) && (count["kind"] === absent || count["kind"] === "count")
			? count
			: { kind: "count", count }

/**
 * Each clause a recorded statement may leave out names its state (sql/ast.ts): a query's and a data-modifying
 * statement's WITH none or its CTEs, a query's LIMIT all or its count, its OFFSET none or its count and its fence none
 * or its own, and an INSERT's alias its table's name or its AS, and its ON CONFLICT none or its arbiter, where an
 * absent member stood for the first state, as it printed.
 */
const clausesNamed = everyNode((node) => {
	const kind = node["kind"]
	if (kind === "select" && Object.hasOwn(node, "body") && Object.hasOwn(node, "orderBy")) {
		return {
			...node,
			with: withNamed(node["with"]),
			limit: countNamed(node["limit"], "all"),
			offset: countNamed(node["offset"], "none"),
			fence: node["fence"] ?? "none"
		}
	}
	if (
		(kind === "update" || kind === "delete" || kind === "merge") &&
		Object.hasOwn(node, "table") &&
		isList(node["returning"])
	) {
		return { ...node, with: withNamed(node["with"]) }
	}
	if (kind === "insert" && Object.hasOwn(node, "table") && isList(node["returning"])) {
		const alias = node["alias"]
		return {
			...node,
			with: withNamed(node["with"]),
			alias: typeof alias === "string" ? { kind: "as", name: alias } : { kind: "table" },
			onConflict: node["onConflict"] ?? { kind: "none" }
		}
	}
	return node
})

/**
 * Each PERFORM's query its one core: before neon-r2 sql-bind#5 a PERFORM held the SELECT its keyword replaces as a body
 * beside an ORDER BY, a LIMIT and an OFFSET (sql/ast.ts PlStatement `perform`), which every PERFORM grizzle wrote held
 * empty, so its core is the whole of it; a recorded PERFORM of a tail is no PERFORM a grizzle wrote, refused.
 */
const performHoldsItsCore = (record: CrossedRecord): Result.Result<CrossedRecord, CompileError> => {
	const tailed: Array<unknown> = []
	const stepped = everyNode((node) => {
		const query = node["query"]
		if (node["kind"] !== "perform" || !isPlainRecord(query) || !Object.hasOwn(query, "body")) {
			return node
		}
		const orderBy = query["orderBy"]
		if (
			!isList(orderBy) ||
			orderBy.length > 0 ||
			query["limit"] !== undefined ||
			query["offset"] !== undefined
		) {
			tailed.push(query)
			return node
		}
		return { ...node, query: query["body"] }
	})(record)
	return tailed.length > 0
		? Result.err(
				malformedArtifact(
					"snapshot",
					["perform", "query"],
					"a PERFORM of one core, no ORDER BY, LIMIT or OFFSET"
				)
			)
		: stepped
}

/**
 * Each clause a recorded statement left unspelled names its state (sql/ast.ts): a CTE's materialization its planner's
 * (Cte `planner`), a foreign key's deferral NOT DEFERRABLE, and a declared function's null input CALLED ON NULL INPUT,
 * each what an absent member stood for and printed as.
 */
const unspelledClausesNamed = everyNode((node) => {
	if (Object.hasOwn(node, "recursive") && isList(node["ctes"])) {
		return {
			...node,
			ctes: node["ctes"].map((cte) =>
				isPlainRecord(cte) && !Object.hasOwn(cte, "materialized")
					? { ...cte, materialized: "planner" }
					: cte
			)
		}
	}
	if (
		node["kind"] === "foreignKey" &&
		Object.hasOwn(node, "referencedColumns") &&
		!Object.hasOwn(node, "deferrable")
	) {
		return { ...node, deferrable: "NOT DEFERRABLE" }
	}
	return node["kind"] === "createDeclaredFunction" && !Object.hasOwn(node, "nullInput")
		? { ...node, nullInput: "CALLED ON NULL INPUT" }
		: node
})

/**
 * Each FOUND probe names the alias its query is read under (sql/ast.ts PlStatement `whenFound` `alias`): before neon-r2
 * sql-bind#9 the printer spelled every probe's derived table `found`, the alias each recorded probe is printed under.
 */
const probeNamesFound = everyNode((node) =>
	node["kind"] === "whenFound" && !Object.hasOwn(node, "alias") ? { ...node, alias: "found" } : node
)

/**
 * A recorded filter as the list of its conjuncts (sql/ast.ts CoreFrame `where`): none, which a record omits, the empty
 * list; an AND its arguments; any other condition itself, alone. So the AND of the list is the condition recorded. A
 * filter that is a list is the list of its conjuncts already, a record of the format this step steps to, which it
 * keeps (Crossing `step`).
 */
const conjunctsRecorded = (filter: unknown): ReadonlyArray<unknown> => {
	if (filter === undefined) {
		return []
	}
	if (isList(filter)) {
		return filter
	}
	return isPlainRecord(filter) && filter["kind"] === "and" && isList(filter["args"])
		? filter["args"]
		: [filter]
}

/**
 * Each recorded filter the list of its conjuncts (`conjunctsRecorded`): a core's WHERE and HAVING (sql/ast.ts
 * CoreFrame), a catalog read's (sql/catalog.ts CatalogCore), a membership's WHERE (Among), an ON CONFLICT action's, an
 * UPDATE's and a DELETE's WHERE, a MERGE WHEN's condition, an index's WHERE and a constraint trigger's WHEN, where each
 * held one condition or none.
 */
const filtersAsConjuncts = everyNode((node) => {
	const kind = node["kind"]
	const lists = (members: ReadonlyArray<string>): Readonly<Record<string, unknown>> => ({
		...node,
		...Object.fromEntries(members.map((m) => [m, conjunctsRecorded(node[m])]))
	})
	if (kind === "core" && Object.hasOwn(node, "among") && Object.hasOwn(node, "groupBy")) {
		return lists(["where", "having"])
	}
	if (
		kind === undefined &&
		Object.hasOwn(node, "targets") &&
		Object.hasOwn(node, "groupBy") &&
		Object.hasOwn(node, "orderBy")
	) {
		return lists(["where", "having"])
	}
	const columns = node["columns"]
	if (
		kind === undefined &&
		isList(columns) &&
		columns.length > 0 &&
		isList(node["from"]) &&
		columns.every((c) => isPlainRecord(c) && Object.hasOwn(c, "expr") && Object.hasOwn(c, "key"))
	) {
		return lists(["where"])
	}
	if (
		kind === "doSelect" ||
		kind === "doSelectForNoKeyUpdate" ||
		kind === "doUpdate" ||
		kind === "createIndex"
	) {
		return lists(["where"])
	}
	if (
		(kind === "update" || kind === "delete") &&
		Object.hasOwn(node, "alias") &&
		Object.hasOwn(node, "returning")
	) {
		return lists(["where"])
	}
	if (Object.hasOwn(node, "match") && Object.hasOwn(node, "action")) {
		return lists(["condition"])
	}
	return kind === "createConstraintTrigger" ? lists(["when"]) : node
})

/** The member each lock kind names its unit or relation by (core/certificate.ts BorrowLock), by the kind. */
const lockNamedBy: Readonly<Record<string, string>> = {
	unit: "unit",
	series: "relation",
	rows: "relation"
}

/**
 * A recorded lock kind's name (analysis/isolation/borrows.ts lockName, `<kind> <unit or relation>`), read by its kind
 * (`lockNamedBy`), so a lock of one kind holding another's member is refused; none where it names no kind.
 */
const recordedLockName = (lock: unknown): string | undefined => {
	if (!isPlainRecord(lock) || typeof lock["kind"] !== "string") {
		return undefined
	}
	const member = lockNamedBy[lock["kind"]]
	const named = member === undefined ? undefined : lock[member]
	return typeof named === "string" ? `${lock["kind"]} ${named}` : undefined
}

/**
 * The lock classes of an installation whose lock ids were named by their kinds' ranks (core/certificate.ts
 * LockClasses): each kind's class its rank, its place in the order the old compile recorded (derived.borrows.order), as
 * every format from 95f9bdfb's to this crossing's `from` wrote it, a list of BorrowLock records, since `derived` reaches
 * every step as the oldest crossed format's own, never stepped; each kind by the name the compile numbers its class by
 * (`recordedLockName`), so the next draft keeps every class, and the numbers the installation's ids held. A record
 * whose order is no such list is refused: no snapshot of those formats records another.
 */
const classesFromRanks = (record: CrossedRecord): Result.Result<CrossedRecord, CompileError> => {
	const borrows = record.derived["borrows"]
	const order = isPlainRecord(borrows) ? borrows["order"] : undefined
	const theory = record.manifest["theory"]
	const refused = malformedArtifact(
		"snapshot",
		["derived", "borrows", "order"],
		"the lock order of BorrowLock records a snapshot of its format records, beside manifest.json's theory"
	)
	if (!isList(order) || !isPlainRecord(theory)) {
		return Result.err(refused)
	}
	const locks: Array<{ readonly kind: "live"; readonly handle: string }> = []
	for (const lock of order) {
		const handle = recordedLockName(lock)
		if (handle === undefined) {
			return Result.err(refused)
		}
		locks.push({ kind: "live", handle })
	}
	return Result.ok({ ...record, manifest: { ...record.manifest, theory: { ...theory, locks } } })
}

/**
 * Each recorded CREATE of the rule judge's log states no delta: before 95ce51b1 the log held each judged table's sides
 * as columns (CreateJudgeLog `sides`), which each table's rows now hold (sql/ast.ts CreateJudgeRows). The crossed log
 * keeps its recorded name, which named it by its deltas alone, while this grizzle names its log by its own columns too
 * (core/identity.ts identity.ruleLog), so the migration generate drafts from the crossed record drops it by that name,
 * whatever columns it holds, and creates the log and every table's rows anew: the log holds no row past a COMMIT, so
 * dropping it carries everything.
 */
const logWithoutSides = everyNode((node) => {
	if (node["kind"] !== "createJudgeLog" || !Object.hasOwn(node, "sides")) {
		return node
	}
	const { sides: _, ...log } = node
	return log
})

/**
 * Each recorded object of the rule judge's log and of each judged table's rows, and the live secret, as the judge's
 * transaction-local settings leave them: before, the judge held its deltas in an UNLOGGED log (object kind ruleLog, its
 * CREATE CreateJudgeLog) and each judged table's rows (ruleRows, CreateJudgeRows), and the live secret's CREATE was a
 * kind of its own (liveSecret, CreateLiveSecret), where one secret statement now makes the live secret and the judge's
 * (sql/ast.ts CreateSecret). The log becomes a marker of its recorded name (judgeMarker, CreateJudgeMarker), its revoke
 * and its trigger kept; each table's rows a secret of its recorded name, its revoke kept; the live secret a secret. This
 * grizzle names no marker or secret so but the live secret, so the migration generate drafts from the crossed record
 * drops the log and each table's rows by their names, DROP TABLE, and creates the marker, the judge's secret and its
 * prefix anew: neither the log nor the rows hold a row past a COMMIT, so dropping them carries everything. Each
 * recorded PL/pgSQL function, its CREATE or its header, ran under its search_path alone (sql/ast.ts FunctionSettings
 * `closedPath`), which it states now; a capture, a netting or a part whose deltas' text reads a setting is replaced by
 * the migration, as its header differs.
 */
const judgeSettings = everyNode((node) => {
	const isObject = Object.hasOwn(node, "ident") && Object.hasOwn(node, "ddl")
	switch (node["kind"]) {
		case "createLiveSecret":
			return { ...node, kind: "createSecret" }
		case "createJudgeLog":
			return { kind: "createJudgeMarker", table: node["table"] }
		case "createJudgeRows":
			return { kind: "createSecret", table: node["table"] }
		case "liveSecret":
		case "ruleRows":
			return isObject ? { ...node, kind: "secret" } : node
		case "ruleLog":
			return isObject ? { ...node, kind: "judgeMarker" } : node
		case "createFunction":
			return node["language"] === "plpgsql" && !Object.hasOwn(node, "runsUnder")
				? { ...node, runsUnder: "closedPath" }
				: node
		default:
			return node
	}
})

/**
 * Each recorded level over the one below it: before a level could stand over several bases, the snapshot's levels were
 * a chain, root first, each level over the one before it, and recorded no bases (deploy/snapshot/types.ts SnapshotLevel
 * `bases`), so each level's bases are its predecessor's name, the root's none.
 */
const levelsOverChain = (record: CrossedRecord): Result.Result<CrossedRecord, CompileError> => {
	const levels = record.snapshot["levels"]
	if (!isList(levels) || !levels.every(isPlainRecord)) {
		return Result.err(
			malformedArtifact(
				"snapshot",
				["levels"],
				"the levels a snapshot of its format records, a chain"
			)
		)
	}
	const names = levels.map((l) => l["name"])
	return Result.ok({
		...record,
		snapshot: {
			...record.snapshot,
			levels: levels.map((l, i) => ({ ...l, bases: i === 0 ? [] : [names[i - 1]] }))
		}
	})
}

/**
 * The kind of each recorded table constraint (ir/products.ts ConstraintEntry), which its installation's manifest records
 * of the object it names: before the constraint map recorded it, an entry held its laws alone. A table constraint is a
 * CHECK, a key's object or a foreign key the manifest records as the table's constraint (`constraint:<schema>.<table>.<name>`,
 * its check, primaryKey, unique or foreignKey), a derived relation's unique index (`index:<schema>.<name>` on the table),
 * a sealed unit's member's seal trigger, the trigger of its name the manifest records on the table
 * (`trigger:<schema>.<table>.<name>`), or a rule's trigger, which installs no object of its name, its refusal its rule's
 * query: every entry the installation lists is one of these. An entry of its kind already, a record, is kept.
 */
const tableConstraintKinds = (
	record: CrossedRecord
): Result.Result<CrossedRecord, CompileError> => {
	const map = record.snapshot["constraintToLaw"]
	const manifest = record.manifest["manifest"]
	const objects = isPlainRecord(manifest) ? manifest["objects"] : undefined
	const tables = isPlainRecord(map) ? map["tables"] : undefined
	if (!isPlainRecord(map) || !isPlainRecord(tables) || !isList(objects)) {
		return Result.err(
			malformedArtifact(
				"snapshot",
				["constraintToLaw", "tables"],
				"the table constraints a snapshot of its format records, beside manifest.json's objects"
			)
		)
	}
	const kinds = new Map<string, string>()
	for (const object of objects) {
		const ident = isPlainRecord(object) ? object["ident"] : undefined
		const kind = isPlainRecord(object) ? object["kind"] : undefined
		if (typeof ident !== "string" || typeof kind !== "string") {
			continue
		}
		const [namespace, path] = ident.split(":")
		const parts = path?.split(".") ?? []
		if (namespace === "constraint" && parts.length === 3) {
			const constraintKind =
				kind === "check"
					? "check"
					: kind === "primaryKey" || kind === "unique"
						? "unique"
						: kind === "foreignKey"
							? "foreignKey"
							: undefined
			if (constraintKind !== undefined) {
				kinds.set(`${parts[1]}.${parts[2]}`, constraintKind)
			}
		} else if (namespace === "index" && kind === "uniqueIndex" && parts.length === 2) {
			const ddl = isPlainRecord(object) ? object["ddl"] : undefined
			const create = isList(ddl) ? ddl[0] : undefined
			const table = isPlainRecord(create) ? create["table"] : undefined
			const tableName = isPlainRecord(table) ? table["name"] : undefined
			if (typeof tableName === "string") {
				kinds.set(`${tableName}.${parts[1]}`, "unique")
			}
		} else if (namespace === "trigger" && kind === "lawTrigger" && parts.length === 3) {
			kinds.set(`${parts[1]}.${parts[2]}`, "seal")
		}
	}
	return Result.ok({
		...record,
		snapshot: {
			...record.snapshot,
			constraintToLaw: {
				...map,
				tables: Object.fromEntries(
					Object.entries(tables).map(([owner, named]) => [
						owner,
						isPlainRecord(named)
							? Object.fromEntries(
									Object.entries(named).map(([name, laws]) => [
										name,
										isList(laws) ? { kind: kinds.get(`${owner}.${name}`) ?? "trigger", laws } : laws
									])
								)
							: named
					])
				)
			}
		}
	})
}

/**
 * Each approximate search's take, a positive integer before a search's take was a take's bound (ir/desc.ts approx
 * stage TakeDesc), stated as the literal bound of that number; a take no positive safe integer is no take a grizzle
 * wrote, refused naming the stage.
 */
const approxTakeIsBound = (record: CrossedRecord): Result.Result<CrossedRecord, CompileError> => {
	const refused: Array<unknown> = []
	const stepped = everyNode((node) => {
		const take = node["take"]
		if (node["kind"] !== "approx" || isPlainRecord(take)) {
			return node
		}
		if (typeof take !== "number" || !Number.isSafeInteger(take) || take < 1) {
			refused.push(take)
			return node
		}
		return { ...node, take: { kind: "literal", k: take } }
	})(record)
	return refused.length === 0
		? stepped
		: Result.err(
				malformedArtifact(
					"snapshot",
					["approx", "take"],
					"an approximate search's take, a positive integer, before a take's bound"
				)
			)
}

/** Whether a recorded node is an expression's CASE (sql/ast.ts Expr), whose whens are conditions and results, where a
 * PL/pgSQL CASE statement's (PlStatement `case`) are values and bodies. */
const expressionCase = (node: Readonly<Record<string, unknown>>): boolean => {
	const whens = node["whens"]
	return (
		node["kind"] === "case" &&
		isList(whens) &&
		whens.every((w) => isPlainRecord(w) && Object.hasOwn(w, "when") && Object.hasOwn(w, "result"))
	)
}

/**
 * Each recorded expression CASE over an operand, one kind `case` beside the searched CASE before each state was its own
 * (sql/ast.ts Expr `simpleCase`, `exhaustiveCase`), by the members it held: an ELSE, a simple CASE; none, an exhaustive
 * one (a cases' over a closed id). A searched CASE, of no operand and an ELSE, is recorded as it stands; one of neither
 * operand nor ELSE is none a grizzle wrote, refused.
 */
const casesByKind = (record: CrossedRecord): Result.Result<CrossedRecord, CompileError> => {
	const refused: Array<Readonly<Record<string, unknown>>> = []
	const stepped = everyNode((node) => {
		if (!expressionCase(node)) {
			return node
		}
		const otherwise = Object.hasOwn(node, "else")
		if (Object.hasOwn(node, "operand")) {
			return { ...node, kind: otherwise ? "simpleCase" : "exhaustiveCase" }
		}
		if (!otherwise) {
			refused.push(node)
		}
		return node
	})(record)
	return refused.length > 0
		? Result.err(
				malformedArtifact(
					"snapshot",
					["case"],
					"an expression CASE with an operand, an ELSE or both, as every grizzle wrote one"
				)
			)
		: stepped
}

/**
 * Each recorded NULL literal is an absent attribute (sql/ast.ts AbsentAttribute): before it, a variant's composite held an
 * attribute outside its tagged arm as a literal of the value NULL, the one site that wrote one, which printed
 * `NULL::type` as an absent attribute prints.
 */
const nullLiteralsAbsent = everyNode((node) =>
	node["kind"] === "literal" && isPlainRecord(node["value"]) && node["value"]["kind"] === "null"
		? { kind: "absent", type: node["type"] }
		: node
)

/** A recorded record stating `member`, as `value` where it states none: what an absent member stood for. */
const recordStating = (
	node: Readonly<Record<string, unknown>>,
	member: string,
	value: unknown
): Readonly<Record<string, unknown>> =>
	Object.hasOwn(node, member) ? node : { ...node, [member]: value }

/** `node` stating `member` (`recordStating`), where it is a record. */
const stating = (node: unknown, member: string, value: unknown): unknown =>
	isPlainRecord(node) ? recordStating(node, member, value) : node

/** `nodes` each stating `member` (`stating`), where it is a list. */
const eachStating = (nodes: unknown, member: string, value: unknown): unknown =>
	isList(nodes) ? nodes.map((n) => stating(n, member, value)) : nodes

/** A recorded column definition (sql/ast.ts ColumnDefinition) stating its collation, `default` where it stated none. */
const definitionCollated = (definition: unknown): unknown =>
	stating(definition, "collation", "default")

/** A recorded column (sql/ast.ts ColumnDef) stating its collation and its generation, `default` and `plain` where it
 * stated none. */
const columnStated = (column: unknown): unknown =>
	stating(definitionCollated(column), "generated", { kind: "plain" })

/** The kinds of ALTER TABLE action that add a column (sql/ast.ts AlterTableAction), each holding it as `column`. */
const addsColumn: ReadonlySet<unknown> = new Set([
	"addColumn",
	"addColumnPlaceholder",
	"addColumnDefault",
	"addColumnUnchecked"
])

/**
 * Each column facet a recorded statement left unstated names its state (sql/ast.ts): a column's, a column definition's,
 * an ALTER COLUMN TYPE's, a domain's and an index key's collation `default`, its type's, an index key's operator class
 * `default`, a column's generation `plain`, and an ORDER BY key's zero sign `none`, a key by value: each what an absent
 * member stood for and printed as.
 */
const columnFacetsNamed = everyNode((node) => {
	switch (node["kind"]) {
		case "createTable":
			return isList(node["columns"])
				? { ...node, columns: node["columns"].map(columnStated) }
				: node
		case "alterColumnType":
		case "createDomain":
			return recordStating(node, "collation", "default")
		case "createIndex":
			return {
				...node,
				keys: eachStating(eachStating(node["keys"], "collation", "default"), "opclass", "default")
			}
		case "createRowType":
			return { ...node, attributes: eachStating(node["attributes"], "collation", "default") }
		case "alterRowType":
			return { ...node, add: definitionCollated(node["add"]) }
		case "defined":
			return { ...node, definitions: eachStating(node["definitions"], "collation", "default") }
		case "domain":
			return isPlainRecord(node["domain"]) && Object.hasOwn(node["domain"], "base")
				? { ...node, domain: definitionCollated(node["domain"]) }
				: node
	}
	if (addsColumn.has(node["kind"])) {
		return { ...node, column: columnStated(node["column"]) }
	}
	if (Object.hasOwn(node, "definition") && Object.hasOwn(node, "array")) {
		return { ...node, definition: definitionCollated(node["definition"]) }
	}
	if (Object.hasOwn(node, "field") && Object.hasOwn(node, "judged")) {
		return { ...node, column: definitionCollated(node["column"]) }
	}
	return !Object.hasOwn(node, "kind") &&
		Object.hasOwn(node, "expr") &&
		Object.hasOwn(node, "direction")
		? recordStating(node, "zeroSign", "none")
		: node
})

/** A recorded column as one that states its compression: default where it states none (compressionsStated). */
const compressionDefault = (column: unknown): unknown =>
	isPlainRecord(column) && !Object.hasOwn(column, "compression")
		? { ...column, compression: "default" }
		: column

/**
 * Each recorded column states its compression (sql/ast.ts ColumnCompression): default, attcompression '\0', which every
 * column of an installation drafted before grizzle stated compression holds, a CREATE TABLE's and an added one's, so
 * the migration generate drafts from the crossed record sets lz4 on each column of a type PostgreSQL may compress
 * (deploy/diff/diff.ts compressionStated), a catalog update that rewrites no row.
 */
const compressionsStated = everyNode((node) => {
	if (node["kind"] === "createTable") {
		return isList(node["columns"])
			? { ...node, columns: node["columns"].map(compressionDefault) }
			: node
	}
	return addsColumn.has(node["kind"])
		? { ...node, column: compressionDefault(node["column"]) }
		: node
})

/** A recorded alias, a string, as the variant `arm` names it (sql/ast.ts TargetName, CteAlias), `none` where absent. */
const aliasStated = (alias: unknown, none: string): unknown =>
	typeof alias === "string" ? { kind: "as", alias } : { kind: none }

/**
 * Each recorded name a statement may leave unstated names its state (sql/ast.ts): a target's, `as` its alias or
 * `derived`, the name PostgreSQL derives, where it stated no alias (TargetName), and a CTE read's, `as` its alias or
 * `own`, its CTE's own name, where it stated none (CteAlias): each what an absent alias stood for and printed as.
 */
const aliasesNamed = everyNode((node) => {
	if (node["kind"] === "cte" && Object.hasOwn(node, "rows") && !isPlainRecord(node["alias"])) {
		return { ...node, alias: aliasStated(node["alias"], "own") }
	}
	if (
		!Object.hasOwn(node, "kind") &&
		Object.hasOwn(node, "expr") &&
		Object.keys(node).every((k) => k === "expr" || k === "alias")
	) {
		const { alias, ...target } = node
		return { ...target, name: aliasStated(alias, "derived") }
	}
	return node
})

/**
 * Each recorded token context's source states where its fields are read (ir/desc.ts ClaimLocation): a source of the
 * format it leaves, a record of exactly its `kind`, `token`, and its claim object's name or none, reads that claim
 * object, or the payload's top level where it named none. A node of any other keys, a source of this format among
 * them, is kept as it stands; a recorded claim that is no text is refused, as no snapshot of that format records one.
 */
const tokenLocated = (record: CrossedRecord): Result.Result<CrossedRecord, CompileError> => {
	const refused: Array<unknown> = []
	const stepped = everyNode((node) => {
		if (
			node["kind"] !== "token" ||
			!Object.keys(node).every((key) => key === "kind" || key === "claim")
		) {
			return node
		}
		const claim = node["claim"]
		if (claim === undefined) {
			return { kind: "token", at: { kind: "topLevel" } }
		}
		if (typeof claim !== "string") {
			refused.push(claim)
			return node
		}
		return { kind: "token", at: { kind: "claimObject", claim } }
	})(record)
	return refused.length === 0
		? stepped
		: Result.err(
				malformedArtifact(
					"snapshot",
					["context", "source", "claim"],
					"a token context's claim object's name, a text, before its location"
				)
			)
}

/** An object identity of the kind heapFill, `heapFill:<schema>.<table>` (physical/obligations/graph.ts qualifiedIdent),
 * as the kind tableStorage names it; any other text as it stands. */
const storageIdent = (text: unknown): unknown =>
	typeof text === "string" && text.startsWith("heapFill:")
		? `tableStorage:${text.slice("heapFill:".length)}`
		: text

/**
 * Each recorded heap fill as the table's storage object (physical/ddl/fill.ts). A recorded object (snapshot/recorded.ts
 * RecordedObject) of the kind heapFill is one of the kind tableStorage, its identity renamed so, and every object's
 * `after` names it so; its one ALTER TABLE's action, SET (fillfactor = <n>) of the format it leaves, `{ kind: fillfactor,
 * fillfactor: { kind: set, percent: <n> } }`, is the storage action setting that one parameter. A record holds no other
 * form of that action, its object's statement being its one SET: any other is refused. A node of any other shape, this
 * format's among them, is kept as it stands.
 */
const fillAsStorage = (record: CrossedRecord): Result.Result<CrossedRecord, CompileError> => {
	const refused: Array<unknown> = []
	const stepped = everyNode((node) => {
		const fill = node["fillfactor"]
		if (node["kind"] === "fillfactor" && Object.hasOwn(node, "fillfactor")) {
			if (!isPlainRecord(fill) || fill["kind"] !== "set" || typeof fill["percent"] !== "number") {
				refused.push(fill)
				return node
			}
			return {
				kind: "storage",
				change: { kind: "set", parameters: [{ kind: "fillfactor", percent: fill["percent"] }] }
			}
		}
		const after = node["after"]
		const named = isList(after) ? { ...node, after: after.map(storageIdent) } : node
		return named["kind"] === "heapFill"
			? { ...named, kind: "tableStorage", ident: storageIdent(named["ident"]) }
			: named
	})(record)
	return refused.length === 0
		? stepped
		: Result.err(
				malformedArtifact(
					"manifest",
					["objects", "ddl", "actions", "fillfactor"],
					"a heap fill's one action, SET (fillfactor = <n>)"
				)
			)
}

/**
 * Each recorded context source reads its claims verified (sql/ast.ts ContextClaims): before it, a context source held
 * its claims reader beside its refusal, and every one a committed record holds is an installed object's, a view's or
 * a filter's, which reads the claims through that reader.
 */
const contextClaimsVerified = everyNode((node) => {
	if (node["kind"] !== "context" || !("reader" in node) || !("inner" in node)) {
		return node
	}
	const { reader, ...source } = node
	return { ...source, claims: { kind: "verified", reader } }
})

/** manifest.json without its workload access requests (`accessPaths`), which no reader read: each program's access is its
 * `workload`, and the indexes the requests made are its objects. */
const accessPathsDropped = (record: CrossedRecord): Result.Result<CrossedRecord, CompileError> => {
	const { accessPaths: _accessPaths, ...manifest } = record.manifest
	return Result.ok({ ...record, manifest })
}

/**
 * Each recorded object's dependencies as what the record states of them (deploy/snapshot/recorded.ts RecordedObject
 * `unnamed`), where it stated every one (`after`): the list kept whole, the edges its statements name among them, which
 * every reader reads as the union with those its statements name (createdAfter), so the crossed record reads every edge
 * it read. generate's next record states only those its statements do not name.
 */
/** Each recorded PL/pgSQL SET CONSTRAINTS ... DEFERRED (sql/ast.ts PlStatement `setConstraints`), the rule judge's
 * where it fires nested inside a capture, states its timing, where its kind named it; every other node as it stands. */
const constraintsTimed = everyNode((node) =>
	node["kind"] === "deferConstraints"
		? { ...node, kind: "setConstraints", timing: "deferred" }
		: node
)

const afterAsUnnamed = everyNode((node) => {
	if (
		!Object.hasOwn(node, "ident") ||
		!Object.hasOwn(node, "ddl") ||
		!Object.hasOwn(node, "after")
	) {
		return node
	}
	const { after, ...object } = node
	return { ...object, unnamed: after }
})
/** What a recorded COMMENT's target is named by, by its kind (physical/install/comments.ts targetName): the target's
 * own name, never its relation's, domain's or schema's. */
const commentNames: Readonly<Record<string, (on: Readonly<Record<string, unknown>>) => unknown>> = {
	COLUMN: (on) => on["column"],
	SCHEMA: (on) => on["name"],
	ROLE: (on) => on["name"],
	CONSTRAINT: (on) => on["name"],
	TRIGGER: (on) => on["name"],
	POLICY: (on) => on["name"],
	"DOMAIN CONSTRAINT": (on) => on["name"],
	TABLE: (on) => qualifiedName(on["name"]),
	VIEW: (on) => qualifiedName(on["name"]),
	DOMAIN: (on) => qualifiedName(on["name"]),
	TYPE: (on) => qualifiedName(on["name"]),
	INDEX: (on) => qualifiedName(on["name"]),
	FUNCTION: (on) => qualifiedName(on["name"])
}

/** An object name's own name, read off its record. */
const qualifiedName = (name: unknown): unknown => (isPlainRecord(name) ? name["name"] : null)

/** What a recorded COMMENT names its target by (commentNames), read off its record; a node no COMMENT target is,
 * `refused`. */
const commentIdentifier = (
	on: unknown,
	refused: CompileError
): Result.Result<string, CompileError> => {
	const kind = isPlainRecord(on) ? on["kind"] : null
	const own =
		isPlainRecord(on) && typeof kind === "string" && Object.hasOwn(commentNames, kind)
			? commentNames[kind]?.(on)
			: null
	return typeof own === "string" ? Result.ok(own) : Result.err(refused)
}

/**
 * manifest.json's COMMENTs as the displays the record keeps of them (deploy/snapshot/recorded.ts RecordedManifest
 * `displays`): each comment's target's identifier with its text, in code point order, where the record held every
 * COMMENT whole; its targets are what the record's statements create (recordedComments). A comment of no target this
 * grizzle names, or two texts of one identifier, which no compile recorded, is refused; a record of this format, which
 * holds no comments, is its own crossing.
 */
const commentsAsDisplays = (record: CrossedRecord): Result.Result<CrossedRecord, CompileError> => {
	const recorded = record.manifest["manifest"]
	if (!isPlainRecord(recorded) || !Object.hasOwn(recorded, "comments")) {
		return Result.ok(record)
	}
	const { comments, ...rest } = recorded
	const displays = new Map<string, string>()
	const refused = malformedArtifact(
		"manifest",
		["manifest", "comments"],
		"each COMMENT on a target grizzle names, one text per identifier"
	)
	if (!isList(comments)) {
		return Result.err(refused)
	}
	for (const c of comments) {
		const comment = isPlainRecord(c) && c["kind"] === "comment"
		const identifier = commentIdentifier(comment ? c["on"] : null, refused)
		const text = comment ? c["text"] : null
		if (!identifier.ok || typeof text !== "string") {
			return Result.err(refused)
		}
		const held = displays.get(identifier.value)
		if (held !== undefined && held !== text) {
			return Result.err(refused)
		}
		displays.set(identifier.value, text)
	}
	return Result.ok({
		...record,
		manifest: {
			...record.manifest,
			manifest: {
				...rest,
				displays: Object.fromEntries([...displays].toSorted(([a], [b]) => compareStrings(a, b)))
			}
		}
	})
}

/**
 * meta.json's format, fixed: the one every installation holding data was drafted at, and this grizzle's, which
 * crossing.test.ts holds core/format-version.ts formatOf `meta` to. An applied folder is held by the digest of its
 * meta.json's text, which the ledger records and `grizzle check` and migrate compare every folder's with, so no
 * crossing can write one again, and no command reads two formats: a migration's new facts are derived at migrate time
 * from the snapshot and the folder's own files, never added to meta.json.
 */
/**
 * The clock's reading, recorded as the PL/pgSQL definer it was (kind clockNow, `__now`), stated as the SQL invoker it
 * is (physical/ddl/clock.ts) whose body reads the transaction's instant alone, which no compile installs: the migration
 * generate drafts from the crossed record replaces `__now` in place with the compile's, the moved clock's function
 * created before it, which the record holds none of.
 */
const clockInlined = everyNode((node) => {
	const ddl = node["ddl"]
	if (node["kind"] !== "clockNow" || !isList(ddl)) {
		return node
	}
	const [recorded, ...rest] = ddl
	const header = isPlainRecord(recorded) ? recorded["header"] : undefined
	if (!isPlainRecord(header)) {
		return node
	}
	const bigint = { kind: "builtin", name: "bigint", array: false }
	return {
		...node,
		ddl: [
			{
				kind: "createFunction",
				language: "sql",
				name: header["name"],
				params: [],
				returns: "bigint",
				volatility: "VOLATILE",
				parallel: "UNSAFE",
				security: "INVOKER",
				body: {
					kind: "clock",
					of: { kind: "stamp" },
					instant: { kind: "transaction" },
					unit: "micros",
					type: bigint
				}
			},
			...rest
		]
	}
})

/**
 * Each recorded commit marker as the rule judge's marker again (sql/ast.ts CreateJudgeMarker): the object kind
 * commitMarker and its CREATE, CreateCommitMarker, become a judgeMarker whose CREATE names its table alone, its one
 * column fixed. The judge's marker keeps its name and its trigger, so the migration generate drafts from the crossed
 * record leaves it where it stands; every other one, a probes holder's park, is a marker no compile installs, which
 * that migration drops with its trigger, function and probes.
 */
const judgeMarkers = everyNode((node) => {
	const isObject = Object.hasOwn(node, "ident") && Object.hasOwn(node, "ddl")
	switch (node["kind"]) {
		case "createCommitMarker":
			return { kind: "createJudgeMarker", table: node["table"] }
		case "commitMarker":
			return isObject ? { ...node, kind: "judgeMarker" } : node
		default:
			return node
	}
})

/**
 * Each recorded constant of a format before constants' bodies were recorded, `{ header, reach }` with no source, is a
 * crossed constant (deploy/snapshot/recorded.ts CrossedConstant) of the same header and reach: all that record states
 * of it, its body being only in the committed migration file that created it. A constant recorded with its source's
 * digest, or whole, is this format's and stands.
 */
const constantsByBody = everyNode((node) =>
	node["kind"] !== "recordedConstant" || Object.hasOwn(node, "source")
		? node
		: { kind: "crossedConstant", header: node["header"], reach: node["reach"] }
)

/**
 * Each recorded CREATE POLICY, a writable entry's before a policy stated what it admits (sql/ast.ts PolicyAdmits), admits
 * writes under its filter: `{ kind: "writes", filter }` where it held `filter`, as the installation holds it; a whole
 * read's FOR SELECT policy (physical/ddl/roles.ts Reader) the migration generate drafts from the crossed record creates.
 */
const policyAdmits = everyNode((node) => {
	if (node["kind"] !== "createPolicy" || !Object.hasOwn(node, "filter")) {
		return node
	}
	const { filter, ...rest } = node
	return { ...rest, admits: { kind: "writes", filter } }
})

/**
 * Each recorded literal pack, its statement whole, the elements its literal spells among it, is a recorded pack
 * (deploy/snapshot/recorded.ts RecordedPack): the same statement but its elements, which no reader of a record reads and
 * the drift check reads back from its literal.
 */
const packsByLiteral = everyNode((node) => {
	if (node["kind"] !== "packConstant") {
		return node
	}
	const { kind: _kind, elements: _elements, ...pack } = node
	return { kind: "recordedPack", ...pack }
})

/**
 * Each recorded stored table of a format before stored columns were typed, its CREATE TABLE AS whole, its columns
 * named and its query beside them, is a crossed stored table (deploy/snapshot/recorded.ts CrossedStoredTable) of its
 * name and its query: all that record states of it, PostgreSQL having typed its columns from the query. The migration
 * generate drafts from the crossed record drops it and creates it again of its declared types, refilling it. A stored
 * table recorded as its typed columns (storedTableShape) is this format's and stands.
 */
const storedByColumns = everyNode((node) =>
	node["kind"] === "createStoredTable"
		? { kind: "crossedStoredTable", name: node["name"], query: node["query"] }
		: node
)

/**
 * The naming of the layout before SCHEMA-195 (every grizzle up to its crossing): the one reader of that layout's names,
 * which pairs each object a record of it holds with the identity this grizzle names it by (pairedByOldNames), so the
 * draft moves and renames it (deploy/diff/relocate.ts), never drops and makes it again. Each identity was named
 * readable, by a text its kind spelled from its parts (oldReadable), or hashed, `__<stem>_<digest>`, its digest the
 * first 50 bits of the SHA-256 of its canonical encoding in ten characters of lowercase base32 (oldDigest), which that
 * layout's census held distinct across an installation (DigestCollision). Since no canonical encoding moved, an object
 * of a hashed name is paired by its digest alone, its stem presentation only; the readable texts are frozen here as
 * that layout spelled them.
 */

/** A part of a canonical encoding read back (core/identity.ts encodePart): a text, a list, or a nested identity. */
type OldPart =
	| Readonly<{ kind: "text"; text: string }>
	| Readonly<{ kind: "list"; parts: ReadonlyArray<OldPart> }>
	| Readonly<{ kind: "identity"; identity: OldIdentity }>

/** An identity read back off its canonical encoding, `<kind>(<parts>)`: its kind and parts. */
interface OldIdentity {
	readonly kind: string
	readonly parts: ReadonlyArray<OldPart>
	readonly canonical: string
}

/** The identity whose canonical encoding `canonical` is, read from `at` to its closing parenthesis, and where it ends. */
const readIdentity = (canonical: string, at: number): readonly [OldIdentity, number] => {
	const open = canonical.indexOf("(", at)
	if (open <= at) {
		return defect(`a canonical encoding of a kind and its parts: ${canonical.slice(at)}`)
	}
	const [parts, close] = readParts(canonical, open + 1, ")")
	return [
		{ kind: canonical.slice(at, open), parts, canonical: canonical.slice(at, close + 1) },
		close + 1
	]
}

/** The parts encoded from `at` up to the character `end`, and where `end` stands. */
const readParts = (
	canonical: string,
	at: number,
	end: string
): readonly [ReadonlyArray<OldPart>, number] => {
	const parts: Array<OldPart> = []
	let i = at
	while (canonical[i] !== end) {
		const c = canonical[i]
		if (c === "[") {
			const [list, close] = readParts(canonical, i + 1, "]")
			parts.push({ kind: "list", parts: list })
			i = close + 1
		} else if (c === "{") {
			const [identity, after] = readIdentity(canonical, i + 1)
			if (canonical[after] !== "}") {
				return defect(`a nested identity closed by }: ${canonical}`)
			}
			parts.push({ kind: "identity", identity })
			i = after + 1
		} else {
			const colon = canonical.indexOf(":", i)
			const length = Number(canonical.slice(i, colon))
			if (colon <= i || !Number.isSafeInteger(length)) {
				return defect(`a text part, its length and itself: ${canonical.slice(i)}`)
			}
			parts.push({ kind: "text", text: canonical.slice(colon + 1, colon + 1 + length) })
			i = colon + 1 + length
		}
		if (i >= canonical.length) {
			return defect(`a canonical encoding closed by ${end}: ${canonical}`)
		}
	}
	return [parts, i]
}

/** The identity a canonical encoding encodes (core/identity.ts mint `canonical`). */
export const oldIdentity = (canonical: string): OldIdentity => {
	const [identity, end] = readIdentity(canonical, 0)
	return end === canonical.length ? identity : defect(`one identity encoded: ${canonical}`)
}

/** The text of an identity's part `i`. */
const textPart = (id: OldIdentity, i: number): string => {
	const part = id.parts[i]
	return part?.kind === "text" ? part.text : defect(`part ${i} of ${id.canonical}, a text`)
}

/** The identity of an identity's part `i`. */
const identityPart = (id: OldIdentity, i: number): OldIdentity => {
	const part = id.parts[i]
	return part?.kind === "identity"
		? part.identity
		: defect(`part ${i} of ${id.canonical}, an identity`)
}

/** The fixed name each kind of that layout spelled alike for every identity of it. */
const oldFixed: Readonly<Record<string, string>> = {
	digestDomain: "__sha256",
	headInstant: "__instant",
	headStamper: "__stamper",
	clockTrigger: "__clocked",
	clockMoveTrigger: "__clock_moved",
	domainCheck: "check",
	ledger: "__ledger",
	ledgerKey: "__ledger_pk",
	ledgerFiles: "__ledger_files",
	ledgerFilesKey: "__ledger_files_pk",
	ledgerFilesFolder: "__ledger_files_folder_fk",
	ledgerHead: "__ledger_head",
	ledgerHeadKey: "__ledger_head_pk",
	ledgerRun: "__ledger_run",
	ledgerRunTarget: "__target",
	ledgerRunKey: "__ledger_run_pk",
	sessions: "__sessions",
	sessionsKey: "__sessions_pk",
	ledgerHeadCheck: "__ledger_head_row_check",
	ledgerHeadFolder: "__ledger_head_folder_fk",
	ledgerFileName: "__ledger_file_name",
	proofs: "__drift_proofs",
	proofsKey: "__drift_proofs_pk",
	immutableTrigger: "__immutable",
	truncateGuard: "__truncate_guard",
	truncateTrigger: "__truncate",
	sealTrigger: "__sealed",
	founder: "__founder",
	foundingJudged: "__judged",
	liveSecret: "__live_secret",
	refusal: "__refuse",
	borrow: "__borrow",
	borrowEscalating: "__borrow_escalating",
	borrowCounts: "__borrow_counts",
	clockNow: "__now",
	clockMoved: "__now_moved",
	snapshotGuard: "__snapshot_guard",
	sessionSeal: "__seal_session",
	claimsEntry: "__enter_claims",
	claimsReader: "__claims",
	rowProbeTrigger: "__row_probe",
	ruleJudge: "__judge",
	dataStepRecheck: "__recheck",
	judgeMarker: "__judge_marker",
	judgeSecret: "__judge_secret"
}

/** The readable name each kind of that layout spelled from its parts. */
const oldSpelled: Readonly<Record<string, (id: OldIdentity) => string>> = {
	schema: (id) => conversionOf(textPart(id, 0)),
	table: (id) => conversionOf(textPart(id, 0)),
	rosterDomain: (id) => conversionOf(textPart(id, 0)),
	variantDomain: (id) => conversionOf(textPart(id, 0)),
	column: (id) => conversionOf(textPart(id, 0)),
	wholeView: (id) => conversionOf(textPart(id, 0)),
	declaredFunction: (id) => conversionOf(textPart(id, 0)),
	decodedColumn: (id) => `${conversionOf(textPart(id, 0))}_name`,
	check: (id) => conversionOf(textPart(id, 1)),
	roleView: (id) => conversionOf(textPart(id, 1)),
	roleSchema: (id) => oldReadableOf(identityPart(id, 0)),
	policy: (id) => oldReadableOf(identityPart(id, 0)),
	login: (id) => `${oldReadableOf(identityPart(id, 0))}__${conversionOf(textPart(id, 1))}`,
	role: (id) => `${oldReadableOf(identityPart(id, 0))}__${conversionOf(textPart(id, 1))}`,
	ledgerCheck: (id) => `__ledger_${conversionOf(textPart(id, 0))}_check`,
	ledgerFilesCheck: (id) => `__ledger_files_${conversionOf(textPart(id, 0))}_check`,
	sessionsColumn: (id) => `__${textPart(id, 0)}`,
	captureTrigger: (id) => `__capture_${textPart(id, 0)}`
}

/**
 * How that layout named an identity: readable as a text, or hashed under its digest; none for an identity of a kind
 * it never minted (the internals schema, a schema of an identity; the lock protocol).
 */
export type OldName =
	| Readonly<{ kind: "readable"; name: string }>
	| Readonly<{ kind: "hashed"; digest: string }>
	| Readonly<{ kind: "unminted" }>

/** The kinds this grizzle mints that layout never did: no record of it holds one. */
const oldUnminted: ReadonlySet<string> = new Set(["lockProtocol"])

/** The readable name of an identity that layout spelled readable: a defect for one it hashed. */
const oldReadableOf = (id: OldIdentity): string => {
	const named = oldNameOf(id)
	return named.kind === "readable"
		? named.name
		: defect(`${id.canonical}, named readable before SCHEMA-195`)
}

/** The first 50 bits of the SHA-256 of a canonical encoding in ten characters of lowercase base32, the digest that
 * layout's hashed names ended in. */
export const oldDigest = (canonical: string): string =>
	sha256Base32(wellFormed(canonical)).slice(0, 10)

/** How that layout named the identity `id` (OldName). */
export const oldNameOf = (id: OldIdentity): OldName => {
	if (oldUnminted.has(id.kind) || (id.kind === "schema" && id.parts[0]?.kind === "identity")) {
		return { kind: "unminted" }
	}
	const fixed = oldFixed[id.kind]
	if (fixed !== undefined) {
		return { kind: "readable", name: fixed }
	}
	const spelled = oldSpelled[id.kind]
	return spelled === undefined
		? { kind: "hashed", digest: oldDigest(id.canonical) }
		: { kind: "readable", name: spelled(id) }
}

/** Whether `name` is a hashed name of that layout under `digest`: `__`, a stem, `_` and the digest, a role's under any
 * prefix of its role space. */
export const holdsOldDigest = (name: string, digest: string): boolean =>
	name.endsWith(`_${digest}`) && name.includes("__")

export const metaFormat = "14:63b5fde77202bd8e906d31f65a3b9b12ad4a1e58626a989a6eb3b45091cf6cd5"

export const crossings: NonEmptyReadonlyArray<Crossing> = [
	{
		pin: "95f9bdfba08bf98724f6552aa61c47d051d5f42b",
		from: "14:f9e6ff982a0004715a7f40454ea8fa25f1db8d5f29a57c43d4aaa66f93245ffa",
		to: "14:158171267cd060d3f1ec87fa5cf4dd0f3277d18f190cf0d8d4192f7ddba9e7e2",
		change:
			"bd513f8b deleted the compute function rem, which moved the record's type and no record: no committed record holds a compute node, since every position the host evaluates (a generated field, a domain predicate, a row check, a law's selection) refuses rem, and every position read in SQL records the SQL it prints (a call of a builtin) or a digest (a derived relation's meaning, a check's trigger)",
		step: unchanged
	},
	{
		pin: "bd513f8b9da77e1e109fdde3cbe202e5ccebb99a",
		from: "14:158171267cd060d3f1ec87fa5cf4dd0f3277d18f190cf0d8d4192f7ddba9e7e2",
		to: "14:70ae2ca2f836fc5128dce7b4cb9a403eb55c7d35b28a1c4b9ea2c3c92479cc2e",
		change:
			"0e8d61fd added the installation's borrow facts to derived.borrows, which generate derives again from its compile: the record is unchanged",
		step: unchanged
	},
	{
		pin: "e57dd178f6972685f6b0e0649ec45f21f4809102",
		from: "14:70ae2ca2f836fc5128dce7b4cb9a403eb55c7d35b28a1c4b9ea2c3c92479cc2e",
		to: "14:0c78185b24b3d631c5851a41ddf7be2d8ae33e8d7c0e9a77ec43f919f9412e88",
		change:
			"c7d50788 made a compute's scale required of round and trunc, which moved the record's type and no record: no committed record holds a compute node, since every position the host evaluates (a generated field, a domain predicate, a row check, a law's selection) refuses round and trunc, and every position read in SQL records the SQL it prints (a call of the builtin round or trunc) or a digest (a derived relation's meaning, a check's trigger)",
		step: unchanged
	},
	{
		pin: "c7d50788add0740a31b3b72790764d24161582c1",
		from: "14:0c78185b24b3d631c5851a41ddf7be2d8ae33e8d7c0e9a77ec43f919f9412e88",
		to: "14:73e5ba47a268fea8bf88e6d4e8b676c039e4b0df35151a1697f9b38a9e5de43e",
		change:
			"c44d13dc made a query's fence a type of its own (sql/ast.ts Fence): a query whose OFFSET is the literal 0 is fenced by a barrier and states no OFFSET",
		step: offsetZeroIsBarrier
	},
	{
		pin: "c44d13dc126220f5e0b39b112d11188303a2aafb",
		from: "14:73e5ba47a268fea8bf88e6d4e8b676c039e4b0df35151a1697f9b38a9e5de43e",
		to: "14:8363cd0dd605be27d76f9d40bf7c2d1dac5f5ae5f48ea96b7a49f63d50bfb89b",
		change:
			"lane M-APPLY (iso-borrows#1) gave every rule capture's trigger a twin, the capture of a holder of a stored relation's unit that logs no lock id, which a data step's capture swap runs: a recorded trigger names none, its own function alone",
		step: capturesAlone
	},
	{
		pin: "d5698adbafe4438a4d015b9c7747458e9c48bc65",
		from: "14:8363cd0dd605be27d76f9d40bf7c2d1dac5f5ae5f48ea96b7a49f63d50bfb89b",
		to: "14:0e068ab731aff1fdb924374c6a61406a7aa58ee94c6a9e8eb0a7cc73ea98012d",
		change:
			"lane R3-COMPUTE (pub-compute#7) added the compute functions netContains and netStrictlyContains, network >>= and >>: the record is unchanged",
		step: unchanged
	},
	{
		pin: "2de03caba9a43198b3bcb7bfdc730257a492b19f",
		from: "14:0e068ab731aff1fdb924374c6a61406a7aa58ee94c6a9e8eb0a7cc73ea98012d",
		to: "14:fdf30b0ee87f65eeff7355dff04efc8f89d35af27e07bb9ad3423fb283497c56",
		change:
			"95ce51b1 split the rule judge's log: the log holds the chain alone, each judged table's sides stand in its rows (CreateJudgeRows, object kind ruleRows), and CreateJudgeLog states no sides; a recorded log's CREATE drops its sides, and the log, named now by its own columns too, is dropped and created anew by the migration",
		step: logWithoutSides
	},
	{
		pin: "95ce51b17b0c2bd16ef26432b8b66de515d176a2",
		from: "14:fdf30b0ee87f65eeff7355dff04efc8f89d35af27e07bb9ad3423fb283497c56",
		to: "14:f61e9ce72c5cde9fafcaaef0e9a800c767325f31650a452ccfb33f448e8d1863",
		change:
			"lane B-LOCKID made a lock kind's class its identity, append-only and recorded in the theory (theory.locks, core/certificate.ts LockClasses), apart from its rank (derived.borrows.order.ranked): each kind's class is its rank in the order the old compile recorded, the number its ids held",
		step: classesFromRanks
	},
	{
		pin: "f180b7432a540b9189df23bee8bcd3f0130a7b3b",
		from: "14:f61e9ce72c5cde9fafcaaef0e9a800c767325f31650a452ccfb33f448e8d1863",
		to: "14:68edfe5a2f983aa76b25d823812e05aaee92831de60fbd10891cb20d298344c3",
		change:
			"lane G-WRITE-COLD9 added the builtin json_build_array (sql/ast.ts builtinFunctions), which a refusal's DETAIL calls, which moved the record's type and no record: a committed record names only builtins its grizzle had, and none had json_build_array",
		step: unchanged
	},
	{
		pin: "83836959d23535a0e4a9340cea46a6001ba02808",
		from: "14:68edfe5a2f983aa76b25d823812e05aaee92831de60fbd10891cb20d298344c3",
		to: "14:f7e1676cca5e70442c747445c25ba5870f4aab4c528aba63ffd1e1a056fbc5aa",
		change:
			"lane R3-COMPUTE (pub-compute#6) deleted the compute function numeric, Num.numeric, for Type.cast(x, numeric): no committed record holds a compute of fn numeric, since every position the host evaluates, whose Description a record holds, refuses it (computeSpecs check false) and a position read in SQL records its SQL, so the record is unchanged",
		step: unchanged
	},
	{
		pin: "715632a7fb8b8bb257f565cbac4af70a465a5a76",
		from: "14:f7e1676cca5e70442c747445c25ba5870f4aab4c528aba63ffd1e1a056fbc5aa",
		to: "14:54fb12fbd8ef2e730e7a2c66dafee241ed6f680651f7e0507c6b42af9d457e62",
		change:
			"lane R3-RANGES-SEARCH (pub-search#5) made an approximate search's take a take's bound, a literal or a parameter (ir/desc.ts approx stage TakeDesc), a stage's positive integer take now its literal bound",
		step: approxTakeIsBound
	},
	{
		pin: "3d669d8a66f494f323ed21b3aa981d09202cf552",
		from: "14:54fb12fbd8ef2e730e7a2c66dafee241ed6f680651f7e0507c6b42af9d457e62",
		to: "14:b6ac3ec17db58610cbd009c865267b3193798e4d2aa84ef6bd2cdb6b486c9f6a",
		change:
			"lane S-CASES added the expression kind cases (ir/desc.ts ExprDesc cases), a case analysis of a closed id held in its roster's order, which Variant.cases builds where it folded a conditional of the tag's equalities, which moved the record's type and no record: a recorded conditional fold is a conditional this grizzle reads as it stands, and the next generate compiles each cases anew from the schema, so a CHECK, a generated column or a law that holds one moves once, as any changed term does",
		step: unchanged
	},
	{
		pin: "ab5b0f9e3ede915fbff4af53b732f50a249ea6c1",
		from: "14:b6ac3ec17db58610cbd009c865267b3193798e4d2aa84ef6bd2cdb6b486c9f6a",
		to: "14:860c55cb06b60ba1477b6f6d0ffb807b22755797dbe4d54db198d8d849ee4a74",
		change:
			"lane L-LIFECYCLE3 added the statement kind revokeConnect (sql/ast.ts RevokeConnect), the login's CONNECT revoked right before its drafted DROP ROLE, which moved the record's type and no record: a committed snapshot holds a login's CREATE ROLE, never its drop, so no recorded statement is one",
		step: unchanged
	},
	{
		pin: "1d51c08b24d452f87007e6a0d5c2d034a2d72298",
		from: "14:860c55cb06b60ba1477b6f6d0ffb807b22755797dbe4d54db198d8d849ee4a74",
		to: "14:aa87edaf35c5abd3ab87419b492d31bd74946009a43372e5c98aed99124302a1",
		change:
			"lane R2-SQL-BIND (neon-r2 sql-bind#5) made a PERFORM hold its one core, its ORDER BY, LIMIT and OFFSET, which every recorded PERFORM held empty, gone",
		step: performHoldsItsCore
	},
	{
		pin: "630b67e85727a0141992d83b830b2d44d4514a7c",
		from: "14:aa87edaf35c5abd3ab87419b492d31bd74946009a43372e5c98aed99124302a1",
		to: "14:57dac79fed8cbcbbdc8e2bca1aae4dfef743b6911d77c960b57c479435938b3f",
		change:
			"lane OPT-SQL named each state of three clauses a statement may leave unspelled (sql/ast.ts): a CTE's materialization MATERIALIZED, NOT MATERIALIZED or its planner's, a foreign key's deferral NOT DEFERRABLE or deferrable initially either, and a declared function's null input STRICT or CALLED ON NULL INPUT, where an absent member stood for the second state: each such recorded clause states it",
		step: unspelledClausesNamed
	},
	{
		pin: "7a01151b36e539f5222c506aa23777e2c97bc0f5",
		from: "14:57dac79fed8cbcbbdc8e2bca1aae4dfef743b6911d77c960b57c479435938b3f",
		to: "14:37baea35a8cf35b9d71fa6d7bdcbb0ef8ef315afe2d946012233b1ad2a1ef6ac",
		change:
			"lane L-LEVELS2 let a level stand over several bases (schema.extend([a, b, ...])): each recorded level names its bases (SnapshotLevel bases), a recorded chain's each its predecessor",
		step: levelsOverChain
	},
	{
		pin: "9a268650eed85b060582b9909a4852b14ef87b1d",
		from: "14:37baea35a8cf35b9d71fa6d7bdcbb0ef8ef315afe2d946012233b1ad2a1ef6ac",
		to: "14:b15725d6fdc25f9823f497ba8a1138e68906664e4eab4fd910a4ff8cf52f42c2",
		change:
			"lane R3-INSTALL branded a login's and a role's names (core/ids.ts LoginName, RoleName), which the snapshot's roles of logins (RoleOfLogin) hold, moving the record's type and no record: a brand has no runtime form, so every recorded login and role name is the same text it was",
		step: unchanged
	},
	{
		pin: "1be090199249fc93c77a06924b394b296a381f6d",
		from: "14:b15725d6fdc25f9823f497ba8a1138e68906664e4eab4fd910a4ff8cf52f42c2",
		to: "14:5fbc6c1dfbb31a754123b89f6cd5991bb85b950686a5e85472f89beaff58a598",
		change:
			"lane O-PURGE3-CASE split the SQL expression CASE (sql/ast.ts Expr `case`, its operand and its ELSE each undefined where absent) into its three states, a searched CASE with its ELSE (`case`), a simple CASE with its ELSE (`simpleCase`) and an exhaustive simple CASE with none (`exhaustiveCase`), each recorded CASE over an operand now the kind its ELSE states",
		step: casesByKind
	},
	{
		pin: "cbbd5dac5d40f1af71a09174b49847c6a233a997",
		from: "14:5fbc6c1dfbb31a754123b89f6cd5991bb85b950686a5e85472f89beaff58a598",
		to: "14:ea3a9d9c4c1a54313b5b39bab871e95ee594581f7705ddb3a08ffeab35243f1e",
		change:
			"lane O-NULL made C.at total, compiling only at a key its closed relation is proved to hold, so a generated field's term has a value at every row, and deleted the generated field's law (the law kind generated, its identity and its refusal), which moved the record's type and no record: a committed record's laws are its theory's, and no theory law was ever a generated field's, which lawsOf and a served file's key laws alone listed",
		step: unchanged
	},
	{
		pin: "211ecc7e099a6ef6630616763a75b84f488231a6",
		from: "14:ea3a9d9c4c1a54313b5b39bab871e95ee594581f7705ddb3a08ffeab35243f1e",
		to: "14:ff5965100a4fbfc552baa358d6c07ce87634492bf24ffbf9f8d306716a786069",
		change:
			"lane R2-SQL-BIND (neon-r2 sql-bind#9) made a FOUND probe name the alias its query is read under, where the printer spelled it found: each recorded probe names found",
		step: probeNamesFound
	},
	{
		pin: "b9b6ce2586e432c4f766283c5086bbd14871ee05",
		from: "14:ff5965100a4fbfc552baa358d6c07ce87634492bf24ffbf9f8d306716a786069",
		to: "14:210ffeb09c48de9ac42227cb678916982c175288a394ad81e3616d7f1e804921",
		change:
			"lane OPT-SQL-CLAUSES named each state of the clauses a statement may leave out (sql/ast.ts): a WITH none or its CTEs, a LIMIT all or its count, an OFFSET none or its count, a fence none or its own, an INSERT's alias its table's name or its AS, and its ON CONFLICT none or its arbiter, where an absent member stood for the first: each recorded statement states them",
		step: clausesNamed
	},
	{
		pin: "657a86191f79647a2cdad026c9c7fe438a127009",
		from: "14:210ffeb09c48de9ac42227cb678916982c175288a394ad81e3616d7f1e804921",
		to: "14:cb0f5c6744b3868d062e64dad95f9ae3bc688f184300ade98e7523cde5145c6b",
		change:
			"lane OPT-SQL-WHERE made each filter of a statement the list of its conjuncts (sql/ast.ts CoreFrame `where`), a core's WHERE and HAVING, a catalog read's, a membership's WHERE, an ON CONFLICT action's, an UPDATE's and a DELETE's WHERE, a MERGE WHEN's condition, an index's WHERE and a constraint trigger's WHEN, where an absent member stood for none: each recorded filter is its AND's arguments, its one condition alone, or the empty list",
		step: filtersAsConjuncts
	},
	{
		pin: "4da7ee9a04d64914090a12bcb0c02d38fc1435d4",
		from: "14:cb0f5c6744b3868d062e64dad95f9ae3bc688f184300ade98e7523cde5145c6b",
		to: "14:a08587bc440b98668f2f4fa8b111078e5074de92b9b0038a89900207010c2093",
		change:
			"lane R3-SCALAR-VALUES (dup-literals#9) gave a literal pack the elements it encodes beside its text (sql/ast.ts PackConstant), which moved the record's type and no record: a committed snapshot records a pack by its header alone (deploy/snapshot/recorded.ts RecordedConstant), never its text or elements",
		step: unchanged
	},
	{
		pin: "029e644ecac3383b8c3ff8248db922b951901466",
		from: "14:a08587bc440b98668f2f4fa8b111078e5074de92b9b0038a89900207010c2093",
		to: "14:31835331dc286a4d37b6368ffe5709b91f5226608ff911af9f1e02594cc84b80",
		change:
			"lane R3-SCALAR-VALUES (dup-literals#8) deleted the NULL literal: a variant's composite holds an attribute outside its tagged arm as an absent attribute (sql/ast.ts AbsentAttribute), so each recorded NULL literal becomes one, printed as it printed",
		step: nullLiteralsAbsent
	},
	{
		pin: "dbdd22d9148984467a46a4c960ec683f29cb7791",
		from: "14:31835331dc286a4d37b6368ffe5709b91f5226608ff911af9f1e02594cc84b80",
		to: "14:1826cca042c32bcf1cbb070f0fe3973d73224efa3d67c633ffe9cb9c0d534d73",
		change:
			"lane R3-SCALAR-VALUES (dup-literals#11) gave a type reference's arms their own fields alone (core/literal.ts TypeRef): a builtin of no typmod holds no precision or scale, bit(n) its length alone and numeric(p, s) a scale always, which moved the record's type and no record: a recorded type reference never held a member the JSON form writes as undefined, and every numeric typmod grizzle recorded holds its scale",
		step: unchanged
	},
	{
		pin: "1056694a592491435ec4f0f71cba77f8d61c2eba",
		from: "14:1826cca042c32bcf1cbb070f0fe3973d73224efa3d67c633ffe9cb9c0d534d73",
		to: "14:f2edf1aca64e31ed93569206500ef6352d7a428f7814f8b8ff731bb6413ef490",
		change:
			"lane OPT-SQL2 named every object grizzle names by its definition, a library function, a row function, a domain and a row type, by the digest of its printed definition (sql/definition.ts DefinitionDigest), where a domain's was the digest of its AST (DomainDigest), which moved the record's type and no record: a recorded parameter domain's digest is the text it was, the name of the domain the installation holds, and the next generate names each such object by its printed definition, renaming it once",
		step: unchanged
	},
	{
		pin: "805f774c57aa1bf6c424383bd0d60a3bc08624bb",
		from: "14:f2edf1aca64e31ed93569206500ef6352d7a428f7814f8b8ff731bb6413ef490",
		to: "14:02941baefca36e13d90391c856ee433acbf6c0e639104e5bd616a61d9c6052cc",
		change:
			"lane R2-SQL-BIND-2 (neon-r2 sql-bind#19) made a membership of one column a condition of its own (sql/ast.ts Expr `among`), which moved the record's type and no record: the binding lowers each to the `= ANY` of its rows' array it prints as, so a recorded statement holds none and each recorded `= ANY` is the one it was",
		step: unchanged
	},
	{
		pin: "a4b3bb1bc86cca18bc7a6cd100a05c1b21acbbf2",
		from: "14:02941baefca36e13d90391c856ee433acbf6c0e639104e5bd616a61d9c6052cc",
		to: "14:35a3346c4e33ea0467f42b2967f26f75ef378a533e9384a04f739d6e0247f0d1",
		change:
			"lane R3-WITNESS-2 (neon-r3 dup-witness#1, #3, #8) recorded each table constraint's kind in the constraint map (ir/products.ts ConstraintEntry), a CHECK, a key's object, a foreign key, a seal or a rule's trigger, read from the manifest's object of its name",
		step: tableConstraintKinds
	},
	{
		pin: "41a7cd1c16b1076304fcadc76ef39dc965f53cba",
		from: "14:35a3346c4e33ea0467f42b2967f26f75ef378a533e9384a04f739d6e0247f0d1",
		to: "14:048527329b89451be6c8a9f0a342bfd21a4171d720822654bfe16e0b93b828f0",
		change:
			"lane OPT-E2-DEPLOY named an index's rows (physical/indexes/coverage.ts KeyedIndex `rows`, sql/requests.ts IndexRows), every row or a partial index's by its predicate's text, where an absent predicate stood for every row, which moved the record's type and no record: the index set is the snapshot's derived facts (SnapshotDerived `indexSet`), which generate writes again from its compile and no crossing restates",
		step: unchanged
	},
	{
		pin: "f15c3e4fb296e9157de0f85a990ce6e4c5c116b8",
		from: "14:048527329b89451be6c8a9f0a342bfd21a4171d720822654bfe16e0b93b828f0",
		to: "14:10a04e65f3bdb1aeea3a8ce3e1cd02313e69a39dba3b8fcccf566034e968920e",
		change:
			"lane R3-TEXT gave a Text.matches guard its pattern's byte bound (ir/desc.ts GuardDesc matches bytes, neon-r3 pub-text-fields#4) and typed a pattern's spelling and an installation's spellings as admitted (ir/pattern.ts AdmittedSpelling, dup-regex-languages#3), which moved the record's type and no record: no committed record holds a guard, since every position the host evaluates records none and every position read in SQL records the SQL it prints or a digest, and a recorded spelling is the text it was",
		step: unchanged
	},
	{
		pin: "b260f280d8fc621fd62ad5fc92655b989bf3423c",
		from: "14:10a04e65f3bdb1aeea3a8ce3e1cd02313e69a39dba3b8fcccf566034e968920e",
		to: "14:147f0b30def718cb1f7dca149151c92a1a706fe6881d580dea685e89c4661af8",
		change:
			"lane R2-SQL-BIND-3 (neon-r2 sql-bind#4) bound a world view's and an apart view's read as a view of its own (sql/ast.ts FromSource `view`), where the bound statement held it as the logical table it was, which moved the record's type and no record: a view's read prints as the table's did, and no recorded statement holds a world or an apart view's read",
		step: unchanged
	},
	{
		pin: "192bb5f4708206384f2f024e4989ea776390b368",
		from: "14:147f0b30def718cb1f7dca149151c92a1a706fe6881d580dea685e89c4661af8",
		to: "14:03972a5c0098c5cddcfbd35dc2be224fb90f694e30d5f486c7ca7fa758bc1bfe",
		change:
			"lane OPT-E2-CORE split a source location by presence (core/loc.ts SourceLoc), a location the compiler names holding no call site where its site member held undefined, which moved the record's type and no record: JSON holds no undefined member, so every recorded location reads as it stands",
		step: unchanged
	},
	{
		pin: "42a57d77fcc38f8a94bb250251b6d115d7745834",
		from: "14:03972a5c0098c5cddcfbd35dc2be224fb90f694e30d5f486c7ca7fa758bc1bfe",
		to: "14:06285ee56272112fa223c5b1f66c6a22b41a244181b3c88d3709af0766cd6e39",
		change:
			"lane CONN-LIMIT gave every login a declared connection limit (sql/ast.ts CreateRole `attributes`, RoleAttributes and ConnectionLimit), where a CREATE ROLE held whether it made a login: each recorded login is one of unbounded limit, as PostgreSQL made it, each theory role NOLOGIN",
		step: rolesAttributed
	},
	{
		pin: "06bc763ca57161b27e65db4295a9277bb7a322a1",
		from: "14:06285ee56272112fa223c5b1f66c6a22b41a244181b3c88d3709af0766cd6e39",
		to: "14:9fd2ec49ae3f010d9aaac0304ef8bc3cc19a68afd78f8afac92b7acf6d56a43c",
		change:
			"lane OPT-SQL-NAMES named each state of a column facet a statement may leave unstated (sql/ast.ts): a collation `default`, its type's, an index key's operator class `default`, a column's generation `plain` (ColumnGeneration) and an ORDER BY key's zero sign `none`, where an absent member stood for that state: each such recorded facet states it",
		step: columnFacetsNamed
	},
	{
		pin: "132770c07c3297fc809b7f0234a01fec6a7aa3b1",
		from: "14:9fd2ec49ae3f010d9aaac0304ef8bc3cc19a68afd78f8afac92b7acf6d56a43c",
		to: "14:c3b4c98c2ade5f80a9cfcad21a5368dfdfef07f1fd1678c951855ab2781ac05d",
		change:
			"lane OPT-SQL-NAMES named each state of a name a statement may leave unstated (sql/ast.ts): a target's, its alias or derived (TargetName), and a CTE read's, its alias or its CTE's own name (CteAlias), where an absent alias stood for the second: each recorded target and CTE read states it",
		step: aliasesNamed
	},
	{
		pin: "389691ae94e4ce9b8061b40bbb6fe3d5731cab69",
		from: "14:c3b4c98c2ade5f80a9cfcad21a5368dfdfef07f1fd1678c951855ab2781ac05d",
		to: "14:d5681b8716915f480ea6257d3711756ba56b03913de0756891bb281a473a52f7",
		change:
			"lane R3-UTF8-3 (neon-r3 pub-text-fields#10, the database half) stated on each refined language whether the text analysis proves every member in NFC (core/text.ts NfcProof), which a stored column of a language proved in none is checked for (physical/text/storage.ts nfcText): each recorded refined language states it, from its patterns and its check as the analysis proves it",
		step: languagesNfc
	},
	{
		pin: "89e9daef6124a55dddd354c15c651e642a8d4237",
		from: "14:d5681b8716915f480ea6257d3711756ba56b03913de0756891bb281a473a52f7",
		to: "14:98056cdb6e21b36a7d1562967d24d27d05d4e48289081a38775f415636d411d4",
		change:
			"lane F-UPKEEP held a derived relation its schema's laws alone read live (analysis/derived/storage.ts DerivedReaders), recorded among manifest.json's live derived relations as `lawsAlone` (deploy/snapshot/types.ts LiveDerived), which moved the record's type and no record: the report is the compile's, which generate writes again and no crossing restates",
		step: unchanged
	},
	{
		pin: "f5e7120d50c53d8238613c4a745f9faaf33763ec",
		from: "14:98056cdb6e21b36a7d1562967d24d27d05d4e48289081a38775f415636d411d4",
		to: "14:4b8fa90c846db227ae01e41261ac6e5152633639c4f01b2fc46f869ea2038c42",
		change:
			"lane R3-RULES (neon-r3 pub-laws#9) deleted a relation parameter typed by an ordinary relation, the SourceDesc arm paramOf, so a relation parameter is a heading alone, which moved the record's type and no record: no committed record holds a paramOf source, since no consumer's schema writes r.relation over a relation",
		step: unchanged
	},
	{
		pin: "3605fd8d938a332f2ac25cc89c277eaa47b3e37e",
		from: "14:4b8fa90c846db227ae01e41261ac6e5152633639c4f01b2fc46f869ea2038c42",
		to: "14:667779580b15721aee0f95c87c30f54f9616da7eb3baa5ed23fbbd4e0f10561b",
		change:
			"lane ADVICE-OFF recorded whether the database has pg_plan_advice (SnapshotMembers `planAdvice`), made a routine's plan advice its Advice or none (core/advice.ts RoutineAdvice) and gave a declared function's header its advice (sql/ast.ts CreateDeclaredFunction `advice`): each record states `pinned`, as every installation drafted before it was, each recorded declared function's header the empty advice it was created under, and every other recorded routine's advice is the text it was",
		step: advicePinned
	},
	{
		pin: "5b036a3f13004f6c92085a526564fd2223316c76",
		from: "14:667779580b15721aee0f95c87c30f54f9616da7eb3baa5ed23fbbd4e0f10561b",
		to: "14:38d5d839787d4fbbf1cb714c9f8f5ca3091e36d0e7275798a500c2636c85f1c0",
		change:
			"lane NC-HEAD-GRANT (neon-cutover mig-roles-ddl#own-2) added the installation's clock, an object of kind clockNow (physical/ddl/clock.ts), which moved the record's type and no record: a record of the format before holds no clock, and its clocks' stamp functions and guards, whose statements changed, are drafted again by the migration that reaches it (deploy/diff/diff.ts headStamp, the stamp dropped by its recorded signature, which held the clock argument the new one does not), the clock created before them",
		step: unchanged
	},
	{
		pin: "be82bc0890a16557e01bf76106d6c25f3bba9e5f",
		from: "14:38d5d839787d4fbbf1cb714c9f8f5ca3091e36d0e7275798a500c2636c85f1c0",
		to: "14:3b194f3670398b4c0e472b131ce51c9d9fc72b7cda7cebfc7cbc283def39af33",
		change:
			"lane F-LOCKS recorded how many indexes each relation of the planned queries stands with (physical/planned/graph.ts PlannedRelation `indexes`), which a call's count of the relations it locks reads (program/planned.ts lockedRelations), which moved the record's type and no record: the planned queries are the snapshot's derived facts (SnapshotDerived `planned`), which generate writes again from its compile and no crossing restates",
		step: unchanged
	},
	{
		pin: "bf35958b1c0cb0055621b472a3df96ba03420a90",
		from: "14:3b194f3670398b4c0e472b131ce51c9d9fc72b7cda7cebfc7cbc283def39af33",
		to: "14:f4b36ffc0b65ceda9bdd9879b7a8e1b80b065cb269aa7c342d534be9dfb6d22d",
		change:
			"lane F-PUT-2 derived each mutable relation's heap fill (physical/ddl/fill.ts): a table some served write updates in place, where an update may change no column an index reads, holds an object of a new kind, heapFill, ALTER TABLE ... SET (fillfactor = <n>), which moved the record's type and no record: no record of an earlier format holds one, and generate derives them again",
		step: unchanged
	},
	{
		pin: "a6bd7d3544fb8bc49b0b6e7c43c5ccfdc281b310",
		from: "14:f4b36ffc0b65ceda9bdd9879b7a8e1b80b065cb269aa7c342d534be9dfb6d22d",
		to: "14:43d966be8b999889c7d7035eea04086ce19847374da7e5db30ca4ef9545428b3",
		change:
			"lane R2-SHELL-WIRE (neon-r3 docs-access#7) made a token context's location a variant (ir/desc.ts ClaimLocation): its source holds `at`, { kind: topLevel } or { kind: claimObject, claim }, where it held `claim` or none",
		step: tokenLocated
	},
	{
		pin: "415370075ea72d222f4652a1bf3fc19c98d9f46b",
		from: "14:43d966be8b999889c7d7035eea04086ce19847374da7e5db30ca4ef9545428b3",
		to: "14:bbe0a324e2bad889760c1040b98613b0975b097eb876f5e5837b6131f23b9084",
		change:
			"lane NC-HEAD-GRANT (__now perf) made the clock's reading an SQL invoker PostgreSQL inlines (sql/ast.ts InlinedFunction) and added the moved clock's function, an object of kind clockMoved (physical/ddl/clock.ts): each recorded clockNow, a PL/pgSQL header, is stated as an invoker reading the transaction's instant alone, which no compile installs, so the migration that reaches the format replaces `__now` in place, the moved clock's function created before it",
		step: clockInlined
	},
	{
		pin: "297761422333499259459b90cdc48bbc2a911306",
		from: "14:bbe0a324e2bad889760c1040b98613b0975b097eb876f5e5837b6131f23b9084",
		to: "14:1981368db9cd9f02a2429a2330f93ad658773815928b90843ff45e0392897cb9",
		change:
			"lane F-BUDGETS recorded the TOAST relations a write of each relation of the planned queries may lock (physical/planned/graph.ts PlannedRelation `toast`) and the other end of each foreign key's trigger (PlannedTrigger `locks`), which a call's count of the relations it locks reads (program/planned.ts lockedRelations), which moved the record's type and no record: the planned queries are the snapshot's derived facts (SnapshotDerived `planned`), which generate writes again from its compile and no crossing restates",
		step: unchanged
	},
	{
		pin: "447ea6ef28b7f74079b8f5cd4fc65f68a2f5fe4b",
		from: "14:1981368db9cd9f02a2429a2330f93ad658773815928b90843ff45e0392897cb9",
		to: "14:2a0213cabfd8359a6226f93ebe222d18ffa36e7563582f2a50b8a3cd5a85f0af",
		change:
			"lane F-JUDGE held the rule judge's deltas in transaction-local settings: the log (object kind ruleLog, CreateJudgeLog) and each judged table's rows (ruleRows, CreateJudgeRows) are gone, a marker (judgeMarker, CreateJudgeMarker) arms the judge, and one secret statement (CreateSecret, object kind secret) makes the live secret and the judge's; a recorded log becomes a marker of its name, each table's rows and the live secret a secret, and the migration drops the log and the rows by their names and creates the marker, the judge's secret and its prefix anew; a PL/pgSQL function states the settings it runs under (FunctionSettings), each recorded one its search_path alone",
		step: judgeSettings
	},
	{
		pin: "011032ac2dd925a0bd10df6ce45097b084020968",
		from: "14:2a0213cabfd8359a6226f93ebe222d18ffa36e7563582f2a50b8a3cd5a85f0af",
		to: "14:81f20fdec160f2c9d0d5e77b580c8a7258fa3c3411ec4ca289a7df32d32d5997",
		change:
			"lane ARRAY-AGG-NULL made array_agg a reference of its own (sql/ast.ts ArrayAggregateRef), out of the builtin roster, so every call of it is rowsArray's or groupArray's (sql/build.ts): a recorded call names it by that reference where it named the builtin array_agg",
		step: arrayAggregates
	},
	{
		pin: "dc411bcb45240716ca1fa9ddae1c55d191e76f8d",
		from: "14:81f20fdec160f2c9d0d5e77b580c8a7258fa3c3411ec4ca289a7df32d32d5997",
		to: "14:8b9062387b30ec7d4d66f973bd238f2bfdea510979b46927e0c847db19627597",
		change:
			"lane F-CLAIMS made where a context source reads its claims a member of its own (sql/ast.ts ContextClaims), verified through the claims reader for an object the installation creates, entered from a Db's prologue for a statement a Db sends: each recorded context source, an installed view's or filter's, reads them verified, its reader moved into its claims",
		step: contextClaimsVerified
	},
	{
		pin: "b7c6ef3238c856b80a293dc53f0e8049ceb42acc",
		from: "14:8b9062387b30ec7d4d66f973bd238f2bfdea510979b46927e0c847db19627597",
		to: "14:48d6f4970e245918c4013d25bd6fa87aa1b3d0c8879a5638bd0ac24542cd5d07",
		change:
			"lane F-BUDGETS recorded what a session's first run of each body compiles and plans (physical/planned/graph.ts PlannedBody: a PL/pgSQL body's expressions, another's statements) on each function and trigger of the planned queries, and each trigger's unit, which a call's first plans read (program/planned.ts coldPlans), which moved the record's type and no record: the planned queries are the snapshot's derived facts (SnapshotDerived `planned`), which generate writes again from its compile and no crossing restates",
		step: unchanged
	},
	{
		pin: "b929db0557e8e3ba5966fd879536816f22188b9e",
		from: "14:48d6f4970e245918c4013d25bd6fa87aa1b3d0c8879a5638bd0ac24542cd5d07",
		to: "14:90304ea1fe1097a062488657e5dee8bb6ac967e11fb8d49cc55f622330ee4abb",
		change:
			"lane F-XID made a table's derived storage parameters one object, tableStorage (physical/ddl/fill.ts), where heapFill held a fill alone: an immutable relation's table holds autovacuum_freeze_min_age = 0, its TOAST table's too where its row holds a varlena, and a mutable one's its fill, ALTER TABLE ... SET (<parameters>) (sql/ast.ts AlterTableAction storage, where fillfactor stood); the step renames each recorded heap fill so, and the draft from it sets every immutable relation's parameters as an ordinary change",
		step: fillAsStorage
	},
	{
		pin: "b0b5e2e66fa0dba5f81a0cf0c6678800e7d3b33f",
		from: "14:90304ea1fe1097a062488657e5dee8bb6ac967e11fb8d49cc55f622330ee4abb",
		to: "14:edab89590d57668f62c2022258972491604b6a93106704f277a63939d26d3f2c",
		change:
			"lane F-BORROW recorded in snapshot.json's derived facts the lock kinds a call may escalate (core/certificate.ts LockOrder `escalable`), its declared bulk units, which generate writes again from its compile and no crossing restates: the record is unchanged",
		step: unchanged
	},
	{
		pin: "2d5190d68e932e29a6acb30ecc10e379e5238e29",
		from: "14:edab89590d57668f62c2022258972491604b6a93106704f277a63939d26d3f2c",
		to: "14:60f4d7ebae34148ce28e3275121ac12a91b4203b69c37a831b5db7dc842e0d58",
		change:
			"lane F-FRAME-BORROW gave PL/pgSQL its integer FOR (sql/ast.ts PlStatement `forRange`), which the borrow function walks its arrays by, which moved the record's type and no record: a committed snapshot records a PL/pgSQL function by its header and its source's digest (deploy/snapshot/recorded.ts RecordedFunction), never its body",
		step: unchanged
	},
	{
		pin: "355c6540c2ed8ae488e0c54adb4541570a5c66b7",
		from: "14:60f4d7ebae34148ce28e3275121ac12a91b4203b69c37a831b5db7dc842e0d58",
		to: "14:01c22350529069d49fd10623140bbb980df37220f4d7889561325d67f3475915",
		change:
			"lane TOAST-LZ4 stated each column's TOAST compression (sql/ast.ts ColumnDef `compression`, ColumnCompression), lz4 on every column of a type PostgreSQL may compress, where every column took the writing session's default_toast_compression: each recorded column states default, attcompression '\\0', as its installation holds it",
		step: compressionsStated
	},
	{
		pin: "4a0b0b0bda7b5782413f3d221360ed877e5d84d6",
		from: "14:01c22350529069d49fd10623140bbb980df37220f4d7889561325d67f3475915",
		to: "14:cf1725a668e9942f626f4af31f29b877acf605ae51eb2eb876d52260ad94b8d0",
		change:
			"lane DRIFT-FN recorded every function by the form PostgreSQL stores its body in, so the drift check holds every installed function's body: an SQL constant and a literal pack whole (their RETURN bodies), a PL/pgSQL constant by its header and its source's digest (deploy/snapshot/recorded.ts RecordedConstant `source`), where a constant was recorded by its header alone; a recorded constant of no source is a crossed constant (CrossedConstant), its header and reach, which the draft holds to its target's signature",
		step: constantsByBody
	},
	{
		pin: "0f6d89a5c1c43ee1aeb81883bf3c69e6ef6741ae",
		from: "14:cf1725a668e9942f626f4af31f29b877acf605ae51eb2eb876d52260ad94b8d0",
		to: "14:d5ec5e498346d7b95b8a5bc3f3dc61b0f27b26871a0f69249151de2404f78176",
		change:
			"lane F-TRANSITION-3 replaced a statement's empty arm by the transition arm, every law over entered(R), step(R) or exited(R), which moved the record's type and no record: no consumer's committed record states empty(name, exited(R)), the one statement of the arm it replaced, since it landed at 0c281318 (metis, qti-pie and den state none): the record is unchanged",
		step: unchanged
	},
	{
		pin: "a66162eb7850e2a25404f1f1d1dd8f84c747ec61",
		from: "14:d5ec5e498346d7b95b8a5bc3f3dc61b0f27b26871a0f69249151de2404f78176",
		to: "14:e9f4d49095bca7186c7f08b1f6a41b04bdcff5bd592d6b13bd6a2996d2988fdf",
		change:
			"lane INDEX-BYTES recorded the columns an index holds no NULL entry of (physical/indexes/coverage.ts KeyedIndex `skipsNull`), a key's over law columns NULL outside a selection that no foreign key references, which serves only a request binding each by equality, which moved the record's type and no record: the index set is the snapshot's derived facts (SnapshotDerived `indexSet`), which generate writes again from its compile and no crossing restates",
		step: unchanged
	},
	{
		pin: "f26a5568f8aa15bfd43b5a47848fa3d0719d529d",
		from: "14:e9f4d49095bca7186c7f08b1f6a41b04bdcff5bd592d6b13bd6a2996d2988fdf",
		to: "14:b5ddfa35bbf11a6338523ffd3245a8ae109eee3fc92467a78fefbdbb750974a6",
		change:
			"lane F-DELTA gave each sealed unit's founding table a `__judged` column and two functions, its fresh and its marked probe (physical/ddl/seal.ts FoundingProbes), which moved the record's type and no record: a committed founding table is recorded by its CREATE TABLE, which the draft compares with its target's and, changed, drops, creates again and fills from its members as every data step leaves them, each key settled (deploy/diff/plan.ts structure.foundings), so the record is unchanged",
		step: unchanged
	},
	{
		pin: "ca8d80662785850180efa982f4353dad3059ce28",
		from: "14:b5ddfa35bbf11a6338523ffd3245a8ae109eee3fc92467a78fefbdbb750974a6",
		to: "14:3a21c5a7089cdaf377d49fbb507c877f708253f8cf5e2e0a7317fa1ea5e8b525",
		change:
			"lane DRIFT-FN recorded a literal pack without the elements its literal spells (deploy/snapshot/recorded.ts RecordedPack), which no reader of a record reads, the drift check reading them back from its literal: each recorded packConstant is a recordedPack of the same statement but its elements",
		step: packsByLiteral
	},
	{
		pin: "2a07d702f9e2d608151d89a62852d9763bd6754b",
		from: "14:3a21c5a7089cdaf377d49fbb507c877f708253f8cf5e2e0a7317fa1ea5e8b525",
		to: "14:2566ca8438ef7351db154ee37cafd149a08b9f0798bbcdc1f9cfeea7fdba628e",
		change:
			"lane CONN-SLA gave each login its SLA (core/sla.ts Sla), which its role stores as transaction_timeout and idle_in_transaction_session_timeout, login defaults of a new kind (sql/ast.ts SlaSetting) among manifest.json's role defaults, which moved the record's type and no record: a record of an earlier format holds neither default, and the migration generate drafts from it stores each login's (deploy/diff/diff.ts defaults, a default the previous record lacks)",
		step: unchanged
	},
	{
		pin: "d9f6874d44946a71da24a4e13af90f25ab31f114",
		from: "14:2566ca8438ef7351db154ee37cafd149a08b9f0798bbcdc1f9cfeea7fdba628e",
		to: "14:3a7d69453a87f61599b275106738943651b789bdfeed7822eefdbefb5727d37b",
		change:
			"lane MANIFEST-CENSUS deleted manifest.json's workload access requests (`accessPaths`), which no reader read: each program's access is the record's `workload` and the indexes the requests made are its objects, so the step drops the member",
		step: accessPathsDropped
	},
	{
		pin: "05ea7259acf20d1339d68ec8c3097fd9252984ed",
		from: "14:3a7d69453a87f61599b275106738943651b789bdfeed7822eefdbefb5727d37b",
		to: "14:b187dc908e0629aefcc7db29e1dde8f75f0da6ccf6681532f4e02d532fa96e14",
		change:
			"lane F-JUDGE gave PL/pgSQL a statement of its own, SET CONSTRAINTS <constraints> DEFERRED (sql/ast.ts PlStatement deferConstraints), which the rule judge states where it fires nested inside a capture (physical/ddl/rules.ts judgeRun): a member the record's type gained and no recorded statement holds, so every record reads as it stands, and the draft from it replaces the judge's function as an ordinary change",
		step: unchanged
	},
	{
		pin: "383dcc400678b23e066278243dac1caedc4469f2",
		from: "14:b187dc908e0629aefcc7db29e1dde8f75f0da6ccf6681532f4e02d532fa96e14",
		to: "14:f004276161375b672de0e640eff23e5d3a7537fb9de74ba55f3e6376f44373e0",
		change:
			"lane NC-HEAD-GRANT (STAMP-REACH) made a head's stamp function return its keys and its stamp alone, RETURNS TABLE (sql/ast.ts ReturnsTable, write/insert/stamp.ts stampOutput), where it returned its head's rows, the stamper among them, which moved the record's type and no record: a recorded stamp's header returns its head's rows, a shape the format holds still, and the migration that reaches the format drops each stamp and creates it again (deploy/diff/diff.ts headStamp), its definition changed",
		step: unchanged
	},
	{
		pin: "3916d0aa9952bc73752ab426334bfc134ed5fb10",
		from: "14:f004276161375b672de0e640eff23e5d3a7537fb9de74ba55f3e6376f44373e0",
		to: "14:b18e7ae647cec8c833427eb1c4d8022c82d96c2fdd5b18495d0b826c0422bd52",
		change:
			"lane F-UPKEEP-2 stored a derived relation only where a program the installation serves reaches it (analysis/derived/storage.ts, schema/reach.ts ServedReach): snapshot.json's derived facts record the canonical forms the installation stores, decided over every login's served reads (deploy/snapshot/types.ts CompileFacts `storedForms`), which a compile of one login reads back, and manifest.json's live derived relations name `unserved` where they named `lawsAlone` (LiveDerived), which moved the record's type and no record: both are the compile's, which generate writes again and no crossing restates",
		step: unchanged
	},
	{
		pin: "010977a9e9f4811db651ac17f8aa69a2ce183345",
		from: "14:b18e7ae647cec8c833427eb1c4d8022c82d96c2fdd5b18495d0b826c0422bd52",
		to: "14:4b91e4f7212b98f7150d00a11ed4dabcb048306931c42993b766910bf729e059",
		change:
			"lane F-LOCKCUT (VIEW-INLINE) made a policy state what it admits (sql/ast.ts PolicyAdmits): a writable entry's FOR ALL policy `{ kind: writes, filter }`, or a whole read's FOR SELECT policy `{ kind: reads }` (physical/ddl/roles.ts Reader); each recorded CREATE POLICY, a writable entry's, admits writes under the filter it held, and the migration generate drafts from the crossed record creates each reader's policy, grants each role holding a relation whole SELECT on its declared columns and drops each anonymous canonical relation's whole view",
		step: policyAdmits
	},
	{
		pin: "78ed34da9a5a0300c422f396eb3a9ef199046eb0",
		from: "14:4b91e4f7212b98f7150d00a11ed4dabcb048306931c42993b766910bf729e059",
		to: "14:07fd8fb4f4f563385931dfa4f645412ff7fa129cd6b6566e14c6834728288922",
		change:
			"lane F-FRAME gave CREATE TABLE its persistence (sql/ast.ts TablePersistence), a place's head unlogged, since it holds no state (physical/ddl/stamps.ts headPersistence); the step states every recorded table logged, as each was created, and the draft from it makes each place's head again, unlogged",
		step: tablesLogged
	},
	{
		pin: "e40af6298383fb1cb22424fb706e0d61267a453c",
		from: "14:07fd8fb4f4f563385931dfa4f645412ff7fa129cd6b6566e14c6834728288922",
		to: "14:16cd4941008cd43aeb98a1ad2729b84cfe43e888c9ec7111cb903ae212102212",
		change:
			"lane DRIFT-FN created each stored table of its heading's declared types (sql/ast.ts CreateStoredTable StoredTableColumn), where CREATE TABLE AS let PostgreSQL type its columns from its definition, reducing a domain to its base and dropping typmods and collations, and recorded it by those typed columns alone (StoredTableShape): each recorded createStoredTable is a crossedStoredTable of its name and query, which the migration drops, creates again typed and refills",
		step: storedByColumns
	},
	{
		pin: "6f012b623f763522f01420af40c6eaba6d638995",
		from: "14:16cd4941008cd43aeb98a1ad2729b84cfe43e888c9ec7111cb903ae212102212",
		to: "14:46177c5d969cb61ecc8de6588fe346a3ba3e47bb36217a3a01897180d1ef8095",
		change:
			"lane NC-HEAD-GRANT (served-bytes) let an INSERT's arbiter named by its constraint take any conflict action (sql/ast.ts OnConflict), by which a head's stamp names its key, its result columns being its head's own: a member the record's type widened, which every recorded statement holds as it stands, and the migration that reaches the format replaces each stamp, its definition changed (deploy/diff/diff.ts headStamp)",
		step: unchanged
	},
	{
		pin: "2912b4933417f36f82eaf5840b1308d2ea5c577f",
		from: "14:46177c5d969cb61ecc8de6588fe346a3ba3e47bb36217a3a01897180d1ef8095",
		to: "14:be9f927411a501c540f559c2e47f479cf320fbb4693d347e8fdb4de3ac0ba4db",
		change:
			"lane MANIFEST-CENSUS recorded of each object only what it is created after that its recorded statements do not name (deploy/snapshot/recorded.ts RecordedObject `unnamed`), every other edge drawn from them where read (createdAfter), where `after` stated every edge: the step keeps each object's list whole under its new name, which the union reads alike",
		step: afterAsUnnamed
	},
	{
		pin: "e1e192fbf22e0f93c6fccfaaa2c1d621fada6f2d",
		from: "14:be9f927411a501c540f559c2e47f479cf320fbb4693d347e8fdb4de3ac0ba4db",
		to: "14:fbacb89090b266ab4e52885a407471dc82f19e9e8cf66ec71fce721b66367203",
		change:
			"lane MANIFEST-CENSUS recorded of the installation's COMMENTs only what its statements do not state, each hashed identifier's display (deploy/snapshot/recorded.ts RecordedManifest `displays`), their targets drawn from the objects' statements where read (recordedComments), where `comments` held every COMMENT whole: the step keeps each comment's text under its target's identifier",
		step: commentsAsDisplays
	},
	{
		pin: "1e3683d98f0cefa39adceb808a20bd19ea74aec0",
		from: "14:fbacb89090b266ab4e52885a407471dc82f19e9e8cf66ec71fce721b66367203",
		to: "14:e221a20601cebe83bbc9c90eb856e4f268f7bd16eef8c76515069ef1e0e8d0c4",
		change:
			"lane SUBLINK-CONTEXT branded the query a sub-link holds (sql/ast.ts BuiltInside, SublinkQuery: an Expr exists, subquery or array and an Among), a phantom member no value carries at run time, which moved the record's type and no record: a recorded statement's sub-links are the same JSON",
		step: unchanged
	},
	{
		pin: "2dab223a7d73d696beabee58c7280851e4674830",
		from: "14:e221a20601cebe83bbc9c90eb856e4f268f7bd16eef8c76515069ef1e0e8d0c4",
		to: "14:a4a66eb8b38a7d14b2edd8a5713095757c096e3e8d557934c978fec4d0878752",
		change:
			"lane CONTAIN-DISTINCT (honest ratchets) recorded, of each trigger of the planned queries, whether each row it checks costs a probe beside what its body plans (physical/planned/graph.ts PlannedTrigger `probes`): a plain foreign key's check of a written referencing row, which plans no query and so made no entry, and which a call's count of its row probes reads (program/planned.ts PlannedQueries `probes`), which moved the record's type and no record: the planned queries are the snapshot's derived facts (SnapshotDerived `planned`), which generate writes again from its compile and no crossing restates",
		step: unchanged
	},
	{
		pin: "d71de69f198606595e070d148149168fd3f8cab1",
		from: "14:a4a66eb8b38a7d14b2edd8a5713095757c096e3e8d557934c978fec4d0878752",
		to: "14:863d47e543f2048983e64ab0cca07d2a8c2cf4e02e1837d188605b9e3dffa98b",
		change:
			"lane MEDIA-DESCENT added the conflict action DO SELECT FOR NO KEY UPDATE (sql/ast.ts ConflictAction doSelectForNoKeyUpdate), by which a clock's stamp locks and reads its head in one probe, its guard setting it by one arbitrated upsert: a member the record's type widened, which every recorded statement holds as it stands, and the migration that reaches the format replaces each stamp and guard, their definitions changed",
		step: unchanged
	},
	{
		pin: "18091d501f1e27298935377aba19f954eca73195",
		from: "14:863d47e543f2048983e64ab0cca07d2a8c2cf4e02e1837d188605b9e3dffa98b",
		to: "14:c453db6673df2e9efdc58333f76c3aa222bc0a98c84c2228c5dacb4894777d90",
		change:
			"lane F-JUDGE made PL/pgSQL's SET CONSTRAINTS one statement of either timing (sql/ast.ts PlStatement setConstraints, `timing` deferred or immediate, its constraints all or named), which a data step's re-check states IMMEDIATE after each refill (physical/ddl/recheck.ts recheckBlock), where its kind deferConstraints was the judge's DEFERRED alone: the step names each recorded deferConstraints a setConstraints deferred",
		step: constraintsTimed
	},
	{
		pin: "b9d858f88271926a9e166404f328e4b8a34aeb10",
		from: "14:c453db6673df2e9efdc58333f76c3aa222bc0a98c84c2228c5dacb4894777d90",
		to: "14:0a348f07a4c64718e0e47105338217fb03685adc96ee47a16eb6b370f09b0668",
		change:
			"lane F-LOCKCUT-IDX recorded, of each reach of the planned queries, what its statements keep locked of each relation they scan or name an ON CONFLICT arbiter of, cold and warm (physical/planned/graph.ts PlannedReach `locks`, PlannedLock), and of each trigger's foreign key end the same (PlannedTrigger `locks`), which a call's counts of the relations it locks read (program/planned.ts lockedRelations), which moved the record's type and no record: the planned queries are the snapshot's derived facts (SnapshotDerived `planned`), which generate writes again from its compile and no crossing restates",
		step: unchanged
	},
	{
		pin: "f5278a4219acdd6db1972bba9e7c128068f0783a",
		from: "14:0a348f07a4c64718e0e47105338217fb03685adc96ee47a16eb6b370f09b0668",
		to: "14:728cbc6d83dda8525e280f99174f7a0d1284610f8326926e546f3eca0d256efc",
		change:
			"lane NO-ADVICE-LAW added the count-holding function a loader's call runs first under no plan advice (write/borrow/counts.ts, identity borrowCounts), whose body calls pg_try_advisory_xact_lock, pg_advisory_lock_shared, pg_advisory_unlock_shared and pg_restore_relation_stats (sql/ast.ts builtin functions): members the record's type widened, which every recorded statement holds as it stands, and the migration that reaches the format, under `absent`, creates the function and grants every role EXECUTE on it",
		step: unchanged
	},
	{
		pin: "7d978a7cbf7c47cd0f200165a4889f68ef0db1d9",
		from: "14:a0f84ba5ee71911072e7d7d5b2375baff17ca973599308c10645b36164906ac7",
		to: "14:728cbc6d83dda8525e280f99174f7a0d1284610f8326926e546f3eca0d256efc",
		change:
			"lane CONTAIN-DISTINCT reverted piece 2 (7d978a7c): its statement probes ran unadvised where an installation plans with no advice, each correlated probe of a target the same flight fills planned from empty statistics, and qti-pie's 68,998-reference createTestPublished and loadTestPublished passed their slas no more; a containment into a closed target is its foreign key again, and the commit marker the judge's marker (judgeMarker, CreateJudgeMarker): each recorded commit marker becomes a judge marker of its table, the judge's left where it stands and each park dropped by the migration generate drafts, with its trigger, function and probes",
		step: judgeMarkers
	},
	{
		pin: "adc0367c09df48c1f0ae4cdab694a5dfa8c9f103",
		from: "14:728cbc6d83dda8525e280f99174f7a0d1284610f8326926e546f3eca0d256efc",
		to: "14:da411a949790de778140272f38c9c95280e41d1207089095209608349d2de108",
		change:
			"lane CALL-PATTERN gave a read a pattern its call states (Text.patternParam), a parameter reference typed by its flags (ir/desc.ts PatternTyping) beside a field descriptor: a member the record's Descriptions widened, which no committed record holds, since a pattern parameter is a read's alone and no stored Description reads one, so the record is unchanged",
		step: unchanged
	},
	{
		pin: "c2f3e2c4827529b1af24865db67ae610b1a9b02a",
		from: "14:da411a949790de778140272f38c9c95280e41d1207089095209608349d2de108",
		to: "14:de31a2e642bbaf63f336e93803712c00f8ab169d45d6f3c0faf4fb905fb973fa",
		change:
			"lane BYTES-UTF8 gave bytea its refinements, bytea.within(n) and bytea.utf8(n), a field descriptor of its own (ir/desc.ts FieldDesc refinedBytea) beside bytea's, and Bytes.utf8Text, a compute function the record's Descriptions widened by: members no committed record holds, since no schema before it could declare one, and a plain bytea's Description is { kind: \"bytea\" } as before, so the record is unchanged",
		step: unchanged
	},
	{
		pin: "d740921078fe9ee18e5ca1716de742c5c7a6ce2f",
		from: "14:de31a2e642bbaf63f336e93803712c00f8ab169d45d6f3c0faf4fb905fb973fa",
		to: "14:c2c4d3aaee35b4626cba45d0ed9a57cc6480747bc650afb30f4d2d7c61a1887c",
		change:
			"lane COPY-ENGINE gave a write's relation input its stage (sql/ast.ts ArraysSource `input`, InputArrays, StagedArray, Stage): a FROM item only a write program's statements hold, which no installed object records, so the record's type widened and every recorded statement holds as it stands",
		step: unchanged
	},
	{
		pin: "2520fefb7a4d44c4beaef28e11f00f54a4d8bc84",
		from: "14:c2c4d3aaee35b4626cba45d0ed9a57cc6480747bc650afb30f4d2d7c61a1887c",
		to: "14:8e9f524671dcde0cf45fd3635551276a8f9d595526dabbb00a01ae8fbfb011b5",
		change:
			"lane BYTES-UTF8 gave a query the bytes a canonical base64 text names, Bytes.fromBase64, a compute function and a parse form (ir/proof.ts base64Text) the record's Descriptions widened by: members no committed record holds, since no schema before it could state one, so the record is unchanged",
		step: unchanged
	},
	{
		pin: "db8b24d59b3617724feb817a3547c7539d3c91c4",
		from: "14:8e9f524671dcde0cf45fd3635551276a8f9d595526dabbb00a01ae8fbfb011b5",
		to: "14:f5da21e4971b82cf30113f5c216bd6c3b0ff55434f7b8646c27e034bcb714aa1",
		change:
			"lane CALL-PATTERN gave a read a relation parameter of patterns its call states (Text.patternColumn), a field descriptor callPattern, its text a call pattern's under its flags and the capability patternMatch: members the record's Descriptions widened, which no committed record holds, since a pattern column is refused as a stored relation's field and is a read's relation parameter's alone, so the record is unchanged",
		step: unchanged
	},
	{
		pin: "8c23ae08918fa757615d56da372279b25607c224",
		from: "14:f5da21e4971b82cf30113f5c216bd6c3b0ff55434f7b8646c27e034bcb714aa1",
		to: "14:ee8aa84e323df65c47b2aace3fe2133728f43204043340217b0d6cdfb7828f23",
		change:
			"lane TRGM-INDEX gave a CREATE EXTENSION its version (sql/ast.ts ExtensionVersion, pg_trgm's pinned at 1.6), a GIN match's access its columns, an OR of a call pattern's matches over several (LevelAccess `search` `columns`), and a workload's access the use pattern match: each recorded CREATE EXTENSION its control file's default, as it was created, and each recorded search its one column, by extensionsVersioned; no committed record holds a pattern match",
		step: extensionsVersioned
	},
	{
		pin: "a535d5b79251bb3ea0cb8999d1eec3712868daac",
		from: "14:ee8aa84e323df65c47b2aace3fe2133728f43204043340217b0d6cdfb7828f23",
		to: "14:ba4b9a812d7619ee6027fa6b4f054d3c70463c41659d5330e7973ee3c6915e04",
		change:
			"lane COPY-ENGINE gave a write's plan an input item read through its stage (sql/plan.ts PlanScan `input`, its stage scan's alias), the scan a staged call's advice names, and a stage pg_catalog columns alone (sql/ast.ts StageCopy, StageKind, StageCheck): members only a write program's plans and statements hold, which no installed object records; and lane STAGE-DDL renamed the statement kind revokeConnect to revokeLoginGrants (sql/ast.ts RevokeLoginGrants), a dropped login's every grant on the database revoked right before its drafted DROP ROLE, which moved the record's type and no record: a committed snapshot holds a login's CREATE ROLE, never its drop",
		step: unchanged
	}
]

/**
 * Each format a crossing of `roster` reads, with its chain to `current`, this grizzle's format: the crossing from it
 * first, then the one from each crossing's `to`, until one steps to `current`. A format is the start of one crossing at
 * most, and `current` of none, since a record of this grizzle's own format is read as it stands: so a chain is one walk
 * that ends where it first reaches `current`, and no round trip through `current` can be stated. A roster that is no
 * such map is refused, its reason given: this grizzle's format a crossing's start, two crossings from one format, a
 * `to` that is neither `current` nor a crossing's start, or a walk that returns to a format it left.
 */
export const crossingChains = (
	roster: NonEmptyReadonlyArray<Crossing>,
	current: string
): Result.Result<ReadonlyMap<string, NonEmptyReadonlyArray<Crossing>>, string> => {
	const byFrom = new Map<string, Crossing>()
	for (const c of roster) {
		if (c.from === current) {
			return Result.err(
				`the crossing from ${c.from} starts at this grizzle's own format, whose record is read as it stands`
			)
		}
		if (byFrom.has(c.from)) {
			return Result.err(`two crossings start at ${c.from}`)
		}
		byFrom.set(c.from, c)
	}
	const chains = new Map<string, NonEmptyReadonlyArray<Crossing>>()
	for (const first of roster) {
		const chain: [Crossing, ...Array<Crossing>] = [first]
		const left = new Set<string>([first.from])
		let at = first
		while (at.to !== current) {
			const next = byFrom.get(at.to)
			if (next === undefined) {
				return Result.err(
					`the crossing from ${at.from} steps to ${at.to}, neither this grizzle's format nor a crossing's start`
				)
			}
			if (left.has(next.from)) {
				return Result.err(`the walk from ${first.from} returns to ${next.from}, a format it left`)
			}
			left.add(next.from)
			chain.push(next)
			at = next
		}
		chains.set(first.from, chain)
	}
	return Result.ok(chains)
}

/** Each format a crossing reads, with its chain to this grizzle's format (crossingChains over `crossings`): a roster that
 * is no such map is a defect of this grizzle, raised as this module loads. */
const chains = ((built) => (built.ok ? built.value : defect(built.error)))(
	crossingChains(crossings, formatOf.snapshot)
)

/** The crossing from the format `format`, what a committed snapshot.json's format member holds, or none: it is this
 * grizzle's, none, or one no installation holding data was drafted at. */
export const crossingFrom = (format: unknown): CrossingOf => {
	const chain = typeof format === "string" ? chains.get(format) : undefined
	return chain === undefined ? { kind: "none" } : { kind: "crossing", chain }
}

/** How a snapshot.json's recorded format is reached: by the chain of crossings from it to this grizzle's, oldest first,
 * or by none. */
export type CrossingOf =
	| Readonly<{ kind: "none" }>
	| Readonly<{ kind: "crossing"; chain: NonEmptyReadonlyArray<Crossing> }>

/** A record stepped through every crossing of `chain`, in order: the record this grizzle's format states. */
export const crossed = (
	chain: NonEmptyReadonlyArray<Crossing>,
	record: CrossedRecord
): Result.Result<CrossedRecord, CompileError> =>
	chain.reduce<Result.Result<CrossedRecord, CompileError>>(
		(at, c) => Result.flatMap(at, c.step),
		Result.ok(record)
	)
