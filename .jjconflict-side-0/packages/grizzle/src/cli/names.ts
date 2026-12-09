import { Array as Arr } from "effect"
import type { CommittedInstallation } from "#cli/committed.ts"
import { printCommentTarget } from "#compiler/plan/migrate.ts"

/**
 * `grizzle names`: the mapping a direct SQL writer reads, from each committed installation's snapshot, offline, the
 * installations the migrations directory commits (committed.ts committedInstallations), or the one `--schema` names
 * (migrate.ts chosenInstallations), so it loads none of the configuration's schemas. Every object grizzle installs is named by the naming door (core/identity.ts): a readable
 * name spells what it is, and a hashed one's COMMENT holds its identity spelled out. Each line is one hashed object, as
 * COMMENT ON names it, then that text. An installation generate has not written installs nothing, and is none.
 */
export const names = (installations: ReadonlyArray<CommittedInstallation>): ReadonlyArray<string> =>
	Arr.flatMap(installations, ({ installation, committed }) => [
		`${installation.declared} in PostgreSQL schema ${installation.ident}:`,
		...Arr.flatMap(committed.snapshot.manifest.comments, (c) =>
			c.kind === "comment" ? [`  ${printCommentTarget(c.on)}  ${c.text}`] : []
		)
	])
