/**
 * grizzle v1 reads nothing across installations (docs/schema.md "One installation reads no other"): every construct by
 * which a level, a program, a login or a declared function's body of one installation could read a relation, a view or
 * a program of another is refused where it is built, owned or compiled, as CrossInstallation naming both installations
 * (core/errors.ts CrossRead), and a read of a level below its own, inside its installation, still builds and compiles.
 *
 * The box (cross-installation.fixtures.ts): each way a construct of the level HomeUp reads a level (Path: each Crossing,
 * a body's qualified name and its EXECUTE, a rule's match of a relation and a ChangeSet's member of one), crossed with
 * where that level stands: Home, below HomeUp; HomeSide, beside it in its installation; or Away, another installation,
 * whose root declares a relation of Home's Item's name and other fields.
 *
 * Oracle (specification): docs/schema.md "One installation reads no other", restated per case (outcomeOf): refused as
 * CrossInstallation, naming Home as the reader and Away as the read installation by the Path's own construct, wherever
 * HomeUp reads Away; a body refused for every qualifier no level below its own installs, its EXECUTE for any SQL; a
 * relation read by a name HomeUp declares another relation under refused as none of its schema's; a read below builds
 * (a match of it compiles), but a base below another and a login's role over a level below; any other read refused,
 * never as CrossInstallation.
 */

import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { type UnstatedSpelling, unstatedSpellings } from "#compiler/core/errors.ts"
import {
	away,
	type CrossCase,
	crossGen,
	outcomeOf,
	ownedPeek,
	qualifierOf,
	readOf,
	reader,
	situationOf,
	situations,
	spelledBody
} from "#test/unit/schema/cross-installation.fixtures.ts"

/** A read across installations is refused as one, naming both; a read below the reader's level builds. */
export const aReadOfAnotherInstallationIsRefusedNamingBothWhereverItIsMadeAndAReadBelowItsOwnLevelBuilds =
	property.exhaust(finite(crossGen), {
		needs: {},
		situations,
		check: (_, k: Case<string>) => (c: CrossCase) =>
			Effect.sync(() => {
				k.note(situationOf(c))
				const where = situationOf(c)
				const result = readOf(c.path, c.where)
				const expected = outcomeOf(c)
				if (expected === "builds") {
					assert.ok(result.ok, `${where}: builds, not ${result.ok ? "" : result.error.message}`)
					return
				}
				assert.ok(!result.ok, `${where}: refused, not built`)
				const reason = result.error.reason
				if (expected === "refused") {
					assert.notEqual(reason._tag, "CrossInstallation", `${where}: ${result.error.message}`)
					return
				}
				assert.ok(reason._tag === "CrossInstallation", `${where}: ${result.error.message}`)
				assert.equal(reason.installation, reader, `${where}: the reader`)
				switch (c.path) {
					case "schema":
						assert.deepEqual(
							reason.read,
							{ kind: "schema", schema: qualifierOf(c.where), fn: "peek" },
							`${where}: the schema its body qualifies by`
						)
						return
					case "dynamic":
						assert.deepEqual(
							reason.read,
							{ kind: "dynamic", fn: "peek", by: "EXECUTE" },
							`${where}: its EXECUTE`
						)
						return
					case "relation":
					case "write":
						return assert.fail(
							`${where}: a relation's read is refused by name, never as CrossInstallation`
						)
					default:
						assert.deepEqual(
							reason.read,
							{ kind: "installation", installation: away, by: c.path },
							`${where}: the installation read, by its construct`
						)
				}
			}),
		oracle: {
			kind: "specification",
			name: 'docs/schema.md "One installation reads no other"'
		},
		box: "each way a construct of HomeUp reads a level, crossed with that level below it, beside it in its installation, or of another installation",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/schema/schema.ts",
				original: "\trefuseCrossing(\n\t\tentries.map(",
				replacement: "\t;(() => undefined)(\n\t\tentries.map(",
				why: "Two bases of two installations refused as an antichain over two roots, naming neither installation."
			},
			{
				file: "packages/engine/src/query/build/scope.ts",
				original: "\t\trefuseCrossing([over, written], at, by)\n",
				replacement: "",
				why: "A rule matching a query of another installation, or an attachment's child over one, refused as ForeignLevel, a level the reader merely lacks."
			},
			{
				file: "packages/engine/src/query/build/query.ts",
				original: '\t\trefuseCrossing(levels, builderLoc(label, []), "binding")\n',
				replacement: "",
				why: "A relation parameter bound to a query of another installation refused as a binding of a level apart, naming neither installation."
			},
			{
				file: "packages/engine/src/query/build/state.ts",
				original: '\t\trefuseCrossing(levels, builderLoc(label, []), "rows")\n',
				replacement: "",
				why: "A call of rows arguments over two installations refused as levels apart, naming neither installation."
			},
			{
				file: "packages/engine/src/write/changeset/value.ts",
				original: '\t\trefuseCrossing([over, written], builderLoc(label, []), "member")\n',
				replacement: "",
				why: "A ChangeSet member reading a query of another installation refused as malformed, naming neither installation."
			},
			{
				file: "packages/engine/src/write/changeset/value.ts",
				original: '\t\trefuseCrossing([a, b], builderLoc(label, []), "union")\n',
				replacement: "",
				why: "ChangeSet.union over two installations refused as malformed, naming neither installation."
			},
			{
				file: "packages/engine/src/write/changeset/value.ts",
				original: '\t\trefuseCrossing([level, over], builderLoc(label, []), "over")\n',
				replacement: "",
				why: "ChangeSet.over taking a ChangeSet of another installation refused by the level rule, naming neither installation."
			},
			{
				file: "packages/engine/src/program/input.ts",
				original:
					'\t\t\t\tcatchCompileError(() => refuseCrossing([named, carried], loc, "workload")),\n',
				replacement: "\t\t\t\tResult.ok(undefined),\n",
				why: "A workload serving a program over another installation's level refused as malformed, naming neither installation."
			},
			{
				file: "packages/engine/src/schema/schema.ts",
				original: "\t\trefuseCrossing(\n\t\t\t[...base.levels, over],\n",
				replacement: "\t\t;(() => undefined)(\n\t\t\t[...base.levels, over],\n",
				why: "A derived relation over another installation's query refused by the level rule, naming neither installation."
			},
			{
				file: "packages/engine/src/schema/world.ts",
				original: "\t\t\trefuseCrossing(\n\t\t\t\t[\n",
				replacement: "\t\t\t;(() => undefined)(\n\t\t\t\t[\n",
				why: "A login holding a role over another installation's level refused as a role over another base, naming neither installation."
			},
			{
				file: "packages/engine/src/schema/function-own.ts",
				original: "\t\t\t\t!own.has(nameOf(t)) &&\n",
				replacement: "\t\t\t\tfalse &&\n",
				why: "A declared function's body naming another installation's table by its schema, away.item, owned and installed."
			},
			{
				file: "packages/engine/src/query/build/scope.ts",
				original: "\tif (held !== undefined && held !== desc && !sameContent(held, desc)) {\n",
				replacement: "\tif (false) {\n",
				why: "A rule over HomeUp matching Away's Item, a relation only its name makes Home's, compiled as a read of Home's Item."
			},
			{
				file: "packages/engine/src/write/delta/source.ts",
				original:
					"\tif (declared !== undefined && declared !== desc && !sameContent(declared, desc)) {\n",
				replacement: "\tif (false) {\n",
				why: "A ChangeSet over HomeUp inserting Away's Item, a relation only its name makes Home's, built as a write of Home's Item."
			}
		]
	})

