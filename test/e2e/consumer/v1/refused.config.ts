/** The end-to-end consumer's refused configuration: the schema module the engine must refuse at its key's line. */

import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["wide.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
