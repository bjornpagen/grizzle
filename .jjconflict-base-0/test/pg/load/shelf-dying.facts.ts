/**
 * A facts module whose ingest child dies on one book (adapter/load/bind.ts FactsOf): a document of `dyingBook` kills
 * the process that reads it, as an out-of-memory kill ends a child (SIGKILL, no answer, no cleanup); every other
 * document reads as shelf.facts.ts reads it. Only an ingest child reads a document's facts before its apply, so the load
 * whose documents hold one sees its pool's child die mid-bind.
 */
import type { LoadDocuments } from "#adapter/load/run.ts"
import { String as Str } from "effect"
import { facts as shelfFacts } from "#test/pg/load/shelf.facts.ts"

/** The book whose document kills the child that reads it. */
export const dyingBook = 9_999

/** One document's text read into its call's input, or the reading child killed where it is `dyingBook`'s. */
export const facts = (text: string) => {
	if (Str.startsWith(`${dyingBook}|`)(text)) {
		process.kill(process.pid, "SIGKILL")
	}
	return shelfFacts(text)
}

/** This module's facts reader as a load takes it: its `facts`, and its specifier, which each ingest child imports. */
export const dyingFacts: LoadDocuments["facts"] = { specifier: import.meta.url, read: facts }
