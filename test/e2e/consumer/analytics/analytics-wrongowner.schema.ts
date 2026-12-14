/**
 * Refusal D3 (compile): an import naming the wrong owner. The heading is shaped like metis's ItemObjective, but
 * the import names installation "qti", whose recorded interfaces this consumer does not hold: equal shape never
 * substitutes for the owner.
 * Expected: refused at the import, UnknownInstallation (no recorded interface of "qti"; C-CHECK's arm), before any
 * heading check. C-CHECK's own negative control holds the two-exporter form (the other owner's interface supplied).
 */
import * as g from "@bjornpagen/grizzle-schema"
import { Analytics } from "./analytics.schema.ts"

export const WrongOwner = Analytics.import("qti", "ItemObjective", {
	// NOT ON NEXT: import
	name: "WrongOwner",
	heading: {
		package: g.sha256,
		path: g.str.bytes(790),
		place: g.natural,
		shape: g.str.bytes(64),
		source: g.str.bytes(256)
	}
})
