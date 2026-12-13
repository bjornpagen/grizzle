/**
 * Tagging, the schema of apply-mark.test.ts's forged stage rows: `Tagged(id) → setting`, its `setting` the variant
 * Setting over the roster Mode, two arms of one int4 each, `count { n }` and `name { m }`; its login `tagging` loads
 * Tagged through its loaded member `load`, an insert of a document's rows. Its one stage (load/served.ts
 * ServedLoadStage) holds, past its ordinal and its document, the fields in name order: `id` (c1), then Setting's tag
 * (c2) and its arms' attributes in code order (c3, count's `n`; c4, name's `m`), Mode unordered so its codes are its
 * handles' UTF-16 order from 0 (ir/scalar.ts handlesInOrder): count 0, name 1.
 *
 * @module
 */
import { ChangeSet } from "#compiler/public/changeset.ts"
import { int4, variant } from "#compiler/public/fields.ts"
import { closed, login, relation, role, schema } from "#compiler/public/schema.ts"
import { loaded, workload } from "#compiler/public/workload.ts"
import { migratedOnceTemplate } from "#test/support/installed.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"

const Mode = closed.unordered("Mode", ["count", "name"])

const Setting = variant("Setting", Mode, { count: { n: int4 }, name: { m: int4 } })

const Tagged = relation("Tagged", { id: int4, setting: Setting }, ["id"])

/** The codes of Mode's handles in a first installation: their UTF-16 order, from 0. */
export const modeCodes = { count: 0, name: 1 } as const

/** Tagging under schema `name`, its relation and its loader. */
export const taggingAt = (name: string) => {
	const s = schema(name, [Mode, Tagged], [])
	const tagger = role(
		s,
		"tagger",
		{ Tagged },
		{ writes: { Tagged: "insert" }, contexts: [], scope: {} }
	)
	const load = ChangeSet.empty(tagger).insertAll({ Tagged: [] })
	return {
		schema: s,
		Tagged,
		tagger,
		login: login(s, "tagging", [tagger], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [workload(tagger, { load: loaded(load) })]
		})
	}
}

/** Tagging installed by its one migration, cloned for each case. */
export const taggingTemplate = migratedOnceTemplate({
	declaredIn: import.meta,
	name: "forged stage",
	stored: [],
	live: [],
	options: {
		label: "tagging",
		first: (name) => {
			const t = taggingAt(name)
			return { schema: t.schema, logins: [t.login] }
		},
		later: [],
		apply: { kind: "noPlaceholders" },
		declared: () => noDeclarations
	}
})
