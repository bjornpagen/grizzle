/** The den flow test's project (test/pg/run/den-flow.test.ts): one layer, the load flow its consumer requests and works. */
import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["load-release.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
