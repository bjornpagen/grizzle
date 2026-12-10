import { utf8Text } from "@bjornpagen/grizzle-text/decode"
import { isAsciiDigit, isAsciiDigits } from "@bjornpagen/grizzle-text/text"
import { isRecord } from "#compiler/core/record.ts"

/**
 * A JavaScript call site as the runtime names it in a stack: its file, as the runtime spells it (a `file:` URL, an
 * absolute path or another URL), line and column. It is read from a stack (parseFrame) and is never where a location
 * is: a location's site is a ProjectSite, its file a ProjectPath (readSite).
 */
export interface CallSite {
	readonly file: string
	readonly line: number
	readonly column: number
}

/** The key ProjectPath's brand rides under: declared and never defined, so only projectPath's claim makes one. */
declare const projectPathBrand: unique symbol

/**
 * A file by its path from the project root, the directory of the grizzle configuration: `/`-separated, any `..`
 * segments first, then one or more names, none empty, `.` or `..`. It is the one spelling of a path grizzle writes
 * (a draft's input, a site JSON spells, the site the shell shows a person beside a refusal), so a source generates one
 * output wherever its checkout stands; an absolute path is no ProjectPath, and projectPath is its one maker.
 */
export type ProjectPath = string & { readonly [projectPathBrand]: true }

/** A call site as a location holds it and every output spells it: its file by its path from the project root. */
export interface ProjectSite {
	readonly file: ProjectPath
	readonly line: number
	readonly column: number
}

/**
 * The call stack the runtime captured where a value was built, frozen and unread: the runtime formats a stack only
 * when it is read, so a build that prints no location formats none. Its call site is the first frame outside the
 * library (readSite), read only where the shell shows a person a refusal (siteText), and never written out: the
 * canonical form leaves it out (core/canonical.ts memberOf). captureLoc is its one maker.
 */
class CapturedStack extends Error {}

export type { CapturedStack }

/** Whether a value is a stack captureLoc captured. */
export const isCapturedStack = (value: unknown): value is CapturedStack =>
	value instanceof CapturedStack

/**
 * Where a located value was built: a call site by its path from the project root, as a location spelled in JSON states
 * it, or the stack the runtime captured there. A location the compiler names holds none (SourceLoc).
 */
export type Site = ProjectSite | CapturedStack

/** Where a location or a refusal was built: at its site, or at none, as a location the compiler names is. */
export type LocSite = { readonly kind: "site"; readonly site: Site } | { readonly kind: "none" }

const noSite: LocSite = Object.freeze({ kind: "none" })

/** Where `loc` was built (LocSite): its site, or none for a location the compiler names. */
export const locSite = (loc: SourceLoc): LocSite =>
	"site" in loc ? { kind: "site", site: loc.site } : noSite

/**
 * Source locations for diagnostics.
 *
 * A SourceLoc names where a declaration or expression came from: a logical path through the owned graph (for example
 * ["Work", "relations", "Task", "fields", "id"]), a human label, and where the JavaScript that built it ran (Site),
 * whose call site is undefined for a location the compiler names and when the runtime gives no usable stack.
 * It is excluded from semantic identity: fingerprints omit it (fingerprint.ts), so moving a declaration to another
 * line changes no fingerprint.
 *
 * Call sites are read from a captured stack's text and parsed by hand. Nothing here imports a Node module, and src/
 * constructs no RegExp, so the parser is a plain scanner over V8 ("    at fn (file:line:col)") and
 * SpiderMonkey/JavaScriptCore ("fn@file:line:col") frame lines.
 */
export type SourceLoc = NamedLoc | SitedLoc

/** A location the compiler names, at no call site: its path and label. */
export interface NamedLoc {
	readonly path: ReadonlyArray<string | number>
	readonly label: string
}

/** A location built at a call site: its path and label, and its site. */
export interface SitedLoc extends NamedLoc {
	readonly site: Site
}

/** A location the compiler names, at no call site. */
export const SourceLoc = (label: string, path: ReadonlyArray<string | number>): SourceLoc => ({
	path: [...path],
	label
})

