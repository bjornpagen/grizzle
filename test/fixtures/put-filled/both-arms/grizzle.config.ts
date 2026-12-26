import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["lookouts.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
