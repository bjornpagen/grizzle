export const label = "users primary key"
export const kills = [
	{
		file: "packages/a/src/a.ts",
		original: 'CONSTRAINT "users__pk" PRIMARY KEY',
		replacement: `CONSTRAINT "users__pk" UNIQUE`,
		why: "A key the database does not enforce admits a duplicate."
	}
]
