/**
 * A served single statement's text, as @bjornpagen/grizzle/compile's `assembled` gives it over its served units, is the
 * text the runtime sends, byte for byte, with as many placeholders in the same order: the export is the runtime's own
 * assembly (runtime/write/parted.ts assembled, through plan/serve.ts), never a copy of it. A copy drifts: qti-pie's
 * plan budget kept one, which joined each arm as a string after the arms became cut texts, so it printed
 * `[object Object]` for every arm and measured none of a student action's largest statements. And the text the runtime
 * sends when every unit is sent is its artifact's whole text, byte for byte: the units are cut from the statement the
 * printer prints (write/program/single.ts partedOf), so what the server is sent is what the program holds.
 *
 * Box: an insert of a fact into each of two to four relations, each keyed again, so the write's statement holds a part
 * per relation, every part sent; for the whole text, each with a delete by a query of a keyed relation's facts or none,
 * an exact delete whose input the binding leaves read once (sql/bind.ts impliedMembership).
 *
 * Oracle: second implementation, the runtime's loaded write (runtime/write/flight.ts partedFlight), whose form's text is
 * the one a Db prepares and sends as it stands; for the whole text, the artifact's print of its bound statement
 * (sql/emit.ts printedOf), which the program's every statement is held to.
 */

import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { relations, sentPairs, wholePairs, written } from "#test/unit/write/sent-text.fixtures.ts"

/** A served single statement's exported assembly is the text and placeholders the runtime sends, byte for byte. */
export const aServedSingleStatementsExportedAssemblyIsTheTextAndPlaceholdersTheRuntimeSendsByteForByte =
	property.exhaust(
		finite((source) => source.draw(relations)),
		{
			needs: {},
			situations: [],
			check: () => (n) =>
				Effect.sync(() => {
					const pairs = sentPairs(n)
					assert.ok(
						pairs.length > 0,
						`an insert into ${n} relations sends a single statement by its parts`
					)
					for (const p of pairs) {
						assert.equal(
							p.exported.text,
							p.runtime.text,
							`statement ${p.index}: the exported assembly's text is the runtime's`
						)
						assert.equal(
							p.exported.params,
							p.runtime.params,
							`statement ${p.index}: the exported assembly's placeholders are the runtime's`
						)
					}
				}),
			oracle: {
				kind: "second-implementation",
				name: "the runtime's loaded write, the form a Db prepares and sends"
			},
			box: "an insert into two to four relations, each a part of one statement",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/plan/serve.ts",
					original: "\tassembled,\n\ttype AssembledText,",
					replacement:
						'\ttype AssembledText,\n} from "#compiler/runtime/write/parted.ts"\nexport const assembled = (units: ReadonlyArray<{ readonly kind: string; readonly ctes: { readonly head: string }; readonly arm?: unknown; readonly arms?: ReadonlyArray<unknown> }>) => ({ text: "WITH " + units.map((u) => u.ctes.head).join(",\\n") + "\\n" + units.flatMap((u) => (u.kind === "part" ? [u.arm] : (u.arms ?? []))).join("\\nUNION ALL\\n"), params: [] })\nexport {',
					why: "The export routed through a reimplementation of the assembly, as qti-pie's plan budget kept one: it joins the arms as strings, so each cut text prints as [object Object] and no placeholder is numbered."
				}
			]
		}
	)

/** A single statement sent by its every unit is its artifact's whole text, byte for byte. */
export const aSingleStatementSentByItsEveryUnitIsItsArtifactsWholeTextByteForByte =
	property.exhaust(written, {
		needs: {},
		situations: [],
		check: () => (w) =>
			Effect.sync(() => {
				const pairs = wholePairs(w)
				assert.ok(
					pairs.length > 0,
					`an insert into ${w.relations} relations sends a single statement by its parts`
				)
				for (const p of pairs) {
					assert.equal(
						p.sent,
						p.whole,
						`statement ${p.index}: the text sent is the artifact's whole text`
					)
				}
			}),
		oracle: {
			kind: "second-implementation",
			name: "the artifact's print of its bound statement, the text the program holds"
		},
		box: "an insert into two to four relations, each a part of one statement, with an exact delete by a query or none",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/program/single.ts",
				original: "\tconst printed = printedOnce(bound)\n",
				replacement: "\tconst printed: SqlStatement = bound\n",
				why: "The units are cut from the bound statement unprinted, so a CTE the binding left read once, an exact delete's input whose held key's membership it no longer states, stays a CTE in the text sent, which the whole prints in place."
			},
			{
				file: "packages/engine/src/write/insert/statement.ts",
				original: "\tw.cx.beginWriteStatement(w.start, params)\n",
				replacement: "\tw.cx.beginWriteStatement(ownStatement, params)\n",
				why: "Each write statement is begun on its lowering at r0 rather than where its context's names start, so a part of a single statement names from r0 again beside the parts before it, and the statement reads a name another part defines (a print-scope defect)."
			}
		]
	})
