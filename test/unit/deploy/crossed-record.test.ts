/**
 * A record crossed from a format before stored columns were typed (core/crossing.ts storedByColumns, then
 * afterAsUnnamed) is read as generate drafts from it: what each object is created after (deploy/snapshot/recorded.ts
 * createdAfter) and the COMMENTs it states (recordedComments), each read off its replayed statements
 * (drawnStatements), where a crossed stored table draws nothing. metis's analytics installation, drafted at
 * grizzle 5be20ee2, crossed so and refused at generate with the internal invariant "a committed snapshot holds no crossed
 * stored table", reading its record's edges.
 *
 * - **Property:** each schema compiled, its target state's manifest (build.ts targetState) recorded as a format before
 *   e40af629 held it, every stored table's CREATE whole and every object's edges stated whole (`after`), then stepped
 *   through the two crossings that move those (core/crossing.ts crossed): createdAfter over the crossed record is
 *   createdAfter over the compile's record, and recordedComments over it is the compile's comments but those on a
 *   crossed stored table and its columns, which the migration drafted from it creates again.
 * - **Oracle:** second implementation, the compile's own record (recordedManifest) and comments (physical/install/
 *   comments.ts commentsOf), against those read off the crossed record.
 * - **Space:** generated schemas (install.fixtures.ts generatedGen) and, half the cases, runner-advice's schema
 *   (schemas.ts runnerSchema), whose derived relation Ones is a stored table.
 * - **Features:** a crossed stored table.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { int, type Space } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option } from "effect"
import { canonicalTextOf } from "#compiler/core/canonical.ts"
import { crossed, crossings } from "#compiler/core/crossing.ts"
import { trusted } from "#compiler/core/trusted.ts"
import { targetState } from "#compiler/deploy/snapshot/build.ts"
import {
	createdAfter,
	type RecordedManifest,
	recordedComments,
	recordedDdl,
	recordedManifest
} from "#compiler/deploy/snapshot/recorded.ts"
import { lawChecks } from "#compiler/deploy/snapshot/violation.ts"
import { succeeded } from "#test/support/assert.ts"
import { firstCodes } from "#test/support/compile.ts"
import { atName } from "#test/support/kernel/naming.ts"
import { compile, type DeploySubject } from "#test/support/migrate/kit.ts"
import { runnerSchema } from "#test/support/unit/deploy/schemas.ts"
import { generatedGen } from "#test/support/unit/physical/install.fixtures.ts"

/** The crossings a record holding a stored table's CREATE whole and every edge (`after`) is stepped through to state
 * them as this format does: storedByColumns (lane DRIFT-FN, e40af629) and afterAsUnnamed (lane MANIFEST-CENSUS,
 * 2912b493), each found in the roster by its pin. */
const chain = Arr.map(
	["e40af6298383fb1cb22424fb706e0d61267a453c", "2912b4933417f36f82eaf5840b1308d2ea5c577f"] as const,
	(pin) =>
		defined(
			Option.getOrUndefined(Arr.findFirst(crossings, (c) => c.pin === pin)),
			`the crossing pinned at ${pin}`
		)
)

/** What the property reaches: a record crossed holding a crossed stored table. */
const crossedSituations = ["a crossed stored table"] as const

/** runner-advice's schema with its stored relation, or a generated schema, each half the cases. */
const crossedSpace: Space<DeploySubject> = (source) =>
	source.draw(int(0, 1)) === 0 ? runnerSchema(true) : generatedGen(source)

/** A record crossed from before stored columns were typed reads the compile's edges, and its comments but a crossed
 * stored table's. */
export const aRecordCrossedFromBeforeStoredColumnsWereTypedReadsTheCompilesEdgesAndItsCommentsButACrossedStoredTables =
	property.explore(crossedSpace, {
		needs: {},
		situations: crossedSituations,
		budget: { floor: 10, steered: crossedSituations.length },
		check: (_, c: Case<"a crossed stored table">) => (desc) =>
			Effect.sync(() => {
				const installation = compile(desc, {
					schema: atName("crossed_record"),
					logins: [],
					extensions: [],
					codes: firstCodes
				})
				const { manifest } = succeeded(
					targetState({ installation, checks: lawChecks(installation) }),
					"the installation's content"
				)
				const record = recordedManifest(manifest)
				/** Each object as a format before e40af629 recorded it: a stored table's CREATE whole, every other statement
				 * as recorded, and every edge into it. */
				const objects = Arr.map(manifest.objects, (o) => {
					const recorded = recordedDdl(o)
					return {
						kind: o.kind,
						ident: o.ident,
						ddl: Arr.map(o.ddl, (s, at) =>
							s.kind === "createStoredTable" ? s : defined(recorded[at], "a recorded statement")
						),
						after: Arr.flatMap(manifest.edges, (e) => (e.to === o.ident ? [e.from] : []))
					}
				})
				const stepped = succeeded(
					crossed(chain, {
						snapshot: {},
						manifest: { objects },
						derived: {}
					}),
					"the record crossed"
				)
				const crossedRecord: RecordedManifest = {
					...record,
					objects: trusted<RecordedManifest["objects"]>(stepped.manifest["objects"])
				}
				const crossedTables = new Set(
					Arr.flatMap(crossedRecord.objects, (o) =>
						Arr.flatMap(o.ddl, (s) =>
							s.kind === "crossedStoredTable" ? [canonicalTextOf(s.name)] : []
						)
					)
				)
				if (crossedTables.size > 0) {
					c.note("a crossed stored table")
				}
				assert.equal(
					canonicalTextOf([...createdAfter(crossedRecord)]),
					canonicalTextOf([...createdAfter(record)]),
					"the crossed record reads the compile's edges"
				)
				assert.equal(
					canonicalTextOf(recordedComments(crossedRecord)),
					canonicalTextOf(
						Arr.filter(
							manifest.comments,
							({ on }) =>
								!(
									(on.kind === "TABLE" && crossedTables.has(canonicalTextOf(on.name))) ||
									(on.kind === "COLUMN" && crossedTables.has(canonicalTextOf(on.relation)))
								)
						)
					),
					"the crossed record reads the compile's comments but a crossed stored table's"
				)
			}),
		oracle: {
			kind: "second-implementation",
			name: "the compile's own record (recordedManifest) and comments, against those read off the crossed record"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/snapshot/recorded.ts",
				original: "\tddl.flatMap((s) => (isCrossed(s) ? [] : [replayable(s)]))",
				replacement:
					'\tddl.flatMap((s) => (s.kind === "crossedConstant" ? [] : [replayedStatement(s)]))',
				why: "A crossed stored table is replayed as a committed record's statement is, so reading a crossed record's edges and comments refuses at generate with the internal invariant metis's analytics installation met."
			}
		]
	})
