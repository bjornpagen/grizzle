/**
 * A stored derived relation's head names are its table's declared column names: two whose conversions agree
 * (core/identity.ts conversionOf, a name's segments lowercased and joined by single underscores) are one column
 * identifier, so no table could hold the relation's rows, which the installation keeps live for an IdentifierCollision
 * naming that identifier (analysis/derived/storage.ts LiveReason `unrepresentable`), and two whose conversions differ
 * install as two columns of its table.
 *
 * Property: over drawn pairs of head names, each a spelling (snake_case, camelCase or PascalCase) of a drawn
 * sequence of words, a derived relation unit-local in its unit whose head binds one field under both names is live
 * for IdentifierCollision, naming its words joined by underscores, exactly when the two names spell one sequence of
 * words; otherwise it is stored and installs two columns whose identifiers differ.
 *
 * Oracle: the conversion's specification restated over the words a name is spelled from: a name's segments are its
 * words, so two names convert alike exactly when they spell one sequence. A word is two or three of the letters a
 * and b, so every capital a spelling writes is followed by a lower-case letter and starts a segment of its own (a
 * capital beside a capital would read as one acronym segment, which the model does not state).
 *
 * Inputs, constructed: a collision is one sequence of words under two of its spellings that differ as text (a head
 * is a record, so two equal names would be one field); names apart are a sequence and that sequence with one word
 * changed to another or one word appended, each spelled any way. The three are drawn equally often.
 *
 * Features: a collision of one word's spellings, a collision of several words' spellings, names apart by a changed
 * word, names apart by an appended word, names apart in one spelling.
 *
 * What a stored derived relation installs, each column's type, typmod and collation, and its rows against its
 * definition, is PostgreSQL's to judge, in the database suites.
 */

import * as Result from "@bjornpagen/grizzle-text/base/result"
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import { installOptions } from "#compiler/physical/install/compile.ts"
import { compileInstallation } from "#compiler/program/install.ts"
import { own } from "#compiler/schema/own.ts"
import { succeeded } from "#test/support/assert.ts"
import { decodedSchema } from "#test/support/fixtures/ir/desc.ts"
import { installationNamesOf } from "#test/support/kernel/naming.ts"
import {
	type Feature,
	installFeatures,
	pairSpace,
	pairs,
	spell
} from "#test/unit/derived/install.fixtures.ts"

/**
 * Derived relation view columns keep live a relation of two head names converting to one column identifier, and
 * install names converting apart.
 *
 * @limitKind derived
 * @owner test/unit/derived/install.test.ts's property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 25, a quarter of 100, what its suite stated before it became a property
 *   (test/unit/derived/install.test.ts:185 at 8cad5bce); steered, one case per situation: each steered case reaches the
 *   situation its turn aims at by construction (install.fixtures.ts pairSpace: one word's or two words' collision, a
 *   drawn changed or appended word, or a changed word under one spelling twice), and the runner's turns aim a window's
 *   cases at distinct pending situations (the toolchain's features.ts Turns), so no situation is pending after as many
 *   steered cases as there are situations
 */
export const derivedRelationViewColumnsKeepLiveTwoHeadNamesConvertingToOneColumnIdentifierAndInstallNamesConvertingApart =
	property.explore(pairSpace, {
		needs: {},
		budget: { floor: 25, steered: installFeatures.length },
		situations: installFeatures satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (p) =>
			Effect.sync(() => {
				const a = spell(p.left, p.spelled[0])
				const b = spell(p.right, p.spelled[1])
				const installed = Result.flatMap(own(decodedSchema(pairs(a, b))), (owned) =>
					compileInstallation(owned, installOptions(owned))
				)
				if (Arr.makeEquivalence(Str.Equivalence)(p.left, p.right)) {
					c.note(
						p.left.length === 1
							? "a collision of one word's spellings"
							: "a collision of several words' spellings"
					)
					const holding = succeeded(installed).checked.holdings.get("Pairs")
					if (holding?.kind !== "live" || holding.why.kind !== "unrepresentable") {
						return assert.fail("Pairs kept live, its table unable to hold its rows")
					}
					const reason = holding.why.refusal.reason
					if (reason._tag !== "IdentifierCollision") {
						return assert.fail(`an IdentifierCollision, not ${reason._tag}`)
					}
					assert.equal(
						reason.identifier,
						Arr.join(p.left, "_"),
						"the identifier both head names convert to"
					)
					return
				}
				c.note(
					p.kind === "an appended word"
						? "names apart by an appended word"
						: "names apart by a changed word"
				)
				if (p.spelled[0] === p.spelled[1]) {
					c.note("names apart in one spelling")
				}
				const N = installationNamesOf(succeeded(installed))
				assert.notEqual(
					N.columnIdent({ name: "Pairs" }, a),
					N.columnIdent({ name: "Pairs" }, b),
					"two names converting apart are two view columns"
				)
			}),
		oracle: {
			kind: "specification",
			name: "two names convert alike exactly when they spell one sequence of words, to the words joined by underscores"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/derived/analyze.ts",
				original: `\t\tconst columns = DeclaredNamespace.columns(\`relation \${relation}'s field\`)\n\t\treturn mapNonEmpty(heading, (c): DeclaredColumn => {\n\t\t\tconst name = unwrap(\n`,
				replacement: `\t\treturn mapNonEmpty(heading, (c): DeclaredColumn => {\n\t\t\tconst columns = DeclaredNamespace.columns(\`relation \${relation}'s field\`)\n\t\t\tconst name = unwrap(\n`,
				why: "analysis/derived/analyze.ts declaredHeading declares each head column in a namespace of its own, so no two ever collide; a collision installs as two columns."
			}
		]
	})
