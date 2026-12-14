import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { type Crossing, crossInstallation } from "#compiler/core/errors.ts"
import type { SourceLoc } from "#compiler/core/loc.ts"
import {
	heldRelation,
	levelOrder,
	levelRelations,
	type RelationDesc,
	type RoleDesc,
	type SchemaDesc
} from "#compiler/ir/desc.ts"
import {
	type BuiltSchemaContent,
	emptyLevelName,
	isLevelOf,
	type SchemaContent,
	sameRoleLevel
} from "#compiler/schema/levels.ts"
import { ownedEntryOf } from "#compiler/schema/protocol.ts"
import type { FragmentDesc } from "#compiler/schema/schema.ts"
import type { BuiltRoleLevel, RoleLevel } from "#compiler/schema/world.ts"
import type { AnyFragment, AnySchema } from "#compiler/types/schema/schema.ts"
import type { AnyRole } from "#compiler/types/schema/world.ts"

/** What a query or a ChangeSet is written over, as a level: a schema value with its levels and its content; a fragment
 * value with its content, a root level's (schema.ts fragmentBuilder); or a role value over its base, with its level as
 * role(...) read it once (`RoleLevel`). A role's levels are itself, every level of its base it holds, with every
 * relation of the levels below it, whole under its own name (RoleLevel.whole), and every fragment of its base whose
 * relations it holds so (`unheldOf`): programs over such a level run on it unchanged, a full role's base's among them,
 * each over the role's world (schema/scope.ts). */
export type Level =
	| {
			readonly kind: "schema"
			readonly value: AnySchema
			readonly desc: SchemaDesc
			readonly content: BuiltSchemaContent
	  }
	| {
			readonly kind: "fragment"
			readonly value: AnyFragment
			readonly desc: FragmentDesc
			readonly content: SchemaContent
	  }
	| ({ readonly kind: "role"; readonly value: AnyRole } & BuiltRoleLevel)

/** The first relation of a fragment of content `fragment` that the role `role` does not hold whole under its own name, a relation no role holds (ir/desc.ts heldRelation) aside: a program over the fragment reads or writes it, so
 * the program runs on the role only where there is none. */
export const unheldOf = (fragment: SchemaContent, role: RoleLevel): string | undefined => {
	for (const [name, desc] of fragment.relations) {
		if (heldRelation(desc) && role.entries.get(name)?.kind !== "whole") {
			return name
		}
	}
	return undefined
}

/** Every relation a level declares or reads by name: a schema's of every level of it (ir/desc.ts levelRelations), a
 * fragment's own, a role's of every level of its base (RoleLevel relations). */
export const relationsOfLevel = (level: Level): ReadonlyMap<string, RelationDesc> => {
	switch (level.kind) {
		case "schema":
			return levelRelations(level.desc)
		case "fragment":
			return level.content.relations
		case "role":
			return level.relations
	}
}

/** Whether `lower` is one of the levels of `higher`, compared by content.
 * A schema records the schema it extends and the fragments its list holds, so its levels are itself, every schema below
 * it and every fragment one of those lists (`LevelsOf`). A rule over S matches a query written over any level of S, and
 * a ChangeSet over S accepts members and read-backs written over any level of S. A level is its content, not its name,
 * by the one level check every entry point shares, `isLevelOf`; two roles are one level when they are one Description
 * over one base (`sameRoleLevel`); a fragment's levels are itself and the empty level (levels.ts emptyLevel), and a
 * role's levels hold a fragment of its base it holds every relation of whole and, as its whole level's, the empty level. */
export const isLevelOver = (lower: Level, higher: Level): boolean => {
	if (higher.kind !== "role") {
		if (lower.kind === "role") {
			return false
		}
		return isLevelOf(lower.content, higher.content)
	}
	switch (lower.kind) {
		case "role":
			return sameRoleLevel(lower, higher)
		case "fragment":
			return isLevelOf(lower.content, higher.base) && unheldOf(lower.content, higher) === undefined
		case "schema":
			return higher.whole.some((w) => isLevelOf(lower.content, w))
	}
}

