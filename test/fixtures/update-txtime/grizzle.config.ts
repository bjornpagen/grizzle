import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["stamps.schema.ts"],
	planAdvice: "on",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
