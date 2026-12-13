import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { utf8Length } from "@bjornpagen/grizzle-text/utf8"
import { Effect } from "effect"

/**
 * The name ledger: every name grizzle derives for an object it installs, held by the identity it names (core/identity.ts
 * Identity `canonical`), so an object keeps its name for its life and a name is never reused, even after its object is
 * gone. Readable names, no digest: a ledgered name is its identity's spelling (its segments joined by `_`), led by `__`
 * where it stands beside declared names, cut at a segment boundary to its namespace's bound, and given `_<n>` where
 * the spelling is taken in its namespace (n = 2, 3, ...: the least that leaves the whole name free).
 *
 * The ledger is the committed snapshot's alone (deploy/snapshot/types.ts SnapshotMembers `names`): `grizzle generate`
 * reads it from the committed snapshot and writes the one its compile leaves; no database table holds it and no folder
 * writes it. A compile names through the one Naming bound for it (withNaming), which mints from the ledger: an
 * allocating one (generate, check) names an identity the ledger does not hold, a frozen one (a served compile, under
 * the committed snapshot) refuses to, as a defect, since everything a served statement names is installed.
 *
 * Declared names and the names grizzle fixes (the singletons) are never ledgered: a declared name is its conversion,
 * and a fixed one is reserved in its namespace (fixedNames), so no allocation takes it.
 */

/**
 * The version of the identity encoding the ledger's keys are under (core/identity.ts `canonical`): a change of how an
 * identity encodes is a format change, which crosses every ledger by a rekey map (core/crossing.ts), never read under
 * another encoding.
 *
 * @formatConstant the identity encoding of a name ledger's keys
 */
export const identityEncoding = 1

/**
 * The longest identifier PostgreSQL keeps, in bytes, NAMEDATALEN less its terminating zero (core/identity.ts
 * maxIdentifierBytes, which reads the same constant).
 */
const identifierBytes = 63

/**
 * The longest name of an object PostgreSQL makes a type of (a table, a view, a composite type, a domain), whose array
 * type it names `_` and the name: one byte short of the longest identifier, so the array type's name is the whole name
 * led by `_`, never a clipped one (makeArrayTypeName, src/backend/catalog/pg_type.c, REL_19_0).
 */
const typeNameBytes = identifierBytes - 1

/** The lead of every ledgered name that stands beside declared names, which never start with `_`. */
const clientLead = "__"

/** The PostgreSQL catalog a schema-standing object's name is unique in: pg_class with pg_type, or pg_proc. */
export type SchemaCatalog = "relation" | "function"

/** The catalogs whose names PostgreSQL keeps unique per table or domain. */
export type BoundCatalog = "constraint" | "trigger" | "policy" | "column"

/**
 * The namespace a ledgered name is unique in (Neon a#1), each one PostgreSQL's or a coarser union of PostgreSQL's,
 * which is stricter and so safe:
 * - `internals`: the installation's internals schema, `grizzle_<root>`, which holds no declared name: no lead, its
 *   relations' bound typeNameBytes, its functions' identifierBytes.
 * - `client`: every client schema of the installation, as one pool: led by `__`.
 * - `bound`: one table's or domain's constraints, triggers, policies or columns, `on` the text of the relation or
 *   domain it is bound to: led by `__`.
 * - `key`: a primary key, unique or exclusion constraint, whose index takes its name: the constraint pool of `on` and
 *   the client relation pool at once, led by `__`, bound typeNameBytes.
 * - `index`: an index of its own, in the client relation pool, led by `__`.
 * - `role`: a role the installation sets aside while a migration renames logins, `on` the level whose roles it is
 *   among, led by `<level>___` (no declared role of the level starts with `_` after its `__`).
 * - `law`: a law's name, its id in the theory, led by `__`.
 * - `variable`: a variable of a rule judge's PL/pgSQL, led by `__` so it never meets a column it reads.
 */
export type Namespace =
	| { readonly kind: "internals"; readonly catalog: SchemaCatalog }
	| { readonly kind: "client"; readonly catalog: SchemaCatalog }
	| { readonly kind: "bound"; readonly catalog: BoundCatalog; readonly on: string }
	| { readonly kind: "key"; readonly on: string }
	| { readonly kind: "index" }
	| { readonly kind: "role"; readonly on: string }
	| { readonly kind: "law" }
	| { readonly kind: "variable" }

