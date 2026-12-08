import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { type Path, Refusal } from "#compiler/core/canonical.ts"
import { CompileError, formatRefused, malformedArtifact, within } from "#compiler/core/errors.ts"
import { formatKey, isFormatOf } from "#compiler/core/format.ts"
import type { HeldName } from "#compiler/core/identity.ts"
import type { SchemaFingerprint } from "#compiler/core/ids.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import { isList, isRecord } from "#compiler/core/record.ts"
import { trusted } from "#compiler/core/trusted.ts"
import type {
	LiveDerived,
	ProvedRelation,
	ServedSnapshot,
	SnapshotFile,
	SnapshotIndex,
	SnapshotTables
} from "#compiler/deploy/snapshot/types.ts"
import type { RosterCodes } from "#compiler/ir/cells.ts"
import { rosterCodebook } from "#compiler/ir/codes.ts"
import { reviveFormat } from "#compiler/ir/format-codec.ts"
import type { LibraryFn } from "#compiler/ir/physical.ts"
import type { ConstraintLaws } from "#compiler/ir/products.ts"
import type { FkCycles } from "#compiler/laws/model/model.ts"
import type { ReferenceChoice } from "#compiler/laws/model/plan.ts"
import type { LiveSource } from "#compiler/live/notify.ts"
import type { NamedClosed } from "#compiler/physical/ddl/constants.ts"
import type { InstalledParams, TextDomainNames } from "#compiler/physical/ddl/domains.ts"
import {
	type IndexSet,
	indexHosts,
	landingIn,
	pinnedIn
} from "#compiler/physical/indexes/coverage.ts"
import type { IndexResolver } from "#compiler/physical/indexes/ref.ts"
import type { InstalledBorrows } from "#compiler/physical/install/compile.ts"
import type { RoleOfLogin } from "#compiler/physical/install/extension.ts"
import type { DescribedLaw } from "#compiler/physical/install/plan.ts"
import type { PlannedGraph } from "#compiler/physical/planned/graph.ts"

/** A level of a snapshot in its JSON form, as the layer reads it: its name, schema, fingerprint and laws, each revived
 * where it is read. */
interface LevelJson {
	readonly name: string
	readonly schema: string
	readonly fingerprint: SchemaFingerprint
	readonly laws: unknown
}

/** The members of snapshot.json the layer reads (ServedSnapshot), as `grizzle generate` writes them: each roster's
 * codes by its declared name among them, and the derived runtime facts, which a snapshot.json generate did not write
 * may not hold whole (servedDerived). */
interface ServedJson {
	readonly fingerprint: SchemaFingerprint
	readonly levels: ReadonlyArray<LevelJson>
	readonly constraintToLaw: unknown
	readonly rosters: Readonly<Record<string, unknown>>
	readonly derived: unknown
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
 * record, so no partial record is ever served. It returns the files' derived facts whole (SnapshotFile `derived`), so a
 * fact added to them is no fact the layer reads until it is read here too, and is a change of the files' format, so no
 * snapshot.json written before it is read here.
 */
const servedDerived = (recorded: unknown): Result.Result<SnapshotFile["derived"], CompileError> => {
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
	const tables = derived["tables"]
	const live = derived["live"]
	const params = derived["params"]
	const liveDerived = derived["liveDerived"]
	const proved = derived["proved"]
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
	if (!isRecord(tables)) {
		return Result.err(underived(["derived", "tables"]))
	}
	if (!isRecord(live)) {
		return Result.err(underived(["derived", "live"]))
	}
	if (!isRecord(params)) {
		return Result.err(underived(["derived", "params"]))
	}
	if (!isRecord(liveDerived)) {
		return Result.err(underived(["derived", "liveDerived"]))
	}
	if (!isRecord(proved)) {
		return Result.err(underived(["derived", "proved"]))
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
		tables: trusted<SnapshotTables>(tables),
		live: trusted<LiveSource>(live),
		params: trusted<InstalledParams>(params),
		liveDerived: trusted<Readonly<Record<string, LiveDerived>>>(liveDerived),
		proved: trusted<Readonly<Record<string, NonEmptyReadonlyArray<ProvedRelation>>>>(proved),
		planned: trusted<PlannedGraph>(planned),
		indexSet: trusted<IndexSet>(indexSet),
		borrows: trusted<InstalledBorrows>(borrows),
		roles: trusted<ReadonlyArray<RoleOfLogin>>(roles)
	})
}

/**
 * A snapshot.json decoded once, whatever level is served over it: refused unless it records this grizzle's format
 * (core/format.ts artifactFormat), then trusted as the snapshot `grizzle generate` wrote, whose content is verified
 * where it is drafted, checked and migrated from (readSnapshot): its recorded fingerprint; every level's schema and
 * recorded fingerprint; its constraint-to-law map and its rosters' codes, revived; and the installation's derived
 * runtime facts (SnapshotDerived), each closed relation's constants as readers address them, the foreign key graph's
 * cycles and the installed tables and their indexes. Each level's laws stay as recorded, revived only for a level
 * served below it (servedAt). Every member it reads is revived (`revived`), none read as its JSON form: a closed
 * relation's key cells are a bigint. Nothing else of it is read: manifest.json, the rest of the snapshot, is
 * generate's, check's, drift's and migrate's. generate decodes the snapshot its draft lays out once and serves each
 * of its logins over it, each at its own level, so no login decodes it again.
 */
