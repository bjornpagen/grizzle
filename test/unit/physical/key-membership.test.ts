/**
 * A read that holds its key's first column to a membership of literals seeks its key's index (sql/bind.ts bindingBy):
 * a membership binds the column at each member, PostgreSQL's scalar-array index condition, one search of the index a
 * member, so the read reads T once, its advice naming one index scan of T's primary key, never a sequential scan nor a
 * scan an arm, over a vector key as over an int4 one. A membership over vectors was spelled as an OR of the extension's equalities, `v = x OR v = y`
 * (lower/conservative/vector lowerVectorOp `in`), which the binding takes as no membership, so the read was planned
 * whole and advised a sequential scan of T (SERVING-OR-KEY-SEQSCAN: test/pg/physical/serving.test.ts's generated
 * workload, seed 0x67a68d0c, case 11), and is now read by its arms (sql/bind.ts Binder `#armed`), a UNION ALL of a scan
 * of T an arm, each later arm filtered past the arms before it; it is the `= ANY` of an array of its members that PostgreSQL parses an IN list of
 * constants into, at the extension's qualified equality, a membership the binding takes as it takes an int4's IN list.
 *
 * The box is exhausted: T's key's first column a vector of three components or an int4, held to a membership of one
 * literal, its equality, or of two.
 *
 * Oracle: the specification, a membership's binding of its index's column (sql/bind.ts bindingBy, an IN list's or an
 * `= ANY`'s): the read's statement reads T's table under one alias, and its advice reads T there through its primary
 * key by an index scan, read off its served file's statement and advice and its installation's CREATE TABLE of T.
 *
 * Features: a vector key and an int4 key, each held to a membership of one literal and of two.
 */
import { assert, defined } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Option } from "effect"
import {
	type Lead,
	type MembershipCase,
	membershipGen,
	servedOf
} from "#test/unit/physical/key-membership.fixtures.ts"
import { scanOf } from "#test/unit/physical/place-deletes.fixtures.ts"

type Feature = `${Lead} of ${"one" | "two"}`

/** A read holding its key's first column to a membership of literals reads its relation once, advised an index scan of
 * its key, over a vector key as over an int4 one. */
export const aReadHoldingItsKeysFirstColumnToAMembershipSeeksItsKeyOverAVectorAsOverAnInt4 =
	property.exhaust(finite(membershipGen), {
		box: "T's key's first column a vector of three components or an int4, held to a membership of one literal or of two",
		needs: {},
		situations: [
			"vector of one",
			"vector of two",
			"int4 of one",
			"int4 of two"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (m: MembershipCase) =>
			Effect.sync(() => {
				c.note(`${m.lead} of ${m.members === 1 ? "one" : "two"}`)
				const served = servedOf(m)
				assert.equal(
					served.aliases.length,
					1,
					`T held at its ${m.lead} key's first column to ${String(m.members)} literal(s) is read once, one scan of T whatever the members: ${served.advice}`
				)
				const scan = scanOf(served.advice, defined(served.aliases[0], "T's one alias"))
				assert.ok(
					Option.isSome(scan) &&
						(scan.value.tag === "INDEX_SCAN" || scan.value.tag === "INDEX_ONLY_SCAN") &&
						scan.value.index === served.key,
					`T held at its ${m.lead} key's first column to ${String(m.members)} literal(s) reads T through ${served.key} by an index scan: ${served.advice}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "a membership's binding of its index's column (sql/bind.ts bindingBy): an index scan of the key whose first column it holds"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/conservative/vector/index.ts",
				original:
					'\t\t\t\t: { kind: "equalsAny", expr: x, array: memberArray(list, at), schema: vectorSchema }',
				replacement:
					'\t\t\t\t: { kind: "or", args: list.map((item) => qualifiedBinary("=", x, item, vectorSchema)) }',
				why: "A membership of two vectors spelled as an OR of the extension's equalities, as before: the binding takes it as no membership and reads the OR by its arms, two index scans of T's key in a UNION ALL, T read twice."
			}
		]
	})
