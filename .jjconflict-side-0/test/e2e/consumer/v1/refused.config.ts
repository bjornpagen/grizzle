/** The end-to-end consumer's refused configuration: the schema module the engine must refuse at its key's line. */

<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import type * as g from "@bjornpagen/grizzle"

export default { modules: ["wide.schema.ts"] } satisfies g.Config
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["wide.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
