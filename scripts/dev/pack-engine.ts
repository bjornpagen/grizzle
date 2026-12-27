import { DevtoolFailure, failureFrom } from "@bjornpagen/devtools/devtool"
import { runDevtool } from "@bjornpagen/devtools/run"
import {
	artifactDigest,
	isEngineDigest,
	manifestText,
	type Target,
	targetDirectory,
	targetOf,
	targets
} from "@bjornpagen/grizzle-engine"
import { Array as Arr, Console, Effect, FileSystem, Path, String as Str } from "effect"
import { artifactFiles, engineIn, exchange } from "#cli/engine.ts"

/** Machine-local path fragments that must never appear in a distributable engine artifact. */
const forbiddenFragmentTexts = [
	"/home/",
	"/Users/",
	".cache/grizzle",
	".toolchain/chez",
	".toolchain/idris2"
] as const

const forbiddenFragments = (): ReadonlyArray<readonly [string, Uint8Array]> => {
	const encoder = new TextEncoder()
	return Arr.map(forbiddenFragmentTexts, (text) => [text, encoder.encode(text)] as const)
}

const containsBytes = (haystack: Uint8Array, needle: Uint8Array): boolean => {
	if (needle.byteLength === 0 || needle.byteLength > haystack.byteLength) {
		return false
	}
	const last = haystack.byteLength - needle.byteLength
	outer: for (let i = 0; i <= last; i++) {
		if (haystack[i] !== needle[0]) {
			continue
		}
		for (let j = 1; j < needle.byteLength; j++) {
			if (haystack[i + j] !== needle[j]) {
				continue outer
			}
		}
		return true
	}
	return false
}

const startsWithShebang = (bytes: Uint8Array): boolean =>
	bytes.byteLength >= 2 && bytes[0] === 0x23 && bytes[1] === 0x21

const isElfHeader = (bytes: Uint8Array): boolean =>
	bytes.byteLength >= 20 &&
	bytes[0] === 0x7f &&
	bytes[1] === 0x45 &&
	bytes[2] === 0x4c &&
	bytes[3] === 0x46

const isMachOHeader = (bytes: Uint8Array): boolean => {
	if (bytes.byteLength < 16) {
		return false
	}
	const magic = new DataView(bytes.buffer, bytes.byteOffset, 4).getUint32(0, true)
	return (
		magic === 0xfeedfacf || magic === 0xfeedface || magic === 0xbebafeca || magic === 0xcafebabe
	)
}

const ELF_CLASS_64 = 2
const ELF_DATA_LSB = 1
const ELF_TYPE_EXEC = 2
const ELF_TYPE_DYN = 3
const ELF_MACHINE_AARCH64 = 183
const ELF_MACHINE_X86_64 = 62
const MACHO_MAGIC_64 = 0xfeedfacf
const MACHO_CPU_ARM64 = 0x0100000c
const MACHO_FILETYPE_EXECUTE = 2

/** Verdict of verifying a candidate entry binary against its declared target. */
type NativeEntryVerdict =
	| { readonly kind: "valid" }
	| { readonly kind: "invalid"; readonly detail: string }

/** Verifies that `bytes` is a native executable matching `target` (never a script or wrong-arch binary). */
const verifyNativeEntry = (target: Target, bytes: Uint8Array): NativeEntryVerdict => {
	if (startsWithShebang(bytes)) {
		return {
			kind: "invalid",
			detail: "entry starts with `#!` (must be a native executable, never a script)"
		}
	}
	if (target === "linux-arm64" || target === "linux-x64") {
		if (!isElfHeader(bytes)) {
			return { kind: "invalid", detail: `entry is not an ELF executable for ${target}` }
		}
		const view = new DataView(bytes.buffer, bytes.byteOffset, 20)
		const eiClass = bytes[4]
		const eiData = bytes[5]
		const eType = view.getUint16(16, true)
		const eMachine = view.getUint16(18, true)
		const expectedMachine = target === "linux-arm64" ? ELF_MACHINE_AARCH64 : ELF_MACHINE_X86_64
		if (
			eiClass !== ELF_CLASS_64 ||
			eiData !== ELF_DATA_LSB ||
			(eType !== ELF_TYPE_EXEC && eType !== ELF_TYPE_DYN) ||
			eMachine !== expectedMachine
		) {
			return {
				kind: "invalid",
				detail: `entry ELF header (class=${String(eiClass)}, data=${String(eiData)}, type=${String(eType)}, machine=${String(eMachine)}) does not match ${target}`
			}
		}
		return { kind: "valid" }
	}
	if (bytes.byteLength < 16) {
		return { kind: "invalid", detail: "entry is too short to be a Mach-O 64-bit ARM64 executable" }
	}
	const view = new DataView(bytes.buffer, bytes.byteOffset, 16)
	const magic = view.getUint32(0, true)
	const cpuType = view.getUint32(4, true)
	const fileType = view.getUint32(12, true)
	if (
		magic !== MACHO_MAGIC_64 ||
		cpuType !== MACHO_CPU_ARM64 ||
		fileType !== MACHO_FILETYPE_EXECUTE
	) {
		return {
			kind: "invalid",
			detail: `entry Mach-O header (magic=0x${magic.toString(16)}, cpu=0x${cpuType.toString(16)}, filetype=${String(fileType)}) does not match darwin-arm64`
		}
	}
	return { kind: "valid" }
}

