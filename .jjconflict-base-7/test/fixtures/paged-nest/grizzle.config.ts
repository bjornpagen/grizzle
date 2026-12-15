/** The paged-nest test's project (test/pg/cli/paged-nest.test.ts): one layer, a keyset page of keys with nested latest changes, a write reading its key back nested, one clerk. */
import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["paged-nest.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
