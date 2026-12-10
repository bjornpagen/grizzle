/** What client.test.ts reads: the client entry's program, the run of it, and the client's zones. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { probedRun } from "#test/support/process.ts"

/** The program a case runs: the client entry imported alone, each value constructor an input holds called once. */
export const clientProgramGen: Gen<"the client entry alone, each input value constructor called"> =
	element(["the client entry alone, each input value constructor called"] as const)

/** The client program run as probedRun runs a module: what it did, and every module it loaded. */
export const probedClientProgram = (checkout: string) =>
	probedRun(checkout, "test/unit/entry/fixtures/client-entry.ts", [])

/**
 * The client's zones, in code point order: every zone of .fallowrc.json a module the client entry loads lies in, the
 * entry's own (client), the engine's client facade (plan-client), the reader of a login's OpenAPI document
 * (openapi-document), the browser-safe core and value core (browser-core, values), the live event model and wire
 * (live-model, live-wire) and grizzle-text. None loads a Node module: no core zone, whose core/sha256.ts digests by
 * node:crypto, no compiler, served layer or DSL zone.
 */
export const clientZones = [
	"browser-core",
	"client",
	"grizzle-text",
	"live-model",
	"live-wire",
	"openapi-document",
	"plan-client",
	"values"
] as const