/** A location at `site`. */
export const sitedLoc = (
	label: string,
	path: ReadonlyArray<string | number>,
	site: Site
): SourceLoc => ({
	path: [...path],
	label,
	site
})

/** The same location under the label `label`, keeping its path and call site. */
export const relabeledLoc = (loc: SourceLoc, label: string): SourceLoc =>
	keepingSite(loc, { path: [...loc.path], label })

/** A location the given segments deeper, keeping the label and call site. */
export const childLoc = (loc: SourceLoc, ...segments: ReadonlyArray<string | number>): SourceLoc =>
	locBelow(loc, segments)

/** A location the segments of `path` deeper, keeping the label and call site: childLoc of a path held as a list. */
export const locBelow = (loc: SourceLoc, path: ReadonlyArray<string | number>): SourceLoc =>
	keepingSite(loc, { path: [...loc.path, ...path], label: loc.label })

/** The same location inside the value at `path`: `path` prefixed to its path, keeping the label and call site. */
export const prefixedLoc = (path: ReadonlyArray<string | number>, loc: SourceLoc): SourceLoc =>
	keepingSite(loc, { path: [...path, ...loc.path], label: loc.label })

/** A location one segment deeper under a label of its own, keeping the call site. */
export const labeledChildLoc = (
	loc: SourceLoc,
	segment: string | number,
	label: string
): SourceLoc => keepingSite(loc, { path: [...loc.path, segment], label })

/** Whether a value spells a ProjectSite: its file a ProjectPath as projectPath spells one, and its line and column. */
const isProjectSite = (value: unknown): value is ProjectSite => {
	if (!isRecord(value)) {
		return false
	}
	const file = value["file"]
	return (
		typeof file === "string" &&
		isProjectPathText(file) &&
		typeof value["line"] === "number" &&
		typeof value["column"] === "number"
	)
}

const isSegment = (segment: unknown): segment is string | number =>
	typeof segment === "string" || typeof segment === "number"

/**
 * Whether a value spells a SourceLoc where a location travels inside a description: a record of a label, a path of
 * string and number segments and a site that is a call site by its path from the project root, as JSON spells one
 * (an absolute path spells none), the stack a builder captured, or none, and nothing else. JSON carries no undefined, so a location without a call site leaves the key out there. Read
 * in place, with nothing built of it: the canonical text asks it of every member under "loc" it meets (canonical.ts
 * omitSourceLocs).
 */
export const isSourceLoc = (value: unknown): value is SourceLoc => {
	if (!isRecord(value) || Array.isArray(value)) {
		return false
	}
	for (const key of Object.keys(value)) {
		if (key !== "path" && key !== "label" && key !== "site") {
			return false
		}
	}
	const { label, path, site } = value
	if (typeof label !== "string" || !Array.isArray(path)) {
		return false
	}
	for (const segment of path) {
		if (!isSegment(segment)) {
			return false
		}
	}
	return !Object.hasOwn(value, "site") || site instanceof CapturedStack || isProjectSite(site)
}

/** The SourceLoc a value spells (isSourceLoc), as a location of its own; undefined where it spells none. */
export const parseSourceLoc = (value: unknown): SourceLoc | undefined =>
	isSourceLoc(value) ? keepingSite(value, { path: value.path, label: value.label }) : undefined

/** `named` at `loc`'s site: a location of `named`'s path and label, sited where `loc` is, or at none where it is. */
const keepingSite = (loc: SourceLoc, named: NamedLoc): SourceLoc =>
	"site" in loc ? { ...named, site: loc.site } : named

/** "Work.relations.Task.fields[0]": string segments joined by dots, numeric segments as indices. */
export const formatPath = (path: ReadonlyArray<string | number>): string => {
	let out = ""
	for (const segment of path) {
		if (typeof segment === "number") {
			out += `[${segment}]`
		} else {
			out += out === "" ? segment : `.${segment}`
		}
	}
	return out
}

