import { Array as Arr, DateTime, Option, Result } from "effect"
import { toResult } from "#adapter/engine.ts"
import type { CompileError } from "#compiler/plan/common.ts"
import { parseFolderTimestamp, timestampOf } from "#compiler/plan/migrate.ts"
import type { FolderTimestamp, TimestampParts } from "#compiler/plan/migration.ts"

/**
 * The timestamp of a migration folder, which leads its name: fourteen digits `YYYYMMDDHHMMSS` naming a UTC second, in
 * the compiler's one grammar of a timestamp (deploy/render/folder.ts parseFolderTimestamp, timestampOf), so folders sort by
 * name in chain order.
 *
 * A new folder's timestamp is a function of its schema's committed chain alone (nextTimestamp), and no command reads a
 * clock for it, so a draft is a function of its source and its committed chain, byte for byte, its folder's name
 * included: one source drafted on one chain in any directory, under any time zone or locale, at any time, is one draft.
 *
 * The UTC second of `at` as YYYYMMDDHHMMSS (deploy/render/folder.ts timestampOf); refused for an instant past year 9999,
 * the second after a folder of the last second, whose year writes five digits.
 */
export const formatTimestamp = (at: DateTime.Utc): Result.Result<FolderTimestamp, CompileError> => {
	const { year, month, day, hour, minute, second } = DateTime.toPartsUtc(at)
	return toResult(timestampOf({ year, month, day, hour, minute, second }))
}

/** The UTC second a timestamp's parts name (deploy/render/folder.ts parseFolderTimestamp, which proves them one). */
const instantOf = (parts: TimestampParts): DateTime.Utc =>
	DateTime.makeUnsafe({ ...parts, millisecond: 0 })

/**
 * The instant a YYYYMMDDHHMMSS timestamp names, or none when it names no valid UTC second: the compiler's one grammar
 * of a timestamp reads it (deploy/render/folder.ts parseFolderTimestamp), so a month, day or time out of range, or a year
 * written with a leading zero, names nothing.
 */
export const parseTimestamp = (text: string): Option.Option<DateTime.Utc> =>
	Option.map(Option.fromUndefinedOr(parseFolderTimestamp(text)), (t) => instantOf(t.parts))

/**
 * The step from one timestamp to the next, the format's resolution: its last field counts seconds.
 *
 * @formatConstant a timestamp's resolution: one UTC second
 */
const timestampResolution = { seconds: 1 } as const

/**
 * The timestamp of a schema's first folder: the Unix epoch, 19700101000000, the second a chain of no folder names.
 *
 * @formatConstant the first folder's timestamp: the Unix epoch
 */
const chainStart: DateTime.Utc = DateTime.makeUnsafe(0)

/**
 * The timestamp of a new folder of a schema whose committed chain's folders name `chain`, each the second its name
 * names, in chain order (cli/committed.ts wholeChain, deploy/render/folder.ts parseFolderName): the second after the
 * last folder's, or the epoch for a chain of none, refused past year 9999 (formatTimestamp). The chain's timestamps
 * strictly increase, two folders of one second being refused as a fork (cli/committed.ts), so the new folder sorts
 * after every folder of its schema; and two drafts on one chain share their timestamp, so a fork of the chain is two
 * folders of one second, never two that sort apart.
 */
export const nextTimestamp = (
	chain: ReadonlyArray<TimestampParts>
): Result.Result<FolderTimestamp, CompileError> =>
	Arr.last(chain).pipe(
		Option.match({
			onNone: () => chainStart,
			onSome: (last) => DateTime.add(instantOf(last), timestampResolution)
		}),
		formatTimestamp
	)
