/**
 * What roles.test.ts reads: a call of a generated program (a read, a page or a write) passing a principal of its own
 * role or of another, as a TypeScript source over the checkout's generated modules (compiler/test/lower/golden), and
 * how a strict tsc run over it answers.
 */
import { element, type Gen } from "@bjornpagen/testing/gen"
import {
	Array as Arr,
	Effect,
	FileSystem,
	Option,
	PlatformError,
	Stream,
	String as Str
} from "effect"
import { ChildProcess, type ChildProcessSpawner } from "effect/process"

/** The program kinds a call takes a principal for (packages/run's read, page and write). */
const programs = ["read", "page", "write"] as const
type ProgramKind = (typeof programs)[number]

/** Whose principal a call passes: its program's role's, or another role's. */
const principals = ["its own role's", "another role's"] as const
type Whose = (typeof principals)[number]

/** A call: its program's kind and whose principal it passes. */
interface Call {
	readonly program: ProgramKind
	readonly whose: Whose
}

export const callGen: Gen<Call> = (source) => ({
	program: source.draw(element(programs)),
	whose: source.draw(element(principals))
})

/** What a call shows: a feature for each kind and whose principal. */
export type RoleFeature = `a ${ProgramKind} with ${Whose} principal`

export const featureOf = (c: Call): RoleFeature => `a ${c.program} with ${c.whose} principal`

/** The line every source's call stands on (its last). */
export const callLine = 5

/** A call's source: two imports, two principals (the program's role's and another's), then the call on callLine. */
const sourceOf = (checkout: string, c: Call): string => {
	const media = `${checkout}/compiler/test/lower/golden/qti-media/timeback.schema.g.ts`
	const boundary = `${checkout}/compiler/test/lower/golden/boundary/boundary.schema.g.ts`
	const head = (module: string, names: string) =>
		`import * as G from "@bjornpagen/grizzle/run"\nimport ${names} from "${module}"\n`
	const reader = "G.principal(T.timeback_reader_app.roles.timeback_reader_app_reader, {})"
	const loader = "G.principal(T.timeback_loader_app.roles.timeback_loader_app_loader, {})"
	const pick = c.whose === "its own role's" ? "own" : "other"
	switch (c.program) {
		case "read":
			return `${head(media, "* as T")}export const own = ${reader}\nexport const other = ${loader}\nexport const call = G.read(T.timeback_reader_app_reader_modulePathsOf, { digests: [] }, ${pick})\n`
		case "page":
			return `${head(boundary, "{ web, itemsAt }")}export const own = G.principal(web.roles.reader, { sub: "s" })\nexport const other = G.principal(web.roles.author, { sub: "s", org: "o" })\nexport const call = G.page(itemsAt, { input: { org: "o" }, from: { tag: "First" }, size: 4 }, ${pick})\n`
		case "write":
			return `${head(media, "* as T")}export const own = ${loader}\nexport const other = ${reader}\nexport const call = G.write(T.timeback_loader_app_loader_mediaVerdictsWrite, { rows3: [], rows5: [] }, ${pick})\n`
	}
}

/** The tsconfig of a run over `case.ts`: strict, no emit, the runtime by the checkout's own path. */
const tsconfigOf = (checkout: string): string =>
	`{ "compilerOptions": { "strict": true, "noEmit": true, "module": "nodenext", "moduleResolution": "nodenext", "target": "esnext", "allowImportingTsExtensions": true, "skipLibCheck": true, "exactOptionalPropertyTypes": true, "paths": { "@bjornpagen/grizzle/run": ["${checkout}/packages/cli/src/run.ts"] } }, "files": ["case.ts"] }\n`

/** One line of tsc's output as `<line>:<code>` when it is an error of case.ts: `case.ts(<line>,<col>): error TS<n>: …`. */
const diagnosticOf = (line: string): ReadonlyArray<string> => {
	const head = "case.ts("
	const mark = "): error "
	return Option.match(Str.indexOf(mark)(line), {
		onNone: () => [],
		onSome: (at) =>
			Str.startsWith(head)(line)
				? [
						`${Arr.headNonEmpty(Str.split(Str.slice(head.length)(line), ","))}:${Arr.headNonEmpty(Str.split(Str.slice(at + mark.length)(line), ":"))}`
					]
				: []
	})
}

/** A call's diagnostics, each `<line>:<code>`, from a strict tsc run over its source alone in `dir`. */
export const diagnosticsOf = (
	checkout: string,
	dir: string,
	c: Call
): Effect.Effect<
	ReadonlyArray<string>,
	PlatformError.PlatformError,
	FileSystem.FileSystem | ChildProcessSpawner.ChildProcessSpawner
> =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const work = yield* fs.makeTempDirectory({ directory: dir })
			yield* fs.writeFileString(`${work}/case.ts`, sourceOf(checkout, c))
			yield* fs.writeFileString(`${work}/tsconfig.json`, tsconfigOf(checkout))
			const child = yield* ChildProcess.make(
				`${checkout}/node_modules/.bin/tsc`,
				["-p", "tsconfig.json"],
				{
					cwd: work,
					stdin: "ignore",
					stderr: "ignore"
				}
			)
			const lines = yield* child.stdout.pipe(
				Stream.decodeText,
				Stream.splitLines,
				Stream.runCollect
			)
			return Arr.flatMap(Arr.fromIterable(lines), diagnosticOf)
		})
	)
