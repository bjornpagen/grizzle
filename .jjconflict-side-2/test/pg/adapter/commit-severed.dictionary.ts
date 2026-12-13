import { dictionary } from "@bjornpagen/testing/dictionary"

/**
 * How a router in front of the server ends a session (wire-tap.ts Tap.sever, failoverTap): after a write's COMMIT
 * reached the server and the server committed, with PlanetScale's failover report, 08006, as a FATAL or an ERROR, or
 * with its connection cut; with 08006 while every answer of the write's flight is held, its client reading none of
 * them; or at the session's startup, with 08006, the server never reached.
 */
export const severances = dictionary([
	"08006 after the server committed",
	"08006 at ERROR after the server committed",
	"cut after the server committed",
	"08006 with every answer held",
	"08006 at startup"
] as const)
