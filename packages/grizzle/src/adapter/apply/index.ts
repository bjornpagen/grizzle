import type { ServableEntry } from "#compiler/plan/change.ts"
import type { InstalledSource, RowDecoder } from "#compiler/plan/common.ts"

/**
 * A ChangeSet compiled once for a role and one set of its fill contexts, ahead of `grizzle generate` serving it: its
 * entry as the login's change compile made it and its reads decoder, the compile's static outputs alone. The served
 * file it is projected into binds the decoder to its read-backs' layout where it is loaded (served/load.ts), the
 * compile's check of the file among them.
 */
export interface ChangeForm<R> {
	readonly entry: ServableEntry<InstalledSource>
	/** The ChangeSet's reads decoder, which its served form carries as data. */
	readonly decoder: RowDecoder<R>
}
