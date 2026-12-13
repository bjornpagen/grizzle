/**
 * Keys over a retyped field, and key swaps, generated, on a relation that may hold rows.
 *
 * A key whose definition changes under its own name is built under a swap name and swapped in, and the swap name is
 * never a name ownership registers. A key's name is its constraint's, minted at the naming door from its identity: a
 * candidate key's segments name its relation and its columns, a digest of the identity after them
 * (`__task_key_a_<digest>`, `__task_key_a_next_<digest>`), so its definition changes under its own name only when a
 * field it holds changes type; the primary key's (`__task_pk_<digest>`) names no field, so it changes under its name
 * when it moves to other fields. A swap name is minted from the identity of the key it swaps (identity.swap,
 * `__next_task_key_a_<digest>`): one spelled where a standing name is, the key's own or the key over the same columns
 * and a field named `next`, would have the build's DROP INDEX ... IF EXISTS drop that live key's index. A key over a
 * field retyped in place is no swap: the conversion drops it first, since PostgreSQL would carry it across under its
 * old definition, and it is added again right after the conversion in the same Structure transaction, under the
 * conversion's lock, so it holds at every commit (built concurrently as a new key, it held no row written between
 * Structure and Validate). The relations here have fields named after the words key names are made of (`next`, `ix`,
 * `key`, `pk`), a primary key, a key over the first field, a key over the first two, and a key over the third; one
 * successor retypes the first field from integer to bigint, another moves the primary key to the second and third
 * fields; and one aliases Task as Task_, a name converting to its own table, which names every key anew, its primary
 * key kept or moved. Properties:
 *
 * - every key over the retyped field is dropped in Structure before the conversion and added again there after it,
 *   under its own name, and never built concurrently or under a swap name;
 * - the moved primary key is built under its swap name and attached under its own name;
 * - each key of the aliased relation is renamed once, by RENAME CONSTRAINT, and its draft builds, attaches and drops no
 *   key: a statement a key, no page of the table read for any; and the aliased relation's moved primary key is built
 *   under its own name, never a temporary, and attached from that index;
 * - every statement a successor's draft drafts names, among the relation's indexes and keys, only those keys and their
 *   swap names;
 * - over the installations of every drawn schema, no swap name of an index or a key is a name the installation
 *   registers, and no registered name lies in the swap names' namespace.
 *
 * Oracle: the properties above, a specification read off the drafted statements' slots and names, and the names each
 * installation registers.
 */

import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { caseGen, type Feature, swaps } from "#test/unit/deploy/swaps.fixtures.ts"

/** Keys over a retyped field, and key swaps add a retyped key again in the conversion's transaction, and build a moved primary key under a swap name no installation registers. Its rotating stream runs its suite's 60 runs from before it was a property (test/unit/deploy/swaps.test.ts at 4ca3036a); every case reaches both its situations (caseGen, aimed at each by itself), so its steered phase is one case per situation, derived. */
export const keysOverARetypedFieldAndKeySwapsAddARetypedKeyAgainInTheConversionsTransactionAndBuildAMovedPrimaryKeyUnderASwapNameNoInstallationRegisters =
	property.explore(caseGen, {
		needs: {},
		budget: { floor: 15 },
		check: (_, c: Case<Feature>) => (value) => Effect.sync(() => swaps(c, value)),
		oracle: {
			kind: "specification",
			name: "the drafted statements' slots and names, against the names each installation registers"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/diff/diff.ts",
				original: "\t\tconst index = old?.name === c.name ? this.swapName(t, c.name) : c.name\n",
				replacement: "\t\tconst index = old !== undefined ? this.swapName(t, c.name) : c.name\n",
				why: "A key the target names and defines anew on a table it keeps is built under a temporary and attached under its name only in Publish, so a Structure step reading through it finds no build of its name to move before it (TC18's rotating case 171 of lock-demand, seed 0xe4c6cd46, an internal compiler error of the draft): the aliased relation's moved key is built under its swap name."
			},
			{
				file: "packages/engine/src/deploy/diff/declared.ts",
				original: "\t\t\treturn table === undefined ? [] : [[nameKey(table), table]]",
				replacement: "\t\t\treturn []",
				why: "A key the target defines alike but for its name is built anew and attached, its old one dropped, where one RENAME CONSTRAINT renames it with its index: the aliased relation's draft builds an index for each of its keys, reading every page of the table."
			},
			{
				file: "packages/engine/src/deploy/diff/declared.ts",
				original:
					"\t\tconst direct = moves.filter((m) => !vacates(m))\n\t\tconst through = moves.filter(vacates).map(",
				replacement: "\t\tconst direct = moves.filter(() => false)\n\t\tconst through = moves.map(",
				why: "Every renamed key goes through an aside name, though no other renamed part takes its name: the aliased relation's keys are each renamed twice, where one RENAME CONSTRAINT renames each."
			},
			{
				file: "packages/engine/src/core/identity.ts",
				original: `\t\tmint("swap", [of], ["next", ...nameSegments(of)], \`the next \${of}\`, hashed)`,
				replacement: `\t\tmint("swap", [of], ["next", ...nameSegments(of)], \`the next \${of}\`, readable(of))`,
				why: "A swap name is minted as the name of the key it swaps, a standing name; the property that no swap name is a registered name fails."
			}
		]
	})
