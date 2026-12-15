/** The command line tests' project: one schema module, its migrations under migrations/ (none yet). */

<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import type * as g from "@bjornpagen/grizzle"

export default { modules: ["app.schema.ts"] } satisfies g.Config
=======
import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["app.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