/**
 * The one text of a location, printed and recorded where it leaves the compiler: "label at path", the declaration by its
 * logical path, never by its call site, which names where a checkout stands and the line a declaration happens to sit
 * on: a refusal's text recorded in a snapshot, a served file or a migration is one wherever the project is checked out
 * and however its lines move. A person reads the site beside it, by its path from the project root (siteText).
 */
export const formatLoc = (loc: SourceLoc): string => {
	const path = formatPath(loc.path)
	return path === "" ? loc.label : `${loc.label} at ${path}`
}

/** Whether a text is a numeral: at least one ASCII digit, and nothing else. */
const isNumeral = (text: string): boolean => text !== "" && isAsciiDigits(text, 0, text.length)

/** "file:line:col" with the two numbers taken from the end, so a Windows drive letter or a URL scheme stays in file. */
const parseLocation = (location: string): CallSite | undefined => {
	const colon2 = location.lastIndexOf(":")
	if (colon2 <= 0) {
		return undefined
	}
	const colon1 = location.lastIndexOf(":", colon2 - 1)
	if (colon1 <= 0) {
		return undefined
	}
	const file = location.slice(0, colon1)
	const line = location.slice(colon1 + 1, colon2)
	const column = location.slice(colon2 + 1)
	if (!isNumeral(line) || !isNumeral(column)) {
		return undefined
	}
	return { file, line: Number(line), column: Number(column) }
}

/** What a V8 stack line of a call site begins with. */
const framePrefix = "at "

/** One stack line to its call site, or undefined for the message line, native frames, and anything unparseable. */
export const parseFrame = (frame: string): CallSite | undefined => {
	const text = frame.trim()
	if (text.startsWith(framePrefix)) {
		const rest = text.slice(framePrefix.length)
		if (rest.endsWith(")")) {
			const open = rest.lastIndexOf("(")
			return open < 0 ? undefined : parseLocation(rest.slice(open + 1, -1))
		}
		return parseLocation(rest)
	}
	const at = locationAt(text)
	return at === undefined ? undefined : parseLocation(text.slice(at + 1))
}

/** Whether a code unit is an ASCII letter, a digit, or one of a URL scheme's `+`, `.` and `-`. */
const isSchemeUnit = (unit: number): boolean =>
	(unit >= 0x61 && unit <= 0x7a) ||
	(unit >= 0x41 && unit <= 0x5a) ||
	isAsciiDigit(unit) ||
	unit === 0x2b ||
	unit === 0x2e ||
	unit === 0x2d

/** Whether `text` from `start` is a location: a URL (a scheme, `file:` or `node:` among them) or an absolute path. */
const isLocationStart = (text: string, start: number): boolean => {
	const first = text.charCodeAt(start)
	if (first === 0x2f) {
		return true
	}
	if (!((first >= 0x61 && first <= 0x7a) || (first >= 0x41 && first <= 0x5a))) {
		return false
	}
	for (let i = start + 1; i < text.length; i++) {
		const unit = text.charCodeAt(i)
		if (unit === 0x3a) {
			return true
		}
		if (!isSchemeUnit(unit)) {
			return false
		}
	}
	return false
}

/**
 * The `@` that starts a SpiderMonkey/JavaScriptCore frame's location ("fn@file:line:col"): the first one a location
 * follows. The file itself may hold an `@`, as a scoped package's path does (`…/node_modules/@scope/pkg/…`), so the
 * last `@` is not it; a function name holding one is passed over too.
 */
const locationAt = (text: string): number | undefined => {
	for (let i = text.indexOf("@"); i >= 0; i = text.indexOf("@", i + 1)) {
		if (isLocationStart(text, i + 1)) {
			return i
		}
	}
	return undefined
}

export const parseStack = (stack: string): ReadonlyArray<CallSite> => {
	const sites: Array<CallSite> = []
	for (const line of stack.split("\n")) {
		const site = parseFrame(line)
		if (site !== undefined) {
			sites.push(site)
		}
	}
	return sites
}

