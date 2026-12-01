/**
 * A served login's records (packages/grizzle adapter/public/records.ts recordedOf), read off its served file alone, as
 * a den worker reads them with no records value, query or schema at hand: the file generate compiles for a login
 * whose programs read a records' relations carries the records (served/forms.ts ServedFile records), its query's rows'
 * decoder form exactly, through the file's text and back; recordedOf's text of a found row is the compile's rowText of
 * the query, byte for byte, and its facts of found rows the compile's recordsFacts, the same insert; and a records the
 * login's programs read nothing of is carried by no file, recordedOf of it RecordsUnserved. Drawn over every shape of
 * a records' query over Shelves (test/support/agreement/records.ts): each delivery, an option, one child and an array,
 * at depths one to three, attachment names that repeat, and an owner of one field or two. The arm delivery is gone
 * with records' arm attachments (271ffecf22, VALUECELL: an arm relation attaches at its header's key as an option).
 *
 * Each feature a shape holds is aimed: a witness pending it draws a shape that holds it (agreement/records.ts shapeAt).
 *
 * Oracle: the compile's own readings of the records' value (rowText, recordsFacts), which share the one text and the
 * one insert (runtime/read/text.ts rowTextOf, runtime/records.ts recordsFacts) over its form and its layout.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { RecordsUnserved } from "#adapter/errors/failures.ts"
import { featuresOf, type ShapeFeature, shapeFeatures } from "#test/support/agreement/records.ts"
import { recordsCase, recordsShapeGen } from "#test/unit/served/records.fixtures.ts"

/**
 * A served file carries the records its login's programs read, and recordedOf reads a found row's text and the insert
 * of found rows off it as the compile reads them off the records' value; no file carries a records no program reads.
 */
export const aServedLoginsRecordsReadEveryRowAsTheirQueryAndValueDo = property.explore(
	recordsShapeGen,
	{
		needs: {},
		situations: shapeFeatures,
		budget: { floor: 6, steered: shapeFeatures.length },
		check: (_, notes: Case<ShapeFeature>) => (shape) =>
			Effect.sync(() => {
				for (const feature of featuresOf(shape)) {
					notes.note(feature)
				}
				const c = recordsCase(shape)
				assert.deepEqual(
					c.carried,
					["Kept"],
					"the file carries the records its programs read, and those alone"
				)
				assert.deepEqual(
					c.form.served,
					c.form.query,
					"the records' form, through the file's text and back"
				)
				assert.deepEqual(c.text.served, c.text.query, "a found row's text")
				assert.deepEqual(c.facts.served, c.facts.query, "the insert of found rows")
				assert.throws(c.aside, RecordsUnserved)
			}),
		oracle: {
			kind: "second-implementation",
			name: "the compile's rowText and recordsFacts of the records' own query and value"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/records.ts",
				original: "if (recorded !== undefined && footprint.has(recorded.root.relation.name)) {",
				replacement: "if (recorded !== undefined) {",
				why: "A served file carries every records its base lists, those its programs read nothing of among them: Aside is carried."
			},
			{
				file: "packages/engine/src/program/records.ts",
				original: "[...names].toSorted(compareStrings).map((name) => {",
				replacement: "[...names].toSorted(compareStrings).slice(0, 0).map((name) => {",
				why: "A served records carries none of the rosters its code columns name: a book's kind, read against its roster, finds none."
			},
			{
				file: "packages/engine/src/program/records.ts",
				original: "\t\tholding: a.holding.kind,",
				replacement: '\t\tholding: a.holding.kind === "one" ? "option" : a.holding.kind,',
				why: "A one child's records are laid out as an option's: the served insert reads its child as an Option and refuses the row."
			}
		]
	}
)
