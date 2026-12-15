import { element, finite } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, FileSystem, Option, String as Str } from "effect"
import { git, jj, repositoryAt, submoduleAdded } from "#shared/git.fixtures.ts"
import { submodulesUnder } from "#shared/git.ts"
import type { WorkspaceFinding } from "#workspace/rules.ts"
import { submoduleFindings } from "#workspace/submodules.ts"

/**
 * The trees the submodule-checkout property draws (submodules.test.ts), each real git repositories in a fresh
 * directory, each submodule's holding a file named for itself, so no two commit alike within a second: a root
 * vendoring a toolchain as a submodule, checked out at its gitlink, moved past it by a commit in its checkout, moved
 * with the move staged (`git add` of it in the root), left behind a gitlink the root then committed a bump of,
 * uninitialized, with its directory gone, with a file of it changed and another added, or with its git checking out
 * another directory (its core.worktree, as a second workspace's copy of the first's `.git` file makes it), or, the root
 * a jj workspace, left behind a gitlink its working-copy commit (`@`) bumps while git's index, `@`'s parent's, does not,
 * or at its gitlink in a jj working copy in conflict (jj's git backend storing the conflict's sides and bases beside
 * its entries), or not vendoring one; and a qti-pie vendored beside it, alone,
 * uninitialized though it vendors grizzle, or vendoring grizzle checked out at its gitlink, moved past it, or left
 * uninitialized, or not vendored; the root a repository of its own, or itself vendored as a submodule of a jj workspace
 * (metis's vendored grizzle, packed in a jj workspace of metis's), whose working-copy commit is the workspace's
 * repository's, not the root's.
 */
type Tree = Readonly<{
	toolchain:
		| "absent"
		| "at its gitlink"
		| "moved past its gitlink"
		| "moved, the move staged"
		| "behind its bumped gitlink"
		| "uninitialized"
		| "removed"
		| "its files changed"
		| "its git checking out another directory"
		| "behind a gitlink its jj working copy bumps"
		| "at its gitlink in a conflicted jj working copy"
	qtiPie:
		| "absent"
		| "alone"
		| "uninitialized, grizzle in it"
		| "grizzle at its gitlink"
		| "grizzle moved"
		| "grizzle uninitialized"
	root: "its own repository" | "a submodule of a jj workspace"
}>

export const checkoutTrees = finite((source): Tree => ({
	toolchain: source.draw(
		element([
			"absent",
			"at its gitlink",
			"moved past its gitlink",
			"moved, the move staged",
			"behind its bumped gitlink",
			"uninitialized",
			"removed",
			"its files changed",
			"its git checking out another directory",
			"behind a gitlink its jj working copy bumps",
			"at its gitlink in a conflicted jj working copy"
		] as const)
	),
	qtiPie: source.draw(
		element([
			"absent",
			"alone",
			"uninitialized, grizzle in it",
			"grizzle at its gitlink",
			"grizzle moved",
			"grizzle uninitialized"
		] as const)
	),
	root: source.draw(element(["its own repository", "a submodule of a jj workspace"] as const))
}))

/** What a tree holds, as the property names its situations. */
type TreeFeature =
	| "a submodule at its gitlink"
	| "a submodule moved past its gitlink"
	| "a moved submodule its index records"
	| "a submodule behind its bumped gitlink"
	| "an uninitialized submodule"
	| "a submodule whose directory is gone"
	| "a submodule's submodule at its gitlink"
	| "a submodule's submodule moved"
	| "a submodule's submodule uninitialized"
	| "an uninitialized submodule's own submodules"
	| "a submodule whose files differ from its commit"
	| "a submodule whose git checks out another directory"
	| "a submodule behind a gitlink a jj working copy bumps"
	| "a submodule at its gitlink in a conflicted jj working copy"
	| "a root vendored as a submodule of a jj workspace"