export const namespace = Object.freeze({
	internalsRelation: { kind: "internals", catalog: "relation" } as Namespace,
	internalsFunction: { kind: "internals", catalog: "function" } as Namespace,
	clientRelation: { kind: "client", catalog: "relation" } as Namespace,
	clientFunction: { kind: "client", catalog: "function" } as Namespace,
	index: { kind: "index" } as Namespace,
	bound: (catalog: BoundCatalog, on: string): Namespace => ({ kind: "bound", catalog, on }),
	key: (on: string): Namespace => ({ kind: "key", on }),
	role: (level: string): Namespace => ({ kind: "role", on: level }),
	law: { kind: "law" } as Namespace,
	variable: { kind: "variable" } as Namespace
})

/** A pool of names: one set PostgreSQL keeps unique, as `<catalog>` or `<catalog>:<scope>`. */
type Pool = string & { readonly __pool: true }

const pool = (text: string): Pool => text as Pool

/** The pools a namespace's name occupies, every one of which it must be free in. */
const poolsOf = (ns: Namespace): NonEmptyReadonlyArray<Pool> => {
	switch (ns.kind) {
		case "internals":
			return [pool(`internals.${ns.catalog}`)]
		case "client":
			return [pool(`client.${ns.catalog}`)]
		case "bound":
			return [pool(`${ns.catalog}:${ns.on}`)]
		case "key":
			return [pool(`constraint:${ns.on}`), pool("client.relation")]
		case "index":
			return [pool("client.relation")]
		case "role":
			return [pool(`role:${ns.on}`)]
		case "law":
		case "variable":
			return [pool(ns.kind)]
	}
}

/** The class of a pool, its scope aside: what a fixed name is reserved in, whatever the scope. */
const poolClass = (p: Pool): string => p.split(":")[0] ?? p

/** The lead of a namespace's names. */
const leadOf = (ns: Namespace): string => {
	switch (ns.kind) {
		case "internals":
			return ""
		case "role":
			return `${ns.on}___`
		default:
			return clientLead
	}
}

/** The bytes a namespace's name may take, its lead included. */
const boundOf = (ns: Namespace): number => {
	switch (ns.kind) {
		case "internals":
		case "client":
			return ns.catalog === "relation" ? typeNameBytes : identifierBytes
		case "key":
		case "index":
			return typeNameBytes
		case "bound":
		case "role":
		case "law":
		case "variable":
			return identifierBytes
	}
}

/**
 * The names grizzle fixes, each reserved in the pool class it stands in, so no ledgered name takes one: the
 * installation's singletons in its internals schema, no lead, and the objects of a fixed name bound to every table it
 * guards, led by `__`. The one registry of them: an identity of a fixed name names it from here (core/identity.ts).
 */
export const fixedNames = {
	sha256: "internals.relation",
	ledger: "internals.relation",
	ledger_pk: "internals.relation",
	ledger_files: "internals.relation",
	ledger_files_pk: "internals.relation",
	ledger_files_folder_fk: "constraint",
	ledger_head: "internals.relation",
	ledger_head_pk: "internals.relation",
	ledger_head_row_check: "constraint",
	ledger_head_folder_fk: "constraint",
	ledger_run: "internals.relation",
	ledger_run_pk: "internals.relation",
	sessions: "internals.relation",
	sessions_pk: "internals.relation",
	drift_proofs: "internals.relation",
	drift_proofs_pk: "internals.relation",
	judge_marker: "internals.relation",
	judge_secret: "internals.relation",
	live_secret: "internals.relation",
	refuse: "internals.function",
	borrow: "internals.function",
	borrow_escalating: "internals.function",
	borrow_counts: "internals.function",
	now: "internals.function",
	now_moved: "internals.function",
	lock_protocol: "internals.function",
	snapshot_guard: "internals.function",
	seal_session: "internals.function",
	enter_claims: "internals.function",
	claims: "internals.function",
	stamper: "internals.function",
	immutable: "internals.function",
	truncate_guard: "internals.function",
	founder: "internals.function",
	judge: "internals.function",
	recheck: "internals.function",
	instant: "column",
	target: "column",
	pid: "column",
	started: "column",
	secret: "column",
	ledger_file_name: "constraint",
	__clocked: "trigger",
	__clock_moved: "trigger",
	__immutable: "trigger",
	__truncate: "trigger",
	__sealed: "trigger",
	__judged: "trigger",
	__row_probe: "trigger",
	__capture_insert: "trigger",
	__capture_update: "trigger",
	__capture_delete: "trigger"
} as const

