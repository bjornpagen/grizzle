/**
 * The read trace's probe (test/support/read-trace-probe.ts) finds the module that made a reading by one capture of the
 * reading's call sites, formatted by no one: V8 hands the sites to the capture's own Error.prepareStackTrace, which
 * keeps them and formats nothing, and the probe reads each site's script alone. Where it formatted every reading's stack
 * to text (`new Error().stack`, each frame's function, script, line and column) and parsed the text back, which was
 * 0.7 s of a traced `grizzle generate`'s 1.7 s of CPU (test/unit/cli/draft-key.test.ts, its twins' property), Node's
 * module loader reading its variable WATCH_REPORT_DEPENDENCIES twice for every module it loads, about 6,900 readings
 * over the command line's modules, each 20 to 60 frames deep.
 *
 * The bound, from first principles: a reading needs its frames' scripts, which one capture of its call sites gives, and
 * no frame's text. So each reading costs one capture and no stack formatted, however many readings.
 *
 * Property, per case: a child under the probe (read-trace.child.ts) reads n variables of its own, each twice, while
 * Error.captureStackTrace counts its calls and a formatter put in Error.prepareStackTrace counts the stacks it formats;
 * the counts are work, never time. The box is exhausted: n at 1, 8 and 64. Oracle: specification, one capture for
 * each reading and no stack formatted, and the trace holding each variable once, read by the child's module, not by
 * Node's own code. Kills: a stack formatted for each reading once the probe's capture is done; the probe's capture
 * dropped, so no reading finds its module.
 *
 * Features: none required.
 */

import { pathToFileURL } from "node:url"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { finite, int, map } from "@bjornpagen/testing/gen"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, FileSystem, String as Str } from "effect"
import { trustedJson } from "#compiler/core/trusted.ts"
import { hardenedNode, run } from "#test/support/process.ts"
import { type Reading, type ReadTrace, traceVariable } from "#test/support/read-trace.ts"

/** Each reading costs the probe one capture of its call sites, and no stack formatted. */
export const theReadTracesProbeFindsEachReadingsModuleByOneCaptureOfItsCallSitesAndFormatsNoStack =
	property.exhaust(finite(map(int(0, 2), (k) => 8 ** k)), {
		box: "8^k variables of the child's own, k from 0 to 2 (1, 8 and 64), each read twice",
		needs: { checkout: Checkout.dir },
		situations: [],
		check: (resources) => (n) =>
			Effect.flatMap(resources.checkout, (checkout) =>
				Effect.scoped(
					Effect.gen(function* () {
						const fs = yield* FileSystem.FileSystem
						const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-read-trace-" })
						const file = `${dir}/trace.json`
						const child = `${checkout}/test/unit/support/read-trace.child.ts`
						const ran = yield* run(
							process.execPath,
							[
								...hardenedNode,
								"--import",
								`${checkout}/test/support/read-trace-probe.ts`,
								child,
								String(n)
							],
							{ cwd: checkout, env: { [traceVariable]: file } }
						)
						assert.equal(ran.status, 0, `the child read its variables:\n${ran.stderr}`)
						const counted = trustedJson<{ readonly captures: number; readonly formatted: number }>(
							ran.stdout
						)
						assert.equal(counted.formatted, 0, "the stacks formatted")
						assert.equal(counted.captures, 2 * n, "one capture of its call sites for each reading")
						const traced = yield* fs.readFileString(file)
						const trace = trustedJson<ReadTrace>(traced)
						const by = pathToFileURL(child).href
						assertThat(
							Arr.filter(trace.env, (e) => Str.startsWith("GZ_TRACED_")(e.name)),
							setOf(
								Array.from({ length: n }, (_, i): Reading => ({
									name: `GZ_TRACED_${String(i)}`,
									by,
									node: false
								}))
							),
							"each variable once, read by the child's module"
						)
					})
				)
			),
		oracle: {
			kind: "specification",
			name: "one capture for each reading and no stack formatted, and each variable traced once by the module that read it"
		},
		kept: [],
		kills: [
			{
				file: "test/support/read-trace-probe.ts",
				original: '\tReflect.set(Error, "prepareStackTrace", formatting)\n',
				replacement:
					'\tReflect.set(Error, "prepareStackTrace", formatting)\n\tvoid new Error().stack\n',
				why: "A stack formatted for each reading once the capture is done, as the probe formatted every reading's stack to text and parsed it back."
			},
			{
				file: "test/support/read-trace-probe.ts",
				original: "\tError.captureStackTrace(held, frames)\n",
				replacement: "",
				why: "The probe's capture dropped: no reading has a call site, so none finds the module that made it."
			}
		]
	})
