/**
 * A QTI-shaped installation drafted before installation keys, holding data, and what the V1 property
 * (v1-adoption.test.ts) and its neighbours (the failure matrix, the privilege tier) read of it.
 *
 * The installation is PS-1280's timeback installation in shape, synthetic in content: three levels over one root, the
 * root's schema its installation's name before keys (its migrations directory's, its ledger's schema), a closed roster,
 * a closed relation, a unit-local mutable relation with a CHECK reading the closed one, a relation of the second level
 * referencing the root's, a stored derived relation of the top level with a CHECK over it, and the five logins the QTI
 * service runs, `timeback_reader_app`, `timeback_scan_app`, `timeback_writer_app`, `timeback_metadata_app` and
 * `timeback_loader_app`, each over a role of its own, every role under an allocated role prefix, as PS-1280's are under
 * `timeback` (`<prefix>__<top level>__<login>`). It is installed at a grizzle commit that drafted keyless snapshots
 * (keylessPins) by that commit's own command line, in a tree of it (test/support/pg/migrate/previous.ts), and populated
 * there; installedAtPin returns where it stands and what it holds.
 *
 * Its key under V1 is its root level's schema, which its sealed record names: the allocated name `<key>`, which is also
 * its migrations directory's name and its root level's declared name. V1 states the same model under that key
 * (adoptedModel), each login renamed by a declared rename (loginRenames), never inferred.
 */