/** A name grizzle fixes (fixedNames). */
export type FixedName = keyof typeof fixedNames

/** Whether `name` is fixed in the pool `p` stands in. */
const isFixedIn = (name: string, p: Pool): boolean =>
	Object.hasOwn(fixedNames, name) && fixedNames[name as FixedName] === poolClass(p)

/** A live name of the ledger: what an identity installed is named, and in what namespace. */
export type LiveName =
	| { readonly kind: "named"; readonly name: string; readonly namespace: Namespace }
	| {
			readonly kind: "versioned"
			readonly name: string
			readonly namespace: Namespace
			/** The base its versions are spelled from, `<base>_v<n>`. */
			readonly base: string
			readonly version: number
			/** The digest of the function's whole definition this version installs (B4's definition digest). */
			readonly definition: string
	  }

/** A function version superseded while it stood, standing until the first breaking folder drops it, or dropped. */
export interface Superseded {
	readonly kind: "superseded"
	readonly name: string
	readonly namespace: Namespace
	/** The argument types a DROP FUNCTION of it names. */
	readonly signature: string
	readonly state: "standing" | "dropped"
}

/** A name no live identity holds and no allocation takes again: its object is gone, or a version it was superseded. */
export type Retired =
	| { readonly kind: "gone"; readonly name: string; readonly namespace: Namespace }
	| Superseded

/** The ledger as a committed snapshot records it (SnapshotMembers `names`). */
export interface NameLedger {
	readonly encoding: number
	/** Each live identity, by its canonical encoding, in code point order of the key. */
	readonly live: Readonly<Record<string, LiveName>>
	readonly retired: ReadonlyArray<Retired>
}

/** The ledger of nothing: a fresh installation's. */
export const emptyLedger: NameLedger = { encoding: identityEncoding, live: {}, retired: [] }

/** How an identity's identifier is had (core/identity.ts mint): ledgered, versioned, or a migration's temporary. */
export type LedgerPlace =
	| { readonly form: "ledgered"; readonly namespace: Namespace }
	| { readonly form: "versioned"; readonly namespace: Namespace; readonly first: FirstVersion }
	| { readonly form: "temporary"; readonly namespace: Namespace }

/**
 * What an addressed function's first version is named: allocated from its spelling as any ledgered name, or the name
 * grizzle fixes for it (a singleton's, `judge`, `borrow`), which that identity alone takes; its later versions are
 * `<first>_v<n>` alike.
 */
export type FirstVersion = { readonly kind: "spelled" } | { readonly kind: "fixed"; readonly name: FixedName }

/** What an identity asks the Naming for: its canonical encoding, its spelling's segments, and how it is named. */
export interface NameRequest {
	readonly canonical: string
	readonly segments: ReadonlyArray<string>
	readonly display: string
	readonly place: LedgerPlace
}

/**
 * `segments` joined by `_`, cut at a segment boundary to `budget` bytes, the first segment cut to the budget itself
 * where it alone is longer (Neon a#9: never empty, a cut never inside a later segment). A segment is ASCII letters,
 * digits or `_` (core/identity.ts nameSegments), one byte a character.
 */
export const cutSpelling = (segments: ReadonlyArray<string>, budget: number): string => {
	const kept: Array<string> = []
	let bytes = 0
	for (const segment of segments) {
		const next = kept.length === 0 ? segment.length : bytes + 1 + segment.length
		if (next > budget) {
			return kept.length === 0 ? segment.slice(0, budget) : kept.join("_")
		}
		kept.push(segment)
		bytes = next
	}
	return kept.join("_")
}

type Mode = "allocating" | "frozen"

/**
 * One compile's naming: the ledger it starts from, every name it has given, and the pools' occupancy. Bound by
 * withNaming; core/identity.ts mint captures it, and an identity's identifier is had from it on first read.
 */
