/**
 * The command line's arguments, read into one closed command: every command names its configuration file, and nothing
 * is defaulted. The exit statuses and codes are errors.ts's diagnosticOf.
 */

import {
	type Authorization,
	dropText,
	fillText,
	jsonString,
	readCanonical,
	renameText,
	reshapeText,
	setElements
} from "@bjornpagen/grizzle-text/protocol"
import { Array as Arr, String as Str } from "effect"
import type { StepArgument } from "#cli/step.ts"

/**
 * The renames, drops and fills a command declares, with the argument each entry came from by the entry's canonical
 * text, so a refusal of an authorization entry prints at the argument that wrote it.
 */
export interface Declared {
	readonly authorization: Authorization
	readonly arguments: ReadonlyMap<string, string>
}

/** Whether `grizzle migrate` prints only its folder decisions (`default`) or also its wire round-trip summary (`report`). */
export type MigrateOutput = { readonly kind: "default" } | { readonly kind: "report" }

/** Whether `grizzle migrate` drains retired leases inside a retiring folder's cutover transaction: never (`none`), every blocked deployment (`all`), or explicitly named deployments (`named`). */
export type MigrateDrain =
	| { readonly kind: "none" }
	| { readonly kind: "all" }
	| { readonly kind: "named"; readonly deployments: Arr.NonEmptyReadonlyArray<string> }

/** Which installations `grizzle migrate` targets: every installation in the configuration (`all`) or one named installation (`root`). */
export type MigrateTarget =
	| { readonly kind: "all" }
	| { readonly kind: "root"; readonly root: string }

/** Which deployments `grizzle drain` ends leases for: every live deployment (`all`) or explicitly named ones (`named`). */
export type DrainTarget =
	| { readonly kind: "all" }
	| { readonly kind: "named"; readonly deployments: Arr.NonEmptyReadonlyArray<string> }

/** How `grizzle verify` reaches PostgreSQL: the process's `PG*` environment (`env`) or an explicit `--database-url` (`url`). */
export type VerifyTarget =
	| { readonly kind: "env" }
	| { readonly kind: "url"; readonly databaseUrl: string }

export type Command =
	| { readonly kind: "help" }
	| { readonly kind: "generate"; readonly config: string }
	| { readonly kind: "check"; readonly config: string }
	| {
			readonly kind: "migrateNew"
			readonly config: string
			readonly name: string
			readonly declared: Declared
			readonly steps: ReadonlyArray<StepArgument>
	  }
	| {
			readonly kind: "plan"
			readonly config: string
			readonly declared: Declared
			readonly steps: ReadonlyArray<StepArgument>
	  }
	| {
			readonly kind: "migrate"
			readonly config: string
			readonly lockWait: LockWait
			readonly output: MigrateOutput
			readonly drain: MigrateDrain
			readonly target: MigrateTarget
	  }
	| { readonly kind: "ready"; readonly config: string }
	| { readonly kind: "verify"; readonly config: string; readonly target: VerifyTarget }
	| {
			readonly kind: "drain"
			readonly config: string
			readonly target: DrainTarget
	  }
	| {
			readonly kind: "grantOffer"
			readonly config: string
			readonly consumer: string
			readonly grantee: string
	  }
	| {
			readonly kind: "migrateCross"
			readonly config: string
			readonly root: string
			readonly from: string
			readonly renames: ReadonlyArray<{ readonly from: string; readonly to: string }>
			readonly logins: ReadonlyArray<{ readonly from: string; readonly to: string }>
			readonly emptyNext: ReadonlyArray<{ readonly layer: string; readonly relation: string }>
			readonly derivedPairs: ReadonlyArray<{
				readonly nextSchema: string
				readonly nextTable: string
				readonly v1Schema: string
				readonly v1Table: string
			}>
	  }

/** How long migrate waits for an installation's history lock: a positive whole number of seconds, in nanoseconds. */
export interface LockWait {
	readonly nanos: bigint
}

/** Arguments that are no command, and why. */
interface Malformed {
	readonly kind: "malformed"
	readonly detail: string
}

export type Parsed = { readonly kind: "command"; readonly command: Command } | Malformed

