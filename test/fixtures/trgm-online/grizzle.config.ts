/** Trigram GIN index and online CONCURRENTLY migration fixture on PostgreSQL 19. */
import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["app/TrgmOnline.schema.ts"],
	planAdvice: "on",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
