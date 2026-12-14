/** The analytics end-to-end case's consumer: its schema module, importing metis's released exports (package e2e-metis). */

import type * as g from "@bjornpagen/grizzle"

export default {
	modules: ["analytics.schema.ts"],
	imports: [{ package: "e2e-metis", key: "metis" }]
} satisfies g.Config
