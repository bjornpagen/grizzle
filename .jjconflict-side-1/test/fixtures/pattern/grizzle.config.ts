/** A caller pattern (QTI's callPattern): matched by a read and guarded by a write, on PostgreSQL 19. */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
import type * as g from "@bjornpagen/grizzle"
=======
import type * as gConfig from "@bjornpagen/grizzle"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import type * as gConfig from "@bjornpagen/grizzle"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import type * as gConfig from "@bjornpagen/grizzle"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

export default {
	modules: ["qti/Patterns.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
} satisfies g.Config
=======
} satisfies gConfig.Config
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
} satisfies gConfig.Config
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
} satisfies gConfig.Config
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
