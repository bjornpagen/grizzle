/**
 * `g.psqlLogin` requires an explicit `statementTimeoutMillis` (5th argument) and at least one principal, held by the
 * type checker. Each `@ts-expect-error` states a form tsc must refuse (an unused directive fails typecheck).
 */

import * as g from "@bjornpagen/grizzle-schema"

const Item = g.relation("Item", { id: g.int4 }, (i) => [i.id])
const L = g.schema("L", [Item], [])
const reader = g.principal("reader", L, [], [Item], [], [], [], [], [], [])

export const accepted = g.psqlLogin("desk", L, [reader], 4, 5_000)

export const missingStatementTimeout = () =>
	// @ts-expect-error statementTimeoutMillis is a required 5th argument on g.psqlLogin (no library default)
	g.psqlLogin("desk", L, [reader], 4)

export const noPrincipal = () =>
	// @ts-expect-error a psql login reads as at least one principal
	g.psqlLogin("desk", L, [], 4, 5_000)
