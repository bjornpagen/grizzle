/**
 * grizzle on Cloudflare Workers (docs/edge.md): an endpoints module's HTTP endpoints and MCP endpoints, each caller a
 * verified Clerk session whose typed claims are its programs' claims, each call run by grizzle's runtime over
 * node-postgres through a caching-disabled Hyperdrive.
 */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
export { type Authorize, authorize, type Query } from "#edge/authorize.ts"
=======
export { type Authorize, authorize, type Caller, type Query } from "#edge/authorize.ts"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
export { type Authorize, authorize, type Caller, type Query } from "#edge/authorize.ts"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
export { type Authorize, authorize, type Caller, type Query } from "#edge/authorize.ts"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
export { type Authorize, authorize, type Caller, type Query } from "#edge/authorize.ts"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export type { ClerkConfig } from "#edge/clerk.ts"
export { callStatus, refusalStatus, RequestRefused, type RefusalKind } from "#edge/errors.ts"
export type * from "#edge/generated.ts"
export {
	type Hosts,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	mount,
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	clerkServices,
	mount,
	callerPrincipal,
	type Admits,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	type NodeHost,
	type VercelHost,
	type WorkersHost,
	type NodeMounted,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
	type Modules,
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	type Modules,
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	type Modules,
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	type Modules,
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	type Mounted,
	type Worker
} from "#edge/mount.ts"
export type { Hyperdrive, WorkerContext } from "#edge/runtime.ts"
