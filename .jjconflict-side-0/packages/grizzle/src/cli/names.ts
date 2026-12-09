import { Array as Arr, Effect, type FileSystem, type Path } from "effect"
import { committedInstallations } from "#cli/committed.ts"
import type { ResolvedConfig } from "#cli/config.ts"
import type { CliError } from "#cli/errors.ts"
import { printCommentTarget } from "#compiler/plan/migrate.ts"

/**
 * `grizzle names`: the mapping a direct SQL writer reads, from each committed installation's snapshot, offline, the
 * installations the migrations directory commits (committed.ts committedInstallations), so it loads none of the
 * configuration's schemas. Every object grizzle installs is named by the naming door (core/identity.ts): a readable
 * name spells what it is, and a hashed one's COMMENT holds its identity spelled out. Each line is one hashed object, as
 * COMMENT ON names it, then that text. An installation generate has not written installs nothing, and is none.
 */
export const names = (
	config: ResolvedConfig
): Effect.Effect<ReadonlyArray<string>, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.map(committedInstallations(config.migrations), (installations) =>
		Arr.flatMap(installations, ({ installation, committed }) => [
			`${installation.declared} in PostgreSQL schema ${installation.ident}:`,
			...Arr.flatMap(committed.snapshot.manifest.comments, (c) =>
				c.kind === "comment" ? [`  ${printCommentTarget(c.on)}  ${c.text}`] : []
			)
		])
	)