/** What `grizzle --help` prints. */
export const usage = `Usage:
  grizzle generate <config>
      run the schema modules <config> lists, compile them, and write each module's generated pair
      (<m>.schema.g.js, <m>.schema.g.d.ts), the openapi/ and mcp/ documents, admin/<key>.ts and reports/;
      delete the generated files the compile no longer answers. Reads committed snapshots without
      changing migrations/.
  grizzle check <config>
      the same compile, writing nothing: first requires every generated file to be current (exit 1 if
      missing, differs, or no longer answered), then asks the no-flag grizzle plan question: exit 1 if
      any installation's committed migration folder does not cover the current schema and compiled
      objects (GZ0937) or if no-flag plan refuses the configuration (undeclared breaking advances GZ1016,
      stale or unused retirements GZ1017/GZ1018, unauthorized drops/fills/reshapes), or exit 2 if a
      retirements entry names no installation of the project (GZ0902).
  grizzle migrate new <config> <name> [--contract] [--rename <from>=<to>]... [--drop <name>]... [--fill <column>=<value>]... [--reshape <schema>.<table>]... [--step <key>=<module>]...
      draft each changed installation's next migration as migrations/<key>/<n>_<name>/, containing its
      snapshot.json.gz and any interface.json; an existing folder is never rewritten. <name> is lowercase letters
      and digits in words joined by _ or -. Without --contract, drafting during an open compatibility window
      is strictly expand-only and drops no previously kept contract, function or index; pass --contract to
      retire kept predecessors and drop their obsolete objects. A rename keeps its class (<schema>.<relation>
      or <schema>.<relation>.<attribute>); a fill's <value> is a JSON literal; --reshape authorizes an
      in-place empty-table structural reshape guarded at runtime (refused if the table holds any row).
      Each --step runs one call of a write program in the installation <key>'s folder, in the order given: <module>,
      from the project root, default-exports { program, principal, input }, a write program of the installation's
      generated module, a principal of one of its roles and the program's input, encoded by the program's own encoder.
  grizzle plan <config> [--contract] [--rename <from>=<to>]... [--drop <name>]... [--fill <column>=<value>]... [--reshape <schema>.<table>]... [--step <key>=<module>]...
      what grizzle migrate new would decide for the same configuration and arguments, writing nothing and
      reading no database: one line per installation, its first generation, one that serves beside the
      committed generation, or one that retires it as the configuration's retirements declare (exit 1: its
      bindings drain first); or migrate new's own refusals, among them the retirements entry the
      configuration lacks (GZ1016) or has no use for (GZ1017, GZ1018).
  grizzle migrate cross <config> <key> --from <v1 migrations directory> [--rename <v1 layer>=<layer>]... [--replaces <v1 login>=<login>]... [--empty <layer>.<relation>]... [--verify-derived <v1 schema>.<v1 table>=<next schema>.<next table>]...
      draft the crossing of the v1 installation <directory> holds (its snapshot.json, and its tables in the
      database PostgreSQL's environment names) into the installed installation <key>, as
      migrations/<key>/<n>_crossing/: grizzle migrate then carries every row in one transaction, or refuses
      whatever it cannot carry. A rename maps a v1 layer to the installation's layer of another name. Each
      --empty declares a Next base relation that has no v1 source and stays empty by design. Each
      --verify-derived pairs a v1 stored table with a Next stored derived table to verify row-for-row after
      refill. Each --replaces names the v1 login role a login role of the installation replaces: the crossing is
      refused while that v1 login can still write a carried table, as any role it can act as (inherited, or SET
      ROLE to), printing the REVOKE statements to run at v1, which end all of its reach; a login that only reads
      keeps reading v1.
  grizzle migrate <config> --lock-wait <seconds> [--root <key>] [--report] [--drain-all | --drain <deployment>...]
      apply each installation's committed folders, in order, to the database PostgreSQL's environment
      names (PGHOST, PGDATABASE, ...): each folder in one transaction under the installation's history
      lock, waited for at most <seconds> (a positive whole number), pipelining single-transaction batches
      in O(1) wire round trips (typically 4) and qualifying online pre-final segments in two wire round
      trips on first application (per file on resume, intra-segment dependency, implicit relation/type
      collision, function overload, or whenever an always-run or unrecognised file precedes a probed file);
      once a qualifying segment's write flight (SET LOCAL lock_timeout, its statements, and COMMIT) is
      sent, the segment either commits whole or rolls back whole: it commits only if every lock it
      requests is granted within the attempt's lock_timeout (at most 1 s; lock_timeout bounds each lock
      wait, not how long a statement runs), every statement succeeds, and PostgreSQL reaches COMMIT
      before it notices the lost client; otherwise it rolls back whole. On connection loss grizzle
      migrate exits 70 (GZ0922) naming bounding migration lock wait (before the SET LOCAL reply), the
      first file whose reply was lost, or committing pre-online statements (if only the COMMIT reply
      was lost), and in both outcomes the next run reads the catalog via read-only probes and
      converges; an applied folder is a no-op.
      Verifies admin/<key>.ts against reports/<key>/build.json (closing lone admin edits and malformed
      reports while accepting a stale self-consistent pair). On a v1 database (or fresh v1 chain), all
      pending v1-drafted single-transaction and online folders run across the bundle in apply order on v1
      internals before any installation upgrades to v2; a pending v1-drafted parallel crossing folder is
      refused before any write (GZ0917: finish it with the v1 grizzle or redraft it on v2).
      Without --drain-all or --drain, a folder retiring a leased contract is refused (GZ0918). With
      --drain-all (every blocked deployment) or --drain <deployment>... (repeatable; only the named
      deployments, still failing closed GZ0918 if any other blocked deployment holds a lease), blocked
      leases are drained on the same connection inside the retiring folder's cutover transaction right
      after acquiring the retirement barrier so old servers keep serving until cutover and roll back
      intact on any refusal, while leases admitted by the folder's accepted contracts stay untouched.
      With --root <key>, checks rights, verifies admin/<key>.ts against reports/<key>/build.json, acquires
      locks, and applies folders for only the named installation (refused GZ0903 before connecting to
      PostgreSQL if <key> names no installation of the configuration), leaving every other installation in
      the configuration untouched.
      With --report, also prints the measured post-startup PostgreSQL wire query/sync round-trip counts
      (main connection and parallel crossing workers separately, connection count) and local elapsed time
      so a rehearsal can estimate added post-startup network latency (mainRoundTrips * prodRttMs for one
      connection, or at most (mainRoundTrips + workerRoundTrips) * prodRttMs when workers overlap; counts
      post-startup query/sync RTTs only and excludes per-connection TCP/TLS/startup handshakes, production
      server execution, lock waits, and bandwidth transfer time).
  grizzle ready <config>
      read-only deploy pre-flight against the database PostgreSQL's environment names (PGHOST, PGDATABASE, ...):
      check generated artifacts against reports/<key>/build.json and grizzle.generated.json (closing stale
      outputs, accidental edits, and partial checkouts) and prove every installation is installed, in state
      ready, and accepts this build's compiled contract (read from its generated schema modules), taking no
      write locks and creating no leases; exit 1 if any installation is not ready (GZ0938) or still at
      internals format v1 (GZ0941).
  grizzle verify <config> [--database-url <url>]
      read-only query-plan verification against the database PostgreSQL's environment names (or --database-url):
      verify generated artifacts against reports/<key>/build.json and grizzle.generated.json, load every login
      role's verifier cases, and run EXPLAIN (COSTS OFF, FORMAT JSON) inside BEGIN READ ONLY / ROLLBACK under
      plan_cache_mode = force_generic_plan for every statement, asserting every expected index/bitmap/tid/function
      scan appears and flagging any undeclared Seq Scan or plan divergence; prints a per-statement summary and
      exits 1 (GZ0942) on any divergence.
  grizzle drain <config> (--all | <deployment>...)
      end every lease of each named deployment, or with --all every standing deployment, in every installation
      the database holds, in one connection and one transaction: run it once a deployment is gone, when grizzle
      migrate refuses a folder over its leases (GZ0918). Operates on both v1 and v2 databases (refusing GZ0941
      only during an incomplete v1 -> v2 upgrade before TX 2 drops retired installation.state). Verifies
      admin/<key>.ts against reports/<key>/build.json (closing lone admin edits and malformed reports while
      accepting a stale self-consistent pair). With named deployments, refused and nothing drained if a named
      deployment holds no lease (GZ0936, listing the deployments that do); with --all, succeeds as a no-op when
      no deployment leases. Refused (GZ0916), draining nothing, if another session holds an installation's
      history lock (a migration in flight). PostgreSQL records nothing that tells a deployment that still serves
      from one that is gone, so naming one that still serves is not refused: its leases end, it leases again at
      its next cold start, and once a folder retires its contract each of its calls is refused whole as stale.
  grizzle grant-offer <config> <consumer-root> <consumer-installer>
      grant each declared external offer role o__<publisher>__<consumer-root> of <config>'s committed
      installations to <consumer-installer> with INHERIT TRUE, SET FALSE, connecting as the publisher's
      installer from PostgreSQL's environment (PGHOST, PGDATABASE, ...): no superuser is needed because the
      publisher's installer created each offer role and holds ADMIN OPTION on it. Idempotent; refuses (GZ0943)
      if no committed installation of <config> declares an offer role for <consumer-root>.

<config> is the configuration file, grizzle.config.ts by convention, absolute or relative to the directory
grizzle runs in; its directory is the project root every path is read from.

Exit status: 0 done, 1 refused (a schema's or the engine's refusal, a stale generated file, an undrafted installation, a plan that retires a generation, an unready database),
2 malformed arguments or configuration, 70 an engine or internal fault.`

