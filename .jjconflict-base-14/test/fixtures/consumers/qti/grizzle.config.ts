/** The QTI module whose public programs load and read module paths. */
import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["timeback.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
