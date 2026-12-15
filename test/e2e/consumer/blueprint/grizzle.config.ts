/** The Blueprint end-to-end consumer's configuration: Learning Commons' standards schema module. */

import type * as g from "@bjornpagen/grizzle"

export default {
	modules: ["standards.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies g.Config
