/**
 * The codemod's one output door (scripts/codemod/outputs.ts): a write lands only within the run's output trees, never
 * through a link out of them and never under a node_modules (whose files another workspace or pnpm's store shares by
 * hard link); and no other codemod module names a node:fs write, so every write goes through the door.
 */

import {
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	symlinkSync,
	writeFileSync
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { assert } from "@bjornpagen/testing/assert"
import { finite, int } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { regex } from "arkregex"
import { Effect } from "effect"
import { outputsUnder } from "#scripts/codemod/outputs.ts"
import { repoRoot } from "#test/support/files.ts"

/** A write the door is asked for, in a scratch layout of an output tree, a tree beside it and links between them. */
interface Case {
	readonly name: string
	readonly path: (out: string, beside: string) => string
	readonly lands: boolean
}

const cases: ReadonlyArray<Case> = [
	{ name: "a file in the tree", path: (out) => join(out, "a.ts"), lands: true },
	{
		name: "a file beside the tree",
		path: (_, beside) => join(beside, "package.json"),
		lands: false
	},
	{ name: "a path climbing out", path: (out) => join(out, "../beside/x.ts"), lands: false },
	{
		name: "a file through a link out",
		path: (out) => join(out, "linked/package.json"),
		lands: false
	},
	{
		name: "a file under node_modules in the tree",
		path: (out) => join(out, "node_modules/pg/package.json"),
		lands: false
	}
]

/** Each write lands where the door admits it and nowhere else. */
export const theDoorAdmitsOnlyTheOutputTrees = property.exhaust(
	finite((source) => source.draw(int(0, cases.length - 1))),
	{
		needs: {},
		situations: [],
		check: () => (i) =>
			Effect.sync(() => {
				const c = cases[i]
				assert.ok(c !== undefined, "a case")
				const scratch = mkdtempSync(join(tmpdir(), "codemod-outputs-"))
				try {
					const out = join(scratch, "out")
					const beside = join(scratch, "beside")
					mkdirSync(join(out, "node_modules/pg"), { recursive: true })
					mkdirSync(beside, { recursive: true })
					writeFileSync(join(beside, "package.json"), "{}\n")
					symlinkSync(beside, join(out, "linked"))
					const target = c.path(out, beside)
					const door = outputsUnder([out])
					const wrote = (() => {
						try {
							door.write(target, "written\n")
							return true
						} catch {
							return false
						}
					})()
					assert.equal(wrote, c.lands, `${c.name}: ${c.lands ? "refused" : "written"}`)
					assert.equal(
						readFileSync(join(beside, "package.json"), "utf8"),
						"{}\n",
						`${c.name}: the tree beside changed`
					)
				} finally {
					rmSync(scratch, { recursive: true, force: true })
				}
			}),
		oracle: {
			kind: "specification",
			name: "outputs.ts: within the output trees, under no node_modules"
		},
		box: "every case",
		kept: [],
		kills: [
			{
				file: "scripts/codemod/outputs.ts",
				original: `!landed.split(sep).includes("node_modules") &&`,
				replacement: `true &&`,
				why: "A write into a node_modules package: pnpm's store, shared by hard link, changes for every repository."
			},
			{
				file: "scripts/codemod/outputs.ts",
				original: `return below.reduce((landed, segment) => join(landed, segment), realpathSync(at))`,
				replacement: `return below.reduce((landed, segment) => join(landed, segment), at)`,
				why: "A link followed blind: a write through a tree's link lands in another workspace."
			}
		]
	}
)

/** No codemod module but the door names a node:fs write, so no write can go around it. */
export const everyWriteGoesThroughTheDoor = property.exhaust(
	finite(() => 0),
	{
		needs: {},
		situations: [],
		check: () => () =>
			Effect.sync(() => {
				const dir = join(repoRoot, "scripts/codemod")
				const writers = readdirSync(dir)
					.filter((f) => f.endsWith(".ts") && f !== "outputs.ts")
					.filter((f) => WRITE.test(readFileSync(join(dir, f), "utf8")))
				assert.deepEqual(writers, [], "codemod modules writing around outputs.ts")
			}),
		oracle: { kind: "specification", name: "outputs.ts is the one writer" },
		box: "scripts/codemod",
		kept: [],
		kills: []
	}
)

const WRITE = regex(
	"\\b(?:writeFileSync|appendFileSync|mkdirSync|rmSync|unlinkSync|renameSync|copyFileSync|cpSync|symlinkSync|writeFile|rm|mkdir)\\s*\\(",
	"u"
)
