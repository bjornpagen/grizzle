import {
	type ReplayedStatement,
	replayedStatement,
	type SourceDigest
} from "#compiler/deploy/snapshot/recorded.ts"
import type { DeploySnapshot } from "#compiler/deploy/snapshot/types.ts"
import { roleDefaultStatements } from "#compiler/ir/products.ts"
import type { ManifestStatement, ObjectName } from "#compiler/sql/ast.ts"

/** An installed object as the drift check replays it: its graph identity, its recorded DDL replayed, a PL/pgSQL
 * function with its header and a stub body and a constant as its stub, returning NULL of its type (snapshot/recorded.ts
 * replayedStatement), and what it is created after, as its record states it. */
export interface ReplayedObject {
	readonly ident: string
	readonly statements: ReadonlyArray<ReplayedStatement>
	readonly after: ReadonlyArray<string>
}

/** The statements that install a snapshot as the drift check replays them, each a manifest statement, parsed once:
 * `objects`, every object with its replayed statements in install order, and `statements`, theirs in that order, then
 * the PUBLIC revokes, the logins' defaults and the comments.
 * Admission reads them twice over: the role checks read the grants, memberships, policies and defaults each login and
 * role is installed with, and the drift check replays objects' statements into scratch schemas, where PostgreSQL
 * deparses them beside the installed ones, each function but by its header (recordedSources). Each statement is one of
 * the installation subset of the SQL AST (sql/ast.ts ManifestStatement), as the compile typed it where it built the
 * installation, so a sealed snapshot holds no other and nothing here checks one. */
export interface InstalledStatements {
	readonly objects: ReadonlyArray<ReplayedObject>
	readonly statements: ReadonlyArray<ManifestStatement>
}

export const manifestStatements = (snapshot: DeploySnapshot): InstalledStatements => {
	const objects = snapshot.manifest.objects.map((o): ReplayedObject => ({
		ident: o.ident,
		statements: o.ddl.map(replayedStatement),
		after: o.after
	}))
	return {
		objects,
		statements: [
			...objects.flatMap((o) => o.statements),
			...snapshot.manifest.publicRevokes,
			...roleDefaultStatements(snapshot.manifest.roleDefaults),
			...snapshot.manifest.comments
		]
	}
}

/** A function of a string body a snapshot installs, PL/pgSQL or declared, by its name, with the digest of the source it
 * installs as. */
export interface RecordedSource {
	readonly function: ObjectName
	readonly source: SourceDigest
}

/**
 * Every function of a string body a snapshot installs, a PL/pgSQL function or a declared one, by its name, with the
 * digest of its source (snapshot/recorded.ts RecordedFunction, RecordedDeclaredFunction), in install order: what the
 * drift check holds each installed function's source to, its pg_proc.prosrc's SHA-256, since its replay holds only the
 * function's header.
 */
export const recordedSources = (snapshot: DeploySnapshot): ReadonlyArray<RecordedSource> =>
	snapshot.manifest.objects.flatMap((o) =>
		o.ddl.flatMap((s): ReadonlyArray<RecordedSource> =>
			s.kind === "recordedFunction" || s.kind === "recordedDeclaredFunction"
				? [{ function: s.header.name, source: s.source }]
				: []
		)
	)