const malformed = (detail: string): Malformed => ({ kind: "malformed", detail })

const isNfc = (text: string): boolean =>
	Str.isWellFormed(text) && Str.normalize("NFC")(text) === text

/** A canonical non-negative integer's text: `0`, or digits with no leading zero. */
const isIndexText = (text: string): boolean =>
	text === "0" ||
	(text !== "" &&
		!Str.startsWith("0")(text) &&
		Arr.every(Arr.fromIterable(text), (c) => c >= "0" && c <= "9"))

/** A text split at its first separator: the text before it and after it, or whole where the separator is absent. */
type Split =
	| { readonly kind: "split"; readonly left: string; readonly right: string }
	| { readonly kind: "whole" }

/** `text` split at its first `sep`. */
const splitAt = (text: string, sep: string): Split => {
	const at = Str.indexOf(sep)(text)
	return at._tag === "None"
		? { kind: "whole" }
		: {
				kind: "split",
				left: Str.slice(0, at.value)(text),
				right: Str.slice(at.value + sep.length)(text)
			}
}

const isLowerWordChar = (c: string): boolean => (c >= "a" && c <= "z") || (c >= "0" && c <= "9")

const isAsciiLetter = (c: string): boolean => (c >= "a" && c <= "z") || (c >= "A" && c <= "Z")

const isAsciiAlnum = (c: string): boolean => isAsciiLetter(c) || (c >= "0" && c <= "9")

