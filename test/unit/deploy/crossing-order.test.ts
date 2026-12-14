/**
 * A crossing (deploy/render/generate.ts crossedOf) runs the relocation's carrying, then the renames in place, then the
 * relocation's restating: every statement before the first ALTER SCHEMA ... RENAME names only the record's schemas, and
 * every statement that names a level's schema as the target names it, a restated function's type, a grant, comes after
 * the rename that makes that name stand.
 *
 * - **Property:** each schema compiled under a key, its target record is restated as a record before keys would hold
 *   it: its internals in its root's schema (`rooted`), each level's schema and each schema of whole views under the
 *   name a grizzle before keys gave it, the key for the root, the level's conversion for the rest (renamedInPlace
 *   backwards); then relocated against
 *   the target and renamed in place to it. In the crossing, no statement before the last schema rename names a target
 *   level schema, every carried statement precedes every rename, every restated statement follows them, and the record
 *   the crossing leaves places each level in its target schema.
 * - **Oracle:** specification, PostgreSQL's: a statement naming a schema runs only once the schema stands under that
 *   name (3F000 otherwise, as 2248ec04's populated adoption met at statement 84 of its crossing).
 * - **Space:** generated schemas (install.fixtures.ts generatedGen).
 * - **Features:** a crossing that renames level schemas.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Space } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import { formerInternalName, identifierOf, identity } from "#compiler/core/identity.ts"
import { relocated } from "#compiler/deploy/diff/relocate.ts"
import { renamedInPlace } from "#compiler/deploy/diff/renamed.ts"
import { crossedOf } from "#compiler/deploy/render/generate.ts"
import { finishSnapshot, targetState } from "#compiler/deploy/snapshot/build.ts"
import { installedState } from "#compiler/deploy/snapshot/read.ts"
import { transformRecorded } from "#compiler/deploy/snapshot/recorded.ts"
import type { InstallationState } from "#compiler/deploy/snapshot/types.ts"
import { lawChecks } from "#compiler/deploy/snapshot/violation.ts"
import {
	innerIdent,
	namedIdent,
	parseIdent,
	qualifiedIdent
} from "#compiler/physical/obligations/graph.ts"
import type { ObjectName } from "#compiler/sql/ast.ts"
import { printStatement } from "#compiler/sql/print.ts"
import { type AstHooks, identityHooks, transformStatements } from "#compiler/sql/transform.ts"
import { installedTypes } from "#compiler/sql/type-schemas.ts"
import { succeeded } from "#test/support/assert.ts"
import { firstCodes } from "#test/support/compile.ts"
import type { SchemaDesc } from "#test/support/fixtures/ir/desc.ts"
import { atKey } from "#test/support/kernel/naming.ts"
import { compile } from "#test/support/migrate/kit.ts"
import { generatedGen } from "#test/support/unit/physical/install.fixtures.ts"

/** What the property reaches: a crossing that renames level schemas. */
type Feature = "a crossing that renames level schemas"

const situations: ReadonlyArray<Feature> = ["a crossing that renames level schemas"]

const space: Space<SchemaDesc> = (source) => generatedGen(source)

/** The key every case installs under. */
const key = "crossk"

/**
 * `state`, a record of this grizzle's layout, restated in the rooted layout a grizzle before keys laid it out in: each
 * object of the internals schema in the root's schema, under its name led by `__`.
 */
const rooted = (state: InstallationState, internals: string, root: string): InstallationState => {
	const former = <Q extends ObjectName>(q: Q): Q =>
		q.schema === internals
			? { ...q, schema: root, name: Str.startsWith("__")(q.name) ? q.name : formerInternalName(q.name) }
			: q
	const hooks: AstHooks = {
		...identityHooks,
		objectName: (q) => former(q),
		typeRef: (t) =>
			t.kind === "named" && t.schema === internals
				? { ...t, schema: installedTypes(root), name: former(t).name }
				: t,
		functionRef: (f) => (f.schema === internals ? { ...f, ...former(f) } : f)
	}
	const ident = (id: string): string => {
		const g = parseIdent(id)
		if (!("schema" in g) || g.schema !== internals) {
			return id
		}
		return "relation" in g
			? innerIdent(g.kind, root, former({ schema: internals, name: g.relation }).name, g.name)
			: qualifiedIdent(g.kind, root, former({ schema: internals, name: g.name }).name)
	}
	const internalsIdent = namedIdent("schema", internals)
	return {
		...state,
		manifest: {
			...state.manifest,
			objects: Arr.flatMap(state.manifest.objects, (o) =>
				o.ident === internalsIdent
					? []
					: [
							{
								...o,
								ident: ident(o.ident),
								ddl: Arr.map(transformRecorded(o.ddl, hooks), (s) =>
									s.kind === "createConstraintTrigger" &&
									Arr.some(o.ddl, (d) => d.kind === "createJudgeMarker") &&
									!Str.startsWith("__")(s.name)
										? { ...s, name: formerInternalName(s.name) }
										: s
								),
								unnamed: Arr.map(o.unnamed, ident)
							}
						]
			),
			roleDefaults: Arr.map(state.manifest.roleDefaults, (g) => ({
				...g,
				setup: transformStatements(g.setup, hooks)
			})),
			publicRevokes: transformStatements(state.manifest.publicRevokes, hooks)
		}
	}
}

