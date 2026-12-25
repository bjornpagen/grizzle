/**
 * What Node loads for a module of the edge, read from Node itself in a process of its own, and the packages of a Node
 * HTTP server, which only the edge's Node listener may load (docs/edge.md "Hosts").
 */
import { assert } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, Stream, String as Str } from "effect"
import { ChildProcess } from "effect/process"

/**
 * The packages of a Node HTTP server, a box: `@effect/platform-node`, whose NodeHttpServer the edge's Node listener
 * (packages/edge/src/node.ts) serves on, the package it is built on, and `ws`, which its NodeWS extends as it is
 * evaluated. A Worker's bundle resolves `ws` to its browser entry, which exports no `WebSocket`, so a Worker that
 * evaluates NodeWS fails to start (Effect 4.2.2, metis's Canon, 25 Dec 2026).
 */
export const nodeServerPackages: ReadonlyArray<string> = [
	"@effect/platform-node",
	"@effect/platform-node-shared",
	"ws"
]

/** The edge's entry, the module a Worker's bundle, a Vercel function and a Node process import, from the repository's root. */
export const edgeEntry = "packages/edge/src/index.ts"

/** The edge's Node listener, an entry of its own that only a Node process imports, from the repository's root. */
export const nodeListener = "packages/edge/src/node.ts"

/**
 * A Node program that imports the module at its first argument and prints the URL of every module Node loaded for it,
 * one a line, in the order Node loaded them: a load hook sees each module the import evaluates, a package's and a
 * built-in's alike.
 */
const loadsProgram = Arr.join(
	[
		`import { registerHooks } from "node:module"`,
		`import { pathToFileURL } from "node:url"`,
		`const loaded = []`,
		`registerHooks({ load: (url, context, next) => { loaded.push(url); return next(url, context) } })`,
		`await import(pathToFileURL(process.argv[1]).href)`,
		`process.stdout.write(loaded.join("\\n"))`
	],
	"\n"
)

/**
 * The URL of every module a fresh Node process loads when it imports `module` (a path from the root of the checkout at
 * `checkout`) and nothing else: Node's own loader's answer, under its own resolution, for the files that are there.
 */
export const modulesLoadedBy = (checkout: string, module: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const child = yield* ChildProcess.make(
				process.execPath,
				["--input-type=module", "-e", loadsProgram, "--", `${checkout}/${module}`],
				{ cwd: checkout, extendEnv: true, stdin: "ignore" }
			)
			const [out, err, status] = yield* Effect.all(
				[
					child.stdout.pipe(Stream.decodeText, Stream.mkString),
					child.stderr.pipe(Stream.decodeText, Stream.mkString),
					child.exitCode
				],
				{ concurrency: "unbounded" }
			)
			assert.equal(Number(status), 0, `Node could not import ${module}: ${err}`)
			return Arr.filter(Str.split(out, "\n"), Str.isNonEmpty)
		})
	)

/** Whether a module's URL is a file of the installed package `name`. */
export const ofPackage =
	(name: string) =>
	(url: string): boolean =>
		Str.includes(`/node_modules/${name}/`)(url)
