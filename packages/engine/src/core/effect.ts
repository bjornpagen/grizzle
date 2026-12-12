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