import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import { assert } from "@bjornpagen/testing/assert"
import {
	Array as Arr,
	Context,
	Effect,
	FileSystem,
	Formatter,
	Option,
	Order,
	Record as Rec,
	type Scope
} from "effect"
import type { PlatformError } from "effect"
import type { ChildProcessSpawner } from "effect/process"
import type { InstallationModule } from "#adapter/types/config.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { jsonText } from "#compiler/core/trusted.ts"
import { Logic, Num } from "#compiler/public/compute.ts"
import { closedId, int4, numeric } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import {
	check,
	closed,
	contained,
	derived,
	login,
	mutable,
	on,
	relation,
	role,
	schema,
	unit,
	wholeEntriesOf,
	wholeWritesOf
} from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { workload } from "#compiler/public/workload.ts"
import { repoRoot } from "#test/support/files.ts"
import {
	type BinRun,
	type ConfigSpec,
	configName,
	ownerOn,
	workspace
} from "#test/support/pg/cli/support.ts"
import {
	treeAt,
	treeBin,
	treeWorkspace,
	writeTreeConfig
} from "#test/support/pg/migrate/previous.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * grizzle 2248ec04: qti-pie T1 1e9f4c6a's vendor/grizzle, the commit PS-1280's timeback installation was drafted and
 * migrated at (L' d15bb02d to T1 565d1915, 12 Dec). Its snapshot is of format 14:ba4b9a81, one crossing before
 * lastKeylessPin's.
 */
export const t1Pin = "2248ec0478533597a0b77370a3ed01324da669e2"

/**
 * grizzle 11b84f98: main's last commit before installation keys, whose snapshot (format 14:2508bc41) qti-pie TRAIN-D's
 * qti-history holds and the V1 spec ref be7369ee read as the snapshot of installation `undefined`.
 */
export const lastKeylessPin = "11b84f98c7329bb63c91b2146331de2c2e95e95b"

/** Every grizzle commit an installation holding data was drafted at before keys, that V1 adopts. */
export const keylessPins = [t1Pin, lastKeylessPin] as const

/** A commit of keylessPins. */
export type KeylessPin = (typeof keylessPins)[number]

/**
 * `grizzle migrate`'s arguments at each keylessPins commit: 11b84f98's migrate requires the lock wait it gives a
 * folder's locks (`--lock-wait <seconds>`), none here, as every test's run holds no stray session over the installation's
 * tables; 2248ec04's takes no such flag.
 */
export const pinnedMigrate: { readonly [P in KeylessPin]: ReadonlyArray<string> } = {
	[t1Pin]: ["migrate"],
	[lastKeylessPin]: ["migrate", "--lock-wait", "0"]
}

/** The QTI service's five logins as PS-1280 names them, each with the role it holds alone, whether that role reads or
 * writes, and V1's name for it. */
export const timebackLogins = [
	{ before: "timeback_reader_app", after: "reader_app", role: "reader", access: "reads" },
	{ before: "timeback_scan_app", after: "scan_app", role: "scan", access: "reads" },
	{ before: "timeback_writer_app", after: "writer_app", role: "writer", access: "writes" },
	{ before: "timeback_metadata_app", after: "metadata_app", role: "metadata", access: "writes" },
	{ before: "timeback_loader_app", after: "loader_app", role: "loader", access: "writes" }
] as const

/** The declared renames of the five logins, `--rename @<before>=@<after>`, as `grizzle generate` takes them. */
export const loginRenames: ReadonlyArray<string> = Arr.flatMap(timebackLogins, (l) => [
	"--rename",
	`@${l.before}=@${l.after}`
])

/**
 * The installation's levels by the key `key`: its root's declared name is the key, as its schema was before keys; the
 * two above it are named as PS-1280's are, by words of their own, short enough that each login's role under an
 * allocated prefix (`<prefix>__lists__<login>`) fits PostgreSQL's 63 bytes.
 */
export const levelsOf = (key: string): Levels => ({ root: key, traits: "traits", lists: "lists" })

/** An installation's three levels by their declared names. */
export interface Levels {
	readonly root: string
	readonly traits: string
	readonly lists: string
}

/**
 * How the installation's levels are named across the adoption: `kept`, the same declared names at the pin and at V1
 * (levelsOf); or `approved map`, PS-1280's shape under QTI-V1-NAMES, each level renamed by a declared rename
 * (`--rename %Old=%New`, levelRenames): the root, the key at the pin, as `content` (Qti to Content, `qti` to
 * `qti_content`); `<key>_traits` as `traits` (QtiTraits to Traits, whose schema `<key>_traits` is the same name before
 * and after); and `timeback_lists` as `lists` (TimebackLists to Lists, `timeback_lists` to `<key>_lists`).
 */
export const namings = ["kept", "approved map"] as const

/** A naming of namings. */
export type Naming = (typeof namings)[number]

/** The levels' declared names at the pin, under `naming`. */
export const pinnedLevels = (key: string, naming: Naming): Levels => {
	switch (naming) {
		case "kept":
			return levelsOf(key)
		case "approved map":
			return { root: key, traits: `${key}_traits`, lists: "timeback_lists" }
	}
}

/** The levels' declared names at V1, under `naming`. */
export const adoptedLevels = (key: string, naming: Naming): Levels => {
	switch (naming) {
		case "kept":
			return levelsOf(key)
		case "approved map":
			return { root: "content", traits: "traits", lists: "lists" }
	}
}

/** The declared level renames `naming` takes (`--rename %<pin>=%<V1>`), none where a level keeps its name. */
export const levelRenames = (key: string, naming: Naming): ReadonlyArray<string> => {
	const before = pinnedLevels(key, naming)
	const after = adoptedLevels(key, naming)
	return Arr.flatMap(["root", "traits", "lists"] as const, (level) =>
		before[level] === after[level] ? [] : ["--rename", `%${before[level]}=%${after[level]}`]
	)
}

/**
 * The model's schema module under `key` as every keylessPins commit spells it, under PS-1280's login names: it exports
 * `installations`, the top level and the five logins, as writeTreeConfig's configuration reads it. adoptedModel is the
 * same model as this grizzle states it, under V1's login names.
 */
export const pinnedText = (key: string): string => pinnedTextOf(levelsOf(key))

/** The model's schema module (pinnedText) with its levels declared as `levels`. */
export const pinnedTextOf = (levels: Levels): string => `import * as g from "@bjornpagen/grizzle"
const ItemId = g.str.regex("^it_[a-z0-9]{1,32}$")
export const Kind = g.closed.unordered("Kind", ["choice", "text"])
export const Item = g.relation(
	"Item",
	{ id: ItemId, kind: g.closedId(Kind), weight: g.numeric, step: g.numeric },
	["id"]
)
export const Heft = g.closed.relation("Heft", { kind: g.closedId(Kind), w: g.int4 }, ["kind"], [
	{ kind: "choice", w: 1 },
	{ kind: "text", w: 2 }
])
const root = g.schema(${jsonText(levels.root)}, [Kind, Heft, Item], [
	g.unit("Item", { id: ItemId }, "keyed"),
	g.mutable(Item),
	g.check("Heavy", Item, (r) => g.Logic.ge(Heft.at("w", r.kind), 1))
])
export const Note = g.relation("Note", { item: ItemId, text: g.str.regex("^[a-z]{1,16}$") }, ["item"])
const traits = g.schema.extend([root], ${jsonText(levels.traits)}, [Note], [
	g.contained(g.on(Note, "item"), g.on(Item, "id"))
])
const weights = g.query(traits).rule((r) => {
	const { id, weight, step } = g.v(Item, "item")
	return r.match(Item, { id, weight, step }).find({ id, weight, step })
})
export const Weights = g.derived("Weights", weights)
export const Steep = g.derived(
	"Steep",
	g.query(traits).rule((r) => {
		const { id, weight, step } = g.v(Item, "item")
		return r.match(Item, { id, weight, step }).where(g.Logic.ge(weight, step)).find({ id, weight })
	})
)
export const top = g.schema.extend([traits], ${jsonText(levels.lists)}, [Weights, Steep], [
	g.check("Bounded", Weights, (w) => g.Logic.ge(g.Num.round(w.weight, 0), g.Num.trunc(w.step, 0)))
])
const scaled = g.query(top).rule((r) => {
	const { id, weight, step } = g.v(Item, "item")
	return r
		.match(Item, { id, weight, step })
		.where(
			g.Logic.eq(g.Num.round(weight, 0), g.param("rounded", g.numeric)),
			g.Logic.eq(g.Num.trunc(step, 0), g.param("cut", g.numeric))
		)
		.find({ id, bucket: g.Logic.when(g.Num.nonzero(step), (k) => g.Num.mod(weight, k), weight) })
})
const weighed = g.query(top).rule((r) => {
	const { weight } = g.v(Steep, "steep")
	return r.match(Steep, { id: g.param("id", ItemId), weight }).find({ weight })
})
const reads = { writes: {}, contexts: [], scope: {} }
const writes = { writes: g.wholeWritesOf(top), contexts: [], scope: {} }
const sla = { millis: 600_000 }
${Arr.join(
	Arr.map(
		timebackLogins,
		(l) =>
			`const ${l.role} = g.login(top, ${jsonText(l.before)}, [g.role(top, ${jsonText(l.role)}, g.wholeEntriesOf(top), ${l.access === "reads" ? "reads" : "writes"})], { connections: 10, sla, workload: ${l.role === "reader" ? "[g.workload(top, { item: Item, scaled, weighed })]" : "[]"} })`
	),
	"\n"
)}
export const installations = { schemas: [top], logins: [${Arr.join(
	Arr.map(timebackLogins, (l) => l.role),
	", "
)}] }
`

/**
 * The model under `key` as this grizzle states it (pinnedText's, under V1's login names): the module of the
 * installation of `key`, its top level and its five logins.
 */
export const adoptedModel = (key: string): InstallationModule => adoptedModelOf(levelsOf(key))

/**
 * The model as this grizzle states it with its levels declared as `levels`: its top level and each of its five logins
 * by its role (timebackLogins), each typed by what it serves; the names are V1's (timebackLogins `after`).
 */
export const adoptedBuilt = (levels: Levels) => {
	const ItemId = str.regex("^it_[a-z0-9]{1,32}$")
	const Kind = closed.unordered("Kind", ["choice", "text"])
	const Item = relation(
		"Item",
		{ id: ItemId, kind: closedId(Kind), weight: numeric, step: numeric },
		["id"]
	)
	const Heft = closed.relation(
		"Heft",
		{ kind: closedId(Kind), w: int4 },
		["kind"],
		[
			{ kind: "choice", w: 1 },
			{ kind: "text", w: 2 }
		]
	)
	const root = schema(
		levels.root,
		[Kind, Heft, Item],
		[
			unit("Item", { id: ItemId }, "keyed"),
			mutable(Item),
			check("Heavy", Item, (r) => Logic.ge(Heft.at("w", r.kind), 1))
		]
	)
	const Note = relation("Note", { item: ItemId, text: str.regex("^[a-z]{1,16}$") }, ["item"])
	const traits = schema.extend(
		[root],
		levels.traits,
		[Note],
		[contained(on(Note, "item"), on(Item, "id"))]
	)
	const weights = query(traits).rule((r) => {
		const { id, weight, step } = v(Item, "item")
		return r.match(Item, { id, weight, step }).find({ id, weight, step })
	})
	const Weights = derived("Weights", weights)
	const Steep = derived(
		"Steep",
		query(traits).rule((r) => {
			const { id, weight, step } = v(Item, "item")
			return r.match(Item, { id, weight, step }).where(Logic.ge(weight, step)).find({ id, weight })
		})
	)
	const top = schema.extend(
		[traits],
		levels.lists,
		[Weights, Steep],
		[check("Bounded", Weights, (w) => Logic.ge(Num.round(w.weight, 0), Num.trunc(w.step, 0)))]
	)
	const scaled = query(top).rule((r) => {
		const { id, weight, step } = v(Item, "item")
		return r
			.match(Item, { id, weight, step })
			.where(
				Logic.eq(Num.round(weight, 0), param("rounded", numeric)),
				Logic.eq(Num.trunc(step, 0), param("cut", numeric))
			)
			.find({ id, bucket: Logic.when(Num.nonzero(step), (k) => Num.mod(weight, k), weight) })
	})
	const weighed = query(top).rule((r) => {
		const { weight } = v(Steep, "steep")
		return r.match(Steep, { id: param("id", ItemId), weight }).find({ weight })
	})
	const sla = { millis: 600_000 }
	const reads = { writes: {}, contexts: [], scope: {} }
	const writes = { writes: wholeWritesOf(top), contexts: [], scope: {} }
	return {
		schema: top,
		reader: login(top, "reader_app", [role(top, "reader", wholeEntriesOf(top), reads)], {
			connections: 10,
			sla,
			workload: [workload(top, { item: Item, scaled, weighed })]
		}),
		scan: login(top, "scan_app", [role(top, "scan", wholeEntriesOf(top), reads)], {
			connections: 10,
			sla,
			workload: []
		}),
		writer: login(top, "writer_app", [role(top, "writer", wholeEntriesOf(top), writes)], {
			connections: 10,
			sla,
			workload: []
		}),
		metadata: login(top, "metadata_app", [role(top, "metadata", wholeEntriesOf(top), writes)], {
			connections: 10,
			sla,
			workload: []
		}),
		loader: login(top, "loader_app", [role(top, "loader", wholeEntriesOf(top), writes)], {
			connections: 10,
			sla,
			workload: []
		})
	}
}

/**
 * The model as this grizzle states it with its levels declared as `levels`: the module of its installation, its top
 * level and its five logins (adoptedBuilt's, in timebackLogins' order).
 */
export const adoptedModelOf = (levels: Levels): InstallationModule => {
	const built = adoptedBuilt(levels)
	const logins = [built.reader, built.scan, built.writer, built.metadata, built.loader]
	return { schema: built.schema, logins }
}

/**
 * The model's reader login, `reader_app`, as this grizzle states it under `key` (levels kept), typed with its workload,
 * `item` and `scaled`, so a Db over it is typed by what it serves; built as adoptedModel builds it.
 */
export const adoptedReader = (key: string) => adoptedBuilt(levelsOf(key)).reader

/**
 * The harness's configuration as a keylessPins commit states it (previous.ts Tree): the plan advice QTI runs under,
 * `absent`, and its connection whole, its credential's password and each login's sign-in wrapped again as that
 * commit's, in the prefixed role space of `prefix`, as PS-1280's installation is under `timeback`.
 */
const pinnedMembers = (prefix: string): ReadonlyArray<string> => [
	"\tmigrations: base.migrations,",
	`\trolePrefixBytes: ${Buffer.byteLength(prefix, "utf8")},`,
	'\tplanAdvice: "absent",',
	"\tconnection: Effect.map(base.connection, (c) => {",
	"\t\tconst { credential, ...transport } = c.transport",
	"\t\treturn {",
	"\t\t\tdriver: c.driver,",
	"\t\t\ttransport: {",
	"\t\t\t\t...transport,",
	'\t\t\t\tcredential: credential.kind === "password" ? { kind: "password", password: (role) => Effect.map(credential.password(role), own) } : credential',
	"\t\t\t},",
	"\t\t\tdatabase: c.database,",
	`\t\t\troleSpace: { kind: "prefixed", prefix: ${jsonText(prefix)} },`,
	"\t\t\trole: c.role,",
	'\t\t\tsignIn: (role) => Effect.map(c.signIn(role), (s) => (s.kind === "password" ? { ...s, password: own(s.password) } : s))',
	"\t\t}",
	"\t}),"
]

/** The spec every workspace's harness base is built from: the database's migration identity; the fixture it names is
 * the harness's own, whose installations no configuration here reads. */
const specOn = (key: string, substrate: Context.Service.Shape<typeof Substrate>): ConfigSpec => ({
	schemas: [{ name: key, fixture: "ledger" }],
	connection: ownerOn(substrate.cluster, substrate.database)
})

/** An item's facts, each lawful under Bounded: its weight rounds to no less than its step truncates to. */
export interface ItemFact {
	readonly id: string
	readonly kind: "choice" | "text"
	readonly weight: string
	readonly step: string
}

/** What a case writes into the installation at its pin: nothing, or items of both kinds and a note on one. */
export const populations = ["no rows", "rows in every level"] as const

/** A population of populations. */
export type Population = (typeof populations)[number]

/** The items and notes of each population. */
export const rowsOf: {
	readonly [P in Population]: {
		readonly items: ReadonlyArray<ItemFact>
		readonly notes: ReadonlyArray<{ readonly item: string; readonly text: string }>
	}
} = {
	"no rows": { items: [], notes: [] },
	"rows in every level": {
		items: [
			{ id: "it_0", kind: "text", step: "8.26", weight: "55.76" },
			{ id: "it_1", kind: "choice", step: "53.51", weight: "139.15" },
			{ id: "it_2", kind: "choice", step: "1", weight: "1" }
		],
		notes: [{ item: "it_1", text: "kept" }]
	}
}

/**
 * The installation as its pin left it: its key (its root level's schema, its migrations directory's name), the role
 * prefix it is under, the pin, the workspace of that pin's tree it was drafted in, whose `migrations/<key>` it
 * committed, and the population written into it.
 */
export interface InstalledAtPin {
	readonly pin: KeylessPin
	readonly key: string
	readonly prefix: string
	readonly tree: string
	readonly workspace: string
	readonly population: Population
}

/** Runs `argv` over the configuration of the workspace `ws` of the grizzle tree at `root`; a non-zero exit fails. */
export const ranOk = (
	root: string,
	ws: string,
	argv: ReadonlyArray<string>,
	what: string,
	caFile: string
) =>
	Effect.flatMap(treeBin(root, ws, argv, caFile), (r) =>
		Effect.sync(() => {
			assert.equal(r.status, 0, `${what}: grizzle ${Arr.join(argv, " ")}: ${r.stderr}${r.stdout}`)
			return r
		})
	)

/** Runs `argv` and returns whatever it ended with. */
export const ran = (
	root: string,
	ws: string,
	argv: ReadonlyArray<string>,
	caFile: string
): Effect.Effect<BinRun, PlatformError.PlatformError, ChildProcessSpawner.ChildProcessSpawner> =>
	treeBin(root, ws, argv, caFile)

/**
 * An installation key of lowercase letters alone, unique as the substrate's allocation it is spelled from: a key before
 * keys was its root level's schema, which a keyless pin derived from the root's declared name by splitting it at every
 * change between letters and digits, so only a name of letters alone is its own schema there and a key here. The
 * allocation is spelled by a prefix-free code (a letter but `z` as itself, `z` as `zz`, a digit d as `z` and the d-th
 * letter), so two allocations spell two keys. Every role the key leads, which V1's renames give the installation's
 * logins and roles, is dropped with what it owns when the case's scope closes, as the allocation's own are.
 */
const spelled: Readonly<Record<string, string>> = {
	z: "zz",
	...Rec.fromEntries(Arr.map(Arr.range(0, 9), (d) => [`${d}`, `z${"abcdefghij"[d]}`]))
}

/** (letterKey's code, above.) */
export const letterKey = (label: string) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const allocated = yield* substrate.schema({ create: false, label })
		const key = Arr.join(
			Arr.map(Array.from(allocated), (ch) => Option.getOrElse(Rec.get(spelled, ch), () => ch)),
			""
		)
		yield* Effect.addFinalizer(() =>
			Effect.orDie(
				Effect.gen(function* () {
					for (const role of yield* rolesLedBy(key)) {
						yield* substrate.admin.query(`DROP OWNED BY ${quoteIdent(role)} CASCADE`, [])
						yield* substrate.admin.query(`DROP ROLE ${quoteIdent(role)}`, [])
					}
				})
			)
		)
		return key
	})

