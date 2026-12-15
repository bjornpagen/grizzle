/** The crossing's checks project: qti-pie's checks pulls and subjects with their counts as accumulators (QTI-E1's shape). */
import type * as g from "@bjornpagen/grizzle"

export default {
	modules: ["checks/Checks.schema.ts", "checks/CheckPulls.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies g.Config