const isPgRoleLeadChar = (c: string): boolean => isAsciiAlnum(c) || c === "_"

const isPgRoleChar = (c: string): boolean =>
	isPgRoleLeadChar(c) || c === "." || c === "$" || c === "@" || c === "-"

/**
 * Maximum UTF-8 byte length PostgreSQL keeps for an identifier (`NAMEDATALEN - 1`).
 *
 * @limitKind published
 * @owner PostgreSQL 19, src/include/pg_config_manual.h NAMEDATALEN
 * @unit bytes
 * @scope one PostgreSQL role or installation root identifier validated by `grizzle grant-offer`
 * @constraint hard quota
 * @source https://www.postgresql.org/docs/current/sql-syntax-lexical.html#SQL-SYNTAX-IDENTIFIERS
 * @quote By default, NAMEDATALEN is 64 so the maximum identifier length is 63 bytes.
 * @verified 2026-12-30
 */
const maxPgIdentifierBytes = 63

/**
 * A Grizzle installation root name matching `Grizzle.UserName`: `[A-Za-z][A-Za-z0-9]*(_[A-Za-z0-9]+)*`, at most
 * `maxPgIdentifierBytes` ASCII bytes.
 */
export const isConsumerRootName = (name: string): boolean => {
	if (name === "" || name.length > maxPgIdentifierBytes || !isNfc(name)) {
		return false
	}
	const first = name[0]
	if (first === undefined || !isAsciiLetter(first)) {
		return false
	}
	let previous = first
	for (let i = 1; i < name.length; i += 1) {
		const c = name[i]
		if (c === undefined) {
			return false
		}
		if (c === "_") {
			if (previous === "_") {
				return false
			}
		} else if (!isAsciiAlnum(c)) {
			return false
		}
		previous = c
	}
	return previous !== "_"
}

/**
 * A valid non-empty PostgreSQL role identifier for `grizzle grant-offer`: 1..63 ASCII bytes, leading letter/digit/`_`,
 * remaining characters in `[A-Za-z0-9_.$@-]`, rejecting blank/whitespace, control characters, quotes, and flag prefixes.
 */
export const isPgRoleName = (name: string): boolean => {
	if (name === "" || name.length > maxPgIdentifierBytes || !isNfc(name)) {
		return false
	}
	const first = name[0]
	if (first === undefined || !isPgRoleLeadChar(first)) {
		return false
	}
	for (let i = 1; i < name.length; i += 1) {
		const c = name[i]
		if (c === undefined || !isPgRoleChar(c)) {
			return false
		}
	}
	return true
}

/** A migration's name: lowercase letters and digits in words joined by `_` or `-`. */
export const isMigrationName = (name: string): boolean => {
	let previous = "_"
	for (const c of name) {
		const separator = c === "_" || c === "-"
		if (!(separator ? previous !== "_" && previous !== "-" : isLowerWordChar(c))) {
			return false
		}
		previous = c
	}
	return name !== "" && previous !== "_" && previous !== "-"
}

type DeclaredRead = { readonly kind: "read"; readonly declared: Declared } | Malformed

/** The flags `migrate new` and `plan` declare an authorization by. */
type DeclaredFlag = "--rename" | "--drop" | "--fill" | "--reshape"

const isDeclaredFlag = (flag: string): flag is DeclaredFlag =>
	flag === "--rename" || flag === "--drop" || flag === "--fill" || flag === "--reshape"

/** One flag as written: `--flag=value` in one argument or `--flag value` in two, and the arguments after it. */
type FlagRead =
	| {
			readonly kind: "flag"
			readonly flag: DeclaredFlag
			readonly value: string
			readonly written: string
			readonly after: ReadonlyArray<string>
	  }
	| Malformed

const readFlag = (
	command: "migrate new" | "plan",
	arg: string,
	after: ReadonlyArray<string>
): FlagRead => {
	const split: Split = Str.startsWith("--")(arg) ? splitAt(arg, "=") : { kind: "whole" }
	const flag = split.kind === "split" ? split.left : arg
	if (!isDeclaredFlag(flag)) {
		return {
			kind: "malformed",
			detail: `grizzle ${command} takes --contract, --rename, --drop, --fill, --reshape and --step, not ${jsonString(arg)}`
		}
	}
	if (split.kind === "split") {
		return { kind: "flag", flag, value: split.right, written: arg, after }
	}
	const [value, ...rest] = after
	return value === undefined
		? malformed(`${flag} takes a value`)
		: { kind: "flag", flag, value, written: `${flag} ${value}`, after: rest }
}

