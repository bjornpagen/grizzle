/**
 * The facts module every load of Lineage names (adapter/load/bind.ts FactsOf): a document's text is its parent and its
 * child joined by `|` (`textOfLineage`), read back into its call's input as reference.documents.ts documentOf states it.
 */
import { Number as Num, Option, String as Str } from "effect"
import { documentOf, type Lineage } from "#test/pg/load/reference.documents.ts"

/** The text a load carries of `d`. */
export const textOfLineage = (d: Lineage): string => `${d.parent}|${d.child}`

/** One document's text read into its call's input (FactsOf). */
export const facts = (text: string) => {
	const [parent, child] = Str.split(text, "|")
	return documentOf({
		parent: Option.getOrThrow(Num.parse(parent)),
		child: Option.getOrThrow(Num.parse(child ?? ""))
	})
}

/** This module's specifier, which every load of Lineage names as its facts module. */
export const lineageFactsModule = import.meta.url