export const checkoutFeaturesOf = (tree: Tree): ReadonlyArray<TreeFeature> => {
	const reached: ReadonlyArray<readonly [TreeFeature, boolean]> = [
		[
			"a submodule at its gitlink",
			tree.toolchain === "at its gitlink" ||
				(tree.qtiPie !== "absent" && tree.qtiPie !== "uninitialized, grizzle in it")
		],
		["a submodule moved past its gitlink", tree.toolchain === "moved past its gitlink"],
		["a moved submodule its index records", tree.toolchain === "moved, the move staged"],
		["a submodule behind its bumped gitlink", tree.toolchain === "behind its bumped gitlink"],
		[
			"an uninitialized submodule",
			tree.toolchain === "uninitialized" || tree.qtiPie === "uninitialized, grizzle in it"
		],
		["a submodule whose directory is gone", tree.toolchain === "removed"],
		["a submodule's submodule at its gitlink", tree.qtiPie === "grizzle at its gitlink"],
		["a submodule's submodule moved", tree.qtiPie === "grizzle moved"],
		["a submodule's submodule uninitialized", tree.qtiPie === "grizzle uninitialized"],
		["an uninitialized submodule's own submodules", tree.qtiPie === "uninitialized, grizzle in it"],
		["a submodule whose files differ from its commit", tree.toolchain === "its files changed"],
		[
			"a submodule whose git checks out another directory",
			tree.toolchain === "its git checking out another directory"
		],
		[
			"a submodule behind a gitlink a jj working copy bumps",
			tree.toolchain === "behind a gitlink its jj working copy bumps"
		],
		[
			"a submodule at its gitlink in a conflicted jj working copy",
			tree.toolchain === "at its gitlink in a conflicted jj working copy"
		],
		[
			"a root vendored as a submodule of a jj workspace",
			tree.root === "a submodule of a jj workspace"
		]
	]
	return Arr.flatMap(reached, ([feature, holds]) => (holds ? [feature] : []))
}

/** A commit a case makes, by its repository: that repository's first, or the one a move made in its checkout. */
type Commit = "toolchain" | "toolchain moved" | "qti-pie" | "grizzle" | "grizzle moved"

/** The commits a case made, each with its id. */
type Commits = ReadonlyArray<readonly [Commit, string]>

/** Where the root vendors each repository, and where qti-pie vendors grizzle. */
const TOOLCHAIN = "vendor/toolchain"
const QTI_PIE = "packages/qti-pie"
const GRIZZLE = "vendor/grizzle"

/** Where a jj workspace vendors the root, when the root is a submodule of one. */
const OUTER = "outer"

/** A commit made in the checkout at `directory`, moving it past the commit it was at, and its id. */
const movedIn = (directory: string) =>
	Effect.andThen(
		git(directory, ["commit", "-q", "--allow-empty", "-m", "moved"]),
		git(directory, ["rev-parse", "HEAD"])
	)

/** The toolchain vendored at TOOLCHAIN in the root as `state` says, and the commits it made. */
const toolchainVendored = Effect.fn("toolchainVendored")(function* (
	scratch: string,
	root: string,
	state: Exclude<Tree["toolchain"], "absent">
) {
	const fs = yield* FileSystem.FileSystem
	const checkout = `${root}/${TOOLCHAIN}`
	yield* repositoryAt(`${scratch}/toolchain`, ["toolchain.md"])
	const recorded = yield* git(`${scratch}/toolchain`, ["rev-parse", "HEAD"])
	yield* submoduleAdded(root, `${scratch}/toolchain`, TOOLCHAIN)
	const made: Commits = [["toolchain", recorded]]
	switch (state) {
		case "at its gitlink":
			return made
		case "moved past its gitlink": {
			const moved = yield* movedIn(checkout)
			return [...made, ["toolchain moved", moved]] as const
		}
		case "moved, the move staged": {
			const moved = yield* movedIn(checkout)
			yield* git(root, ["add", TOOLCHAIN])
			return [...made, ["toolchain moved", moved]] as const
		}
		case "behind its bumped gitlink": {
			const moved = yield* movedIn(checkout)
			yield* git(root, ["add", TOOLCHAIN])
			yield* git(root, ["commit", "-qm", "bump the toolchain"])
			yield* git(checkout, ["checkout", "-q", recorded])
			return [...made, ["toolchain moved", moved]] as const
		}
		case "uninitialized":
			yield* git(root, ["submodule", "deinit", "-q", "-f", TOOLCHAIN])
			return made
		case "removed":
			yield* git(root, ["submodule", "deinit", "-q", "-f", TOOLCHAIN])
			yield* fs.remove(checkout, { recursive: true })
			return made
		case "its files changed":
			yield* fs.writeFileString(`${checkout}/toolchain.md`, "changed\n")
			yield* fs.writeFileString(`${checkout}/added.md`, "added\n")
			return made
		case "its git checking out another directory":
			yield* fs.makeDirectory(`${scratch}/elsewhere`)
			yield* git(checkout, ["config", "core.worktree", `${scratch}/elsewhere`])
			return made
		case "behind a gitlink its jj working copy bumps": {
			const moved = yield* movedIn(checkout)
			yield* git(checkout, ["checkout", "-q", recorded])
			yield* git(root, ["update-index", "--cacheinfo", `160000,${moved},${TOOLCHAIN}`])
			const tree = yield* git(root, ["write-tree"])
			const bump = yield* git(root, ["commit-tree", tree, "-p", "HEAD", "-m", "bump the toolchain"])
			yield* git(root, ["read-tree", "HEAD"])
			yield* git(root, ["update-ref", "refs/heads/bump", bump])
			yield* jj(root, ["git", "init", "--colocate"])
			yield* jj(root, ["edit", "bump"])
			return [...made, ["toolchain moved", moved]] as const
		}
		case "at its gitlink in a conflicted jj working copy": {
			const base = yield* git(root, ["rev-parse", "HEAD"])
			for (const side of ["one", "two"]) {
				yield* git(root, ["checkout", "-q", "-b", side, base])
				yield* fs.writeFileString(`${root}/conflict.md`, `${side}\n`)
				yield* git(root, ["add", "conflict.md"])
				yield* git(root, ["commit", "-qm", side])
			}
			yield* jj(root, ["git", "init", "--colocate"])
			yield* jj(root, ["new", "one", "two"])
			return made
		}
	}
})

