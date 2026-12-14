/**
 * A value is over levels of one root (schema/level.ts refuseCrossing): every construct by which a level, a program or a
 * login over one root could read a level of another, of another name or of the same name and other content, is refused
 * where it is built, owned or compiled, as RootsApart naming both roots and the construct, before any key names an
 * installation (the configuration's CrossInstallation is test/unit/cli/cross-installation-keys.test.ts); a declared
 * function's body reaching past its own text is refused as BodyReach; and a read of a level below its own still builds
 * and compiles.
 *
 * The box (cross-installation.fixtures.ts): each way a construct of the level HomeUp reads a level (Path: each Crossing,
 * a body's qualified name and its EXECUTE, a rule's match of a relation and a ChangeSet's member of one), crossed with
 * where that level stands: Home, below HomeUp; HomeSide, beside it over its root; Away, another root, which declares a
 * relation of Home's Item's name and other fields; or Twin, a root named Home as Home is, declaring Away's Item.
 *
 * Oracle (specification), restated per case (outcomeOf): refused as RootsApart, naming Home as the reader's root and
 * the other root by its name, by the Path's own construct, wherever HomeUp reads Away or Twin; a body refused as
 * BodyReach for every qualifier but pg_catalog, its own levels' schemas too, and for its EXECUTE; a body reading its own
 * relation unqualified owned; a relation read by a name HomeUp declares another relation under refused as none of its
 * schema's; a read below builds (a match of it compiles), but a base below another and a login's role over a level
 * below; any other read refused, never as RootsApart.
 */

import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { type UnstatedSpelling, unstatedSpellings } from "#compiler/core/errors.ts"
import {
	isApart,
	type CrossCase,
	crossGen,
	outcomeOf,
	ownedPeek,
	qualifierOf,
	readName,
	readOf,
	reader,
	situationOf,
	situations,
	spelledBody
} from "#test/unit/schema/cross-installation.fixtures.ts"

/** A value over levels of two roots is refused as one, naming both; a read below the reader's level builds. */
export const aValueOverLevelsOfTwoRootsIsRefusedNamingBothWhereverItIsMadeAndAReadBelowItsOwnLevelBuilds =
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
					assert.notEqual(reason._tag, "RootsApart", `${where}: ${result.error.message}`)
					return
				}
				switch (c.path) {
					case "schema":
						assert.deepEqual(
							reason._tag === "BodyReach" ? [reason.fn, reason.reached] : reason._tag,
							["peek", { kind: "schema", schema: qualifierOf(c.where) }],
							`${where}: the schema its body qualifies by: ${result.error.message}`
						)
						return
					case "dynamic":
						assert.deepEqual(
							reason._tag === "BodyReach" ? [reason.fn, reason.reached] : reason._tag,
							["peek", { kind: "dynamic", by: "EXECUTE" }],
							`${where}: its EXECUTE: ${result.error.message}`
						)
						return
					case "relation":
					case "write":
						return assert.fail(
							`${where}: a relation's read is refused by name, never as RootsApart`
						)
					case "base":
					case "match":
					case "attachment":
					case "binding":
					case "rows":
					case "member":
					case "union":
					case "over":
					case "workload":
					case "derived":
					case "login":
						assert.ok(isApart(c.where), `${where}: only a level of another root is apart`)
						assert.deepEqual(
							reason._tag === "RootsApart" ? [reason.reader, reason.read, reason.by] : reason._tag,
							[reader, readName(c.where), c.path],
							`${where}: both roots, by its construct: ${result.error.message}`
						)
				}
			}),
		oracle: {
			kind: "specification",
			name: "a value is over levels of one root, judged by content: a read of another root refused naming both"
		},
		box: "each way a construct of HomeUp reads a level, crossed with that level below it, beside it over its root, of another root, or of another root of its root's name",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/schema/schema.ts",
				original: "\trefuseCrossing(\n\t\tentries.map(",
				replacement: "\t;(() => undefined)(\n\t\tentries.map(",
				why: "Two bases of two roots refused as an antichain over two roots, naming neither root."
			},
			{
				file: "packages/engine/src/query/build/scope.ts",
				original: "\trefuseCrossing([over, written], at, by)\n",
				replacement: "",
				why: "A rule matching a query over another root, or an attachment's child over one, refused as ForeignLevel, a level the reader merely lacks."
			},
			{
				file: "packages/engine/src/query/build/query.ts",
				original: '\t\trefuseCrossing(levels, builderLoc(label, []), "binding")\n',
				replacement: "",
				why: "A relation parameter bound to a query of another root refused as a binding of a level apart, naming neither root."
			},
			{
				file: "packages/engine/src/query/build/state.ts",
				original: '\t\trefuseCrossing(levels, builderLoc(label, []), "rows")\n',
				replacement: "",
				why: "A call of rows arguments over two roots refused as levels apart, naming neither root."
			},
			{
				file: "packages/engine/src/write/changeset/value.ts",
				original: '\t\trefuseCrossing([over, written], builderLoc(label, []), "member")\n',
				replacement: "",
				why: "A ChangeSet member reading a query of another root refused as malformed, naming neither root."
			},
			{
				file: "packages/engine/src/write/changeset/value.ts",
				original: '\t\trefuseCrossing([a, b], builderLoc(label, []), "union")\n',
				replacement: "",
				why: "ChangeSet.union over two roots refused as malformed, naming neither root."
			},
			{
				file: "packages/engine/src/write/changeset/value.ts",
				original: '\t\trefuseCrossing([level, over], builderLoc(label, []), "over")\n',
				replacement: "",
				why: "ChangeSet.over taking a ChangeSet of another root refused by the level rule, naming neither root."
			},
			{
				file: "packages/engine/src/program/input.ts",
				original:
					'\t\t\t\tcatchCompileError(() => refuseCrossing([named, carried], loc, "workload")),\n',
				replacement: "\t\t\t\tResult.ok(undefined),\n",
				why: "A workload serving a program over another root's level refused as malformed, naming neither root."
			},
			{
				file: "packages/engine/src/schema/schema.ts",
				original: "\t\trefuseCrossing(\n\t\t\t[...base.levels, over],\n",
				replacement: "\t\t;(() => undefined)(\n\t\t\t[...base.levels, over],\n",
				why: "A derived relation over another root's query refused by the level rule, naming neither root."
			},
			{
				file: "packages/engine/src/schema/world.ts",
				original: "\t\t\trefuseCrossing(\n\t\t\t\t[\n",
				replacement: "\t\t\t;(() => undefined)(\n\t\t\t\t[\n",
				why: "A login holding a role over another root's level refused as a role over another base, naming neither root."
			},
			{
				file: "packages/engine/src/schema/function-own.ts",
				original: "\t\t\t\t!qualifiers.has(nameOf(t)) &&\n",
				replacement: "\t\t\t\tfalse &&\n",
				why: "A declared function's body naming another root's table by its schema, away.item, owned and installed."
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
 * unstatedSpellings), in a body that reads Away's Item through it, as BodyReach. Oracle (specification): a body states
 * its SQL in its own text, under its own search_path.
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
				assert.deepEqual(
					reason._tag === "BodyReach" ? [reason.fn, reason.reached] : reason._tag,
					["peek", { kind: "dynamic", by }],
					`${by}: the spelling, in the body: ${result.error.message}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "a body states its SQL in its own text, naming no schema but pg_catalog"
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