/**
 * The installation drafted and migrated at `pin` by that commit's command line in a tree of it, in the case's database,
 * under an allocated key and role prefix, then populated by `population` as the database's superuser (each value the
 * type the pin gave its column; a kind by its code in the roster's order).
 */
export const installedAtPin = (pin: KeylessPin, population: Population) =>
	installedAtPinNamed(pin, population, "kept")

/** The installation (installedAtPin) with its levels declared as `naming` names them at the pin (pinnedLevels). */
export const installedAtPinNamed = (pin: KeylessPin, population: Population, naming: Naming) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const caFile = substrate.cluster.tls.caFile
		const key = yield* letterKey("adopt")
		const prefix = yield* substrate.schema({ create: false, label: "prefix" })
		const tree = yield* treeAt(pin, pinnedMembers(prefix))
		const ws = yield* treeWorkspace(tree, "adopt")
		const levels = pinnedLevels(key, naming)
		yield* writeTreeConfig(tree, ws, specOn(key, substrate), pinnedTextOf(levels))
		yield* ranOk(tree.root, ws, ["generate"], `at ${pin}`, caFile)
		yield* ranOk(tree.root, ws, pinnedMigrate[pin], `at ${pin}`, caFile)
		yield* populated(levels, population)
		const installed: InstalledAtPin = {
			pin,
			key,
			prefix,
			tree: tree.root,
			workspace: ws,
			population
		}
		return installed
	})

