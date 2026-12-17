/**
 * The prebuilt engine, `grizzle-compile`, as this package ships it. One package holds every target, so a lockfile
 * written on one platform installs the engine for every other with no optional dependency, and the lockfile's integrity
 * of this package is in every Turbo key of a consumer (in grizzle's own repository the key holds `compiler/**`). It is a
 * build-time dependency of `@bjornpagen/grizzle` at the same version; nothing the runtime or the edge imports reaches it.
 *
 * `targets/<target>/` holds the artifact and its manifest, `engine.json`, one canonical JSON text (Manifest). The pure
 * target, manifest and digest helpers live in `@bjornpagen/grizzle-text/engine-manifest` and are re-exported here; this
 * module adds `targetDirectory` for the packaged artifacts shipped under `targets/`.
 */

import { join } from "node:path"
import type { Target } from "@bjornpagen/grizzle-text/engine-manifest"

export * from "@bjornpagen/grizzle-text/engine-manifest"

/** The directory of a target's artifact. */
export const targetDirectory = (target: Target): string =>
	join(import.meta.dirname, "..", "targets", target)
