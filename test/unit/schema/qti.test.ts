/**
 * The QTI database as a consumer of grizzle v2 (lane CONSUMER-QTI, matrix rows QTI-034 and QTI-035): Timeback's
 * modulePathsOf, the relations it reads and the load that writes them (test/fixtures/consumers/qti/timeback.schema.ts,
 * restated from qti-pie 59868524) are described by the writer, the description reads back byte for byte, the query
 * reads its relation parameter as an atom joined to ModulePath's key, and every listed relation-parameter program is checked against its declaration.
 *
 * Oracle: the description's own reader (packages/schema wire.ts), against the writer's text; and the specification of
 * a relation parameter's node.
 */

import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import {
	relationParamCases,
	theQueryReadsItsRelationParameter,
	theWriterDescribesTheSchema,
	theWriterChecks
} from "#test/unit/schema/qti.fixtures.ts"

/** The writer describes Timeback's modulePathsOf with its relations and load, and the text reads back as itself. */
export const theWriterDescribesQtisFirstProgram = property.exhaust(
	finite(() => "modulePathsOf"),
	{
		needs: {},
		situations: [],
		check: () => () => theWriterDescribesTheSchema,
		oracle: { kind: "specification", name: "the description's reader, against the writer's text" },
		box: "the one fixture",
		kept: [],
		kills: []
	}
)

/** modulePathsOf's `digests` is a relation parameter read by an atom of the rule. */
export const modulePathsOfReadsItsRelationParameter = property.exhaust(
	finite(() => "modulePathsOf"),
	{
		needs: {},
		situations: [],
		check: () => () => theQueryReadsItsRelationParameter,
		oracle: { kind: "specification", name: "a relation parameter's description node" },
		box: "the one fixture",
		kept: [],
		kills: []
	}
)

/**
 * Every relation-parameter program of the listed cases over one relation (legal reads: once, a self-join, a filter, a
 * nested rule, a heading changed after its declaration; and each misstatement) is checked by the writer with exactly
 * its refusal codes, and a legal one's atoms name a parameter declared with its heading as declared.
 */
export const aRelationParameterIsCheckedAgainstItsDeclaration = property.exhaust(
	finite((s) => s.draw(element(relationParamCases))),
	{
		needs: {},
		situations: [],
		check: () => (c) => theWriterChecks(c),
		oracle: {
			kind: "specification",
			name: "the writer's refusal codes (GZ0101-GZ0104) and the declared heading"
		},
		box: "the seventeen listed relation-parameter programs over one relation, three of them update programs",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/schema.ts",
				original: "\t\t\t\t\tconst name = params.use(rows, here())\n",
				replacement: '\t\t\t\t\tconst name = typeof input === "string" ? input : "p"\n',
				why: "A change writing another program's handle is not refused, so a caller's rows are read by a program that never declared them."
			},
			{
				file: "packages/schema/src/schema.ts",
				original:
					'\t\t\t\t\t\ttypeof input === "string" ? params.relationParam(input, callerAttributes(r, op)) : input\n',
				replacement:
					'\t\t\t\t\t\tparams.relationParam(typeof input === "string" ? input : "p", callerAttributes(r, op))\n',
				why: "A handle passed to a change declares its rows again, so one set of caller rows written by two changes is refused as declared twice."
			}
		]
	}
)