/** Reads `[--contract]`, `--rename <from>=<to>`, `--drop <name>`, `--fill <column>=<value>` and `--reshape <schema>.<table>`, as `--flag value` or `--flag=value`. */
const readDeclared = (
	command: "migrate new" | "plan",
	args: ReadonlyArray<string>
): DeclaredRead => {
	let contract = false
	const renames: Array<{ readonly from: string; readonly to: string }> = []
	const drops: Array<string> = []
	const fills: Array<{ readonly column: string; readonly value: string }> = []
	const reshapes: Array<string> = []
	const byText = new Map<string, string>()
	let left: ReadonlyArray<string> = args
	while (Arr.isReadonlyArrayNonEmpty(left)) {
		const [arg, ...after] = left
		if (arg === "--contract") {
			contract = true
			left = after
			continue
		}
		if (Str.startsWith("--contract=")(arg)) {
			return malformed("--contract takes no value")
		}
		const read = readFlag(command, arg, after)
		if (read.kind === "malformed") {
			return read
		}
		const { flag, value, written } = read
		left = read.after
		if (value === "") {
			return malformed(`${flag} takes a value`)
		}
		if (!isNfc(value)) {
			return malformed(`${flag} ${value}: names are NFC text`)
		}
		if (flag === "--drop") {
			drops.push(value)
			byText.set(dropText(value), written)
			continue
		}
		if (flag === "--reshape") {
			reshapes.push(value)
			byText.set(reshapeText(value), written)
			continue
		}
		const pair = splitAt(value, "=")
		if (pair.kind === "whole" || pair.left === "" || pair.right === "") {
			return malformed(`${written}: ${flag} takes <left>=<right>`)
		}
		const { left: l, right } = pair
		if (flag === "--rename") {
			const r = { from: l, to: right }
			renames.push(r)
			byText.set(renameText(r), written)
			continue
		}
		const literal = readCanonical(right)
		if (literal.kind === "malformed") {
			return {
				kind: "malformed",
				detail: `${written}: the value is no canonical JSON literal: ${literal.detail}`
			}
		}
		const f = { column: l, value: right }
		fills.push(f)
		byText.set(fillText(f), written)
	}
	return {
		kind: "read",
		declared: { authorization: { contract, renames, drops, fills, reshapes }, arguments: byText }
	}
}

/** The argument an authorization path (`$.renames[0]`) of a request built from `declared` came from. */
export const argumentAt =
	(declared: Declared) =>
	(path: string): string | undefined => {
		if (path === "$.contract") {
			return declared.authorization.contract ? "--contract" : undefined
		}
		const sets: ReadonlyArray<readonly [string, ReadonlyArray<string>]> = [
			["renames", setElements(Arr.map(declared.authorization.renames, renameText))],
			["drops", setElements(Arr.map(declared.authorization.drops, dropText))],
			["fills", setElements(Arr.map(declared.authorization.fills, fillText))],
			["reshapes", setElements(Arr.map(declared.authorization.reshapes, reshapeText))]
		]
		for (const [set, texts] of sets) {
			const prefix = `$.${set}[`
			if (!Str.startsWith(prefix)(path)) {
				continue
			}
			const close = Str.indexOf("]")(path)
			const raw = close._tag === "Some" ? Str.slice(prefix.length, close.value)(path) : ""
			const suffix = close._tag === "Some" ? Str.slice(close.value + 1)(path) : ""
			const index = Number(raw)
			const text = isIndexText(raw) && Number.isSafeInteger(index) ? texts[index] : undefined
			const within = suffix === "" || Str.startsWith(".")(suffix) || Str.startsWith("[")(suffix)
			return text === undefined || close._tag === "None" || !within
				? undefined
				: declared.arguments.get(text)
		}
		return undefined
	}

/**
 * `--lock-wait <seconds>` (or `--lock-wait=<seconds>`), a positive whole number, optional `--root <key>` (or
 * `--root=<key>`), optional `--report`, and optional `--drain-all` or `--drain <deployment>...` (repeatable, or
 * `--drain=<deployment>`) in any order. Any argument list without `--root` / `--report` / `--drain*` yields the exact
 * refusal text of `--lock-wait` alone.
 */
