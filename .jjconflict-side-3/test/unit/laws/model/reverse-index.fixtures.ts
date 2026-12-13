/** What the property of reverse-index.test.ts reads: its space, aimed at each situation. */

import { aimed, type Aimed, constant, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import {
	type ColumnType,
	type ReverseCase,
	reverseCaseGen,
	type ReverseFeature
} from "#test/support/laws/reverse.ts"

const integer: ColumnType = { kind: "integer" }

const free: ColumnType = { kind: "free" }

/** A containment over `types`, from every row into the target's key, no key of its source declared. */
const over = (
	types: Arr.NonEmptyReadonlyArray<ColumnType>,
	more: Partial<Omit<ReverseCase, "types">>
): Gen<ReverseCase> =>
	constant<ReverseCase>({
		types,
		covered: false,
		selected: false,
		superkey: false,
		interleaved: false,
		...more
	})

/**
 * A case that reaches `feature` on every draw, by the rule restated (reverse.ts expectedOf): an integer fits an entry,
 * a text of 765 code points (3,064 bytes) is past BTMaxItemSize alone, two of 400 (1,604 bytes each) together, and a
 * set over three handles is counted at its engine bound, bit(32768), past it; free text bounds nothing.
 */
const aimOf = (feature: ReverseFeature): Gen<ReverseCase> => {
	switch (feature) {
		case "free text first":
			return over([free, integer], {})
		case "free text between":
			return over([integer, free, integer], {})
		case "free text last":
			return over([integer, free], {})
		case "only free text":
			return over([free], {})
		case "a run cut short by width":
			return over(
				[
					{ kind: "text", codePoints: 400 },
					{ kind: "text", codePoints: 400 }
				],
				{}
			)
		case "a B-tree":
			return over([integer], {})
		case "a hash index":
			return over([{ kind: "text", codePoints: 765 }], {})
		case "covered by a declared key":
			return over([integer], { covered: true })
		case "a selected source":
			return over([integer], { selected: true })
		case "into a superkey":
			return over([integer, integer], { superkey: true })
		case "a set referencing column":
		case "a run cut short by a set":
			return over([integer, { kind: "set", roster: "few" }], {})
		case "a key led by a prefix of the referencing columns":
			return over([integer, integer], { interleaved: true })
	}
}

/**
 * The property's space: reverseCaseGen, and a steered case whose turn aims at a pending situation drawn at it (aimOf),
 * so the steered phase reaches every situation in at most as many cases as there are. The kept case's token draws
 * reverseCaseGen unsteered, as it did.
 */
export const reverseSpace: Aimed<ReverseCase, ReverseFeature> = aimed(reverseCaseGen, {
	"free text first": aimOf("free text first"),
	"free text between": aimOf("free text between"),
	"free text last": aimOf("free text last"),
	"only free text": aimOf("only free text"),
	"a run cut short by width": aimOf("a run cut short by width"),
	"a B-tree": aimOf("a B-tree"),
	"a hash index": aimOf("a hash index"),
	"covered by a declared key": aimOf("covered by a declared key"),
	"a selected source": aimOf("a selected source"),
	"into a superkey": aimOf("into a superkey"),
	"a set referencing column": aimOf("a set referencing column"),
	"a run cut short by a set": aimOf("a run cut short by a set"),
	"a key led by a prefix of the referencing columns": aimOf(
		"a key led by a prefix of the referencing columns"
	)
})
