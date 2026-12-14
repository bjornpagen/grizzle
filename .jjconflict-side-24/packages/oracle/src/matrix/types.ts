import { String as Str } from "effect"

/**
 * One requirement a consumer of grizzle next puts on it, traced to its caller, and how the requirement is held: by
 * tests a run of the repository's properties runs, or open, with what stands in its way.
 */
export interface Requirement {
	/** `<CONSUMER>-<nnn>`, unique across the matrix, its prefix its consumer's. */
	readonly id: string
	readonly consumer: Consumer
	/** The operation or construct the consumer needs, and its semantics, in one sentence. */
	readonly need: string
	/** Where the consumer needs it: `<repo>@<revision>:<path>:<line> <declaration>`. */
	readonly caller: string
	/** The grizzle lane accountable for it. */
	readonly owner: string
	readonly coverage: Coverage
}

const consumers = ["qti", "den", "blueprint", "metis"] as const
type Consumer = (typeof consumers)[number]

/** The prefix of a consumer's requirement ids. */
export const prefixOf = (consumer: Consumer): string => `${Str.toUpperCase(consumer)}-`

/**
 * How a requirement is held: by tests (each `test/<path>.test.ts#<exported property>`), with the strongest proof they
 * give; or open, its status the refusal, gap or absence that stands in the way.
 */
type Coverage =
	| {
			readonly kind: "tested"
			readonly proof: Proof
			readonly tests: readonly [string, ...Array<string>]
	  }
	| { readonly kind: "open"; readonly status: string }

/** The directive's kinds of proof, strongest first: a type excludes it, a checked derivation, an exhaustive finite search, a PostgreSQL 19 observation. */
type Proof = "type" | "derivation" | "finite search" | "pg19"
