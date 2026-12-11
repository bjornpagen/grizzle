import { dictionary } from "@bjornpagen/testing/dictionary"

/**
 * How a staged flight fails at a COPY (copy-stage.test.ts): its stage does not exist, the server refuses it while its
 * data streams, or the host's stream refuses a value deep in its rows.
 */
export const copyOutcomes = dictionary([
	"a missing stage",
	"a server error mid-copy",
	"a host encoding failure mid-copy"
] as const)

/** How a COPY's flight is ended from the host while its data still streams (copy-stage.test.ts). */
export const copyInterruptions = dictionary([
	"the connection destroyed",
	"the session retired"
] as const)
