/** What the properties of render.test.ts read: its spaces, models and helpers. */

import {
	aimed,
	array,
	boolean,
	constant,
	element,
	type Gen,
	map,
	weighted
} from "@bjornpagen/testing/gen"
import { regex } from "arkregex"
import { Array as Arr, String as Str } from "effect"
import {
	confirmMarker,
	noTransactionMarker,
	placeholderMarker
} from "#compiler/deploy/render/markers.ts"
import { placeholderToken } from "#compiler/sql/print.ts"

export type MarkerFeature =
	| "a placeholder marker line"
	| "a confirm marker line"
	| "a token in a word"
	| "a token in a string across lines"
	| "a token in a quoted identifier"
	| "a token in a dollar-quoted body"
	| "a run PostgreSQL refuses"
	| "a token in a run PostgreSQL refuses"
	| "a token in a line comment, uncounted"
	| "a token in a line comment after a run PostgreSQL refuses, uncounted"
	| "a token in a block comment across lines, uncounted"
	| "a token in a nested block comment, uncounted"
	| "a token past an unterminated quote"
	| "a token past an unterminated block comment"
	| "a marker line inside a block comment"
	| "a file run statement by statement"
	| "a no-transaction marker below the first line"
	| "CRLF line ends"

/** A piece of a line's text, and whether a placeholder token in it counts. */
interface Piece {
	readonly text: string
	readonly counted: boolean
	readonly feature: MarkerFeature | undefined
}

/** A drawn file: its lines, each with whether it holds a counted token and the features it reaches. */
interface Line {
	readonly text: string
	readonly counted: boolean
	readonly features: ReadonlyArray<MarkerFeature>
}

/** A token, or none, in text that holds no quote, comment opener or semicolon of its own. */
const tokenOrNot: Gen<string> = element(["", placeholderToken, `x${placeholderToken}y`])

const plainWords = element([
	"SELECT 1",
	'ALTER TABLE "s"."t" ADD COLUMN "c" integer DEFAULT',
	"x = 2"
])

/** A token, in text that holds no quote, comment opener or semicolon of its own. */
const aToken: Gen<string> = element([placeholderToken, `x${placeholderToken}y`])

const plainPiece: Gen<Piece> = map(plainWords, (text) => ({
	text,
	counted: false,
	feature: undefined
}))

const wordPiece: Gen<Piece> = map(
	element([placeholderToken, `a${placeholderToken}`, `${placeholderToken}9`]),
	(text) => ({ text, counted: true, feature: "a token in a word" })
)

const quotedPiece = (inner: Gen<string>): Gen<Piece> =>
	map(inner, (text) => ({
		text: `"q${text}"`,
		counted: text.length > 0,
		feature: text.length > 0 ? "a token in a quoted identifier" : undefined
	}))

const stringPiece: Gen<Piece> = map(tokenOrNot, (inner) => ({
	text: `'it''s ${inner}'`,
	counted: inner.length > 0,
	feature: undefined
}))

const dollarPiece = (inner: Gen<string>): Gen<Piece> =>
	map(inner, (text) => ({
		text: `$x$ ${text} $x$`,
		counted: text.length > 0,
		feature: text.length > 0 ? "a token in a dollar-quoted body" : undefined
	}))

const nestedPiece = (inner: Gen<string>): Gen<Piece> =>
	map(inner, (text) => ({
		text: `/* /* ${text} */ ${text} */`,
		counted: false,
		feature: text.length > 0 ? "a token in a nested block comment, uncounted" : undefined
	}))

const refusedRunPiece: Gen<Piece> = map(element(['""', "1x", "$", "\\"]), (text) => ({
	text,
	counted: false,
	feature: "a run PostgreSQL refuses"
}))

const tokenRunPiece: Gen<Piece> = map(constant(`1${placeholderToken}`), (text) => ({
	text,
	counted: true,
	feature: "a token in a run PostgreSQL refuses"
}))

