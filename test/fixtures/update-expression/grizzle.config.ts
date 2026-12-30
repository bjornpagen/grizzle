import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["update-expr.schema.ts"],
	planAdvice: "on",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
