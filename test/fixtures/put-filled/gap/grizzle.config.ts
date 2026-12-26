import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["gap.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