/** Whether the printed statement `text` names the schema `schema`, quoted, as the printer quotes every name. */
const names = (text: string, schema: string): boolean => Str.includes(`"${schema}"`)(text)

/** A crossing that renames level schemas carries, then renames, then restates. */
export const aCrossingRunsItsRenamesAfterEveryCarriedStatementAndBeforeEveryStatementNamingATargetSchema =
	property.explore(space, {
		needs: {},
		situations,
		budget: { floor: 10, steered: situations.length },
		check: (_, c: Case<Feature>) => (desc) =>
			Effect.sync(() => {
				c.note("a crossing that renames level schemas")
				const installation = compile(desc, {
					schema: atKey(key),
					logins: [],
					extensions: [],
					codes: firstCodes
				})
				const content = succeeded(
					targetState({ installation, checks: lawChecks(installation) }),
					"the installation's content"
				)
				const state = installedState(succeeded(finishSnapshot(content), "the snapshot"))
				const internals = installation.names.schema
				/** Each level's target schema, `<key>_<conversion>`, and the name a grizzle before keys gave it: the root's,
				 * the key itself, which its ledger stood in and the crossing reads its key off (core/crossing.ts keyed);
				 * every other level's, its conversion alone. */
				const levelNames = Arr.map(state.levels, (l, i) => {
					const target: string = l.schema
					return [target, i === 0 ? key : Str.slice(key.length + 1)(target)] as const
				})
				const wholeNames = Arr.map(
					state.levels,
					(l, i) =>
						[
							identifierOf(identity.wholeSchema(l.schema)) as string,
							identifierOf(
								identity.wholeSchema(
									(levelNames[i]?.[1] ?? "") as typeof l.schema
								)
							) as string
						] as const
				)
				const held = new Set(Arr.map(state.manifest.objects, (o) => o.ident))
				const backwards = renamedInPlace(rooted(state, internals, key), {
					schemas: new Map(levelNames),
					wholeViews: new Map(Arr.filter(wholeNames, ([to]) => held.has(namedIdent("schema", to)))),
					roles: new Map()
				}).previous
				const forward = new Map(Arr.map(levelNames, ([to, from]) => [from, to] as const))
				const forwardWholes = new Map(
					Arr.map(
						Arr.filter(wholeNames, ([to]) => held.has(namedIdent("schema", to))),
						([to, from]) => [from, to] as const
					)
				)
				const renames = { schemas: forward, wholeViews: forwardWholes, roles: new Map<string, string>() }
				const relocation = relocated(backwards, content, internals, renames)
				const renamed = renamedInPlace(relocation.previous, renames)
				const crossed = crossedOf(relocation, renamed, [], internals)
				const texts = Arr.map(crossed.statements, printStatement)
				const isRename = (i: number): boolean => {
					const s = crossed.statements[i]
					return s?.kind === "rename" && (s.object === "SCHEMA" || s.object === "ROLE")
				}
				const renameAt = Arr.filter(
					Arr.map(texts, (_, i) => i),
					isRename
				)
				const lastRename = renameAt.at(-1) ?? -1
				const firstRename = renameAt[0] ?? texts.length
				const targets = Arr.filter(
					Arr.map(levelNames, ([to]) => to),
					(to) => !forward.has(to)
				)
				for (const [i, text] of texts.entries()) {
					if (i < lastRename && !isRename(i)) {
						for (const target of targets) {
							assert.ok(
								!names(text, target),
								`statement ${i + 1}, before the renames end, names the target schema ${target}: ${text}`
							)
						}
					}
				}
				assert.equal(
					firstRename,
					relocation.carried.length,
					"every carried statement precedes the first rename"
				)
				assert.equal(
					texts.length - 1 - lastRename,
					forward.size === 0 ? texts.length - relocation.carried.length : relocation.restated.length + 1,
					"every restated statement follows the last rename, and the crossing's end follows them"
				)
				assert.ok(
					texts.length === 0 || crossed.statements.at(-1)?.kind === "terminateLogins",
					"a crossing ends with the end of its logins' other sessions (crossingEnd)"
				)
				assert.deepEqual(
					Arr.map(crossed.previous.levels, (l) => l.schema as string),
					Arr.map(state.levels, (l) => l.schema as string),
					"the crossed record places each level in its target schema"
				)
			}),
		oracle: {
			kind: "specification",
			name: "PostgreSQL: a statement naming a schema runs once the schema stands under that name (3F000)"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/render/generate.ts",
				original:
					"\tstatements: [...relocation.carried, ...renamed.statements, ...relocation.restated]\n",
				replacement:
					"\tstatements: [...relocation.carried, ...relocation.restated, ...renamed.statements]\n",
				why: "L5's renames-last order: the restated functions and grants name the target's schemas and roles before the renames make them stand, and the crossing dies 3F000 at its first (2248ec04's populated adoption, statement 84)."
			}
		]
	})