export class Naming {
	readonly #mode: Mode
	readonly #encoding: number
	/** The ledger's live names, which a read moves into `#read`. */
	readonly #before: ReadonlyMap<string, LiveName>
	/** The live names of this compile: each identity whose identifier it read, in order of first read. */
	readonly #read = new Map<string, LiveName>()
	readonly #retired: Array<Retired>
	/** Every name taken, by pool: the ledger's live and retired names, and each one given since. */
	readonly #taken = new Map<Pool, Set<string>>()

	private constructor(mode: Mode, ledger: NameLedger) {
		if (ledger.encoding !== identityEncoding) {
			defect(
				`a name ledger of identity encoding ${identityEncoding}, read where its crossing rekeys it; it is of ${ledger.encoding}`
			)
		}
		this.#mode = mode
		this.#encoding = ledger.encoding
		this.#before = new Map(Object.entries(ledger.live))
		this.#retired = [...ledger.retired]
		for (const live of this.#before.values()) {
			this.#take(live.namespace, live.name)
		}
		for (const r of this.#retired) {
			this.#take(r.namespace, r.name)
		}
	}

	/** A naming that names every identity the ledger does not hold: generate's and check's. */
	static allocating(ledger: NameLedger): Naming {
		return new Naming("allocating", ledger)
	}

	/** A naming that reads the ledger alone: a served compile's, under its committed snapshot. */
	static frozen(ledger: NameLedger): Naming {
		return new Naming("frozen", ledger)
	}

	/** An allocating naming over the empty ledger: a fresh installation's, and a test's. */
	static fresh(): Naming {
		return Naming.allocating(emptyLedger)
	}

