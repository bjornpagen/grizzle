import type { ReadBackRuns } from "#adapter/apply/readback.ts"
import type { ParamCodecs } from "#adapter/reader/relations.ts"
import type { InstallationWitness } from "#adapter/witness/index.ts"
import type { FlightWrite, ServableEntry } from "#compiler/plan/change.ts"
import type { BindContext, InstalledSource } from "#compiler/plan/common.ts"
import { nominal } from "#compiler/plan/runtime.ts"
import type { ServedLoadForm } from "#compiler/plan/load.ts"
import type { ServedChange } from "#compiler/plan/serve.ts"

declare const installedBrand: unique symbol

/**
 * A ChangeSet's program as an application runs it, for a role.
 *
 * "A ChangeSet is compiled into the same kind of template: its members are queries, its parameters are theirs plus
 * one internal relation parameter per enumerated member". A ChangeSet value is a sealed Description plus the host
 * inputs of its array members; the Description alone decides the WriteProgram, compiled against the role it
 * compiles for and the contexts the Db's claims hold a fact of, which a write into a query entry fills from
 * (write/frontend/entry.ts), in the transaction evidence context. Every db.apply compiles its ChangeSet: grizzle keeps
 * no cache of programs, and a caller that applies one again keeps its compiled form itself (the workload, db.compile).
 *
 * A program carries what running it needs besides itself: the installation's witness
 * (packages/grizzle/src/adapter/witness), whose classifier decodes an integrity violation a statement or its COMMIT
 * reports into a law and its witness through the installation's key-law map, a superset of the program's own
 * (outcomes/index.ts), and whose key-law map names the object a refusal the host decides would meet (keylaw.ts
 * HostRefusal); its read-backs and its parameters' codecs. The layer builds each once, when it loads its served file
 * (served/load.ts).
 */
export interface WriteEntry {
	/** The program as an application runs it, loaded as a served one is (runtime/write/flight.ts FlightWrite). */
	readonly program: FlightWrite
	readonly witness: InstallationWitness
	/** The read-backs of the program's artifact, ready to run, built with the program. */
	readonly readBacks: ReadBackRuns
	/** The codecs of the program's declared parameters, which its read-backs read, built with the program. */
	readonly codecs: ParamCodecs
	/** What the ChangeSet's reads decoder binds under besides its layout: the role's (db/context.ts RoleContext). */
	readonly bind: BindContext
	/**
	 * Type only, with no runtime form: the program was compiled under a plan an installation stands behind
	 * (program/schema.ts InstalledSource, ParamSource `planned` or `recorded`), so every type its statements cast a
	 * parameter to is one that installation installs, and no `unserved` compile reaches a run (apply/run.ts runWrite).
	 * One door mints it, installedEntry, over its proof (EntryProof).
	 */
	readonly [installedBrand]: true
}

/** A WriteEntry's fields but its brand: what installedEntry builds an entry of. */
export type WriteEntryParts = Omit<WriteEntry, typeof installedBrand>

/**
 * What stands behind a WriteEntry, an installed plan's program: a ChangeSet compiled over InstalledArtifacts
 * (program/workload/change.ts ChangeEntry `params`, its servable form), or a served file's program, which generate
 * compiled under ParamSource `planned` and a served compile under the snapshot's `recorded` parameter types
 * (served/compile.ts compileServed takes InstalledArtifacts), so the file a layer loads is the proof; or a load file's
 * form (engine load/served.ts ServedLoadForm), whose per-call write the installation's compile projected under the same
 * plan, which a load replays its least refused document by (adapter/load/run.ts).
 */
export type EntryProof =
	| { readonly kind: "compiled"; readonly entry: ServableEntry<InstalledSource> }
	| { readonly kind: "loaded"; readonly change: ServedChange }
	| { readonly kind: "load"; readonly form: ServedLoadForm }

/**
 * The entry `build` makes of `proof`, branded as an installed plan's: the one door of every WriteEntry, a compile's
 * (served/forms.ts runtimeEntry) and a served file's load (served/load.ts loadChange). It loads in the runtime the
 * layer loads, which reaches no compile module through it.
 */
export const installedEntry = <P extends EntryProof, E extends WriteEntryParts>(
	proof: P,
	build: (proof: P) => E
): E & WriteEntry => nominal<E, E & WriteEntry>()(build(proof))
