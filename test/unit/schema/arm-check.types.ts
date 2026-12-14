/**
 * A sum's arm checks, held by the type checker: every arm states its check, `g.noCheck` or `g.armCheck` over its own
 * attributes; each `@ts-expect-error` states a sum tsc must refuse (an unused directive is itself an error).
 */

import * as g from "@bjornpagen/grizzle-schema"

const BaseType = g.enumeration("BaseType", ["pair", "point"])

export const QtiValue = g.sum(
	"QtiValue",
	BaseType,
	{ pair: { least: g.int4, greatest: g.int4 }, point: { x: g.int4 } },
	{ pair: g.armCheck((a) => g.le(a.least, a.greatest)), point: g.noCheck }
)

export const refusedMissing = g.sum(
	"Missing",
	BaseType,
	{ pair: { least: g.int4, greatest: g.int4 }, point: { x: g.int4 } },
	// @ts-expect-error every arm states its check: point
	{ pair: g.noCheck }
)

export const refusedOtherArm = g.sum(
	"OtherArm",
	BaseType,
	{ pair: { least: g.int4, greatest: g.int4 }, point: { x: g.int4 } },
	// @ts-expect-error a check reads its own arm's attributes alone: pair has no x
	{ pair: g.armCheck((a) => g.gt(a.x, 0n)), point: g.noCheck }
)
