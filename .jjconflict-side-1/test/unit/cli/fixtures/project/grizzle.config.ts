/** The command line tests' project: one schema module, its migrations under migrations/ (none yet). */

import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["app.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
