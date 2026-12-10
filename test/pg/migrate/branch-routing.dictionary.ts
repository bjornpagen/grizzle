import { dictionary } from "@bjornpagen/testing/dictionary"

/**
 * What reaches the server through a router of PlanetScale's kind to one branch (types/layer.ts Routing): a migration
 * routed to the branch, a login's session routed to it, and a role named directly, which the router refuses.
 */
export const routings = dictionary([
	"migrate through the router",
	"a login's session through the router",
	"a role named directly through the router"
] as const)