/** The column of `table` in `schema` whose name is `field` or ends in `_<field>`: how every keyless pin names a field. */
const columnOf = (schema: string, table: string, field: string) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const rows = yield* substrate.admin.queryValues(
			`SELECT a.attname::pg_catalog.text FROM pg_catalog.pg_attribute AS a WHERE a.attrelid = pg_catalog.to_regclass($1) AND a.attnum > 0 AND NOT a.attisdropped AND (a.attname = $2 OR a.attname LIKE '%\\_' || $2) ORDER BY 1`,
			[`${quoteIdent(schema)}.${quoteIdent(table)}`, field]
		)
		assert.equal(
			rows.length,
			1,
			`one column of ${field} in ${schema}.${table}: ${Formatter.format(rows)}`
		)
		return String(defined(rows[0], "the column")[0])
	})

/** The one table of `schema` named `name` or ending in `_<name>`. */
const tableOf = (schema: string, name: string) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const rows = yield* substrate.admin.queryValues(
			`SELECT c.relname::pg_catalog.text FROM pg_catalog.pg_class AS c WHERE c.relnamespace = pg_catalog.to_regnamespace($1) AND c.relkind IN ('r', 'p') AND (c.relname = $2 OR c.relname LIKE '%\\_' || $2) ORDER BY 1`,
			[quoteIdent(schema), name]
		)
		assert.equal(rows.length, 1, `one table of ${name} in ${schema}: ${Formatter.format(rows)}`)
		return String(defined(rows[0], "the table")[0])
	})