/** The highest of `levels`, the first that every one is a level of (`isLevelOver`), or none where none is: what a
 * ChangeSet combined by `union` or `sequence` is over (write/changeset/value.ts), and where a call of rows is matched
 * (query/build/state.ts callSourceValue). Levels are compared by content alone, never by the object that holds one, so
 * queries built by several query(S) calls over one S are over one level. Each level is tried as the highest, so the
 * answer is the same in every order of them: two schemas of one content but for the fragments one lists are each a
 * level of the other (sameLevel), and only the one listing a fragment holds it, which a walk that moves from level to
 * level met or missed by the order it read them in. */
export const highestLevel = <L extends Level>(levels: NonEmptyReadonlyArray<L>): L | undefined =>
	levels.find((top) => levels.every((level) => isLevelOver(level, top)))

/** The level of a built value: a schema built by schema(...) or schema.extend(...), a fragment built by fragment(...),
 * or a role built by role(...); undefined for any other value. */
export const levelOf = (value: unknown): Level | undefined => {
	const entry = ownedEntryOf(value)
	if (entry?.kind === "role") {
		return { kind: "role", value: entry.value, ...entry.content }
	}
	if (entry?.kind === "fragment") {
		return {
			kind: "fragment",
			value: entry.value,
			desc: entry.desc,
			content: entry.content.level
		}
	}
	if (entry?.kind === "schema") {
		return {
			kind: "schema",
			value: entry.value,
			desc: entry.desc,
			content: entry.content
		}
	}
	return undefined
}

/**
 * What places a value at a level of an installation: a schema's description (a built schema's, an owned one's, a
 * decoded one's), a role's, over its base's, or a fragment, which no root places.
 */
export type Placed =
	| { readonly kind: "role"; readonly desc: RoleDesc }
	| { readonly kind: "fragment" }
	| { readonly kind: "schema" | "built" | "owned" | "desc"; readonly desc: SchemaDesc }

/**
 * The installation a level is of (Installed): its root's name, the root every level of an installation is over (ir/desc.ts
 * basesApart), whose PostgreSQL schema names the installation's internals schema and migrations directory
 * (cli/installations.ts); a role's is its base's. A fragment and the empty level install nothing and are levels of every
 * installation that lists or stands over them: `everywhere`.
 */
export type Installed =
	| { readonly kind: "installation"; readonly root: string }
	| { readonly kind: "everywhere" }

const everywhere: Installed = { kind: "everywhere" }

export const installationOf = (level: Placed): Installed => {
	if (level.kind === "fragment") {
		return everywhere
	}
	const root = levelOrder(level.kind === "role" ? level.desc.base : level.desc)[0]
	return root.name === emptyLevelName ? everywhere : { kind: "installation", root: root.name }
}

/**
 * The installations `levels` are of, each once, in the order they first stand (installationOf): two or more is a read
 * across installations, which grizzle v1 refuses whatever the levels hold.
 */
export const installationsOf = (levels: ReadonlyArray<Placed>): ReadonlyArray<string> => [
	...new Set(
		levels.flatMap((level) => {
			const installed = installationOf(level)
			return installed.kind === "installation" ? [installed.root] : []
		})
	)
]

/**
 * Refuses a construct `by` at `at` whose levels, the reader's first, are of two installations (installationsOf):
 * CrossInstallation, naming the first installation as the reader and the second as the one it reads. Every builder and
 * compile that places one value over another's level calls it before its own level check, so a read across
 * installations is refused as one, never as a level the reader merely lacks.
 */
export const refuseCrossing = (
	levels: ReadonlyArray<Placed>,
	at: SourceLoc,
	by: Crossing
): void => {
	const [reader, read] = installationsOf(levels)
	if (reader !== undefined && read !== undefined) {
		throw crossInstallation(at, reader, { kind: "installation", installation: read, by })
	}
}
