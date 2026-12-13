import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import { isNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { parsePlanAdvice } from "#compiler/core/advice.ts"
import type { Path } from "#compiler/core/canonical.ts"
import { type CompileError, malformedArtifact, within } from "#compiler/core/errors.ts"
import { formattedValue } from "#compiler/core/formatted.ts"
import type { HeldName } from "#compiler/core/identity.ts"
import type { Identifier, SchemaFingerprint } from "#compiler/core/ids.ts"
import type { LibraryFn } from "#compiler/core/library.ts"
import { identityEncoding, type NameLedger } from "#compiler/core/naming.ts"
import { isList, isRecord } from "#compiler/core/record.ts"
import { trusted } from "#compiler/core/trusted.ts"
import type {
	ServedSnapshot,
	SnapshotDerived,
	SnapshotJson,
	SnapshotLevel,
	SnapshotIndex,
	SnapshotTables,
	StoredForm
} from "#compiler/deploy/snapshot/types.ts"
import type { RosterCodes } from "#compiler/ir/cells.ts"
import { rosterCodebook } from "#compiler/ir/codes.ts"
import { reviveFormat } from "#compiler/ir/format-codec.ts"
import type { ConstraintLaws } from "#compiler/ir/products.ts"
import type { FkCycles } from "#compiler/laws/model/model.ts"
import type { ReferenceChoice } from "#compiler/laws/model/plan.ts"
import type { LiveSource } from "#compiler/live/notify.ts"
import type { NamedClosed } from "#compiler/physical/ddl/constants.ts"
import type { InstalledParams, TextDomainNames } from "#compiler/physical/ddl/domains.ts"
import { type IndexSet, indexHosts, resolverOf } from "#compiler/physical/indexes/coverage.ts"
import type { IndexResolver } from "#compiler/physical/indexes/ref.ts"
import type { InstalledBorrows } from "#compiler/physical/install/compile.ts"
import type { RoleOfLogin } from "#compiler/physical/install/extension.ts"
import type { DescribedLaw } from "#compiler/physical/install/plan.ts"
import type { PlannedGraph } from "#compiler/physical/planned/graph.ts"

/** A level of a snapshot in its JSON form, as the layer reads it: its name, schema, fingerprint and laws, each revived
 * where it is read. */
interface LevelJson {
	readonly name: string
	readonly schema: Identifier<"schema">
	readonly fingerprint: SchemaFingerprint
	readonly bases: ReadonlyArray<string>
	readonly laws: unknown
}

/** The members of snapshot.json the layer reads (ServedSnapshot), by their names in the file's layout (SnapshotJson),
 * as read, before any tag of them is revived: each roster's codes by its declared name among them, and the derived
 * runtime facts, which a snapshot.json generate did not write may not hold whole (servedDerived). */
type ServedJson = Pick<
	{ readonly [K in keyof SnapshotJson]: unknown },
	"fingerprint" | "constraintToLaw" | "derived" | "levels" | "rosters" | "planAdvice" | "names"
> & {
	readonly levels: ReadonlyArray<LevelJson>
	readonly rosters: Readonly<Record<string, unknown>>
}

/** A snapshot.json without the derived runtime facts the layer reads, whole: one grizzle generate did not write, which it
 * writes again with no migration. */
const underived = (at: Path): CompileError =>
	malformedArtifact(
		"snapshot",
		at,
		"snapshot.json recording the derived runtime facts grizzle generate writes beside the snapshot: run grizzle generate, which drafts no migration"
	)

/**
 * A member of a snapshot's JSON form at `path`, its canonical tags revived: the one reading of every member of
 * snapshot.json the layer reads, the inverse of the canonical form generate writes it in (deploy/snapshot/read.ts
 * writeJsonText), so no value it serves keeps a tag or an escape (a bigint's `~n:`, a string's doubled `~`).
 */
const revived = (value: unknown, path: Path): Result.Result<unknown, CompileError> =>
	Result.mapError(reviveFormat(value), (e) => within(e, path))

/**
 * The derived runtime facts snapshot.json records, as one required record of required members, its canonical tags
 * revived as every member of snapshot.json the layer reads is (servedRead): refused at the first member it does not
 * record, so no partial record is ever served. It returns the files' derived facts whole (SnapshotDerived), so a
 * fact added to them is no fact the layer reads until it is read here too, and is a change of the files' format, so no
 * snapshot.json written before it is read here.
 */
const servedDerived = (recorded: unknown): Result.Result<SnapshotDerived, CompileError> => {
	if (!isRecord(recorded)) {
		return Result.err(underived(["derived"]))
	}
	const revivedDerived = revived(recorded, ["derived"])
	if (!revivedDerived.ok) {
		return revivedDerived
	}
	const derived = trusted<Readonly<Record<string, unknown>>>(revivedDerived.value)
	const closed = derived["closed"]
	const fkCycles = derived["fkCycles"]
	const references = derived["references"]
	const textDomains = derived["textDomains"]
	const library = derived["library"]
	const storedForms = derived["storedForms"]
	const tables = derived["tables"]
	const live = derived["live"]
	const params = derived["params"]
	const planned = derived["planned"]
	const indexSet = derived["indexSet"]
	const borrows = derived["borrows"]
	const roles = derived["roles"]
	if (!isRecord(closed)) {
		return Result.err(underived(["derived", "closed"]))
	}
	if (!isList(fkCycles)) {
		return Result.err(underived(["derived", "fkCycles"]))
	}
	if (!isList(references)) {
		return Result.err(underived(["derived", "references"]))
	}
	if (!isRecord(textDomains)) {
		return Result.err(underived(["derived", "textDomains"]))
	}
	if (!isList(library)) {
		return Result.err(underived(["derived", "library"]))
	}
	if (!isList(storedForms)) {
		return Result.err(underived(["derived", "storedForms"]))
	}
	if (!isRecord(tables)) {
		return Result.err(underived(["derived", "tables"]))
	}
	if (!isRecord(live)) {
		return Result.err(underived(["derived", "live"]))
	}
	if (!isRecord(params)) {
		return Result.err(underived(["derived", "params"]))
	}
	if (!isRecord(planned)) {
		return Result.err(underived(["derived", "planned"]))
	}
	if (!isRecord(indexSet)) {
		return Result.err(underived(["derived", "indexSet"]))
	}
	if (!isRecord(borrows)) {
		return Result.err(underived(["derived", "borrows"]))
	}
	if (!isList(roles)) {
		return Result.err(underived(["derived", "roles"]))
	}
	return Result.ok({
		closed: new Map(Object.entries(trusted<Readonly<Record<string, NamedClosed>>>(closed))),
		fkCycles: trusted<FkCycles>(fkCycles),
		references: trusted<ReferenceChoice>(references),
		textDomains: trusted<TextDomainNames>(new Map(Object.entries(textDomains))),
		library: trusted<ReadonlyArray<LibraryFn>>(library),
		storedForms: trusted<ReadonlyArray<StoredForm>>(storedForms),
		tables: trusted<SnapshotTables>(tables),
		live: trusted<LiveSource>(live),
		params: trusted<InstalledParams>(params),
		planned: trusted<PlannedGraph>(planned),
		indexSet: trusted<IndexSet>(indexSet),
		borrows: trusted<InstalledBorrows>(borrows),
		roles: trusted<ReadonlyArray<RoleOfLogin>>(roles)
	})
}

/**
 * A snapshot.json decoded once, whatever level is served over it: refused unless it records this grizzle's format
 * (core/format-version.ts artifactFormat), then trusted as the snapshot `grizzle generate` wrote, whose content is
 * verified where it is drafted, checked and migrated from (readSnapshot): its recorded fingerprint; every level's
 * schema; its constraint-to-law map and its rosters' codes, revived; and the installation's derived
 * runtime facts (SnapshotDerived), each closed relation's constants as readers address them, the foreign key graph's
 * cycles and the installed tables and their indexes. Each level's laws stay as recorded, revived only for a level
 * served below it (servedAt). Every member it reads is revived (`revived`), none read as its JSON form: a closed
 * relation's key cells are a bigint. Nothing else of it is read: manifest.json, the rest of the snapshot, is
 * generate's, check's, drift's and migrate's. generate decodes the snapshot its draft lays out once and serves each
 * of its logins over it, each at its own level, so no login decodes it again.
 */
export interface DecodedSnapshot extends Omit<ServedSnapshot, "level" | "base" | "above"> {
	/** Every level as recorded, root first, its schema revived: its name and laws, revived where a level below it is
	 * served. */
	readonly levels: ReadonlyArray<LevelJson>
}

/** `json`, the JSON value an import of snapshot.json yields, decoded once (DecodedSnapshot). */
export const decodedSnapshot = (json: unknown): Result.Result<DecodedSnapshot, CompileError> => {
	const formatted = formattedValue("snapshot", json)
	if (!formatted.ok) {
		return formatted
	}
	const served = trusted<ServedJson>(formatted.value)
	const derived = servedDerived(served.derived)
	if (!derived.ok) {
		return derived
	}
	const fingerprint = revived(served.fingerprint, ["fingerprint"])
	if (!fingerprint.ok) {
		return fingerprint
	}
	const levels: Array<LevelJson> = []
	for (const [i, l] of served.levels.entries()) {
		const schema = revived(l.schema, ["levels", i, "schema"])
		if (!schema.ok) {
			return schema
		}
		levels.push({ ...l, schema: trusted<Identifier<"schema">>(schema.value) })
	}
	const constraintToLaw = revived(served.constraintToLaw, ["constraintToLaw"])
	if (!constraintToLaw.ok) {
		return constraintToLaw
	}
	const planAdvice = parsePlanAdvice(served.planAdvice)
	if (planAdvice === undefined) {
		return Result.err(
			malformedArtifact(
				"snapshot",
				["planAdvice"],
				'a snapshot.json whose planAdvice is "pinned" or "absent"'
			)
		)
	}
	const names = servedNames(served.names)
	if (!names.ok) {
		return names
	}
	const rosters: Array<readonly [HeldName, RosterCodes]> = []
	for (const [name, recorded] of Object.entries(served.rosters)) {
		const codes = revived(recorded, ["rosters", name])
		if (!codes.ok) {
			return codes
		}
		rosters.push([trusted<HeldName>(name), trusted<RosterCodes>(codes.value)])
	}
	return Result.ok({
		fingerprint: trusted<SchemaFingerprint>(fingerprint.value),
		levels,
		constraintToLaw: trusted<ConstraintLaws>(constraintToLaw.value),
		codes: rosterCodebook(rosters),
		derived: derived.value,
		planAdvice,
		names: names.value
	})
}

/**
 * snapshot.json's name ledger (SnapshotMembers `names`) as read: a ledger under this grizzle's identity encoding
 * (core/naming.ts identityEncoding), its live names a record and its retired ones a list, each name as generate wrote
 * it, under the seal the snapshot's format holds.
 */
const servedNames = (json: unknown): Result.Result<NameLedger, CompileError> => {
	const ledger: Readonly<Record<string, unknown>> =
		typeof json === "object" && json !== null
			? trusted<Readonly<Record<string, unknown>>>(json)
			: {}
	return ledger["encoding"] === identityEncoding &&
		typeof ledger["live"] === "object" &&
		ledger["live"] !== null &&
		Array.isArray(ledger["retired"])
		? Result.ok(trusted<NameLedger>(ledger))
		: Result.err(
				malformedArtifact(
					"snapshot",
					["names"],
					`a snapshot.json whose names is a name ledger of identity encoding ${identityEncoding}`
				)
			)
}

/**
 * The snapshot a layer serves over its level `level` (its base's, the top of the base's own levels, at its place among
 * the levels the snapshot records), read off the snapshot `decoded`: its members, the levels split by whether each is
 * one of `level`'s, `level` and every level its recorded bases reach, the base's by their schemas, in the snapshot's
 * order, a subsequence of it (ir/desc.ts levelOrder), and every other level, above it or beside it, with its name and
 * the laws it records, their canonical tags revived (`fromJson`). The laws of the base's levels are the layer's own
 * artifacts', which name a law the base states as its own wherever else the snapshot records it. A `level` the snapshot records no level at is no snapshot of the
 * layer's schema: refused as MalformedArtifact, so a served snapshot's base is never empty.
 */
export const servedAt = (
	decoded: DecodedSnapshot,
	level: number
): Result.Result<ServedSnapshot, CompileError> => {
	const top = decoded.levels[level]
	if (top === undefined) {
		return Result.err(
			malformedArtifact(
				"snapshot",
				["levels"],
				`a snapshot.json that records level ${level} of the schema served: it records ${decoded.levels.length} levels`
			)
		)
	}
	const byName = new Map(decoded.levels.map((l) => [l.name, l] as const))
	const own = new Set<string>()
	const reach = (l: LevelJson): void => {
		if (!own.has(l.name)) {
			own.add(l.name)
			for (const b of l.bases) {
				reach(defined(byName.get(b), `level ${b}, a base the snapshot records`))
			}
		}
	}
	reach(top)
	const base = decoded.levels.flatMap((l) => (own.has(l.name) ? [l.schema] : []))
	if (!isNonEmpty(base)) {
		return defect("a served level is one of its own levels")
	}
	const above: Array<Pick<SnapshotLevel, "name" | "schema" | "laws">> = []
	for (const [i, l] of decoded.levels.entries()) {
		if (own.has(l.name)) {
			continue
		}
		const laws = revived(l.laws, ["levels", i, "laws"])
		if (!laws.ok) {
			return laws
		}
		above.push({
			name: l.name,
			schema: l.schema,
			laws: trusted<ReadonlyArray<DescribedLaw>>(laws.value)
		})
	}
	return Result.ok({
		fingerprint: decoded.fingerprint,
		level,
		base,
		above,
		constraintToLaw: decoded.constraintToLaw,
		codes: decoded.codes,
		derived: decoded.derived,
		planAdvice: decoded.planAdvice,
		names: decoded.names
	})
}

/**
 * The snapshot a layer serves over the level its base tops, of declared name `name` (servedAt at that level's place):
 * what generate compiles a login's served file under, which records the place it finds.
 */
export const servedOverBase = (
	decoded: DecodedSnapshot,
	name: string
): Result.Result<ServedSnapshot, CompileError> =>
	servedAt(
		decoded,
		decoded.levels.findIndex((l) => l.name === name)
	)

/**
 * The snapshot an application's DbLayer serves over its level `level`, from the JSON value an import of snapshot.json
 * yields: the snapshot decoded (decodedSnapshot), then read at `level` (servedAt).
 */
export const servedSnapshot = (
	json: unknown,
	level: number
): Result.Result<ServedSnapshot, CompileError> =>
	Result.flatMap(decodedSnapshot(json), (decoded) => servedAt(decoded, level))

/**
 * Each index the installation holds, its key columns and its reasons (SnapshotIndex), by the declared name of the
 * relation whose table holds it, then by the index's name.
 */
export type InstalledIndexes = ReadonlyMap<string, ReadonlyMap<string, SnapshotIndex>>

/**
 * The indexes snapshot.json records the installation holds (InstalledIndexes), read from the JSON value an import of
 * snapshot.json yields, decoded as a served snapshot is (decodedSnapshot): refused unless it records this grizzle's
 * format, before any member of it is read, and where it records no derived facts, as no snapshot.json generate writes
 * does. An index's name is one within its table's schema, and a relation's table or view lives in one schema, so a
 * relation and an index name name one index.
 */
export const snapshotIndexes = (json: unknown): Result.Result<InstalledIndexes, CompileError> =>
	Result.map(decodedSnapshot(json), ({ derived }) => {
		const out = new Map<string, ReadonlyMap<string, SnapshotIndex>>()
		for (const tables of Object.values(derived.tables)) {
			for (const table of Object.values(tables)) {
				out.set(table.relation, new Map(Object.entries(table.indexes)))
			}
		}
		return out
	})

/**
 * The resolver of the installation `snapshot` records (SnapshotDerived `indexSet`, physical/indexes/coverage.ts
 * resolverOf), each request's relation read as the schema installs it (`installedAs`, analysis/schema.ts CheckedSchema
 * installedAs), with the columns its read reads: what a served compile from the snapshot resolves every read of its
 * programs by, generate's and an application's alike, by the one coverage rule planning resolves by. A request no index
 * the snapshot records serves lands on none, a program read through an index the installation does not hold, which its
 * advice refuses as UninstalledIndex (sql/advice.ts transactionAdvice).
 */
export const snapshotResolver = (
	snapshot: ServedSnapshot,
	installedAs: (relation: string) => string
): IndexResolver => resolverOf(indexHosts(snapshot.derived.indexSet), installedAs)

/**
 * A role of a login that the installation a snapshot records does not install (SnapshotDerived `roles`): a role its
 * database has no grants and no views of, so no served file of it can run: a login a test composes that no
 * configuration lists, or a role added to a configured login. Its remedy is the configuration's: list the login with
 * the role, and run grizzle generate.
 */
export interface UninstalledRole {
	readonly _tag: "UninstalledRole"
	readonly login: string
	readonly role: string
}

/**
 * Each of `roles`, the roles of `login`, as one the installation `snapshot` records installs (SnapshotDerived
 * `roles`), or the first in the login's order it does not (UninstalledRole), whose served compile is refused there.
 */
export const installedRoles = (
	snapshot: ServedSnapshot,
	login: string,
	roles: ReadonlyArray<string>
): Result.Result<void, UninstalledRole> => {
	const missing = roles.find(
		(role) => !snapshot.derived.roles.some((r) => r.login === login && r.role === role)
	)
	return missing === undefined
		? Result.ok(undefined)
		: Result.err({ _tag: "UninstalledRole", login, role: missing })
}