/** Writes `population` into the installation of `key` as it stands at its pin. */
const populated = (levels: Levels, population: Population) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const { items, notes } = rowsOf[population]
		if (items.length === 0) {
			return
		}
		const item = yield* tableOf(levels.root, "item")
		const [id, kind, weight, step] = yield* Effect.forEach(["id", "kind", "weight", "step"], (f) =>
			columnOf(levels.root, item, f)
		)
		for (const i of items) {
			yield* substrate.admin.query(
				`INSERT INTO ${quoteIdent(levels.root)}.${quoteIdent(item)} (${quoteIdent(defined(id, "id"))}, ${quoteIdent(defined(kind, "kind"))}, ${quoteIdent(defined(weight, "weight"))}, ${quoteIdent(defined(step, "step"))}) VALUES ($1, $2, $3, $4)`,
				[i.id, ["choice", "text"].indexOf(i.kind), i.weight, i.step]
			)
		}
		const note = yield* tableOf(levels.traits, "note")
		const [noteItem, text] = yield* Effect.forEach(["item", "text"], (f) =>
			columnOf(levels.traits, note, f)
		)
		for (const n of notes) {
			yield* substrate.admin.query(
				`INSERT INTO ${quoteIdent(levels.traits)}.${quoteIdent(note)} (${quoteIdent(defined(noteItem, "item"))}, ${quoteIdent(defined(text, "text"))}) VALUES ($1, $2)`,
				[n.item, n.text]
			)
		}
	})