/** qti-pie vendored at QTI_PIE in the root as `state` says, grizzle at GRIZZLE in it but alone, and the commits it
 * made. */
const qtiPieVendored = Effect.fn("qtiPieVendored")(function* (
	scratch: string,
	root: string,
	state: Exclude<Tree["qtiPie"], "absent">
) {
	yield* repositoryAt(`${scratch}/qti-pie`, ["qti-pie.md"])
	if (state === "alone") {
		const alone = yield* git(`${scratch}/qti-pie`, ["rev-parse", "HEAD"])
		yield* submoduleAdded(root, `${scratch}/qti-pie`, QTI_PIE)
		return [["qti-pie", alone]] as const
	}
	yield* repositoryAt(`${scratch}/grizzle`, ["grizzle.md"])
	const grizzle = yield* git(`${scratch}/grizzle`, ["rev-parse", "HEAD"])
	yield* submoduleAdded(`${scratch}/qti-pie`, `${scratch}/grizzle`, GRIZZLE)
	const recorded = yield* git(`${scratch}/qti-pie`, ["rev-parse", "HEAD"])
	yield* submoduleAdded(root, `${scratch}/qti-pie`, QTI_PIE)
	const made: Commits = [
		["qti-pie", recorded],
		["grizzle", grizzle]
	]
	switch (state) {
		case "uninitialized, grizzle in it":
			yield* git(root, ["submodule", "deinit", "-q", "-f", QTI_PIE])
			return made
		case "grizzle uninitialized":
			return made
		case "grizzle at its gitlink":
			yield* git(`${root}/${QTI_PIE}`, ["submodule", "update", "--init", "-q"])
			return made
		case "grizzle moved": {
			yield* git(`${root}/${QTI_PIE}`, ["submodule", "update", "--init", "-q"])
			const moved = yield* movedIn(`${root}/${QTI_PIE}/${GRIZZLE}`)
			return [...made, ["grizzle moved", moved]] as const
		}
	}
})

/** What a finding asks, by its suggestion's first words: a checkout at the gitlink's commit, a module repository of
 * the checkout's own, or the checkout's change committed or dropped. */
type Asks = "check out" | "own module" | "commit or drop" | "another fix"

/** A finding as the property compares it: its file, line and rule, the commits its message names, in its order, each
 * by the case's name for it ("another commit" for one the case did not make), and what it asks. */
type Seen = Readonly<{
	file: string
	line: number
	rule: string
	named: ReadonlyArray<string>
	asks: Asks
}>

/** What a suggestion asks, by its first words. */
const asksOf = (suggestion: string): Asks =>
	Str.startsWith("Check out every submodule")(suggestion)
		? "check out"
		: Str.startsWith("Give the checkout its own module repository")(suggestion)
			? "own module"
			: Str.startsWith("Commit the change")(suggestion)
				? "commit or drop"
				: "another fix"

/** The digits git writes a commit's id in. */
const HEX_DIGITS = "0123456789abcdef"

/** The commit ids a message names: each word whose first forty characters, its punctuation after them dropped, are
 * hexadecimal digits, as git writes an id in full. */
const idsIn = (message: string): ReadonlyArray<string> =>
	Arr.filter(
		Arr.map(Str.split(" ")(message), Str.slice(0, 40)),
		(word) =>
			word.length === 40 &&
			Arr.every(Str.split("")(word), (digit) => Str.includes(digit)(HEX_DIGITS))
	)

/** A finding as the property compares it, each commit its message names by the name `commits` gives it. */
const seenOf =
	(commits: Commits) =>
	(finding: WorkspaceFinding): Seen => ({
		file: finding.file,
		line: finding.line,
		rule: finding.rule,
		named: Arr.map(idsIn(finding.message), (id) =>
			Arr.findFirst(commits, ([, made]) => made === id).pipe(
				Option.map(([name]) => name),
				Option.getOrElse(() => "another commit")
			)
		),
		asks: asksOf(finding.suggestion ?? "")
	})

