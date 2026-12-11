/**
 * The fixture of displaced-net.test.ts: a mutable relation Slot(k, v) keyed by k inside the unit of its key, stored
 * with the one fact (1, 1), and a ChangeSet whose strata put a slot's new value and then delete it, so a fact the first
 * stratum displaces may stand as the write's only net change; and a mutable Note(k, body) keyed by k, its body an
 * unbounded text, stored with one TOAST-sized body, which an enumerated put alone replaces by the TOAST-sized body that
 * differs from it in its last code point alone, an ON CONFLICT DO UPDATE over a held key.
 */
import { element, type Gen } from "@bjornpagen/testing/gen"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { int4 } from "#compiler/public/fields.ts"
import { mutable, relation, schema, unit } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { toastLengths, toastPair } from "#test/support/oracle/gen/toast.ts"
import { fixtureTemplate } from "#test/support/pg/reads/support.ts"

/** A slot's value, changed in place inside the slot's unit. */
export const Slot = relation("Slot", { k: int4, v: int4 }, ["k"])

/** A note's body, an unbounded text PostgreSQL stores out of line once it passes the TOAST threshold. */
export const Note = relation("Note", { k: int4, body: str.regex("^.*$", "su") }, ["k"])

export const Slots = schema(
	"DisplacedNet",
	[Slot, Note],
	[unit("Held", { k: int4 }, "keyed"), mutable(Slot), mutable(Note)]
)

/** The stored fact every case starts from. */
export const stored = { k: 1, v: 1 } as const

/** Two TOAST-sized bodies that differ in their last code point alone: the stored one and the one put over it. */
export const [bodyBefore, bodyAfter] = toastPair(12, toastLengths[1] ?? 6_000)

const programs = Object.freeze({
	load: ChangeSet.empty(Slots).insert(Slot, []).insert(Note, []),
	/** Slot 1 put to 2, then that fact deleted by a later stratum: the stored (1, 1) is gone, displaced by the put. */
	putThenDelete: ChangeSet.sequence(
		ChangeSet.empty(Slots).put(Slot, []),
		ChangeSet.empty(Slots).delete(Slot, [])
	),
	/** Note 1's body put over the stored one: an ON CONFLICT DO UPDATE of a key the relation holds. */
	putOver: ChangeSet.empty(Slots).put(Note, [])
})

/** How the module's fixture is installed: its label and the programs its login's workload holds. */
export const slotsInstall = Object.freeze({ label: "displacednet", programs })

/** Slots installed as `grizzle generate` drafts it, once per member: the template every case clones. */
export const slotsTemplate = fixtureTemplate(import.meta, Slots, slotsInstall)

/** Which ChangeSet runs over the stored facts. */
export type Program = "putThenDelete" | "putOver"

/** Which artifact realizes it: the optimized one generate serves, or the conservative realization. */
export type Artifact = "optimized" | "conservative"

/** A case: a ChangeSet and the artifact that runs it. */
export const netCases: Gen<readonly [Program, Artifact]> = element([
	["putThenDelete", "optimized"],
	["putThenDelete", "conservative"],
	["putOver", "optimized"],
	["putOver", "conservative"]
] as const)