/**
 * A workspace of this tree configured with V1's spelling of the installation under `key` (adoptedModel), its harness
 * base the database's migration identity in the stems role space, plan advice `absent`, holding a copy of
 * `migrations` (a pin's committed directory, or none for a fresh installation).
 */
export const adoptedWorkspace = (
	key: string,
	migrations: { readonly kind: "copied"; readonly from: string } | { readonly kind: "empty" }
) => adoptedWorkspaceNamed(key, migrations, "kept")

/** The workspace (adoptedWorkspace) with the levels declared as `naming` names them at V1 (adoptedLevels). */
export const adoptedWorkspaceNamed = (
	key: string,
	migrations: { readonly kind: "copied"; readonly from: string } | { readonly kind: "empty" },
	naming: Naming
): Effect.Effect<
	string,
	PlatformError.PlatformError,
	FileSystem.FileSystem | Scope.Scope | Substrate
> =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const fs = yield* FileSystem.FileSystem
		const ws = yield* workspace("adopted")
		yield* fs.writeFileString(`${ws}/grizzle.spec.json`, jsonText(specOn(key, substrate)))
		yield* fs.writeFileString(
			`${ws}/schema.ts`,
			`import { adoptedLevels, adoptedModelOf } from ${jsonText(`${repoRoot}test/pg/migrate/v1-adoption.fixtures.ts`)}\nexport const installation = adoptedModelOf(adoptedLevels(${jsonText(key)}, ${jsonText(naming)}))\n`
		)
		yield* fs.writeFileString(
			`${ws}/${configName}`,
			Arr.join(
				[
					'import * as g from "@bjornpagen/grizzle"',
					`import { configModule } from ${jsonText(`${repoRoot}test/pg/cli/config.child.ts`)}`,
					'import { installation } from "./schema.ts"',
					"",
					"const base = await configModule(import.meta.dirname)",
					"",
					"export default g.defineConfig({",
					"\tmigrations: base.migrations,",
					"\trolePrefixBytes: base.rolePrefixBytes,",
					'\tplanAdvice: "absent",',
					"\tconnection: base.connection,",
					`\tinstallations: { ${key}: () => Promise.resolve(installation) }`,
					"})",
					""
				],
				"\n"
			)
		)
		if (migrations.kind === "copied") {
			yield* fs.copy(migrations.from, `${ws}/migrations`)
		}
		return ws
	})

