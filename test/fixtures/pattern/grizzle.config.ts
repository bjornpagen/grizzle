/** A caller pattern (QTI's callPattern): matched by a read and guarded by a write, on PostgreSQL 19. */
import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["qti/Patterns.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