	#poolSet(p: Pool): Set<string> {
		let set = this.#taken.get(p)
		if (set === undefined) {
			set = new Set()
			this.#taken.set(p, set)
		}
		return set
	}

	#take(ns: Namespace, name: string): void {
		for (const p of poolsOf(ns)) {
			this.#poolSet(p).add(name)
		}
	}

	#free(ns: Namespace, name: string): boolean {
		return poolsOf(ns).every(
			(p) => !isFixedIn(name, p) && !(this.#taken.get(p)?.has(name) ?? false)
		)
	}

	/**
	 * A free name of `ns` spelled from `segments` with the suffix `suffixOf(n)` for n = 1, 2, ...: the spelling cut to
	 * the room the suffix leaves, the first n whose whole name is free in every pool the namespace occupies.
	 */
	#allocate(
		ns: Namespace,
		segments: ReadonlyArray<string>,
		suffixOf: (n: number) => string,
		from: number
	): string {
		const lead = leadOf(ns)
		const budget = boundOf(ns) - utf8Length(lead)
		for (let n = from; ; n++) {
			const suffix = suffixOf(n)
			const room = budget - suffix.length
			if (room < 1) {
				defect(`a ledgered name of ${lead}${segments.join("_")} within ${boundOf(ns)} bytes`)
			}
			const name = `${lead}${cutSpelling(segments, room)}${suffix}`
			if (this.#free(ns, name)) {
				this.#take(ns, name)
				return name
			}
		}
	}

	/** The name of `request`, an identity minted while this naming was bound: its live one, or one given now. */
	nameOf(request: NameRequest): string {
		const { canonical, place } = request
		const read = this.#read.get(canonical)
		if (read !== undefined) {
			return read.name
		}
		if (place.form === "temporary") {
			if (this.#mode === "frozen") {
				defect(`no temporary ${request.display} is named in a frozen naming`)
			}
			return this.#allocate(place.namespace, request.segments, (n) => (n === 1 ? "" : `_${n}`), 1)
		}
		const before = this.#before.get(canonical)
		if (before !== undefined) {
			this.#read.set(canonical, before)
			return before.name
		}
		if (this.#mode === "frozen") {
			defect(`the committed name ledger names ${request.display} (${canonical}): it is installed`)
		}
		if (place.form === "versioned") {
			defect(
				`${request.display} named by its version (Naming.version) before its identifier is read`
			)
		}
		const name = this.#allocate(
			place.namespace,
			request.segments,
			(n) => (n === 1 ? "" : `_${n}`),
			1
		)
		this.#read.set(canonical, { kind: "named", name, namespace: place.namespace })
		return name
	}

	/**
	 * The name of the addressed function `request` whose whole definition digests to `definition` (D6): the live
	 * version's where its definition is equal; else the live version superseded, standing, and the next version
	 * allocated, `<base>_v<n>` (the first version unsuffixed). `signature` is the argument types a DROP of it names.
	 */
	version(request: NameRequest, definition: string, signature: string): string {
		const { canonical, place } = request
		if (place.form !== "versioned") {
			return defect(`${request.display} minted versioned`)
		}
		const read = this.#read.get(canonical)
		if (read !== undefined) {
			if (read.kind !== "versioned" || read.definition !== definition) {
				defect(`one definition of ${request.display} in one compile`)
			}
			return read.name
		}
		const before = this.#before.get(canonical)
		if (before !== undefined && before.kind === "versioned" && before.definition === definition) {
			this.#read.set(canonical, before)
			return before.name
		}
		if (this.#mode === "frozen") {
			defect(
				`the committed name ledger names ${request.display} at its definition: it is installed`
			)
		}
		if (before === undefined) {
			const name =
				place.first.kind === "fixed"
					? place.first.name
					: this.#allocate(place.namespace, request.segments, (n) => (n === 1 ? "" : `_${n}`), 1)
			this.#read.set(canonical, {
				kind: "versioned",
				name,
				namespace: place.namespace,
				base: name,
				version: 1,
				definition
			})
			return name
		}
		if (before.kind !== "versioned") {
			defect(`${request.display} ledgered as a versioned function`)
		}
		this.#retired.push({
			kind: "superseded",
			name: before.name,
			namespace: before.namespace,
			signature,
			state: "standing"
		})
		const name = this.#allocate(
			place.namespace,
			[before.base.slice(leadOf(place.namespace).length)],
			(n) => `_v${n}`,
			before.version + 1
		)
		const version = Number(name.slice(name.lastIndexOf("_v") + 2))
		this.#read.set(canonical, {
			kind: "versioned",
			name,
			namespace: place.namespace,
			base: before.base,
			version,
			definition
		})
		return name
	}

	/** Every superseded function version still standing, which the first breaking folder drops. */
	standing(): ReadonlyArray<Superseded> {
		return this.#retired.filter(
			(r): r is Superseded => r.kind === "superseded" && r.state === "standing"
		)
	}

	/** Records the standing superseded version `name` dropped by the folder being drafted. */
	dropped(name: string): void {
		const at = this.#retired.findIndex((r) => r.kind === "superseded" && r.name === name)
		const was = this.#retired[at]
		if (was === undefined || was.kind !== "superseded" || was.state !== "standing") {
			defect(`a standing superseded version named ${name}`)
		}
		this.#retired[at] = { ...was, state: "dropped" }
	}

	/**
	 * The ledger this compile leaves: each identity whose identifier it read live, every live identity of the ledger it
	 * started from that it did not read retired (its object is gone), and every retired name kept.
	 */
	ledger(): NameLedger {
		const gone: Array<Retired> = []
		for (const [canonical, live] of this.#before) {
			if (!this.#read.has(canonical)) {
				gone.push({ kind: "gone", name: live.name, namespace: live.namespace })
			}
		}
		const keys = [...this.#read.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
		return {
			encoding: this.#encoding,
			live: Object.fromEntries(keys.map((k) => [k, this.#read.get(k) as LiveName])),
			retired: [...this.#retired, ...gone]
		}
	}
}

let bound: Naming | undefined

/**
 * Runs `run` with `naming` bound: every identity minted while it runs is named by it. One synchronous compile and its
 * diff; a binding never spans an await, and a nested binding restores the outer one when it ends.
 */
export const withNaming = <A>(naming: Naming, run: () => A): A => {
	const outer = bound
	bound = naming
	try {
		return run()
	} finally {
		bound = outer
	}
}

/** The naming bound now (withNaming), which mint captures; undefined outside every binding. */
export const boundNaming = (): Naming | undefined => bound

/**
 * `effect` run with `naming` bound (withNaming) from its start to its end, however it ends: a command's compile and
 * draft, which an Effect sequences. Its steps run one after another, so no other compile is bound between them; a
 * binding never spans two concurrent compiles.
 */
export const namedEffect = <A, E, R>(
	naming: Naming,
	effect: Effect.Effect<A, E, R>
): Effect.Effect<A, E, R> =>
	Effect.acquireUseRelease(
		Effect.sync(() => {
			const outer = bound
			bound = naming
			return outer
		}),
		() => effect,
		(outer) =>
			Effect.sync(() => {
				bound = outer
			})
	)
