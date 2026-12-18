import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["amounts.schema.ts"],
	planAdvice: "off",
	installer: "managedAdministrator",
	retirements: []
} satisfies gConfig.Config
