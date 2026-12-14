/**
 * The analytics end-to-end world (fixture.ts) as the values metis's programs take and analytics's reads answer, and
 * back: shared by both consumers, so a row is compared in the fixture's own symbols.
 *
 * - A package's name is the SHA-256 of its canonical bytes: its files, its source revision and its objectives, as one
 *   canonical JSON text (keys sorted, bigints as decimal strings). It stands in for pantry's packageDigestOf, whose exact
 *   entry form is qti-pie's (M1); the test needs only its rule, that the same item bytes under a distinct revision or
 *   distinct objectives get a distinct name. grizzle checks no digest here: it stores and joins the value.
 * - The world's times T<i> (an attempt) and G<i> (its grade) are fixed timestamp texts, T<i> < G<i> < T<i+1>.
 */

import { createHash } from "node:crypto"
import {
	children,
	credits,
	graded,
	heads,
	times,
	issued,
	objectiveSource,
	type PackageLetter,
	packages
} from "./fixture.ts"

const canonical = (value: unknown): string =>
	typeof value === "bigint"
		? JSON.stringify(value.toString())
		: Array.isArray(value)
			? `[${value.map(canonical).join(",")}]`
			: value !== null && typeof value === "object"
				? `{${Object.entries(value)
						.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
						.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`)
						.join(",")}}`
				: JSON.stringify(value)

const hexOf = (letter: PackageLetter): string =>
	createHash("sha256").update(canonical(packages[letter])).digest("hex")

/** A package's name as PostgreSQL's input text of a sha256. */
export const nameOf = (letter: PackageLetter): string => `\\x${hexOf(letter)}`

const letters = Object.keys(packages) as ReadonlyArray<PackageLetter>

/** The world letter of a package name a read answers (any spelling of its 32 bytes), or the name itself marked. */
export const letterOf = (name: string): string => {
	const hex = name.replace(/^\\x/, "").toLowerCase()
	return letters.find((l) => hexOf(l) === hex) ?? `unknown package ${name}`
}

const minute = (i: number): string => String(i).padStart(2, "0")
const table: ReadonlyArray<readonly [string, string]> = times.flatMap((i) => [
	[`T${i}`, `2026-12-01 00:${minute(i)}:00+00`],
	[`G${i}`, `2026-12-01 00:${minute(i)}:30+00`]
])

export const timeOf = (symbol: string): string => {
	const found = table.find(([s]) => s === symbol)
	if (found === undefined) {
		throw new Error(`the world names no time ${symbol}`)
	}
	return found[1]
}

const millis = (text: string): number => {
	const iso = text.replace(" ", "T").replace(/([+-]\d\d)$/, "$1:00")
	return Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`)
}

/** The world symbol of a timestamp a read answers, compared by its UTC milliseconds. */
export const symbolOf = (text: string): string =>
	table.find(([, t]) => millis(t) === millis(text))?.[0] ?? `unknown time ${text}`

const kindOf = (earned: string, maximum: string): "none" | "partial" | "full" =>
	Number(earned) === 0 ? "none" : Number(earned) === Number(maximum) ? "full" : "partial"

/** One package's founding: `publish` for a sourced package, `publishUnrecorded` for one founded before M1. */
export const foundingOf = (letter: PackageLetter) => {
	const p = packages[letter]
	const name = nameOf(letter)
	const pkg = [{ package: name, digest: name }]
	if (p.source === "unrecorded") {
		return { program: "publishUnrecorded" as const, input: { package: pkg } }
	}
	const source = p.source
	const paths = Object.keys(p.files)
	const each = <A>(f: (path: string) => ReadonlyArray<A>): ReadonlyArray<A> => paths.flatMap(f)
	const objectives: ReadonlyArray<
		{ readonly id: string } | { readonly guid: string; readonly code: string }
	> = p.objectives
	return {
		program: "publish" as const,
		input: {
			package: pkg,
			revisions: each((path) => [{ package: name, path, system: "timeback-qti", ...source }]),
			stated: each((path) => [
				{
					package: name,
					path,
					objectives: BigInt(objectives.length),
					unresolved: BigInt(p.unresolved.length)
				}
			]),
			objectives: each((path) =>
				objectives.map((o, place) => ({
					package: name,
					path,
					place: BigInt(place),
					shape: "id" in o ? "learningObjectiveSet" : "alignmentStandard",
					source: objectiveSource
				}))
			),
			ids: each((path) =>
				objectives.flatMap((o, place) =>
					"id" in o ? [{ package: name, path, place: BigInt(place), id: o.id }] : []
				)
			),
			standards: each((path) =>
				objectives.flatMap((o, place) =>
					"guid" in o ? [{ package: name, path, place: BigInt(place), guid: o.guid }] : []
				)
			),
			codes: each((path) =>
				objectives.flatMap((o, place) =>
					"guid" in o ? [{ package: name, path, place: BigInt(place), code: o.code }] : []
				)
			),
			unresolved: each((path) =>
				p.unresolved.map((reason, place) => ({ package: name, path, place: BigInt(place), reason }))
			)
		}
	}
}

/** The sittings' load: members, grades, credits (with the stored kind) and heads. */
export const sittings = () => ({
	members: issued.map(([child, stage, l, path, place]) => ({
		child,
		stage,
		package: nameOf(l),
		path,
		place
	})),
	graded: graded.map(([child, stage, l, path, at, gradedAt]) => ({
		child,
		stage,
		package: nameOf(l),
		path,
		at: timeOf(at),
		gradedAt: timeOf(gradedAt)
	})),
	credits: credits.map(([child, stage, l, path, at, earned, maximum]) => ({
		child,
		stage,
		package: nameOf(l),
		path,
		at: timeOf(at),
		earned,
		kind: kindOf(earned, maximum),
		maximum
	})),
	heads: heads.map(([child, stage, l, path, klass]) => ({
		child,
		stage,
		package: nameOf(l),
		path,
		class: klass
	}))
})

export { children }