/** One object of an installation's catalog as PostgreSQL identifies it: its kind, its OID, and its name. */
const heldKinds = ["schema", "table", "sequence", "view", "role"] as const

interface Held {
	readonly kind: (typeof heldKinds)[number]
	readonly oid: string
	readonly name: string
}

/** The kind `standing` reads an object as, by the word its query names it with. */
const heldKind = (word: string): Held["kind"] =>
	defined(
		Arr.findFirst(heldKinds, (k) => k === word).pipe(Option.getOrUndefined),
		`a kind of object standing reads: ${word}`
	)

/**
 * What PostgreSQL holds of the installation whose schemas are `schemas` and whose roles are those named `roles`, by OID:
 * each schema, table, sequence and view with its owner's OID and every privilege it grants as (grantee OID, privilege,
 * grantable); each table's rows as text, sorted; and each role with the OIDs of the roles it is a member of. Names are
 * held beside the OIDs but compared apart, so an object renamed in place is the same object.
 */
export const standing = (schemas: ReadonlyArray<string>, roles: ReadonlyArray<string>) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const objects = yield* substrate.admin.queryValues(
			`SELECT 'schema', n.oid::pg_catalog.text, n.nspname::pg_catalog.text, n.nspowner::pg_catalog.text,
				COALESCE((SELECT pg_catalog.string_agg(a.grantee::pg_catalog.text || ':' || a.privilege_type || ':' || a.is_grantable::pg_catalog.text, ',' ORDER BY 1) FROM pg_catalog.aclexplode(n.nspacl) AS a), '')
			FROM pg_catalog.pg_namespace AS n WHERE n.nspname = ANY ($1::pg_catalog.text[])
			UNION ALL
			SELECT CASE c.relkind WHEN 'S' THEN 'sequence' WHEN 'v' THEN 'view' WHEN 'm' THEN 'view' ELSE 'table' END,
				c.oid::pg_catalog.text, n.nspname || '.' || c.relname, c.relowner::pg_catalog.text,
				COALESCE((SELECT pg_catalog.string_agg(a.grantee::pg_catalog.text || ':' || a.privilege_type || ':' || a.is_grantable::pg_catalog.text, ',' ORDER BY 1) FROM pg_catalog.aclexplode(c.relacl) AS a), '')
			FROM pg_catalog.pg_class AS c JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
			WHERE n.nspname = ANY ($1::pg_catalog.text[]) AND c.relkind IN ('r', 'p', 'S', 'v', 'm')
			UNION ALL
			SELECT 'role', r.oid::pg_catalog.text, r.rolname::pg_catalog.text, '',
				COALESCE((SELECT pg_catalog.string_agg(m.roleid::pg_catalog.text, ',' ORDER BY 1) FROM pg_catalog.pg_auth_members AS m WHERE m.member = r.oid), '')
			FROM pg_catalog.pg_roles AS r WHERE r.rolname = ANY ($2::pg_catalog.text[])
			ORDER BY 2`,
			[schemas, roles]
		)
		const held = Arr.map(objects, ([kind, oid, name, owner, grants]) => ({
			kind: heldKind(String(kind)),
			oid: String(oid),
			name: String(name),
			owner: String(owner),
			grants: String(grants)
		}))
		const tableRows = yield* Effect.forEach(
			Arr.filter(held, (h) => h.kind === "table"),
			(t) =>
				Effect.flatMap(
					substrate.admin.queryValues(
						`SELECT $1::pg_catalog.oid::pg_catalog.regclass::pg_catalog.text`,
						[t.oid]
					),
					(named) =>
						Effect.map(
							substrate.admin.query(
								`SELECT t::pg_catalog.text AS row FROM ${String(defined(named[0], "the table")[0])} AS t`,
								[]
							),
							(read) =>
								[
									t.oid,
									Arr.sort(
										Arr.map(read.rows, (r) => String(r["row"])),
										Order.String
									)
								] as const
						)
				)
		)
		return { held, rows: tableRows }
	})

