/**
 * The child read-trace.test.ts starts under the read trace's probe (test/support/read-trace-probe.ts, imported before
 * this module), given a count n: it reads each of the n variables `GZ_TRACED_0` to `GZ_TRACED_<n - 1>` twice, while
 * Error.captureStackTrace counts its calls and a formatter put in Error.prepareStackTrace counts the stacks it formats,
 * each put back once the reads are done. It prints one JSON line: the captures and the stacks formatted meanwhile.
 */
import { Array as Arr } from "effect"
import { jsonText } from "#compiler/core/trusted.ts"

/** The captures and the stacks formatted while each of `names` is read twice. */
const counted = (
	names: ReadonlyArray<string>
): { readonly captures: number; readonly formatted: number } => {
	const capturing: unknown = Reflect.get(Error, "captureStackTrace")
	const capture = Error.captureStackTrace.bind(Error)
	const formatting: unknown = Reflect.get(Error, "prepareStackTrace")
	let captures = 0
	let formatted = 0
	Error.captureStackTrace = (target, constructor) => {
		captures += 1
		capture(target, constructor)
	}
	Error.prepareStackTrace = (error, sites) => {
		formatted += 1
		return Arr.join(
			[
				String(error),
				...Arr.map(
					sites,
					(site) => `    at ${site.getFileName() ?? ""}:${String(site.getLineNumber())}`
				)
			],
			"\n"
		)
	}
	for (const name of [...names, ...names]) {
		void Reflect.get(process.env, name)
	}
	Reflect.set(Error, "captureStackTrace", capturing)
	Reflect.set(Error, "prepareStackTrace", formatting)
	return { captures, formatted }
}

const [count = ""] = process.argv.slice(2)
process.stdout.write(
	`${jsonText(counted(Array.from({ length: Number(count) }, (_, i) => `GZ_TRACED_${String(i)}`)))}\n`
)
