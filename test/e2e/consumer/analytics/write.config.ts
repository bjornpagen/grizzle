/** A refusal of the analytics end-to-end case (analytics-write.schema.ts): generate must refuse it, naming its node. */

import type * as g from "@bjornpagen/grizzle"

export default {
	modules: ["analytics.schema.ts", "analytics-write.schema.ts"],
	imports: [{ package: "e2e-metis", key: "metis" }]
} satisfies g.Config