/** The tree written under a fresh directory, and the rule's findings there as the property compares them (seenOf), each
 * commit named by the repository that made it. */
export const findingsIn = (tree: Tree) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const scratch = yield* fs.makeTempDirectoryScoped({ prefix: "submodule-checkout-" })
		const root =
			tree.root === "its own repository" ? `${scratch}/root` : `${scratch}/${OUTER}/${GRIZZLE}`
		yield* repositoryAt(root, [])
		const qtiPie: Commits =
			tree.qtiPie === "absent" ? [] : yield* qtiPieVendored(scratch, root, tree.qtiPie)
		const toolchain: Commits =
			tree.toolchain === "absent" ? [] : yield* toolchainVendored(scratch, root, tree.toolchain)
		if (tree.root === "a submodule of a jj workspace") {
			const outer = `${scratch}/${OUTER}`
			yield* git(outer, ["init", "-q", "-b", "main"])
			yield* git(outer, ["submodule", "add", "-q", root, GRIZZLE])
			yield* git(outer, ["commit", "-qm", `vendor ${GRIZZLE}`])
			yield* jj(outer, ["git", "init", "--colocate"])
		}
		const submodules = yield* submodulesUnder(root)
		const seen: ReadonlyArray<Seen> = Arr.map(
			submoduleFindings(root, submodules),
			seenOf([...qtiPie, ...toolchain])
		)
		return { root, seen }
	})

/** A finding the contract asks at `path` from the root, naming `named`, asking `asks`. */
const expectedAt = (
	root: string,
	path: string,
	named: ReadonlyArray<Commit>,
	asks: Asks
): Seen => ({
	file: `${root}/${path}`,
	line: 1,
	rule: "submodule-checkout",
	named,
	asks
})

/** What the contract finds of qti-pie, as `state` vendors it: an uninitialized one, naming its gitlink's commit, and
 * nothing of its own submodules; grizzle moved, naming its checkout's commit and then its gitlink's; grizzle
 * uninitialized, naming its gitlink's; and nothing of one at its gitlink. */
const qtiPieExpectedOf = (root: string, state: Tree["qtiPie"]): ReadonlyArray<Seen> => {
	switch (state) {
		case "absent":
		case "alone":
		case "grizzle at its gitlink":
			return []
		case "uninitialized, grizzle in it":
			return [expectedAt(root, QTI_PIE, ["qti-pie"], "check out")]
		case "grizzle moved":
			return [expectedAt(root, `${QTI_PIE}/${GRIZZLE}`, ["grizzle moved", "grizzle"], "check out")]
		case "grizzle uninitialized":
			return [expectedAt(root, `${QTI_PIE}/${GRIZZLE}`, ["grizzle"], "check out")]
	}
}

/** What the contract finds of the toolchain, as `state` vendors it: a checkout moved past its gitlink, naming the move
 * and then its gitlink's commit; one behind a bumped gitlink, naming its commit and then the bump's; one uninitialized
 * or gone, naming its gitlink's; one behind a gitlink a jj working copy bumps, naming its commit and then the bump's; one whose files changed, naming the commit it is at; one whose git checks out another
 * directory, naming its gitlink's; and nothing of one at its gitlink, the index's (a staged move's) among them. */
const toolchainExpectedOf = (root: string, state: Tree["toolchain"]): ReadonlyArray<Seen> => {
	switch (state) {
		case "absent":
		case "at its gitlink":
		case "moved, the move staged":
		case "at its gitlink in a conflicted jj working copy":
			return []
		case "moved past its gitlink":
			return [expectedAt(root, TOOLCHAIN, ["toolchain moved", "toolchain"], "check out")]
		case "behind its bumped gitlink":
		case "behind a gitlink its jj working copy bumps":
			return [expectedAt(root, TOOLCHAIN, ["toolchain", "toolchain moved"], "check out")]
		case "uninitialized":
		case "removed":
			return [expectedAt(root, TOOLCHAIN, ["toolchain"], "check out")]
		case "its files changed":
			return [expectedAt(root, TOOLCHAIN, ["toolchain"], "commit or drop")]
		case "its git checking out another directory":
			return [expectedAt(root, TOOLCHAIN, ["toolchain"], "own module")]
	}
}

/** The findings the contract asks of a tree rooted at `root`, in the root index's order (packages/qti-pie, then what
 * its own index records, then vendor/toolchain). */
export const expectedFindingsOf = (root: string, tree: Tree): ReadonlyArray<Seen> => [
	...qtiPieExpectedOf(root, tree.qtiPie),
	...toolchainExpectedOf(root, tree.toolchain)
]