export interface DecodedSnapshot extends Omit<ServedSnapshot, "above"> {
	/** Every level as recorded, root first: its name and laws, revived where a level below it is served. */
	readonly levels: ReadonlyArray<LevelJson>
}

/** `json`, the JSON value an import of snapshot.json yields, decoded once (DecodedSnapshot). */
export const decodedSnapshot = (json: unknown): Result.Result<DecodedSnapshot, CompileError> => {
	if (!isRecord(json)) {
		return Result.err(malformedArtifact("snapshot", [], "a snapshot.json's JSON form, a record"))
	}
	if (!isFormatOf("snapshot", json[formatKey])) {
		return Result.err(formatRefused("snapshot", json[formatKey]))
	}
	const served = trusted<ServedJson>(json)
	const derived = servedDerived(served.derived)
	if (!derived.ok) {
		return derived
	}
	const heads = revived(
		{
			fingerprint: served.fingerprint,
			levels: served.levels.map((l) => ({ schema: l.schema, fingerprint: l.fingerprint }))
		},
		[]
	)
	if (!heads.ok) {
		return heads
	}
	const head = trusted<{
		readonly fingerprint: SchemaFingerprint
		readonly levels: ReadonlyArray<{
			readonly schema: string
			readonly fingerprint: SchemaFingerprint
		}>
	}>(heads.value)
	const constraintToLaw = revived(served.constraintToLaw, ["constraintToLaw"])
	if (!constraintToLaw.ok) {
		return constraintToLaw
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
		fingerprint: head.fingerprint,
		schemas: head.levels.map((l) => l.schema),
		fingerprints: head.levels.map((l) => l.fingerprint),
		levels: served.levels,
		constraintToLaw: trusted<ConstraintLaws>(constraintToLaw.value),
		codes: rosterCodebook(rosters),
		derived: derived.value
	})
}

/**
 * The snapshot a layer serves over its level `level` (its base's, the last of the base's own levels), read off the
 * snapshot `decoded`: its members, with the laws of each level above `level`, their canonical tags revived
 * (`fromJson`). The laws of `level` and the levels below it are the layer's own artifacts'.
 */
export const servedAt = (
	decoded: DecodedSnapshot,
	level: number
): Result.Result<ServedSnapshot, CompileError> => {
	const above: Array<{ readonly name: string; readonly laws: ReadonlyArray<DescribedLaw> }> = []
	const first = level + 1
	for (const [i, l] of decoded.levels.slice(first).entries()) {
		const laws = revived(l.laws, ["levels", first + i, "laws"])
		if (!laws.ok) {
			return laws
		}
		const name = revived(l.name, ["levels", first + i, "name"])
		if (!name.ok) {
			return name
		}
		above.push({
			name: trusted<string>(name.value),
			laws: trusted<ReadonlyArray<DescribedLaw>>(laws.value)
		})
	}
	return Result.ok({
		fingerprint: decoded.fingerprint,
		schemas: decoded.schemas,
		fingerprints: decoded.fingerprints,
		above,
		constraintToLaw: decoded.constraintToLaw,
		codes: decoded.codes,
		derived: decoded.derived
	})
}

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
 * snapshot.json yields, its derived facts read as servedSnapshot reads them: refused where it records none, as no
 * snapshot.json generate writes does. An index's name is one within its table's schema, and a relation's
 * table or view lives in one schema, so a relation and an index name name one index.
 */
export const snapshotIndexes = (json: unknown): Result.Result<InstalledIndexes, CompileError> => {
	if (!isRecord(json)) {
		return Result.err(underived(["derived"]))
	}
	const derived = servedDerived(json["derived"])
	if (!derived.ok) {
		return derived
	}
	const out = new Map<string, ReadonlyMap<string, SnapshotIndex>>()
	for (const tables of Object.values(derived.value.tables)) {
		for (const table of Object.values(tables)) {
			out.set(table.relation, new Map(Object.entries(table.indexes)))
		}
	}
	return Result.ok(out)
}

/**
 * The resolver of the installation `snapshot` records (SnapshotDerived `indexSet`, physical/indexes/coverage.ts
 * landingIn, pinnedIn), each request's relation read as the schema installs it (`installedAs`, analysis/schema.ts
 * CheckedSchema installedAs), with the columns its read reads: what a served compile from the snapshot resolves
 * every read of its programs by, generate's and an application's alike, by the one coverage rule planning resolves by. A
 * request no index the snapshot records serves is a program read through an index the installation does not hold,
 * refused where it is compiled as UninstalledIndex, thrown for the refusal-catching compile of its program: a snapshot
 * planned for another workload than the one compiled under it, never a missed index of the compile that planned it.
 */
export const snapshotResolver = (
	snapshot: ServedSnapshot,
	installedAs: (relation: string) => string
): IndexResolver => {
	const hosts = indexHosts(snapshot.derived.indexSet)
	return {
		index: (request, needs) => {
			const landing = landingIn(hosts, installedAs, request, needs)
			if (landing.kind === "served") {
				return landing.index
			}
			throw new Refusal(
				CompileError.make({
					_tag: "UninstalledIndex",
					at: SourceLoc("served compile", []),
					request: landing.label,
					why: landing.why
				})
			)
		},
		pinned: (requests, needs) => pinnedIn(hosts, installedAs, requests, needs)
	}
}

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
