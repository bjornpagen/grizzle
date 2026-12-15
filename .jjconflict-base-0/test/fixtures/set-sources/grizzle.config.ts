/** The set-returning builtins' project (test/pg/cli/set-sources.test.ts): one layer, a read of each builtin, one reader. */
import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["lines.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
