/**
 * Where an API call was made: the first frame of the stack outside this package, read through V8's structured call
 * sites (never a formatted stack). Its file is as the runtime names it (a `file:` URL or a path); descOf makes it a
 * path from the project root. The one span helper every constructor of the TypeScript API calls.
 */

import { fileURLToPath } from "node:url"

export interface SourceSpan {
	readonly file: string
	readonly line: number
	readonly column: number
}

const ownDir = `${import.meta.dirname}/`

const pathOf = (file: string): string => (file.startsWith("file:") ? fileURLToPath(file) : file)

const callSites = (
	_: Error,
	sites: ReadonlyArray<NodeJS.CallSite>
): ReadonlyArray<NodeJS.CallSite> => sites

/**
 * The frames of the stack now, below `below`, as V8's structured call sites: Error's stack formatting set to hand them
 * over whole for one capture, then put back as it was (its own property, or none).
 */
const framesBelow = (below: () => SourceSpan): ReadonlyArray<NodeJS.CallSite> => {
	const savedPrepare = Object.getOwnPropertyDescriptor(Error, "prepareStackTrace")
	const savedLimit = Error.stackTraceLimit
	Error.stackTraceLimit = Number.POSITIVE_INFINITY
	Error.prepareStackTrace = callSites
	const holder: { stack: ReadonlyArray<NodeJS.CallSite> } = { stack: [] }
	Error.captureStackTrace(holder, below)
	const sites = holder.stack
	if (savedPrepare === undefined) {
		Reflect.deleteProperty(Error, "prepareStackTrace")
	} else {
		Object.defineProperty(Error, "prepareStackTrace", savedPrepare)
	}
	Error.stackTraceLimit = savedLimit
	return sites
}

/**
 * The span of the call into this package that is running now: its first frame in a file outside the package. A call
 * from the package's own module code has none, and is spanned at its outermost frame, where it was made.
 */
export const callSpan = (): SourceSpan => {
	const frames = framesBelow(callSpan)
	const outside = frames.find((site) => {
		const file = site.getFileName()
		return file !== null && !file.startsWith("node:") && !pathOf(file).startsWith(ownDir)
	})
	const site = outside ?? frames.at(-1)
	return {
		file: pathOf(site?.getFileName() ?? import.meta.filename),
		line: site?.getLineNumber() ?? 1,
		column: site?.getColumnNumber() ?? 1
	}
}
