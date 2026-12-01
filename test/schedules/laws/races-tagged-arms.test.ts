/**
 * Generated races on the tagged arms family's laws (test/schedules/laws/races.ts raceSuite).
 */

import { raceSuite } from "#test/schedules/laws/races.ts"
import { taggedArmsHistory } from "#test/support/history/families.ts"

export const taggedArmsRaces = raceSuite(import.meta, taggedArmsHistory, [
	{
		file: "packages/engine/src/physical/ddl/isolation.ts",
		original: '\t\t\t\tlit.text("serializable", types.text)\n',
		replacement:
			'\t\t\t\tcall("current_setting", [lit.text("transaction_isolation", types.text)])\n',
		why: "The isolation guard compares the transaction's level with itself and never refuses: the planted writer below SERIALIZABLE writes its threat to the race's law and commits, where every planted writer is refused at its write and commits nothing."
	}
])
