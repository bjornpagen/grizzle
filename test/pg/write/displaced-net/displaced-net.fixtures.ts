/**
 * The fixture of displaced-net.test.ts: a mutable relation Slot(k, v) keyed by k inside the unit of its key, stored
 * with the one fact (1, 1), and a ChangeSet whose strata put a slot's new value and then delete it, so a fact the first
 * stratum displaces may stand as the write's only net change.
 */
import { element, type Gen } from "@bjornpagen/testing/gen"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { int4 } from "#compiler/public/fields.ts"
import { mutable, relation, schema, unit } from "#compiler/public/schema.ts"
import { fixtureTemplate } from "#test/support/pg/reads/support.ts"

/** A slot's value, changed in place inside the slot's unit. */
export const Slot = relation("Slot", { k: int4, v: int4 }, ["k"])

export const Slots = schema("DisplacedNet", [Slot], [unit("Held", { k: int4 }), mutable(Slot)])

/** The stored fact every case starts from. */
export const stored = { k: 1, v: 1 } as const

const programs = Object.freeze({
	load: ChangeSet.empty(Slots).insert(Slot, []),
	/** Slot 1 put to 2, then that fact deleted by a later stratum: the stored (1, 1) is gone, displaced by the put. */
	putThenDelete: ChangeSet.sequence(
		ChangeSet.empty(Slots).put(Slot, []),
		ChangeSet.empty(Slots).delete(Slot, [])
	)
})

/** How the module's fixture is installed: its label and the programs its login's workload holds. */
export const slotsInstall = Object.freeze({ label: "displacednet", programs })

/** Slots installed as `grizzle generate` drafts it, once per member: the template every case clones. */
export const slotsTemplate = fixtureTemplate(import.meta, Slots, slotsInstall)

/** A case: which ChangeSet runs over the stored fact. */
export const netCases: Gen<"putThenDelete"> = element(["putThenDelete"] as const)