const readMigrateFlags = (
	args: ReadonlyArray<string>
):
	| {
			readonly kind: "read"
			readonly lockWait: LockWait
			readonly output: MigrateOutput
			readonly drain: MigrateDrain
			readonly target: MigrateTarget
	  }
	| Malformed => {
	const refused = malformed(
		"grizzle migrate takes its configuration file and --lock-wait <seconds>, a positive whole number"
	)
	let lockWait: { readonly kind: "none" } | { readonly kind: "set"; readonly value: LockWait } = {
		kind: "none"
	}
	let output: MigrateOutput = { kind: "default" }
	let drainAll = false
	const drainNames: Array<string> = []
	let target: MigrateTarget = { kind: "all" }
	let left: ReadonlyArray<string> = args
	while (Arr.isReadonlyArrayNonEmpty(left)) {
		const [arg, ...after] = left
		if (arg === "--report") {
			if (output.kind === "report") {
				return malformed("grizzle migrate takes --report at most once")
			}
			output = { kind: "report" }
			left = after
			continue
		}
		if (Str.startsWith("--report=")(arg)) {
			return malformed("--report takes no value")
		}
		if (arg === "--root" || Str.startsWith("--root=")(arg)) {
			if (target.kind === "root") {
				return malformed("grizzle migrate takes --root at most once")
			}
			const inline = Str.startsWith("--root=")(arg)
			const [value, ...extra] = inline ? [Str.slice("--root=".length)(arg), ...after] : after
			if (value === undefined || value === "" || Str.startsWith("-")(value)) {
				return malformed("--root takes an installation name")
			}
			if (!isNfc(value)) {
				return malformed(`--root ${value}: names are NFC text`)
			}
			target = { kind: "root", root: value }
			left = extra
			continue
		}
		if (arg === "--drain-all") {
			if (drainAll) {
				return malformed("grizzle migrate takes --drain-all at most once")
			}
			if (drainNames.length > 0) {
				return malformed("grizzle migrate takes either --drain-all or --drain, not both")
			}
			drainAll = true
			left = after
			continue
		}
		if (Str.startsWith("--drain-all=")(arg)) {
			return malformed("--drain-all takes no value")
		}
		if (Str.startsWith("--drain=")(arg)) {
			if (drainAll) {
				return malformed("grizzle migrate takes either --drain-all or --drain, not both")
			}
			const value = Str.slice("--drain=".length)(arg)
			if (value === "") {
				return malformed("--drain takes at least one deployment name")
			}
			if (!isNfc(value)) {
				return malformed(`--drain ${value}: names are NFC text`)
			}
			drainNames.push(value)
			left = after
			continue
		}
		if (arg === "--drain") {
			if (drainAll) {
				return malformed("grizzle migrate takes either --drain-all or --drain, not both")
			}
			let cursor: ReadonlyArray<string> = after
			let count = 0
			while (Arr.isReadonlyArrayNonEmpty(cursor)) {
				const [next, ...more] = cursor
				if (Str.startsWith("-")(next)) {
					break
				}
				if (next === "") {
					return malformed("--drain takes at least one deployment name")
				}
				if (!isNfc(next)) {
					return malformed(`--drain ${next}: names are NFC text`)
				}
				drainNames.push(next)
				count += 1
				cursor = more
			}
			if (count === 0) {
				return malformed("--drain takes at least one deployment name")
			}
			left = cursor
			continue
		}
		if (lockWait.kind === "set") {
			return malformed(`grizzle migrate takes nothing after --lock-wait: ${Arr.join(left, " ")}`)
		}
		const split = splitAt(arg, "=")
		const flag = split.kind === "split" ? split.left : arg
		const [value, ...extra] = split.kind === "split" ? [split.right, ...after] : after
		if (flag !== "--lock-wait" || value === undefined || !isIndexText(value) || value === "0") {
			return refused
		}
		lockWait = { kind: "set", value: { nanos: BigInt(value) * 1_000_000_000n } }
		left = extra
	}
	if (lockWait.kind === "none") {
		return refused
	}
	const deduped = Arr.dedupe(drainNames)
	const drain: MigrateDrain = drainAll
		? { kind: "all" }
		: Arr.isReadonlyArrayNonEmpty(deduped)
			? { kind: "named", deployments: deduped }
			: { kind: "none" }
	return { kind: "read", lockWait: lockWait.value, output, drain, target }
}

/** Reads `grizzle drain`'s target after `<config>`: either `--all` alone or one or more non-empty NFC deployment names. */
const readDrainTarget = (
	args: ReadonlyArray<string>
): { readonly kind: "read"; readonly target: DrainTarget } | Malformed => {
	if (Arr.isReadonlyArrayEmpty(args)) {
		return malformed(
			"grizzle drain takes its configuration file and either --all or the deployments to drain, at least one"
		)
	}
	let sawAll = false
	const names: Array<string> = []
	for (const arg of args) {
		if (arg === "--all") {
			if (sawAll) {
				return malformed("grizzle drain takes --all at most once")
			}
			if (names.length > 0) {
				return malformed("grizzle drain takes either --all alone or named deployments, not both")
			}
			sawAll = true
			continue
		}
		if (Str.startsWith("--all=")(arg)) {
			return malformed("--all takes no value")
		}
		if (Str.startsWith("--")(arg)) {
			return malformed(
				`grizzle drain takes --all or deployment names after its configuration, not ${jsonString(arg)}`
			)
		}
		if (arg === "") {
			return malformed(
				"grizzle drain takes its configuration file and either --all or the deployments to drain, at least one"
			)
		}
		if (sawAll) {
			return malformed("grizzle drain takes either --all alone or named deployments, not both")
		}
		if (!isNfc(arg)) {
			return malformed(`grizzle drain ${arg}: names are NFC text`)
		}
		names.push(arg)
	}
	if (sawAll) {
		return { kind: "read", target: { kind: "all" } }
	}
	const deployments = Arr.dedupe(names)
	return Arr.isReadonlyArrayNonEmpty(deployments)
		? { kind: "read", target: { kind: "named", deployments } }
		: malformed(
				"grizzle drain takes its configuration file and either --all or the deployments to drain, at least one"
			)
}

