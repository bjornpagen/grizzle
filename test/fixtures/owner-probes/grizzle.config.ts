import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["owner-probes.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
