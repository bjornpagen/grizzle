const name = "Ada"
export const greeting = `Hello ${name}`
export const dollars = "costs $5 {each}"
export const empty = "${}"
export const kills = [
	{
		file: "packages/a/src/a.ts",
		original: "const text = `${name}`",
		replacement: "const text = `${name}!`",
		why: "A greeting loses its mark."
	}
]
