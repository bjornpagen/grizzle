/** The end-to-end consumer's configuration: its one schema module. */

import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["shop.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
