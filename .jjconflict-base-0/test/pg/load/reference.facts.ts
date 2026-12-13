import { Array as Arr, Number as Num, Option, String as Str } from "effect"
/**
 * The facts module every load of Lineage names (adapter/load/bind.ts FactsOf): a document's text is its parent, its child
 * and its fault joined by `|` (`textOfLineage`), read back into its call's input as reference.documents.ts documentOf states it.
 */
import type { LoadDocuments } from "#adapter/load/run.ts"
import { documentOf, type Lineage, lineageFaults } from "#test/pg/load/reference.documents.ts"

/** The text a load carries of `d`. */
export const textOfLineage = (d: Lineage): string => `${d.parent}|${d.child}|${d.fault}`

/** One document's text read into its call's input (FactsOf). */
export const facts = (text: string) => {
	const [parent, child, fault] = Str.split(text, "|")
	return documentOf({
		parent: Option.getOrThrow(Num.parse(parent)),
		child: Option.getOrThrow(Num.parse(child ?? "")),
		fault: Option.getOrThrow(Arr.findFirst(lineageFaults, (f) => f === fault))
	})
}

/** This module's facts reader as a load takes it: its `facts`, and its specifier, which each ingest child imports. */
export const lineageFacts: LoadDocuments["facts"] = { specifier: import.meta.url, read: facts }
