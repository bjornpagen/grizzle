/**
 * A query entry's fill reads each head field and each context field by a variable of its own, whatever their names
 * hold (write/frontend/entry.ts fillQuery): its variables are minted by position, and each context's bindings kept by
 * field in a Map. At grizzle 9dad24d2 they were minted from names into one namespace, `entry_<head>` beside
 * `entry_<context>_<field>`, so a head field `Session_doc` and Session's `doc` were one variable and the fill wrote the
 * session's doc into the head's field (the insert's x carrier read the session's doc); and a context's bindings were a
 * plain object read by name, so Session's field `constructor` read Object.prototype's, was never bound, and the insert
 * was refused as reading a variable no scope declares (MalformedDescription) (Neon neon-r2 write-schedule#8, lane
 * R2-WRITE-FRONT).
 *
 * The box, exhausted: T(doc, x) in unit Doc, written through one role's query entry whose head field writes x and
 * which fixes doc to Session's field, `doc` or `constructor`. 2 cases.
 *
 * Oracle: a second spelling. An entry's head field names its facts' field alone, so the insert through an entry whose
 * head field is `Session_<field>` compiles to exactly the statements of one whose head field is named apart.
 *
 * Features: the context field's name.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type ContextFieldName,
	contextFieldGen,
	statementsOf
} from "#test/unit/write/entry-fill-names.fixtures.ts"

/** An entry's head field named after a context field its fill reads compiles to the statements of one named apart. */
export const anEntrysFillReadsEachHeadAndContextFieldByAVariableOfItsOwnWhateverTheirNames =
	property.exhaust(finite(contextFieldGen), {
		box: "T(doc, x) in unit Doc through a query entry writing x and fixing doc to Session's field doc or constructor, its head field named y or Session_<field>",
		needs: {},
		situations: ["doc", "constructor"] satisfies ReadonlyArray<Reached<ContextFieldName>>,
		check: (_, c: Case<ContextFieldName>) => (field: ContextFieldName) =>
			Effect.sync(() => {
				c.note(field)
				assert.deepEqual(
					statementsOf(field, "after the context's field"),
					statementsOf(field, "apart"),
					`an insert through the entry whose head field is Session_${field} compiles as one whose head field is y`
				)
			}),
		oracle: {
			kind: "second-implementation",
			name: "the same entry with its head field named apart from every context field"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/frontend/entry.ts",
				original: `\t\tconst id = bound ?? \`entry_c\${vars.length}\`\n`,
				replacement: `\t\tconst id = bound ?? \`entry_h\${[...entry.head.keys()].indexOf(\`\${value.context.name}_\${value.field}\`)}\`\n`,
				why: "A context field's variable is the one of the head field spelt after it, `<Context>_<field>`, as when both were minted from their names into one namespace: the entry whose head field is Session_doc reads it and the session's doc as one variable, so the fill writes the session's doc into x."
			},
			{
				file: "packages/engine/src/write/frontend/entry.ts",
				original: "\t\tconst bound = bindings.get(value.field)\n",
				replacement:
					"\t\tconst bound = bindings.get(value.field) ?? ({} as Record<string, string>)[value.field]\n",
				why: "A context's bindings are read by name through a plain object: Session's field constructor reads Object.prototype's, is never bound, and the insert through either entry is refused as reading a variable no scope declares."
			}
		]
	})
