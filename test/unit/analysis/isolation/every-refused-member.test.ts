/**
 * One run of generate reports every change member the borrow rules refuse (program/isolation/certification.ts
 * certification, core/errors.ts BorrowRefused), each with its login, role and member and every unproven site of it,
 * where it refused the first member alone and a consumer met one refused member per run (metis's census: 55 members, a
 * seven-minute run each). Over EveryRefused (every-refused-member.fixtures.ts): T under no unit, a whole check over each
 * package's count of T, and one or two logins, each with one writer of one to three members, every one an insert of T.
 *
 * Oracle: universal: every member inserts a group no borrow holds (group-witness.test.ts), so the draft is refused by
 * one BorrowRefused naming exactly the shape's members, in login, role and member order, each at T's law.
 *
 * Features: one login, two logins.
 */
import { property } from "@bjornpagen/testing/property"
import {
	type EveryRefusedFeature,
	runRefused,
	shapes
} from "#test/unit/analysis/isolation/every-refused-member.fixtures.ts"

/** Every refused member of every login is named by the draft's one refusal, in login, role and member order. */
export const oneRefusalNamesEveryMemberTheBorrowRulesRefuseInLoginRoleAndMemberOrder =
	property.exhaust(shapes, {
		needs: {},
		situations: ["one login", "two logins"] satisfies ReadonlyArray<EveryRefusedFeature>,
		check: (_, c) => (shape) => runRefused(shape, c),
		oracle: {
			kind: "universal",
			name: "every member inserts a group no borrow holds, so the one refusal names exactly the shape's members, in order"
		},
		box: "one login of one, two or three members, and two logins of one to three members each",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/isolation/certification.ts",
				original: "\t\t\t\t\t\trefused.push({ member: at, faults })\n",
				replacement:
					"\t\t\t\t\t\treturn Result.err(borrowRefused([{ member: at, faults }], servedWrites))\n",
				why: "generate refuses the first member with a site no borrow proves alone, as before: a consumer meets one refused member per run, and the refusal of a shape with two or more members names one."
			}
		]
	})