/** What `standing` reads. */
export type Standing = Effect.Success<ReturnType<typeof standing>>

/**
 * The roles PostgreSQL holds whose names start with `lead`: an installation's own, by the prefix its role space puts
 * before them or the key that leads them in the stems role space.
 */
export const rolesLedBy = (lead: string) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const rows = yield* substrate.admin.queryValues(
			`SELECT r.rolname::pg_catalog.text FROM pg_catalog.pg_roles AS r WHERE starts_with(r.rolname, $1) ORDER BY 1`,
			[`${lead}_`]
		)
		return Arr.map(rows, (r) => String(r[0]))
	})

/**
 * Every schema of the installation of `key` the database holds, before or after keys: each level's schema as its pin
 * named it under either naming (pinnedLevels) or as V1 does, `<key>_<level>`, each whole-view schema of one (`__<schema>_<digest>`), and its
 * internals schema, `__grizzle_<key>`.
 */
export const schemasOf = (key: string) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const levels = Arr.dedupe(
			Arr.flatMap(namings, (naming) => [
				...Rec.values(pinnedLevels(key, naming)),
				...Rec.values(adoptedLevels(key, naming))
			])
		)
		const rows = yield* substrate.admin.queryValues(
			`SELECT n.nspname::pg_catalog.text FROM pg_catalog.pg_namespace AS n WHERE n.nspname = ANY ($1::pg_catalog.text[]) OR starts_with(n.nspname, $2 || '_') OR n.nspname = '__grizzle_' || $2 OR EXISTS (SELECT FROM pg_catalog.unnest($1::pg_catalog.text[] || ARRAY[$2]) AS l(name) WHERE starts_with(n.nspname, '__' || l.name || '_')) ORDER BY 1`,
			[levels, key]
		)
		return Arr.map(rows, (r) => String(r[0]))
	})
