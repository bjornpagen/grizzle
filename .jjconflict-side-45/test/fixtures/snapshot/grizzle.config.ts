/** The snapshot test's project (test/pg/cli/snapshot.test.ts): one layer, a snapshot of three bodies, one reader. */
import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["snapshot.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