/**
 * Packs a built grizzle-compile as one target's artifact of the engine package (packages/engine/src/index.ts):
 * validates native binary format, rejects scripts, build detritus (.ss, compileChez), external native shared
 * libraries and machine-local path leaks, copies the artifact into packages/engine/targets/<target>/, writes
 * engine.json, reads it back with digest checked, and when packing for the host target smoke-tests it under an
 * empty environment (`env: {}`).
 *
 *   node scripts/dev/pack-engine.ts <target> <build directory> <entry> <identity>
 */
const main = Effect.gen(function* () {
	const fs = yield* FileSystem.FileSystem
	const path = yield* Path.Path
	const [targetName, source, entry, identity, ...rest] = yield* Effect.sync(
		(): ReadonlyArray<string> => process.argv.slice(2)
	)
	const [target] = Arr.filter(targets, (t) => t === targetName)
	if (
		target === undefined ||
		source === undefined ||
		entry === undefined ||
		!isEngineDigest(identity) ||
		Arr.isArrayNonEmpty(rest)
	) {
		return yield* DevtoolFailure.make({
			detail: `Name the target (${Arr.join(targets, ", ")}), the build directory, the entry and its 64-hex compiler identity: node scripts/dev/pack-engine.ts <target> <build directory> <entry> <identity>`
		})
	}
	const from = path.resolve(source)
	const to = targetDirectory(target)
	const files = yield* artifactFiles(from).pipe(
		Effect.mapError(failureFrom(`${from} is no artifact`))
	)
	const [entryFile] = Arr.filter(files, (f) => f.path === entry && f.executable)
	if (entryFile === undefined) {
		return yield* DevtoolFailure.make({ detail: `${entry} is no executable file of ${from}` })
	}
	const entryVerdict = verifyNativeEntry(target, entryFile.bytes)
	if (entryVerdict.kind === "invalid") {
		return yield* DevtoolFailure.make({ detail: `${entry}: ${entryVerdict.detail}` })
	}
	const forbidden = forbiddenFragments()
	for (const file of files) {
		if (
			Str.endsWith(".ss")(file.path) ||
			Str.endsWith(".stamp")(file.path) ||
			Str.endsWith(".dylib")(file.path) ||
			file.path === "compileChez" ||
			Str.endsWith("/compileChez")(file.path)
		) {
			return yield* DevtoolFailure.make({
				detail: `${file.path} is build detritus or an external shared library and must not be packed`
			})
		}
		if (startsWithShebang(file.bytes)) {
			return yield* DevtoolFailure.make({
				detail: `${file.path} starts with a #! shebang; strip machine-local shebangs before packing`
			})
		}
		if (file.path !== entry && (isElfHeader(file.bytes) || isMachOHeader(file.bytes))) {
			return yield* DevtoolFailure.make({
				detail: `${file.path} is an external native binary/shared library; link support code statically into ${entry}`
			})
		}
		for (const [label, needle] of forbidden) {
			if (containsBytes(file.bytes, needle)) {
				return yield* DevtoolFailure.make({
					detail: `${file.path} contains forbidden machine-local path fragment ${label}`
				})
			}
		}
	}
	yield* fs
		.remove(to, { recursive: true, force: true })
		.pipe(Effect.mapError(failureFrom(`${to} could not be removed`)))
	yield* fs
		.copy(from, to)
		.pipe(Effect.mapError(failureFrom(`${from} could not be copied to ${to}`)))
	const digest = artifactDigest(target, entry, identity, files)
	const manifest = manifestText({
		format: "grizzle.engine.manifest",
		version: 2,
		target,
		entry,
		digest,
		identity
	})
	yield* fs
		.writeFileString(path.join(to, "engine.json"), manifest)
		.pipe(Effect.mapError(failureFrom(`${to}/engine.json could not be written`)))
	const packed = yield* engineIn(to, target).pipe(
		Effect.mapError(failureFrom(`${to} does not read back as an engine`))
	)
	const host = yield* Effect.sync(() => targetOf(process.platform, process.arch))
	if (host.kind === "target" && host.target === target) {
		const answer = yield* exchange(packed, "x").pipe(
			Effect.mapError(failureFrom(`${to}/${entry} failed empty-environment smoke test`))
		)
		if (answer.kind !== "unreadable" || answer.code !== "GZ0001") {
			return yield* DevtoolFailure.make({
				detail: `${to}/${entry} answered ${answer.kind} instead of GZ0001 under env: {}`
			})
		}
	}
	yield* Console.log(`packed ${target}: ${files.length} files, digest ${digest}`)
	return 0
})

runDevtool(main)