/** A piece of SQL a scanner reads, holding a counted token or not. */
const sqlPiece: Gen<Piece> = weighted<Piece>([
	[1, plainPiece],
	[1, wordPiece],
	[1, quotedPiece(tokenOrNot)],
	[1, stringPiece],
	[1, dollarPiece(tokenOrNot)],
	[1, nestedPiece(tokenOrNot)],
	[1, refusedRunPiece],
	[1, tokenRunPiece]
])

/** Whether a piece is a run PostgreSQL's scanner reads whole and refuses. */
const refusedPiece = (p: Piece): boolean =>
	p.feature === "a run PostgreSQL refuses" || p.feature === "a token in a run PostgreSQL refuses"

const indent = element(["", "  ", "\t"])

/** A line of SQL pieces, maybe ending in a line comment that holds a token, which never counts. */
const sqlLine: Gen<Line> = (source) =>
	source.draw(
		sqlLineOf(
			array(sqlPiece, { min: 1, max: 3 }),
			element(["", " -- note", ` -- ${placeholderToken}`])
		)
	)

/** A line of `pieces`, ending in `comment`. */
const sqlLineOf =
	(piecesOf: Gen<ReadonlyArray<Piece>>, commentOf: Gen<string>): Gen<Line> =>
	(source) => {
		const pieces = source.draw(piecesOf)
		const comment = source.draw(commentOf)
		const text = `${source.draw(indent)}${Arr.join(
			Arr.map(pieces, (p) => p.text),
			" "
		)};${comment}`
		return {
			text,
			counted: Arr.some(pieces, (p) => p.counted),
			features: [
				...Arr.flatMap(pieces, (p) => (p.feature === undefined ? [] : [p.feature])),
				...(Str.includes(placeholderToken)(comment)
					? (["a token in a line comment, uncounted"] as const)
					: []),
				...(Str.includes(placeholderToken)(comment) && Arr.some(pieces, refusedPiece)
					? (["a token in a line comment after a run PostgreSQL refuses, uncounted"] as const)
					: [])
			]
		}
	}

/** A marker line, of either kind, after its indentation, with what it says after the marker or nothing. */
const markerLineGen: Gen<Line> = (source) => source.draw(markerLineOf(boolean))

/** A marker line, a placeholder's where `kind` draws true, a confirm's where false. */
const markerLineOf =
	(kind: Gen<boolean>): Gen<Line> =>
	(source) => {
		const placeholder = source.draw(kind)
		const said = source.draw(element(["", ": supply the value", " a holder set aside"]))
		return {
			text: `${source.draw(indent)}${placeholder ? placeholderMarker : confirmMarker}${said}`,
			counted: false,
			features: [placeholder ? "a placeholder marker line" : "a confirm marker line"]
		}
	}

/** Lines inside a construct that ranges them: plain text, a token, or a marker line, never a closing quote or comment. */
const innerLine: Gen<string> = weighted([
	[3, element(["inside", "", `a ${placeholderToken} b`])],
	[1, map(markerLineGen, (l) => l.text)]
])

const innerLines: Gen<ReadonlyArray<string>> = array(innerLine, { min: 0, max: 2 })

/**
 * A construct across lines: a string constant, whose tokens count, or a block comment, whose tokens do not, each
 * between SQL before and after it on its first and last lines.
 */
const acrossLines: Gen<ReadonlyArray<Line>> = (source) =>
	source.draw(acrossLinesOf(boolean, tokenOrNot, innerLines))

/** A construct across lines: a block comment where `kind` draws true, its first line's text `firstOf`'s and the lines
 * inside it `innerOf`'s. */
