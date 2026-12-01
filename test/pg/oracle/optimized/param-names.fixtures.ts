/** What param-names.test.ts reads beside the optimized suite: the case its named relation parameter is aimed by. */

import { aimed, element, type Gen, int } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { type OptimizedFeature, optimizedAims } from "#test/pg/oracle/optimized/suite.ts"
import { paramNameGenConfig, type QueryCase, queryCaseGen } from "#test/support/oracle/gen/case.ts"
import { int4Type } from "#test/support/oracle/gen/domain.ts"
import { normalQuery } from "#test/support/oracle/gen/query.ts"
import { type GenRelation, schemaName } from "#test/support/oracle/gen/schema.ts"
import { literalOfValue } from "#test/support/oracle/reference/values.ts"
import { Q } from "#test/support/unit/lower/conservative/fixtures.ts"

/**
 * The case "relation parameter named from the dictionary" names: a relation parameter of one integer column, named
 * `name` from the parameter-name dictionary (test/support/kernel/dict.ts parameterNames), holding `values`, the query its rows, over
 * a schema of one relation R0(k integer) keyed by k that holds nothing.
 */
const namedParameterCase = (name: string, values: ReadonlyArray<number>): QueryCase => {
	const r0: GenRelation = {
		name: "R0",
		columns: [{ name: "k", type: int4Type }],
		primaryKey: ["k"],
		keys: [],
		mutable: false
	}
	const heading = [{ name: "i0", type: int4Type }] as const
	const q = new Q()
	const root = q.input(name, heading)
	return {
		schema: { name: schemaName, relations: [r0], closed: [], containments: [] },
		facts: { R0: [] },
		query: {
			dag: normalQuery(q.b.build(Arr.of(root))),
			params: {
				[name]: {
					kind: "relation",
					heading,
					rows: Arr.map(values, (v) => [literalOfValue(BigInt(v), int4Type)])
				}
			}
		},
		spelling: { mode: "drawn", edge: false }
	}
}

/** A case namedParameterCase builds, drawn: a page's own input name or a reserved-looking one, and up to three values. */
const namedParameterGen: Gen<QueryCase> = (source) =>
	namedParameterCase(
		source.draw(element(["pageSize", "page:limit", "cursor", "relation", "Select"] as const)),
		Array.from({ length: source.draw(int(1, 3)) }, (_, i) => i + 1)
	)

/**
 * The population whose parameters the dictionary names, aimed at the optimized suite's situations (optimizedAims) and
 * at a relation parameter named from the dictionary, by a case of one (namedParameterCase).
 */
export const namedSpace = aimed<QueryCase, OptimizedFeature>(queryCaseGen(paramNameGenConfig), [
	...optimizedAims,
	["relation parameter named from the dictionary", namedParameterGen]
])
