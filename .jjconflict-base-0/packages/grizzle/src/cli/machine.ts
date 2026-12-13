/**
 * The machine a load runs its ingest on (adapter/load/run.ts LoadMachine), read from the environment by grizzle's one
 * reader of it (`loadMachine`), which the command line's openLoad (cli/load.ts) and a deploying program
 * (@bjornpagen/grizzle/deploy) read alike, so no caller states a number of its own: the process's processors (Node's
 * availableParallelism), its exec arguments, which each ingest child is forked with beside its heap bound, and the
 * memory its unit can still take, by its cgroup's accounting (cgroup v2, /proc/self/cgroup's one `0::` line, its path
 * under /sys/fs/cgroup), each level from the process's own cgroup up whose memory.max states a bound giving the room it
 * has left, memory.max less memory.current, and the least of them the room; where no level states one ("max" at every
 * level), the host's: /proc/meminfo's MemAvailable, the memory the kernel can hand out without swapping. grizzle
 * runs on Linux alone, whose /proc/self/cgroup and /proc/meminfo every process reads: an unreadable one is a defect.
 *
 * @module
 */
import { availableParallelism } from "node:os"
import { Array as Arr, Effect, FileSystem, Number as Num, Option, String as Str } from "effect"
import type { LoadMachine } from "#adapter/load/run.ts"
import { defect } from "#compiler/plan/runtime.ts"

/** The cgroup v2 hierarchy's root, where /proc/self/cgroup's path is read under. */
const cgroupRoot = "/sys/fs/cgroup"

/** The bytes an integer text of the kernel's states, none where it states no integer ("max"). */
const bytesOf = (text: string): Option.Option<number> => {
	const trimmed = Str.trim(text)
	const n = Number(trimmed)
	return trimmed !== "" && Number.isSafeInteger(n) ? Option.some(n) : Option.none()
}

/** The process's cgroup path, from its one unified-hierarchy line of /proc/self/cgroup (`0::<path>`). */
const ownCgroup = (text: string): Option.Option<string> =>
	Arr.findFirst(Str.split(text, "\n"), (line) => Str.startsWith("0::")(line)).pipe(
		Option.map((line) => Str.slice(3)(line))
	)

/** Each cgroup from `path` up to the hierarchy's root, the process's own first. */
const levels = (path: string): ReadonlyArray<string> => {
	const parts = Arr.filter(Str.split(path, "/"), (p) => p !== "")
	return Array.from({ length: parts.length + 1 }, (_, keep) =>
		Arr.join(Arr.prepend(Arr.take(parts, parts.length - keep), cgroupRoot), "/")
	)
}

/** The field /proc/meminfo states the host's available memory under, and the unit it states it in. */
const memAvailable = { field: "MemAvailable:", unit: "kB" } as const

/** The host's available memory, /proc/meminfo's MemAvailable (`MemAvailable:   <n> kB`), in bytes (its kB times 1024). */
const hostAvailable = (meminfo: string): number =>
	Option.getOrThrowWith(
		Arr.findFirst(Str.split(meminfo, "\n"), (line) => Str.startsWith(memAvailable.field)(line)).pipe(
			Option.map((line) => Str.trim(Str.slice(memAvailable.field.length)(line))),
			Option.filter((value) => Str.endsWith(memAvailable.unit)(value)),
			Option.flatMap((value) => bytesOf(Str.slice(0, value.length - memAvailable.unit.length)(value))),
			Option.map((kib) => kib * 1024)
		),
		() => defect("/proc/meminfo states no MemAvailable, which every Linux since 3.14 states")
	)

/** The memory the process's unit can still take (the module's doc), in bytes. */
const memoryRoom: Effect.Effect<number, never, FileSystem.FileSystem> =
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const cgroup = yield* fs.readFileString("/proc/self/cgroup").pipe(Effect.orDie)
		const own = ownCgroup(cgroup)
		const left: Array<number> = []
		for (const level of Option.match(own, { onNone: () => [], onSome: levels })) {
			const max = yield* fs.readFileString(`${level}/memory.max`).pipe(Effect.option)
			const current = yield* fs.readFileString(`${level}/memory.current`).pipe(Effect.option)
			const bound = Option.flatMap(max, bytesOf)
			const used = Option.flatMap(current, bytesOf)
			if (Option.isSome(bound) && Option.isSome(used)) {
				left.push(Math.max(0, bound.value - used.value))
			}
		}
		if (Arr.isReadonlyArrayNonEmpty(left)) {
			return Arr.min(left, Num.Order)
		}
		const meminfo = yield* fs.readFileString("/proc/meminfo").pipe(Effect.orDie)
		return hostAvailable(meminfo)
	})

/** The machine a load's ingest runs on (the module's doc), read now: its processors, exec arguments and memory room. */
export const loadMachine: Effect.Effect<LoadMachine, never, FileSystem.FileSystem> = Effect.map(
	memoryRoom,
	(memoryBytes): LoadMachine => ({ processors: availableParallelism(), memoryBytes, execArgv: process.execArgv })
)
