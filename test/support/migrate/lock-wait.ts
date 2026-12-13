/**
 * The lock wait a test's migrate runs under (adapter/migrate/apply.ts LockWait): none. A test that does not hold a
 * stray session over the installation's tables never meets a refused NOWAIT lock, so one refused is the test's failure
 * at once, LockWaitExpired naming the holder; a test of the wait states its own.
 */
import type { LockWait } from "#adapter/migrate/apply.ts"

export const noLockWait: LockWait = { millis: 0 }

/**
 * The arguments a command line of this tree's grizzle gives after `command` and its configuration for noLockWait: `--lock-wait
 * 0` for migrate, which requires it (cli/args.ts), and none for every other command, which takes none.
 */
export const noLockWaitArgs = (command: string): ReadonlyArray<string> =>
	command === "migrate" ? ["--lock-wait", String(noLockWait.millis / 1000)] : []