const acrossLinesOf =
	(
		kind: Gen<boolean>,
		firstOf: Gen<string>,
		innerOf: Gen<ReadonlyArray<string>>
	): Gen<ReadonlyArray<Line>> =>
	(source) => {
		const comment = source.draw(kind)
		const open = comment ? "/*" : "'"
		const close = comment ? "*/" : "'"
		const before = source.draw(sqlPiece)
		const after = source.draw(sqlPiece)
		const first = source.draw(firstOf)
		const inner = source.draw(innerOf)
		const last = source.draw(tokenOrNot)
		const inside = !comment
		const holds = (text: string) => inside && Str.includes(placeholderToken)(text)
		const feature: MarkerFeature = comment
			? "a token in a block comment across lines, uncounted"
			: "a token in a string across lines"
		const reached = (text: string): ReadonlyArray<MarkerFeature> =>
			Str.includes(placeholderToken)(text) ? [feature] : []
		return [
			{
				text: `${before.text} ${open}${first}`,
				counted: before.counted || holds(first),
				features: reached(first)
			},
			...Arr.map(inner, (text) => ({
				text,
				counted: holds(text),
				features: [
					...reached(text),
					...(comment &&
					(Str.startsWith(placeholderMarker)(Str.trimStart(text)) ||
						Str.startsWith(confirmMarker)(Str.trimStart(text)))
						? (["a marker line inside a block comment"] as const)
						: [])
				]
			})),
			{
				text: `${last}${close} ${after.text};`,
				counted: after.counted || holds(last),
				features: reached(last)
			}
		]
	}

/** The file's end past an unterminated quote or block comment: every token from there counts, comment or not. */
const unterminated: Gen<ReadonlyArray<Line>> = (source) =>
	source.draw(
		unterminatedOf(
			element(["'", '"', "$y$", "/*"]),
			array(element(["tail", `-- ${placeholderToken}`, `/* ${placeholderToken} */`]), {
				min: 0,
				max: 2
			})
		)
	)

/** The file's end past the unterminated construct `openerOf` opens, its lines after it `restOf`'s. */
const unterminatedOf =
	(openerOf: Gen<string>, restOf: Gen<ReadonlyArray<string>>): Gen<ReadonlyArray<Line>> =>
	(source) => {
		const opener = source.draw(openerOf)
		const before = source.draw(sqlPiece)
		const rest = source.draw(restOf)
		const feature: MarkerFeature =
			opener === "/*"
				? "a token past an unterminated block comment"
				: "a token past an unterminated quote"
		const reached = (text: string): ReadonlyArray<MarkerFeature> =>
			Str.includes(placeholderToken)(text) ? [feature] : []
		return [
			{ text: `${before.text} ${opener}`, counted: before.counted, features: [] },
			...Arr.map(rest, (text) => ({
				text,
				counted: Str.includes(placeholderToken)(text),
				features: reached(text)
			}))
		]
	}

/** The first line: the no-transaction marker, maybe with trailing space, or a near miss of it, or a line of the body. */
const firstLineGen: Gen<ReadonlyArray<Line>> = weighted([
	[
		2,
		map(
			element([
				noTransactionMarker,
				`${noTransactionMarker}  `,
				`${noTransactionMarker}\t`,
				` ${noTransactionMarker}`,
				`${noTransactionMarker} x`,
				`SELECT 1; ${noTransactionMarker}`
			]),
			(text): ReadonlyArray<Line> => [{ text, counted: false, features: [] }]
		)
	],
	[1, constant([])]
])

interface File {
	readonly lines: ReadonlyArray<Line>
	readonly crlf: boolean
}

/** A no-transaction marker line below the first, which is no marker. */
const markerBelow: ReadonlyArray<Line> = [
	{
		text: noTransactionMarker,
		counted: false,
		features: ["a no-transaction marker below the first line"]
	}
]

/** A unit of a file's body: a line of SQL, a marker line, a construct across lines, or the no-transaction marker. */
const bodyUnit: Gen<ReadonlyArray<Line>> = weighted<ReadonlyArray<Line>>([
	[4, map(sqlLine, (l) => [l])],
	[2, map(markerLineGen, (l) => [l])],
	[2, acrossLines],
	[1, constant(markerBelow)]
])

const tailGen: Gen<ReadonlyArray<Line>> = weighted([
	[3, constant([])],
	[1, unterminated]
])

