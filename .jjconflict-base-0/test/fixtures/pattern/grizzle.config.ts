/** A caller pattern (QTI's callPattern): matched by a read and guarded by a write, on PostgreSQL 19. */
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
import type * as g from "@bjornpagen/grizzle"
=======
import type * as gConfig from "@bjornpagen/grizzle"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4

export default {
	modules: ["qti/Patterns.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
} satisfies g.Config
=======
} satisfies gConfig.Config
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