/**
 * Frames belonging to grizzle itself, its engine or its shell, or to the runtime, which a user-facing location skips:
 * a shell function that reads a caller's value through the engine, codecText among them (packages/grizzle
 * adapter/public/host.ts), locates a refusal at its caller's line, not its own.
 */
export const isLibraryFrame = (file: string): boolean =>
	file.startsWith("node:") ||
	file.includes("/packages/engine/src/") ||
	file.includes("\\packages\\engine\\src\\") ||
	file.includes("/packages/grizzle/src/") ||
	file.includes("\\packages\\grizzle\\src\\")

/** The first call site of `stack` outside the library, or undefined when every frame is the library's. */
export const siteFromStack = (stack: string): CallSite | undefined =>
	parseStack(stack).find((site) => !isLibraryFrame(site.file))

/** The length of `text`'s URL scheme with its colon (`file:`, `node:`, `http:`), or 0 where it starts with none. */
const schemeLength = (text: string): number => {
	const first = text.charCodeAt(0)
	if (!((first >= 0x61 && first <= 0x7a) || (first >= 0x41 && first <= 0x5a))) {
		return 0
	}
	for (let i = 1; i < text.length; i++) {
		const unit = text.charCodeAt(i)
		if (unit === 0x3a) {
			return i + 1
		}
		if (!isSchemeUnit(unit)) {
			return 0
		}
	}
	return 0
}

/** Whether `text` starts with a Windows drive's absolute path, `C:\` or `C:/`. */
const isDrivePath = (text: string): boolean => {
	const first = text.charCodeAt(0)
	const separator = text.charCodeAt(2)
	return (
		((first >= 0x61 && first <= 0x7a) || (first >= 0x41 && first <= 0x5a)) &&
		text.charCodeAt(1) === 0x3a &&
		(separator === 0x5c || separator === 0x2f)
	)
}

/** The prefix of a `file:` URL before its path. */
const fileUrlPrefix = "file://"

/**
 * An absolute path's segments, `.` dropped and `..` taken back, a Windows drive's path by `/` with its drive first;
 * undefined for a text that is no absolute path: a URL of another scheme, or a relative path.
 */
const absoluteSegments = (text: string): ReadonlyArray<string> | undefined => {
	const posix = text.startsWith("/")
	if (!posix && !isDrivePath(text)) {
		return undefined
	}
	const segments: Array<string> = []
	for (const segment of (posix ? text : text.replaceAll("\\", "/")).split("/")) {
		if (segment === "..") {
			segments.pop()
		} else if (segment !== "" && segment !== ".") {
			segments.push(segment)
		}
	}
	return segments
}

/** The value of an ASCII hex digit, or -1 for any other code unit. */
const hexValue = (unit: number): number =>
	isAsciiDigit(unit)
		? unit - 0x30
		: unit >= 0x61 && unit <= 0x66
			? unit - 0x57
			: unit >= 0x41 && unit <= 0x46
				? unit - 0x37
				: -1

/**
 * A `file:` URL's path with its percent escapes decoded, as UTF-8; undefined where it holds a code unit past ASCII,
 * which a URL's serialization escapes, a `%` followed by no two hex digits, or bytes that are no UTF-8.
 */
const percentDecoded = (text: string): string | undefined => {
	const bytes = new Uint8Array(text.length)
	let length = 0
	for (let i = 0; i < text.length; i++) {
		const unit = text.charCodeAt(i)
		if (unit > 0x7f) {
			return undefined
		}
		if (unit !== 0x25) {
			bytes[length++] = unit
			continue
		}
		const high = hexValue(text.charCodeAt(i + 1))
		const low = hexValue(text.charCodeAt(i + 2))
		if (high < 0 || low < 0) {
			return undefined
		}
		bytes[length++] = high * 16 + low
		i += 2
	}
	return utf8Text(bytes.subarray(0, length))
}

