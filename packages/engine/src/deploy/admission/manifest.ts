import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	createdAfter,
	type ReplayedStatement,
	replayedStatement,
	type SourceDigest,
	wholeStatements
} from "#compiler/deploy/snapshot/recorded.ts"
import type { DeploySnapshot } from "#compiler/deploy/snapshot/types.ts"
import { roleDefaultStatements } from "#compiler/ir/products.ts"
import type { ManifestStatement, ObjectName } from "#compiler/sql/ast.ts"

/** An installed object as the drift check replays it: its graph identity, its recorded DDL replayed, a function whose
 * body PostgreSQL stores as text with its header and a stub body, a PL/pgSQL constant's returning NULL of its type
 * (snapshot/recorded.ts replayedStatement), and what it is created after (snapshot/recorded.ts createdAfter). */
export interface ReplayedObject {
	readonly ident: string
	readonly statements: ReadonlyArray<ReplayedStatement>
	readonly after: ReadonlyArray<string>
}

/** The statements that install a snapshot as the drift check replays them, parsed once: `objects`, every object with
 * its replayed statements in install order, and `statements`, the statements its record holds whole in that order
 * (snapshot/recorded.ts WholeStatement), then the PUBLIC revokes, the logins' defaults and the comments.
 * Admission reads them twice over: the role checks read the grants, memberships, policies and defaults each login and
 * role is installed with, and the drift check replays objects' statements into scratch schemas, where PostgreSQL
 * deparses them beside the installed ones, a function whose body PostgreSQL stores as text by its header, its source
 * held to its digest apart (recordedSources). Each statement is one of the installation subset of the SQL AST
 * (sql/ast.ts ManifestStatement) or a PL/pgSQL constant's stub, as the compile typed it where it built the installation,
 * so a sealed snapshot holds no other and nothing here checks one. */
export interface InstalledStatements {
	readonly objects: ReadonlyArray<ReplayedObject>
	readonly statements: ReadonlyArray<ManifestStatement>
}

export const manifestStatements = (snapshot: DeploySnapshot): InstalledStatements => {
	const after = createdAfter(snapshot.manifest)
	const objects = snapshot.manifest.objects.map((o): ReplayedObject => ({
		ident: o.ident,
		statements: o.ddl.map(replayedStatement),
		after: defined(after.get(o.ident), "an object's dependencies")
	}))
	return {
		objects,
		statements: [
			...snapshot.manifest.objects.flatMap((o) => wholeStatements(o.ddl)),
			...snapshot.manifest.publicRevokes,
			...roleDefaultStatements(snapshot.manifest.roleDefaults),
			...snapshot.manifest.comments
		]
	}
}

/** A function a snapshot installs whose body PostgreSQL stores as text (pg_proc.prosrc), by its name, with the digest
 * of the source it installs as. */
export interface RecordedSource {
	readonly function: ObjectName
	readonly source: SourceDigest
}

/**
 * Every function a snapshot installs whose body PostgreSQL stores as text, a PL/pgSQL function, a declared one or a
 * PL/pgSQL constant, by its name, with the digest of its source (snapshot/recorded.ts RecordedFunction,
 * RecordedDeclaredFunction, RecordedConstant), in install order: what the drift check holds each installed function's
 * source to, its pg_proc.prosrc's SHA-256, since its replay holds only the function's header.
 */
export const recordedSources = (snapshot: DeploySnapshot): ReadonlyArray<RecordedSource> =>
	snapshot.manifest.objects.flatMap((o) =>
		o.ddl.flatMap((s): ReadonlyArray<RecordedSource> =>
			s.kind === "recordedFunction" ||
			s.kind === "recordedDeclaredFunction" ||
			s.kind === "recordedConstant"
				? [{ function: s.header.name, source: s.source }]
				: []
		)
	)
