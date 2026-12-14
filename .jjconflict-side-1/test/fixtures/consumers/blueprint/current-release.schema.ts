/**
 * The currentRelease slice of blueprint's standards module: the relations, constraints and claims the Blueprint
 * Builder's reads need and nothing else, the installation of the first end-to-end program (release.request.json).
 */

import * as g from "@bjornpagen/grizzle-schema"
import {
	activationOfLoad,
	builderOf,
	ClerkRole,
	LoadRequested,
	loadWasRequested,
	ReleaseActivation,
	ReleaseLoaded,
	Session
} from "./standards.schema.ts"

export const LearningCommons = g.schema(
	"LearningCommons",
	[LoadRequested, ReleaseLoaded, ReleaseActivation],
	[loadWasRequested, activationOfLoad, Session, ClerkRole]
)

export const { currentRelease, myRole, builder, builderPolicies, blueprint_app, blueprint } =
	builderOf(LearningCommons)
