import type { WriteEntry } from "#adapter/apply/entry.ts"
import type { ParsedChangeSet, ServableWrite } from "#compiler/plan/change.ts"

/**
 * A ChangeSet compiled for a role: its program entry, the program as it compiled, which a served file holds
 * (served/project.ts), and what applying it reads of its value besides its program, its array members' facts and its
 * bound values, and what serving it reads, the bound values its bind read with no canonical text.
 */
export interface CompiledChange extends WriteEntry {
	readonly compiled: ServableWrite
	readonly change: Pick<ParsedChangeSet, "inputs" | "values" | "opaque">
}
