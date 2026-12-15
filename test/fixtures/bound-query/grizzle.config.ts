/** A QTI filter driver's shape (qti-history filters.ts ownerMeets and its reader): a query bound to its reader's relation parameter, read as an atom. */
import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["qti/FilterStored.schema.ts", "qti/FilterReads.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