/** Reads optional `--database-url <url>` (or `--database-url=<url>`) for `grizzle verify`. */
const readVerifyFlags = (
	args: ReadonlyArray<string>
): { readonly kind: "read"; readonly target: VerifyTarget } | Malformed => {
	let target: VerifyTarget = { kind: "env" }
	let left: ReadonlyArray<string> = args
	while (Arr.isReadonlyArrayNonEmpty(left)) {
		const [arg, ...after] = left
		const split = Str.startsWith("--")(arg) ? splitAt(arg, "=") : { kind: "whole" as const }
		const flag = split.kind === "split" ? split.left : arg
		if (flag !== "--database-url") {
			return malformed(
				`grizzle verify takes only --database-url <url> after its configuration, not ${jsonString(arg)}`
			)
		}
		if (target.kind === "url") {
			return malformed("grizzle verify takes --database-url at most once")
		}
		const [value, ...extra] = split.kind === "split" ? [split.right, ...after] : after
		if (value === undefined || value === "") {
			return malformed("--database-url takes a non-empty PostgreSQL connection URL")
		}
		if (!isNfc(value)) {
			return malformed("--database-url takes NFC text")
		}
		target = { kind: "url", databaseUrl: value }
		left = extra
	}
	return { kind: "read", target }
}

/** A command's name: the words it is written as and the arguments after them, or no command's. */
type Named =
	| {
			readonly kind: "named"
			readonly sub: Exclude<Command["kind"], "help">
			readonly words: string
			readonly args: ReadonlyArray<string>
	  }
	| { readonly kind: "unnamed" }

const namedOf = (name: string, after: ReadonlyArray<string>): Named => {
	switch (name) {
		case "generate":
		case "check":
		case "plan":
		case "drain":
		case "verify":
		case "ready":
			return { kind: "named", sub: name, words: name, args: after }
		case "grant-offer":
			return { kind: "named", sub: "grantOffer", words: "grant-offer", args: after }
		case "migrate": {
			const [next, ...rest] = after
			return next === "cross"
				? { kind: "named", sub: "migrateCross", words: "migrate cross", args: rest }
				: next === "new"
					? { kind: "named", sub: "migrateNew", words: "migrate new", args: rest }
					: { kind: "named", sub: "migrate", words: "migrate", args: after }
		}
		default:
			return { kind: "unnamed" }
	}
}

/** Reads the arguments after the program's own. */
export const parseCommand = (argv: ReadonlyArray<string>): Parsed => {
	if (argv.length === 1 && (argv[0] === "--help" || argv[0] === "-h")) {
		return { kind: "command", command: { kind: "help" } }
	}
	const [name, ...after] = argv
	if (name === undefined) {
		return malformed("no command; grizzle --help lists them")
	}
	const named = namedOf(name, after)
	if (named.kind === "unnamed") {
		return malformed(`no command ${jsonString(name)}; grizzle --help lists them`)
	}
	const { sub, words } = named
	const [config, ...rest] = named.args
	if (config === undefined || config === "" || Str.startsWith("-")(config)) {
		return malformed(`grizzle ${words} takes its configuration file`)
	}
	switch (sub) {
		case "generate":
		case "check":
		case "ready":
			return Arr.isArrayNonEmpty(rest)
				? malformed(
						`grizzle ${words} takes no argument after its configuration: ${Arr.join(rest, " ")}`
					)
				: { kind: "command", command: { kind: sub, config } }
		case "verify": {
			const read = readVerifyFlags(rest)
			return read.kind === "malformed"
				? read
				: { kind: "command", command: { kind: "verify", config, target: read.target } }
		}
		case "migrateNew": {
			const [migration, ...flags] = rest
			if (migration === undefined || !isMigrationName(migration)) {
				return malformed(
					"grizzle migrate new takes its configuration file and the migration's name (lowercase letters and digits in words joined by _ or -)"
				)
			}
			const stepped = readSteps(flags)
			if (stepped.kind === "malformed") {
				return stepped
			}
			const read = readDeclared("migrate new", stepped.rest)
			return read.kind === "malformed"
				? read
				: {
						kind: "command",
						command: {
							kind: "migrateNew",
							config,
							name: migration,
							declared: read.declared,
							steps: stepped.steps
						}
					}
		}
		case "migrate": {
			const read = readMigrateFlags(rest)
			return read.kind === "malformed"
				? read
				: {
						kind: "command",
						command: {
							kind: "migrate",
							config,
							lockWait: read.lockWait,
							output: read.output,
							drain: read.drain,
							target: read.target
						}
					}
		}
		case "migrateCross":
			return readCross(config, rest)
		case "drain": {
			const read = readDrainTarget(rest)
			return read.kind === "malformed"
				? read
				: { kind: "command", command: { kind: "drain", config, target: read.target } }
		}
		case "grantOffer":
			return readGrantOffer(config, rest)
		case "plan": {
			const stepped = readSteps(rest)
			if (stepped.kind === "malformed") {
				return stepped
			}
			const read = readDeclared("plan", stepped.rest)
			return read.kind === "malformed"
				? read
				: {
						kind: "command",
						command: { kind: "plan", config, declared: read.declared, steps: stepped.steps }
					}
		}
	}
}

