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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
		box: "the fourteen listed relation-parameter programs over one relation",
=======
		box: "the seventeen listed relation-parameter programs over one relation, three of them update programs",
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
		box: "the seventeen listed relation-parameter programs over one relation, three of them update programs",
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
		box: "the seventeen listed relation-parameter programs over one relation, three of them update programs",
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
		box: "the seventeen listed relation-parameter programs over one relation, three of them update programs",
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		kept: [],
		kills: []
	}
)