/**
 * A declared function's body that runs SQL its own text does not state, or resolves names its pinned search_path does
 * not, is refused by the spelling that does it, whatever it reads: each spelling the source names (core/errors.ts
 * unstatedSpellings), in a body that reads Away's Item through it. Oracle (specification): docs/schema.md "One
 * installation reads no other", its bullet on bodies.
 */
export const aBodyRunningSQLItsTextDoesNotStateIsRefusedByTheSpellingThatRunsIt = property.exhaust(
	finite((source) => source.draw(element(unstatedSpellings))),
	{
		needs: {},
		situations: unstatedSpellings,
		check: (_, k: Case<UnstatedSpelling>) => (by: UnstatedSpelling) =>
			Effect.sync(() => {
				k.note(by)
				const result = ownedPeek(spelledBody(by))
				assert.ok(!result.ok, `${by}: refused, not owned`)
				const reason = result.error.reason
				assert.ok(reason._tag === "CrossInstallation", `${by}: ${result.error.message}`)
				assert.deepEqual(
					[reason.installation, reason.read],
					[reader, { kind: "dynamic", fn: "peek", by }],
					`${by}: the spelling, in the reader's body`
				)
			}),
		oracle: {
			kind: "specification",
			name: 'docs/schema.md "One installation reads no other", bodies'
		},
		box: "each spelling of SQL a body's text does not state, reading Away's Item through it",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/schema/function-own.ts",
				original: '\t\tcase "EXECUTE":\n\t\t\treturn "EXECUTE"\n',
				replacement: "",
				why: "A body running SQL by EXECUTE, whose text reads Away's Item, owned and installed."
			},
			{
				file: "packages/engine/src/schema/function-own.ts",
				original: '\t\tcase "CREATE":\n\t\t\treturn "CREATE"\n',
				replacement: "",
				why: "A body creating an object, whose own body is a text no check reads, owned and installed."
			},
			{
				file: "packages/engine/src/schema/function-own.ts",
				original: '\t\tcase "UESCAPE":\n\t\t\treturn "UESCAPE"\n',
				replacement: "",
				why: 'A body naming away.item by U&"away" UESCAPE, which the scanner reads apart from its qualifier, owned and installed.'
			},
			{
				file: "packages/engine/src/schema/function-own.ts",
				original: '\tif (t.kind === "string" && t.text.toLowerCase() === "search_path") {\n',
				replacement: "\tif (false) {\n",
				why: "A body moving its search_path to Away's schema by set_config, then reading item unqualified, owned and installed."
			},
			{
				file: "packages/engine/src/schema/function-own.ts",
				original:
					'\t\t\treturn next.kind === "string" || next.kind === "dollar" ? "DO" : "stated"\n',
				replacement: '\t\t\treturn "stated"\n',
				why: "A body running a DO block, whose text reads Away's Item, owned and installed."
			}
		]
	}
)
