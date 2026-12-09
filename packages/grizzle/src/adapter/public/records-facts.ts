import { recordsFactsReading } from "@bjornpagen/grizzle-engine"
import { rowOptions } from "#adapter/options.ts"

/**
 * recordsFacts(level, records)(entries): the insert of found rows into the records `stored`, which `level` lists, each
 * row beside its owner's values (`[owner, row]`; one owner's several rows share it), as `ChangeSet.insertAll` takes it:
 * under the root's name each row's fact, its owner's values then its columns, each array's members nested at its count,
 * and under each other attachment's relation its facts (program/records.ts), each Option a row holds read as Effect's
 * (adapter/options.ts rowOptions).
 */
export const recordsFacts = recordsFactsReading(rowOptions)