const fileGen: Gen<File> = (source) => {
	const first = source.draw(firstLineGen)
	const body = source.draw(array(bodyUnit, { min: 0, max: 4 }))
	const tail = source.draw(tailGen)
	return { lines: [...first, ...Arr.flatten(body), ...tail], crlf: source.draw(boolean) }
}

/**
 * A file whose body holds `aimed`'s lines among drawn ones, its first line, its tail and its line ends drawn as fileGen
 * draws them, unless given: `first` its first line, `tail` its tail, `crlf` its line ends.
 */
const fileWith =
	(
		aimed: Gen<ReadonlyArray<Line>>,
		given: {
			readonly first?: Gen<ReadonlyArray<Line>>
			readonly tail?: Gen<ReadonlyArray<Line>>
			readonly crlf?: boolean
		}
	): Gen<File> =>
	(source) => {
		const first = source.draw(given.first ?? firstLineGen)
		const before = source.draw(array(bodyUnit, { min: 0, max: 2 }))
		const lines = source.draw(aimed)
		const after = source.draw(array(bodyUnit, { min: 0, max: 2 }))
		const tail = source.draw(given.tail ?? tailGen)
		return {
			lines: [...first, ...Arr.flatten(before), ...lines, ...Arr.flatten(after), ...tail],
			crlf: given.crlf ?? source.draw(boolean)
		}
	}

const noComment = constant("")

/** A line of SQL whose first piece is `piece`'s, the rest drawn, ending in `comment`'s line comment. */
const lineOf = (piece: Gen<Piece>, comment: Gen<string>): Gen<ReadonlyArray<Line>> =>
	map(
		sqlLineOf(
			(source) => [source.draw(piece), ...source.draw(array(sqlPiece, { min: 0, max: 2 }))],
			comment
		),
		(l) => [l]
	)

/** The no-transaction marker as a first line, as isNoTransaction reads one: alone, or with trailing spaces or a tab. */
const markerFirst: Gen<ReadonlyArray<Line>> = map(
	element([noTransactionMarker, `${noTransactionMarker}  `, `${noTransactionMarker}\t`]),
	(text): ReadonlyArray<Line> => [{ text, counted: false, features: [] }]
)

/** A line holding a token, the first of those an unterminated construct's end ranges over. */
const tokenRest: Gen<ReadonlyArray<string>> = (source) => [
	source.draw(element([`-- ${placeholderToken}`, `/* ${placeholderToken} */`])),
	...source.draw(
		array(element(["tail", `-- ${placeholderToken}`, `/* ${placeholderToken} */`]), {
			min: 0,
			max: 1
		})
	)
]

/**
 * The file that reaches `feature` on every draw: a line or construct that holds it in its body; the no-transaction
 * marker as its first line; the marker below a line of SQL; a tail past an unterminated quote or comment holding a
 * token; and for CRLF line ends, CRLF after the marker as its first line and a line below it, so a reader that keeps a
 * marker line's carriage return reads it as none.
 */
