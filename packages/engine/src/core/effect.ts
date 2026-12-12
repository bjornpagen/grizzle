/**
 * What a write a tool serves does to the world, as its author declares it: `additive`, it adds facts beside those
 * already held and changes none, so a person may undo its meaning by another fact; or `final`, its act cannot be taken
 * back (a release, an end), or it updates, puts or deletes rows whose values no fact keeps after it. An MCP door states
 * it to the person's agent as the tool's destructive hint. grizzle checks what it can of it: a write declared additive
 * that updates, puts or deletes is refused (program/workload/mcp.ts).
 */
const writeEffects = ["additive", "final"] as const

/** A write's effect (writeEffects). */
export type WriteEffect = (typeof writeEffects)[number]

/** Whether a value is a write's effect, read from a caller's declaration. */
export const isWriteEffect = (value: unknown): value is WriteEffect =>
	value === "additive" || value === "final"

/**
 * Why a repeat of a write's call, its arguments the same, does more than its first (write/program/repeat.ts): it binds
 * a parameter to the database's clock (`clock`), a row it inserts takes a clock's or a place's stamp (`stamp`), or a
 * member's facts or bound rows come from a query a repeat reads anew (`reads`).
 */
export type RepeatCause = "clock" | "stamp" | "reads"

/**
 * What a repeat of a write's call does over the state its first left (write/program/repeat.ts repeatOf): nothing, or
 * more, for its cause. An MCP door states it to the person's agent as the tool's idempotent hint.
 */
export type Repeat =
	| { readonly kind: "unchanged" }
	| { readonly kind: "more"; readonly cause: RepeatCause }
