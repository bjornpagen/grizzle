/**
 * QTI's approved V1 names (approved by Bjorn, 14 December 2026, option a): every PostgreSQL schema and role of the
 * installation of key `qti`, as the naming door renders it from qti-pie's renamed source names, production's role space
 * its stems. Each row is a name the installed catalog of PS-1280 moves to in place, so a change of the naming rule that
 * moves one moves a production object, and is refused here before any migration states it.
 */
import { assert } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, Option, String as Str } from "effect"
import { roleNameOf } from "#adapter/served/served.ts"
import {
	hashedRoleInSpace,
	identifierOf,
	identity,
	type InstallationKey,
	type RoleSpace
} from "#compiler/core/identity.ts"
import { schemaNameOf, wholeSchemaNameOf } from "#compiler/program/names.ts"
import { int4 } from "#compiler/public/fields.ts"
import { login, relation, role, schema } from "#compiler/public/schema.ts"
import { parsedKey } from "#test/support/kernel/key.ts"

/** QTI's installation key. */
const qti: InstallationKey = parsedKey("qti")

/** Production's role space: QTI's roles at their stems, under no prefix. */
const production: RoleSpace = { kind: "stems" }

/** QTI's levels by their source names after qti-pie's rename, each over one relation, which names no PostgreSQL
 * schema or role. */
const levels = {
	Content: schema("Content", [relation("ContentRow", { id: int4 }, ["id"])], []),
	Traits: schema("Traits", [relation("TraitsRow", { id: int4 }, ["id"])], []),
	Rubrics: schema("Rubrics", [relation("RubricsRow", { id: int4 }, ["id"])], []),
	History: schema("History", [relation("HistoryRow", { id: int4 }, ["id"])], []),
	Current: schema("Current", [relation("CurrentRow", { id: int4 }, ["id"])], []),
	Lists: schema("Lists", [relation("ListsRow", { id: int4 }, ["id"])], [])
} as const

/** QTI's logins by their source names after qti-pie's rename, each holding its one role, over its top level. */
const loginOf = (name: string, roleName: string) => {
	const held = role(levels.Lists, roleName, levels.Lists.relations, {
		writes: {},
		contexts: [],
		scope: {}
	})
	const value = login(levels.Lists, name, [held], {
		connections: 1,
		sla: { millis: 1000 },
		workload: []
	})
	return { login: value, role: held }
}

const logins = {
	reader: loginOf("reader_app", "reader"),
	scan: loginOf("scan_app", "scan"),
	writer: loginOf("writer_app", "writer"),
	metadata: loginOf("metadata_app", "metadata"),
	loader: loginOf("loader_app", "loader")
} as const

/**
 * One approved name: what it names, the name approved, the name the naming door renders for it, and how the key stands
 * in it: leading it once, as `<key>_<level>`, `<key>__<name>`, `__<key>_<level>_<digest>` and `__grizzle_<key>` do, or
 * digested, as a hashed role's digest over the key is.
 */
export interface ApprovedName {
	readonly what: string
	readonly approved: string
	readonly rendered: () => string
	readonly key: "once" | "digested"
}

const levelRows = (
	name: keyof typeof levels,
	approved: string,
	whole: string
): ReadonlyArray<ApprovedName> => [
	{
		what: `schema of level ${name}`,
		approved,
		rendered: () => schemaNameOf(levels[name], qti),
		key: "once"
	},
	{
		what: `whole-view schema of level ${name}`,
		approved: whole,
		rendered: () => wholeSchemaNameOf(levels[name], qti),
		key: "once"
	}
]

const worldRows = (
	name: keyof typeof logins,
	loginName: string,
	roleName: string
): ReadonlyArray<ApprovedName> => [
	{
		what: `login ${name}_app`,
		approved: loginName,
		rendered: () => roleNameOf(logins[name].login, qti, production),
		key: "once"
	},
	{
		what: `role ${name}`,
		approved: roleName,
		rendered: () => roleNameOf(logins[name].role, qti, production),
		key: "once"
	}
]

/** Every approved name of QTI's installation (~/.cache/grizzle/install-key-notes/ps1280-renames.txt, AFTER column). */
export const approvedNames: Arr.NonEmptyReadonlyArray<ApprovedName> = [
	{
		what: "internals schema",
		approved: "__grizzle_qti",
		rendered: () => identifierOf(identity.internals(qti)),
		key: "once"
	},
	...levelRows("Content", "qti_content", "__qti_content_t5dgld2cbq"),
	...levelRows("Traits", "qti_traits", "__qti_traits_o56tos3buk"),
	...levelRows("Rubrics", "qti_rubrics", "__qti_rubrics_rznul3724x"),
	...levelRows("History", "qti_history", "__qti_history_62vs56t6ci"),
	...levelRows("Current", "qti_current", "__qti_current_mrtbklplqg"),
	...levelRows("Lists", "qti_lists", "__qti_lists_dt52clx4l4"),
	...worldRows("reader", "qti__reader_app", "qti__reader"),
	...worldRows("scan", "qti__scan_app", "qti__scan"),
	...worldRows("writer", "qti__writer_app", "qti__writer"),
	...worldRows("metadata", "qti__metadata_app", "qti__metadata"),
	...worldRows("loader", "qti__loader_app", "qti__loader"),
	{
		what: "decoder login of the live source",
		approved: "__live_lxch3umxkh",
		rendered: () => hashedRoleInSpace(production, identifierOf(identity.liveSource(qti))),
		key: "digested"
	},
	{
		what: "function owner",
		approved: "__owner_pmib3w4ft2",
		rendered: () => hashedRoleInSpace(production, identifierOf(identity.functionOwner(qti))),
		key: "digested"
	}
]

/** The approved names, each by what it names. */
export const approvedWhats: Arr.NonEmptyReadonlyArray<string> = Arr.map(
	approvedNames,
	(n) => n.what
)

/** The one approved name named `what`, rendered: it is the name approved, and the key stands in it as the row says,
 * once or digested (none of its text). */
export const approvedNameCase = (what: string): Effect.Effect<void> =>
	Effect.sync(() => {
		const found = Arr.findFirst(approvedNames, (n) => n.what === what)
		assert.ok(Option.isSome(found), `${what} is an approved name`)
		const row = found.value
		const rendered = row.rendered()
		assert.equal(rendered, row.approved, `${what} renders as approved`)
		assert.equal(
			Str.split(rendered, qti).length - 1,
			row.key === "once" ? 1 : 0,
			`${rendered}: the key ${qti} stands in ${what} ${row.key}`
		)
	})