const fileAt = (feature: MarkerFeature): Gen<File> => {
	const nonEmpty =
		(inner: Gen<ReadonlyArray<string>>): Gen<ReadonlyArray<string>> =>
		(source) => [source.draw(innerLine), ...source.draw(inner)]
	switch (feature) {
		case "a placeholder marker line":
			return fileWith(
				map(markerLineOf(constant(true)), (l) => [l]),
				{}
			)
		case "a confirm marker line":
			return fileWith(
				map(markerLineOf(constant(false)), (l) => [l]),
				{}
			)
		case "a token in a word":
			return fileWith(lineOf(wordPiece, noComment), {})
		case "a token in a string across lines":
			return fileWith(acrossLinesOf(constant(false), aToken, innerLines), {})
		case "a token in a quoted identifier":
			return fileWith(lineOf(quotedPiece(aToken), noComment), {})
		case "a token in a dollar-quoted body":
			return fileWith(lineOf(dollarPiece(aToken), noComment), {})
		case "a run PostgreSQL refuses":
			return fileWith(lineOf(refusedRunPiece, noComment), {})
		case "a token in a run PostgreSQL refuses":
			return fileWith(lineOf(tokenRunPiece, noComment), {})
		case "a token in a line comment, uncounted":
			return fileWith(lineOf(sqlPiece, constant(` -- ${placeholderToken}`)), {})
		case "a token in a line comment after a run PostgreSQL refuses, uncounted":
			return fileWith(lineOf(refusedRunPiece, constant(` -- ${placeholderToken}`)), {})
		case "a token in a block comment across lines, uncounted":
			return fileWith(acrossLinesOf(constant(true), aToken, innerLines), {})
		case "a token in a nested block comment, uncounted":
			return fileWith(lineOf(nestedPiece(aToken), noComment), {})
		case "a token past an unterminated quote":
			return fileWith(constant([]), { tail: unterminatedOf(element(["'", '"', "$y$"]), tokenRest) })
		case "a token past an unterminated block comment":
			return fileWith(constant([]), { tail: unterminatedOf(constant("/*"), tokenRest) })
		case "a marker line inside a block comment":
			return fileWith(
				acrossLinesOf(constant(true), tokenOrNot, nonEmpty(map(markerLineGen, (l) => [l.text]))),
				{}
			)
		case "a file run statement by statement":
			return fileWith(constant([]), { first: markerFirst })
		case "a no-transaction marker below the first line":
			return fileWith((source) => [...source.draw(lineOf(sqlPiece, noComment)), ...markerBelow], {})
		case "CRLF line ends":
			return fileWith(lineOf(sqlPiece, noComment), { first: markerFirst, crlf: true })
	}
}

/** fileGen aimed at each situation (fileAt). */
export const fileSpace = aimed(fileGen, {
	"a placeholder marker line": fileAt("a placeholder marker line"),
	"a confirm marker line": fileAt("a confirm marker line"),
	"a token in a word": fileAt("a token in a word"),
	"a token in a string across lines": fileAt("a token in a string across lines"),
	"a token in a quoted identifier": fileAt("a token in a quoted identifier"),
	"a token in a dollar-quoted body": fileAt("a token in a dollar-quoted body"),
	"a run PostgreSQL refuses": fileAt("a run PostgreSQL refuses"),
	"a token in a run PostgreSQL refuses": fileAt("a token in a run PostgreSQL refuses"),
	"a token in a line comment, uncounted": fileAt("a token in a line comment, uncounted"),
	"a token in a line comment after a run PostgreSQL refuses, uncounted": fileAt(
		"a token in a line comment after a run PostgreSQL refuses, uncounted"
	),
	"a token in a block comment across lines, uncounted": fileAt(
		"a token in a block comment across lines, uncounted"
	),
	"a token in a nested block comment, uncounted": fileAt(
		"a token in a nested block comment, uncounted"
	),
	"a token past an unterminated quote": fileAt("a token past an unterminated quote"),
	"a token past an unterminated block comment": fileAt(
		"a token past an unterminated block comment"
	),
	"a marker line inside a block comment": fileAt("a marker line inside a block comment"),
	"a file run statement by statement": fileAt("a file run statement by statement"),
	"a no-transaction marker below the first line": fileAt(
		"a no-transaction marker below the first line"
	),
	"CRLF line ends": fileAt("CRLF line ends")
})

export const textOf = (f: File): string =>
	Arr.join(
		Arr.map(f.lines, (l) => l.text),
		f.crlf ? "\r\n" : "\n"
	)

/** What the model reads of a line: a marker by its text, else a placeholder by a counted token. */
export const markerOf = (line: Line): "placeholder" | "confirm" | undefined => {
	const text = Str.trimStart(line.text)
	if (Str.startsWith(placeholderMarker)(text) || line.counted) {
		return "placeholder"
	}
	return Str.startsWith(confirmMarker)(text) ? "confirm" : undefined
}

/** The no-transaction marker, then nothing but spaces, tabs or a carriage return. */
export const noTransactionLine = regex("^-- grizzle: no-transaction[ \\t\\r]*$")