/** `grant-offer`'s arguments after the configuration: `<consumer-root>` and `<consumer-installer>`. */
const readGrantOffer = (config: string, args: ReadonlyArray<string>): Parsed => {
	const refused = malformed(
		"grizzle grant-offer takes its configuration file, <consumer-root>, and <consumer-installer>"
	)
	if (args.length !== 2) {
		return refused
	}
	const [consumer, grantee] = args
	if (consumer === undefined || grantee === undefined) {
		return refused
	}
	if (!isNfc(consumer)) {
		return malformed(`grizzle grant-offer ${consumer}: names are NFC text`)
	}
	if (!isConsumerRootName(consumer)) {
		return malformed(
			`grizzle grant-offer ${jsonString(consumer)}: consumer root must be a valid Grizzle installation root identifier`
		)
	}
	if (!isNfc(grantee)) {
		return malformed(`grizzle grant-offer ${grantee}: names are NFC text`)
	}
	if (!isPgRoleName(grantee)) {
		return malformed(
			`grizzle grant-offer ${jsonString(grantee)}: consumer installer must be a valid non-empty PostgreSQL role identifier`
		)
	}
	return { kind: "command", command: { kind: "grantOffer", config, consumer, grantee } }
}

/** `migrate cross`'s arguments after the configuration: the installation's key, `--from <dir>`, then renames, replaced logins, empty targets and derived pairs. */
const readCross = (config: string, args: ReadonlyArray<string>): Parsed => {
	const refused = malformed(
		"grizzle migrate cross takes its configuration file, the installation's key, --from <v1 migrations directory>, and any --rename <v1 layer>=<layer>, --replaces <v1 login>=<login>, --empty <layer>.<relation> and --verify-derived <v1 schema>.<v1 table>=<next schema>.<next table>"
	)
	const [root, flag, from, ...rest] = args
	if (
		root === undefined ||
		Str.startsWith("-")(root) ||
		flag !== "--from" ||
		from === undefined ||
		from === ""
	) {
		return refused
	}
	if (!isNfc(root)) {
		return malformed(`${root}: names are NFC text`)
	}
	const renames: Array<{ readonly from: string; readonly to: string }> = []
	const logins: Array<{ readonly from: string; readonly to: string }> = []
	const emptyNext: Array<{ readonly layer: string; readonly relation: string }> = []
	const derivedPairs: Array<{
		readonly nextSchema: string
		readonly nextTable: string
		readonly v1Schema: string
		readonly v1Table: string
	}> = []
	const dotPair = (text: string): Split => {
		const parts = splitAt(text, ".")
		return parts.kind === "split" &&
			parts.left !== "" &&
			parts.right !== "" &&
			!Str.includes(".")(parts.right)
			? parts
			: { kind: "whole" }
	}
	for (let i = 0; i < rest.length; i += 2) {
		const named = rest[i]
		const value = rest[i + 1]
		if (value === undefined) {
			return refused
		}
		if (!isNfc(value)) {
			return malformed(`${named} ${value}: names are NFC text`)
		}
		if (named === "--empty") {
			const parts = dotPair(value)
			if (parts.kind === "whole") {
				return refused
			}
			emptyNext.push({ layer: parts.left, relation: parts.right })
			continue
		}
		const split = splitAt(value, "=")
		if (split.kind === "whole" || split.left === "" || split.right === "") {
			return refused
		}
		if (named === "--rename") {
			renames.push({ from: split.left, to: split.right })
		} else if (named === "--replaces") {
			logins.push({ from: split.left, to: split.right })
		} else if (named === "--verify-derived") {
			const v1 = dotPair(split.left)
			const next = dotPair(split.right)
			if (v1.kind === "whole" || next.kind === "whole") {
				return refused
			}
			derivedPairs.push({
				v1Schema: v1.left,
				v1Table: v1.right,
				nextSchema: next.left,
				nextTable: next.right
			})
		} else {
			return refused
		}
	}
	return {
		kind: "command",
		command: { kind: "migrateCross", config, root, from, renames, logins, emptyNext, derivedPairs }
	}
}

/**
 * `migrate new`'s `--step <key>=<module>` flags (`--step value` or `--step=value`), in the order written, each an
 * installation's key and a module path, and the other arguments, in order, for readDeclared.
 */
const readSteps = (
	args: ReadonlyArray<string>
):
	| {
			readonly kind: "read"
			readonly steps: ReadonlyArray<StepArgument>
			readonly rest: ReadonlyArray<string>
	  }
	| Malformed => {
	const steps: Array<StepArgument> = []
	const rest: Array<string> = []
	let left: ReadonlyArray<string> = args
	while (Arr.isReadonlyArrayNonEmpty(left)) {
		const [arg, ...after] = left
		const split = splitAt(arg, "=")
		const inline = split.kind === "split" && split.left === "--step"
		if (arg !== "--step" && !inline) {
			rest.push(arg)
			left = after
			continue
		}
		const [next, ...more] = after
		const value = inline ? split.right : next
		left = inline ? after : more
		const pair = value === undefined ? { kind: "whole" as const } : splitAt(value, "=")
		if (pair.kind === "whole" || pair.left === "" || pair.right === "") {
			return malformed("--step takes <key>=<module>")
		}
		steps.push({ root: pair.left, module: pair.right })
	}
	return { kind: "read", steps, rest }
}
