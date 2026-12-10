/**
 * A judged table's image on a side is its relation's (physical/ddl/rules.ts columnsOf): its key, then every column a
 * rule reads there in its heading's order, so a netting and a capture print one text however the rules that read the
 * table are named. The columns stood in the order they arrived in, the order the rules sort in by their triggers'
 * identifiers (rules.ts judgedTables `ordered`), so a law's stem moving reordered the image: d994a0ac's stems put qti's
 * interaction_attribute's as (..., value, root_kind) where its parent put (..., root_kind, value), and placed_binding's
 * as (..., adaptive, path), each netting's PARTITION BY and each capture's NOT EXISTS of the two a text of another
 * order.
 *
 * The box, exhausted: T, keyed by k and mutable, whose removed side two or three readers read, P, Q and R of one
 * heading, each by a containment of its x in T's facts at a field of its own, a, b or c (Da, Db, Dc); T's added side
 * read at the same fields by checks of those, so its netting nets olds from news (deltas.ts nettedRemoved), or by no
 * rule, so its capture alone holds the image. Each spelling of a case names the readers in another order of T's
 * fields, every order of them: the same laws, each reader's rule's stem led by its reader's name. The oracle is
 * invariance under respelling: every netting and every capture of each other spelling's installation is the first
 * spelling's, byte for byte.
 *
 * Features: two and three readers; a netting of olds; a capture alone.
 */
import type { Reached as ReachedOf } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { type Reached, respelled, shapeGen } from "#test/unit/physical/netting-image.fixtures.ts"

/** A netting and a capture print a table's image in its heading's order, whatever its rules are named. */
export const aNettingAndACapturePrintATablesImageInItsHeadingsOrderWhateverItsRulesAreNamed =
	property.exhaust(finite(shapeGen), {
		needs: {},
		situations: [
			"two readers",
			"three readers",
			"a netting of olds",
			"a capture alone"
		] satisfies ReadonlyArray<ReachedOf<Reached>>,
		check: (_, c: Case<Reached>) => (shape) => Effect.sync(() => respelled(shape, c.note)),
		oracle: {
			kind: "universal",
			name: "invariance under respelling: each other spelling's nettings and captures are the first spelling's, byte for byte"
		},
		box: "T's removed side read by two or three readers' containments in T's facts at a field each, every order of their names; its added side read by checks of those facts or by no rule",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original:
					"\tconst named = new Set(fields)\n\treturn relation.heading.flatMap((f) => (named.has(f.name) ? [f.column] : []))\n",
				replacement:
					"\tconst named = [...new Set(fields)]\n\treturn named.flatMap((name) => relation.heading.flatMap((f) => (f.name === name ? [f.column] : [])))\n",
				why: "A side's columns stand in the order they arrived in, the order its rules' triggers sort in by identifier: the spelling that names b's reader before a's prints T's netting's PARTITION BY and its capture's NOT EXISTS as (k, b, a), the first spelling's as (k, a, b), and the property fails."
			}
		]
	})