/** The path a `file:` URL names, percent-decoded, a Windows drive's without the slash before it; undefined where malformed. */
const fileUrlPath = (url: string): string | undefined => {
	const path = percentDecoded(url.slice(fileUrlPrefix.length))
	return path !== undefined && isDrivePath(path.slice(1)) ? path.slice(1) : path
}

/** Whether `text` is a relative path as ProjectPath spells one: `..` segments first, then one or more names. */
const isProjectPathText = (text: string): boolean => {
	if (text === "" || text.includes("\\") || schemeLength(text) > 0) {
		return false
	}
	const segments = text.split("/")
	let names = 0
	for (const segment of segments) {
		if (segment === "" || segment === ".") {
			return false
		}
		if (segment === "..") {
			if (names > 0) {
				return false
			}
		} else {
			names++
		}
	}
	return names > 0
}

/** The claim behind projectPath's mint, checked by it before it is made: the text is a ProjectPath. */
const projected: (text: string) => asserts text is ProjectPath = () => undefined

/**
 * The one maker of a ProjectPath: `file` by its path from `root`, the project root, both as the runtime names them.
 * A `file:` URL names its path; an absolute path, POSIX or a Windows drive's, is spelled from the root, `..` first
 * for each of the root's segments it does not lie under, so a file outside the root's directory is named as the
 * project's own files name it; a relative path as ProjectPath spells one is already one, as a site JSON spells is.
 * Undefined for a file that names none: a URL of another scheme (`node:`, `http:`), an absolute path under a root that is
 * no absolute path or on another drive than the root's, the root itself or a directory above it, and a relative path
 * of any other spelling.
 */
export const projectPath = (root: string, file: string): ProjectPath | undefined => {
	const path = file.startsWith(fileUrlPrefix) ? fileUrlPath(file) : file
	if (path === undefined) {
		return undefined
	}
	const segments = absoluteSegments(path)
	if (segments === undefined) {
		if (!isProjectPathText(path)) {
			return undefined
		}
		projected(path)
		return path
	}
	const from = absoluteSegments(root)
	if (from === undefined || isDrivePath(path) !== isDrivePath(root)) {
		return undefined
	}
	let shared = 0
	while (shared < from.length && shared < segments.length && from[shared] === segments[shared]) {
		shared++
	}
	if (shared === segments.length || (shared === 0 && isDrivePath(path))) {
		return undefined
	}
	const up = Array.from({ length: from.length - shared }, () => "..")
	const relative = [...up, ...segments.slice(shared)].join("/")
	projected(relative)
	return relative
}

/**
 * The call site a site names, by its path from `root`, the project root: the one it states, or the first frame outside
 * the library of the stack it captured, where the user wrote the declaration, its file read against `root`
 * (projectPath). Undefined at none, when the runtime gave no usable stack, and when that frame's file names no
 * ProjectPath, a file of no filesystem.
 */
export const readSite = (site: Site, root: string): ProjectSite | undefined => {
	if (!(site instanceof CapturedStack)) {
		return site
	}
	const stack = site.stack
	const called = stack === undefined ? undefined : siteFromStack(stack)
	if (called === undefined) {
		return undefined
	}
	const file = projectPath(root, called.file)
	return file === undefined ? undefined : { file, line: called.line, column: called.column }
}

/**
 * Where a site is, as a person reads it beside a refusal: "file:line:col", its file by its path from `root`, the
 * project root (readSite); undefined where it names none. Only the shell prints it, to a person: nothing grizzle
 * records holds a call site (formatLoc), so no snapshot, served file or migration names where a checkout stands.
 */
export const siteText = (site: Site, root: string): string | undefined => {
	const read = readSite(site, root)
	return read === undefined ? undefined : `${read.file}:${read.line}:${read.column}`
}

/**
 * A SourceLoc at the stack the runtime gives here, whose call site, the user's, is read only where the shell shows it to
 * a person (siteText).
 */
export const captureLoc = (label: string, path: ReadonlyArray<string | number>): SourceLoc =>
	sitedLoc(label, path, Object.freeze(new CapturedStack()))
