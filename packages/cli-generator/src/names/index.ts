import { jsonText } from "@bjornpagen/grizzle-text/utf8"
import {
	Array as Arr,
	Effect,
	Option,
	Order,
	Predicate,
	Record,
	Result,
	String as Str
} from "effect"
import type { AuthorConfig } from "#model/author-config.ts"
import type { DocumentUri } from "#model/brands.ts"
import {
	advised,
	documentScope,
	elementScope,
	makeDiagnostic,
	operationOf,
	plainAdvice,
	sortDiagnostics
} from "#model/diagnostic.ts"
import type { Diagnostic, DiagnosticScope } from "#model/diagnostic.ts"
import { firstGroup } from "#model/entities.ts"
import type { Api, NamingKey, Operation, SecurityScheme } from "#model/entities.ts"
import { escapeToken } from "#model/pointer.ts"
import { specSectionUrl } from "#model/spec-section.ts"
import {
	domainIdentifiers,
	fixedNamespaces,
	groupModuleNames,
	rootModuleNames
} from "#names/domain.ts"
import { fileSegmentOf, foldIdentifier, foldKebab, joinKebab } from "#names/fold.ts"
import type { Folded, FoldNote, KebabName, SafeFileSegment, SafeIdentifier } from "#names/fold.ts"
import {
	code,
	commandName,
	credentialNames,
	draftFlags,
	apiNameList,
	apiNamesOf,
	envPrefixOf,
	isWholeBodyFlag,
	makeCollector,
	overrideSite,
	parentGroup,
	reservedEnvNames,
	rootNamespace,
	siteOf,
	partKeysOf,
	skipHint,
	suffixedAdmitted,
	suffixedIdentifier,
	topLevel
} from "#names/plan.ts"
import type {
	Code,
	Collector,
	CommandNameSource,
	CommandRole,
	CredentialNames,
	Draft,
	DraftContext,
	DraftFlag,
	DraftPositional,
	Finding,
	GroupNameSource,
	GroupParent,
	Namer,
	OverrideSite,
	PlannedCertificate,
	PlannedCommand,
	PlannedCredential,
	PlannedFlag,
	PlannedGroup,
	PlannedParameter,
	PlannedPositional,
	ReportOptions,
	Row
} from "#names/plan.ts"
import { reservedCommandNames, reservedEnvSuffixes, reservedFlagNames } from "#names/reserved.ts"

export type {
	ApiNames,
	FormNames,
	PlannedCertificate,
	PlannedCommand,
	PlannedFlag,
	PlannedGroup,
	PlannedPositional
} from "#names/plan.ts"

/**
 * What the plan reads besides the `Api`.
 */
interface PlanOptions {
	readonly config: AuthorConfig
	readonly configDocument: DocumentUri
	readonly strict: boolean
}

/**
 * The name plan: untagged commands at the root, groups in first-use order (parents before
 * children), the credential names of every scheme the planned operations use, and the plan's
 * refusals and notices in diagnostic order. A refused operation is in no group. `credentials` are
 * the token schemes' flag and environment names; `certificates` are the `mutualTLS` schemes'
 * environment-only names. `domain` is the export name of every stored schema key in
 * `domain/schemas.ts` (`domainIdentifiers`); cli modules import those names and the domain emitter
 * takes the same map. `skipped` holds the operations the author config skips (design 8.2), which plan no command.
 */
export interface NamePlan {
	readonly certificates: readonly PlannedCertificate[]
	readonly credentials: readonly PlannedCredential[]
	readonly diagnostics: readonly Diagnostic[]
	readonly domain: ReadonlyMap<string, SafeIdentifier>
	readonly groups: readonly PlannedGroup[]
	readonly root: readonly PlannedCommand[]
	readonly skipped: readonly Operation[]
}

/**
 * `tag` is the group's key: the tag name, or for a group from a naming extension its folded
 * segment names joined with `.`. `label` is the unfolded name the group-word drop compares.
 */
interface GroupNode {
	readonly label: string
	readonly name: string
	readonly notes: readonly FoldNote[]
	readonly parent: GroupParent
	readonly segment: SafeFileSegment
	readonly tag: string
}

/** Which of an operation's commands a candidate is: its primary, or its alias at `index`. */
type Standing = { readonly kind: "primary" } | { readonly index: number; readonly kind: "alias" }

const primaryStanding: Standing = { kind: "primary" }

/**
 * One command to plan: an operation's primary, or one of its aliases (`alias` names which).
 * `namePointer` is where the command's name is declared; config hints name the primary only.
 */
interface Candidate {
	readonly alias: Standing
	readonly chain: readonly GroupNode[]
	readonly commandHint: string | undefined
	readonly container: string
	readonly groupHint: string | undefined
	readonly groupSource: GroupNameSource
	readonly namePointer: string
	readonly namer: Namer
	readonly operation: Operation
	readonly site: OverrideSite
	readonly tagPointer: string
}

interface Named extends Candidate {
	readonly commandSource: CommandNameSource
	readonly name: string
	readonly notes: readonly FoldNote[]
}

/** A named command with its operation's drafted flags, positionals and constants. */
interface Drafted extends Named {
	readonly draft: Draft
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] }

const root = ""

/** The container a group's parent is: the root's, or its parent group's, keyed by its tag. */
const containerOf = (parent: GroupParent): string => (parent.kind === "top" ? root : parent.tag)

const withHint = (hint: string | undefined, options: ReportOptions): ReportOptions =>
	hint === undefined ? options : { ...options, hint }

/**
 * File segments the package always owns: `api/root.ts` and `cli/root.ts` for untagged commands,
 * `api/servers.ts` and `api/security.ts`. The one roster: a group the plan holds never takes one.
 */
const reservedSegments: ReadonlySet<string> = new Set(["root", "security", "servers"])

/**
 * The keys a command's config gives the runtime's own flags beside its planned flags and
 * positionals: `--body` and `--body-file`, planned under these identifiers when the command takes
 * a body, and the negotiation flags the emitter adds by the operation, `--content-type` when the
 * operator chooses the body's media type, `--accept` when the responses offer several and
 * `--follow` when a stream may be followed past its ready event. The emitter writes each under its
 * key here, and no other flag or positional of a command takes one.
 */
const runtimeFlagKeys = ["accept", "body", "bodyFile", "contentType", "follow"] as const

/** A config key the runtime's own flags hold (`runtimeFlagKeys`). */
export type RuntimeFlagKey = (typeof runtimeFlagKeys)[number]

const fixedFlagIdentifiers: ReadonlySet<string> = new Set(runtimeFlagKeys)

/** Every input here is a non-empty kebab name, so the fold cannot be empty. */
const identifierOf = (name: string, casing: "camel" | "pascal") =>
	Result.getOrThrow(foldIdentifier(name, casing))

/**
 * A finding's scope, at its operation where it names one. Every operation-scope finding names its operation
 * (Collector report), so one that names none is a defect.
 */
const scopeOf = (finding: Finding): Effect.Effect<DiagnosticScope> => {
	const { operation } = finding

	switch (finding.scope) {
		case "document":
			return Effect.succeed(documentScope)
		case "operation":
			return operation === undefined
				? Effect.die("an operation-scope finding names no operation")
				: Effect.succeed({ _tag: "operation", operation: operationOf(operation) })
		case "element":
			return Effect.succeed(
				operation === undefined
					? elementScope
					: { _tag: "operationElement", operation: operationOf(operation) }
			)
	}
}

const toDiagnostic = (api: Api, finding: Finding): Effect.Effect<Diagnostic> => {
	const { citation } = finding

	return Effect.flatMap(scopeOf(finding), (scope) =>
		makeDiagnostic({
			advice: finding.hint === undefined ? plainAdvice : advised(finding.hint),
			code: finding.code,
			document: finding.document,
			element: finding.element,
			message: finding.message,
			openapi: citation.kind === "config" ? "" : api.openapi,
			pointer: finding.pointer,
			related: finding.related ?? [],
			scope,
			severity: finding.severity,
			specSection:
				citation.kind === "config" ? finding.document : specSectionUrl(api.line, citation.anchor)
		})
	)
}

/**
 * Author-config entries: each operation's site, and every entry that names nothing (R16). The
 * `security` block's `add` key is the added-scheme block, not a scheme name.
 */
const matchOverrides = (
	api: Api,
	config: AuthorConfig,
	collector: Collector
): ReadonlyMap<Operation, OverrideSite> => {
	const sites = new Map(
		Arr.map(api.operations, (operation) => [operation, overrideSite(config, operation)] as const)
	)
	const used = new Set(Arr.map([...sites.values()], (site) => site.configPointer))
	const entries = [
		...Arr.map(Record.keys(config.naming?.operations ?? {}), (id) => ({
			message: "No operation has this operationId.",
			pointer: `/naming/operations/${escapeToken(id)}`
		})),
		...Arr.map(Record.keys(config.naming?.byPointer ?? {}), (key) => ({
			message: "No operation without an operationId is at this pointer.",
			pointer: `/naming/byPointer/${escapeToken(key)}`
		}))
	]
	for (const { message, pointer } of entries) {
		if (!used.has(pointer)) {
			collector.unmatched(pointer, message)
		}
	}

	const schemes = new Set(Arr.map(api.securitySchemes, (scheme) => scheme.name))
	for (const name of Record.keys(config.security?.credentials ?? {})) {
		if (!schemes.has(name)) {
			collector.unmatched(`/security/${escapeToken(name)}`, "No security scheme has this name.")
		}
	}

	return sites
}

const groupNode = (tag: string, parent: GroupParent): Result.Result<GroupNode, Code> => {
	const name = foldKebab(tag)
	if (Result.isFailure(name)) {
		return Result.fail(code("TAG-02", "empty-name"))
	}

	const segment = fileSegmentOf(name.success.name)
	if (Result.isFailure(segment)) {
		return Result.fail(code("TAG-02", "unsafe-segment"))
	}

	return Result.succeed({
		label: tag,
		name: name.success.name,
		notes: name.success.notes,
		parent,
		segment: segment.success,
		tag
	})
}

/**
 * The group chain of a tag, root first, following 3.2 `parent` links. A parent that is not
 * declared, or a cycle, is refused (OpenAPI 3.2 tag `parent`: MUST exist, MUST NOT be circular).
 * A walk visits each declared tag at most once before it ends or meets a cycle, and each tag's chain
 * is walked once and shared.
 */
const makeChains = (api: Api) => {
	const parents = new Map(Arr.map(api.tagParents, (link) => [link.tag, link.parent] as const))
	const declared = new Map(Arr.map(api.tags, (tag) => [tag, parents.get(tag)] as const))
	const nodes = new Map<string, Result.Result<GroupNode, Code>>()
	const nodeOf = (tag: string): Result.Result<GroupNode, Code> => {
		const node = nodes.getOrInsertComputed(tag, () => {
			const parent = declared.get(tag)

			return groupNode(tag, parent === undefined ? topLevel : { kind: "nested", tag: parent })
		})

		return node
	}

	const walk = (tag: string): Result.Result<readonly GroupNode[], Code> => {
		const chain: GroupNode[] = []
		const visited = new Set<string>()
		let current: string | undefined = tag
		while (current !== undefined) {
			const node = nodeOf(current)
			if (Result.isFailure(node)) {
				return Result.fail(node.failure)
			}

			const { parent } = node.success
			if (parent.kind === "nested" && !declared.has(parent.tag)) {
				return Result.fail(code("TAG-06", "unknown-parent"))
			}

			if (visited.has(current)) {
				return Result.fail(code("TAG-06", "parent-cycle"))
			}

			visited.add(current)
			chain.push(node.success)
			current = parent.kind === "nested" ? parent.tag : undefined
		}

		return Result.succeed(Arr.reverse(chain))
	}

	const chains = new Map<string, Result.Result<readonly GroupNode[], Code>>()

	return (tag: string): Result.Result<readonly GroupNode[], Code> => {
		const chain = chains.getOrInsertComputed(tag, () => walk(tag))

		return chain
	}
}

/**
 * A naming extension's group: keyed by its path's names joined with `.`, its file named by them joined with `-`, so
 * a nested group's file never takes a top-level group's name.
 */
const extensionNode = (
	key: string,
	path: Arr.NonEmptyReadonlyArray<KebabName>,
	label: string,
	name: Folded<KebabName>,
	parent: GroupParent
): Result.Result<GroupNode, Code> => {
	const segment = fileSegmentOf(joinKebab(path))
	if (Result.isFailure(segment)) {
		return Result.fail(code("TAG-02", "unsafe-segment"))
	}

	return Result.succeed({
		label,
		name: name.name,
		notes: name.notes,
		parent,
		segment: segment.success,
		tag: key
	})
}

/**
 * The group chain of a naming extension's segments, top level first (design 4.4): each segment
 * folds to one name, nested under the previous one, with no `tag.parent` lookup. Groups are keyed
 * by their folded names joined with `.` whatever the source: a key that `tagAt` gives a tag group
 * for is that group (the tag's key and description kept), and otherwise a node keyed by the folded
 * names is shared by every chain that reaches it.
 */
const makeExtensionChains = (tagAt: (key: string) => GroupNode | undefined) => {
	const nodes = new Map<string, Result.Result<GroupNode, Code>>()

	return (segments: readonly string[]): Result.Result<readonly GroupNode[], Code> => {
		const chain: GroupNode[] = []
		const above: KebabName[] = []
		let parent = topLevel
		for (const label of segments) {
			const name = foldKebab(label)
			if (Result.isFailure(name)) {
				return Result.fail(code("TAG-02", "empty-name"))
			}

			const path = Arr.append(above, name.success.name)
			const key = Arr.join(path, ".")
			const tagged = tagAt(key)
			const node: Result.Result<GroupNode, Code> =
				tagged === undefined
					? (nodes.get(key) ?? extensionNode(key, path, label, name.success, parent))
					: Result.succeed(tagged)
			nodes.set(key, node)
			if (Result.isFailure(node)) {
				return Result.fail(node.failure)
			}

			chain.push(node.success)
			above.push(name.success.name)
			parent = { kind: "nested", tag: node.success.tag }
		}

		return Result.succeed(chain)
	}
}

/**
 * Every tag group's folded key (its chain's names joined with `.`): the declared tags, each
 * operation's first tag and every author-config group. The first tag of a key wins; any other
 * tag of that key still collides with it.
 */
const tagKeys = (
	api: Api,
	sites: Iterable<OverrideSite>,
	tag: (tag: string) => Chain
): ReadonlyMap<string, GroupNode> => {
	const names = [
		...api.tags,
		...Arr.flatMap(api.operations, (operation) => Arr.take(operation.tags, 1)),
		...Arr.flatMap([...sites], (site) =>
			site.override.group === undefined ? [] : [site.override.group]
		)
	]
	const keys = new Map<string, GroupNode>()
	for (const name of names) {
		const chain = tag(name)
		const node = Result.isSuccess(chain) ? chain.success.at(-1) : undefined
		if (Result.isSuccess(chain) && node !== undefined) {
			const key = Arr.join(
				Arr.map(chain.success, (link) => link.name),
				"."
			)
			keys.getOrInsert(key, node)
		}
	}

	return keys
}

type Chain = Result.Result<readonly GroupNode[], Code>

interface GroupChoice {
	readonly chain: Chain
	readonly pointer: string
	readonly source: GroupNameSource
}

interface Chains {
	readonly extension: (segments: readonly string[]) => Chain
	readonly tag: (tag: string) => Chain
}

const groupKeys = { "x-fern": "x-fern-sdk-group-name", "x-forge": "x-forge-group-name" } as const

/** The group the first group key of `keys` names, Forge's before Fern's, if they hold one. */
const extensionGroup = (keys: ReadonlyArray<NamingKey>, chains: Chains): GroupChoice | undefined =>
	firstGroup(keys).pipe(
		Option.map((key) => ({
			chain: chains.extension(key.group),
			pointer: `${key.pointer}/${groupKeys[key.source]}`,
			source: key.source
		})),
		Option.getOrUndefined
	)

/**
 * The primary command's group, per design 4.4: the author config, else Forge, else Fern, else the
 * first tag and its 3.2 `parent` chain, else the root.
 */
const primaryGroup = (operation: Operation, site: OverrideSite, chains: Chains): GroupChoice => {
	const configured = site.override.group
	if (configured !== undefined) {
		return { chain: chains.tag(configured), pointer: operation.origin.pointer, source: "config" }
	}

	const extension = extensionGroup(operation.naming.keys, chains)
	if (extension !== undefined) {
		return extension
	}

	const [tag] = operation.tags
	const pointer = `${operation.origin.pointer}/tags/0`

	return tag === undefined
		? { chain: Result.succeed([]), pointer, source: "none" }
		: { chain: chains.tag(tag), pointer, source: "tag" }
}

interface AliasEntry {
	readonly alias: Extract<Standing, { readonly kind: "alias" }>
	readonly choice: GroupChoice
	readonly commandHint: string | undefined
	readonly groupHint: string | undefined
	readonly namePointer: string
	readonly namer: Namer
}

const rootChoice = (pointer: string): GroupChoice => ({
	chain: Result.succeed([]),
	pointer,
	source: "none"
})

/**
 * An operation's alias commands (design 4.4): the author config's `aliases` when given, which
 * replace `x-forge-aliases` (`[]` drops them), else each usable `x-forge-aliases` entry. An alias
 * is named by its own keys only: without a group of its own it sits at the root.
 */
const aliasesOf = (
	operation: Operation,
	site: OverrideSite,
	chains: Chains
): readonly AliasEntry[] => {
	const configured = site.override.aliases
	if (configured !== undefined) {
		const { pointer } = operation.origin

		return Arr.map(configured, (alias, index) => {
			const hint = `${site.configKey}.aliases[${index}]`
			const { group } = alias
			const segments = Predicate.isString(group) ? Str.split(".")(group) : group

			return {
				alias: { index, kind: "alias" },
				choice:
					segments === undefined
						? rootChoice(pointer)
						: { chain: chains.extension(segments), pointer, source: "config" },
				commandHint: hint,
				groupHint: hint,
				namePointer: pointer,
				namer: { _tag: "ConfigAlias", alias }
			}
		})
	}

	return Arr.map(operation.naming.aliases, (alias) => {
		const namePointer = `${operation.origin.pointer}/x-forge-aliases/${alias.index}`

		return {
			alias: { index: alias.index, kind: "alias" },
			choice: extensionGroup(alias.keys, chains) ?? rootChoice(namePointer),
			commandHint: undefined,
			groupHint: undefined,
			namePointer,
			namer: { _tag: "Alias", alias }
		}
	})
}

/**
 * The commands to plan, and the operations the author config skips, in model order: those plan no command.
 */
interface Grouped {
	readonly candidates: readonly Candidate[]
	readonly skipped: readonly Operation[]
}

const groupOperations = (
	api: Api,
	options: PlanOptions,
	sites: ReadonlyMap<Operation, OverrideSite>,
	collector: Collector
): Grouped => {
	const tag = makeChains(api)
	const keys = tagKeys(api, sites.values(), tag)
	const chains: Chains = { extension: makeExtensionChains((key) => keys.get(key)), tag }
	const candidates: Candidate[] = []
	const skipped: Operation[] = []
	for (const operation of api.operations) {
		const site = sites.get(operation) ?? overrideSite(options.config, operation)
		const { override } = site
		if (override.skip === true) {
			collector.report(
				operation,
				code("OPR-06", "skipped"),
				"Operation",
				"The author config skips it.",
				{
					scope: "element",
					severity: "notice"
				}
			)
			skipped.push(operation)
			continue
		}

		const primary = {
			alias: primaryStanding,
			choice: primaryGroup(operation, site, chains),
			commandHint: `${site.configKey}.command`,
			groupHint: `${site.configKey}.group`,
			namePointer: operation.origin.pointer,
			namer: { _tag: "Primary", override } satisfies Namer
		}
		for (const { choice, ...entry } of [primary, ...aliasesOf(operation, site, chains)]) {
			if (Result.isFailure(choice.chain)) {
				collector.report(
					operation,
					choice.chain.failure,
					"Tag",
					"The operation's group cannot be named.",
					withHint(entry.groupHint, { pointer: choice.pointer })
				)
				continue
			}

			const chain = choice.chain.success
			candidates.push({
				...entry,
				chain,
				container: chain.at(-1)?.tag ?? root,
				groupSource: choice.source,
				operation,
				site,
				tagPointer: choice.pointer
			})
		}
	}

	return { candidates, skipped }
}

/**
 * The group nodes of the candidates in first-use order (design 8.3: the first candidate whose chain holds a node places
 * it), each with its first use: the first candidate it holds, whose tag pointer names the node's own tag, else (a
 * parent no operation names directly) the first candidate whose chain passes through it. A node's notices and
 * collisions are reported there, so none names a child's tag for its parent.
 */
const firstUses = <C extends Candidate>(candidates: readonly C[]): ReadonlyMap<GroupNode, C> => {
	const first = new Map<GroupNode, C>()
	for (const candidate of candidates) {
		for (const node of candidate.chain) {
			first.getOrInsert(node, candidate)
		}
	}

	const owned = new Set<GroupNode>()
	for (const candidate of candidates) {
		const own = Arr.last(candidate.chain)
		if (Option.isSome(own) && !owned.has(own.value)) {
			owned.add(own.value)
			first.set(own.value, candidate)
		}
	}

	return first
}

const groupNodesOf = (candidates: readonly Candidate[]): readonly GroupNode[] => [
	...firstUses(candidates).keys()
]

const makeFirstSite = (candidates: readonly Candidate[]) => {
	const first = new Map(
		Arr.map(
			[...firstUses(candidates)],
			([node, candidate]) => [node.tag, siteOf(candidate.operation, candidate.tagPointer)] as const
		)
	)

	return (tag: string) => {
		const site = first.get(tag)

		return site === undefined ? [] : [site]
	}
}

/**
 * Group names: two tags folding to one name or file segment, reserved names, and the file
 * segments the package reserves.
 */
const checkGroups = (
	candidates: readonly Candidate[],
	authorCommands: ReadonlySet<string>,
	collector: Collector
): void => {
	const firstSite = makeFirstSite(candidates)
	const bySegment = new Map<string, GroupNode[]>()
	for (const node of groupNodesOf(candidates)) {
		bySegment.getOrInsertComputed(node.segment, () => []).push(node)
	}

	const relatedOf = new Map<GroupNode, ReturnType<typeof firstSite>>()
	const collidingWith = (node: GroupNode) => {
		const known = relatedOf.get(node)
		if (known !== undefined) {
			return known
		}

		const others = Arr.filter(bySegment.get(node.segment) ?? [], (other) => other !== node)
		const related = Arr.flatMap(others, (other) => firstSite(other.tag))
		relatedOf.set(node, related)

		return related
	}
	const reserved = (node: GroupNode): boolean =>
		reservedCommandNames.has(node.name) ||
		(node.parent.kind === "top" && authorCommands.has(node.name))
	for (const candidate of candidates) {
		const { groupHint: hint, operation, tagPointer } = candidate
		for (const node of candidate.chain) {
			if ((bySegment.get(node.segment)?.length ?? 0) > 1) {
				collector.report(
					operation,
					code("TAG-02", "segment-collision"),
					"Tag",
					"Two groups fold to one name.",
					withHint(hint, { pointer: tagPointer, related: collidingWith(node) })
				)
			}

			if (reserved(node)) {
				collector.report(
					operation,
					code("TAG-02", "reserved-name"),
					"Tag",
					"The group name is reserved.",
					withHint(hint, { pointer: tagPointer })
				)
			}

			if (reservedSegments.has(node.segment)) {
				collector.report(
					operation,
					code("TAG-02", "reserved-segment"),
					"Tag",
					`The group ${jsonText(node.tag)} folds to the file segment ${jsonText(node.segment)}, which api/${node.segment}.ts reserves.`,
					withHint(hint, { pointer: tagPointer })
				)
			}
		}
	}
}

const nameCommand = (
	candidate: Candidate,
	authorCommands: ReadonlySet<string>,
	collector: Collector
): Named | undefined => {
	const { commandHint: hint, namePointer: pointer, operation } = candidate
	const name = commandName(
		operation,
		candidate.namer,
		Arr.map(candidate.chain, (node) => node.label)
	)
	if (Result.isFailure(name)) {
		collector.report(
			operation,
			code("OPR-06", "empty-name"),
			"Operation",
			"The name folds to nothing.",
			withHint(hint, { pointer })
		)

		return undefined
	}

	const { folded, source } = name.success
	const atRoot = candidate.container === root
	if (reservedCommandNames.has(folded.name) || (atRoot && authorCommands.has(folded.name))) {
		collector.report(
			operation,
			code("OPR-06", "reserved-name"),
			"Operation",
			"The name is reserved.",
			withHint(hint, { pointer })
		)
	}

	return { ...candidate, commandSource: source, name: folded.name, notes: folded.notes }
}

/** Command names: two commands folding equal in one group, and a command equal to a sibling group. */
const nameCommands = (
	candidates: readonly Candidate[],
	authorCommands: ReadonlySet<string>,
	collector: Collector
): readonly Named[] => {
	const named = Arr.flatMap(candidates, (candidate) => {
		const entry = nameCommand(candidate, authorCommands, collector)

		return entry === undefined ? [] : [entry]
	})
	const firstSite = makeFirstSite(candidates)
	const siblings = new Map<string, Map<string, GroupNode>>()
	for (const node of groupNodesOf(candidates)) {
		const names = siblings.getOrInsertComputed(
			containerOf(node.parent),
			() => new Map<string, GroupNode>()
		)
		names.getOrInsert(node.name, node)
	}

	const byName = new Map<string, Map<string, Named[]>>()
	for (const entry of named) {
		const names = byName.getOrInsertComputed(entry.container, () => new Map<string, Named[]>())
		names.getOrInsertComputed(entry.name, () => []).push(entry)
	}

	for (const entry of named) {
		const { commandHint: hint, namePointer: pointer } = entry
		const twins = Arr.filter(
			byName.get(entry.container)?.get(entry.name) ?? [],
			(other) => other !== entry
		)
		if (twins.length > 0) {
			collector.report(
				entry.operation,
				code("OPR-06", "command-collision"),
				"Operation",
				"Two commands in one group fold to one name.",
				withHint(hint, {
					pointer,
					related: Arr.map(twins, (twin) => siteOf(twin.operation, twin.namePointer))
				})
			)
		}

		const sibling = siblings.get(entry.container)?.get(entry.name)
		if (sibling !== undefined) {
			collector.report(
				entry.operation,
				code("OPR-06", "group-collision"),
				"Operation",
				"The command name equals a sibling group's name.",
				withHint(hint, { pointer, related: firstSite(sibling.tag) })
			)
		}
	}

	return named
}

interface CredentialPlan {
	readonly flags: ReadonlySet<string>
	readonly names: ReadonlyMap<string, CredentialNames>
	readonly usesOf: (operation: Operation) => readonly SecurityScheme[]
}

/** The schemes an operation uses, in `securitySchemes` order; settled once per operation. */
const usesOfApi = (api: Api) => {
	const index = new Map(
		Arr.map(api.securitySchemes, (scheme, position) => [scheme.name, position] as const)
	)
	const memo = new Map<Operation, readonly SecurityScheme[]>()

	return (operation: Operation): readonly SecurityScheme[] => {
		const known = memo.get(operation)
		if (known !== undefined) {
			return known
		}

		const positions = new Set(
			Arr.flatMap(operation.security.alternatives, (alternative) =>
				Arr.flatMap(alternative.uses, (use) => {
					const position = index.get(use.scheme)

					return position === undefined ? [] : [position]
				})
			)
		)
		const uses = Arr.flatMap(Arr.sort(positions, Order.Number), (position: number) => {
			const scheme = api.securitySchemes[position]

			return scheme === undefined ? [] : [scheme]
		})
		memo.set(operation, uses)

		return uses
	}
}

const schemeSite = (scheme: SecurityScheme) => ({
	document: scheme.origin.document,
	pointer: scheme.origin.pointer
})

const tally = (values: readonly string[]): ReadonlyMap<string, number> => {
	const counts = new Map<string, number>()
	for (const value of values) {
		counts.set(value, (counts.get(value) ?? 0) + 1)
	}

	return counts
}

/** The environment names a credential takes: a token's one, a certificate's three. */
const envsOf = (credential: CredentialNames): readonly string[] => {
	switch (credential._tag) {
		case "Token":
			return [credential.env]
		case "Certificate":
			return [credential.certEnv, credential.keyEnv, credential.caEnv]
		case "Unnamed":
			return []
	}
}

/**
 * Credential names: `<scheme>-file` and `<PREFIX>_<SCHEME>` distinct across schemes and reserved
 * names. A `mutualTLS` scheme's certificate names (`_CERT`, `_KEY`, `_CA`) must differ from every
 * other used scheme's environment names and from the reserved suffix names; the design's reserved
 * set holds them too, so a token taking one is refused already, and a certificate checks the
 * suffixes only. An operation with aliases has several commands; its credentials are checked once.
 * Certificate names have no override key (R87 B): a certificate's collision names the token that
 * takes one of its names, since renaming the token frees both operations, or else the operation's
 * skip. A token names its own override.
 */
const planCredentials = (
	api: Api,
	config: AuthorConfig,
	named: readonly Named[],
	collector: Collector
): CredentialPlan => {
	const usesOf = usesOfApi(api)
	const envPrefix = envPrefixOf(config)
	const reservedEnv = reservedEnvNames(envPrefix, reservedEnvSuffixes, api.securitySchemes)
	const names = new Map<string, CredentialNames>()
	const operations = [...new Set(Arr.map(named, (entry) => entry.operation))]
	for (const scheme of Arr.flatMap(operations, usesOf)) {
		names.set(scheme.name, credentialNames(config, envPrefix, scheme))
	}

	const all = Arr.flatMap([...names.values()], (credential) =>
		credential._tag === "Token" ? [credential] : []
	)
	const envCounts = tally(Arr.flatMap([...names.values()], envsOf))
	const flagCounts = tally(Arr.map(all, (entry) => entry.flag))
	const reservedSuffixEnv = reservedEnvNames(envPrefix, reservedEnvSuffixes, [])
	const clashes = (credential: CredentialNames): boolean => {
		switch (credential._tag) {
			case "Unnamed":
				return false
			case "Certificate":
				return Arr.some(
					envsOf(credential),
					(env) => (envCounts.get(env) ?? 0) > 1 || reservedSuffixEnv.has(env)
				)
			case "Token":
				return (
					(envCounts.get(credential.env) ?? 0) > 1 ||
					(flagCounts.get(credential.flag) ?? 0) > 1 ||
					reservedEnv.has(credential.env) ||
					reservedFlagNames.has(credential.flag)
				)
		}
	}

	const sites = new Map(Arr.map(named, (entry) => [entry.operation, entry.site] as const))
	const collisionHint = (scheme: string, operation: Operation): string => {
		const credential = names.get(scheme)
		if (credential?._tag !== "Certificate") {
			return `security[${jsonText(scheme)}].env`
		}

		const certificateEnvs = new Set(envsOf(credential))
		return Option.match(
			Arr.findFirst(
				[...names],
				([, other]) => other._tag === "Token" && certificateEnvs.has(other.env)
			),
			{
				onNone: () => skipHint(sites.get(operation) ?? overrideSite(config, operation)),
				onSome: ([token]) => `security[${jsonText(token)}].env`
			}
		)
	}

	for (const operation of operations) {
		const uses = usesOf(operation)
		const empty = Arr.filter(uses, (scheme) => names.get(scheme.name)?._tag === "Unnamed")
		if (empty.length > 0) {
			collector.report(
				operation,
				code("SSC-01", "empty-name"),
				"Security scheme",
				"A scheme name folds to nothing.",
				{
					related: Arr.map(empty, schemeSite)
				}
			)
		}

		const clashing = Arr.filter(uses, (scheme) => {
			const credential = names.get(scheme.name)

			return credential !== undefined && clashes(credential)
		})
		const [first] = clashing
		if (first !== undefined) {
			collector.report(
				operation,
				code("SSC-01", "credential-collision"),
				"Security scheme",
				"Two credential names collide.",
				{
					hint: collisionHint(first.name, operation),
					related: Arr.map(clashing, schemeSite)
				}
			)
		}
	}

	const flags = new Set(Arr.map(all, (credential) => credential.flag))

	return { flags, names, usesOf }
}

const rowOf = (flag: DraftFlag) =>
	flag.source._tag === "Parameter"
		? { element: "Parameter", row: "PRM-02" as const }
		: { element: "Request body", row: "RQB-03" as const }

/**
 * Flag and positional identifiers: one scope per command, renamed by suffix on a clash, positionals first in template
 * order, then flags in flag order. Each draft is planned once, so a parameter holds the very positional or flag the
 * command lists.
 */
const planFlags = (
	entry: Drafted,
	collector: Collector
): Pick<PlannedCommand, "constants" | "flags" | "parameters" | "positionals"> => {
	const { draft } = entry
	const assigned = new Set<string>()
	const blocked = (candidate: string): boolean =>
		fixedFlagIdentifiers.has(candidate) || assigned.has(candidate)
	const take = (name: string, pointer: string, row: Row, element: string): SafeIdentifier => {
		const base = identifierOf(name, "camel")
		collector.folded(entry.operation, row, element, pointer, base.notes)

		const identifier = blocked(base.name) ? suffixedIdentifier(base.name, blocked) : base.name
		if (identifier !== base.name) {
			collector.report(
				entry.operation,
				code(row, "renamed"),
				element,
				"An identifier was renamed.",
				{
					pointer,
					scope: "element",
					severity: "notice"
				}
			)
		}

		assigned.add(identifier)

		return identifier
	}

	const plannedPositionals = new Map<DraftPositional, PlannedPositional>()
	const positionalOf = (positional: DraftPositional): PlannedPositional =>
		plannedPositionals.getOrInsertComputed(positional, () => {
			collector.folded(entry.operation, "PRM-02", "Parameter", positional.pointer, positional.notes)

			return {
				identifier: take(positional.name, positional.pointer, "PRM-02", "Parameter"),
				input: positional.input,
				name: positional.name,
				parameter: positional.parameter,
				pointer: positional.pointer
			}
		})
	const positionals = Arr.map(draft.positionals, (positional) => positionalOf(positional))
	/** A whole-body flag's identifier is its name's fold, held before any other flag takes one. */
	const wholeIdentifier = (flag: DraftFlag): SafeIdentifier => identifierOf(flag.name, "camel").name
	for (const flag of Arr.filter(draft.flags, isWholeBodyFlag)) {
		assigned.add(wholeIdentifier(flag))
	}

	/** Any other flag's identifier is taken in flag order, renamed by suffix on a clash. */
	const flagIdentifier = (flag: DraftFlag): SafeIdentifier => {
		if (isWholeBodyFlag(flag)) {
			return wholeIdentifier(flag)
		}

		const { element, row } = rowOf(flag)
		collector.folded(entry.operation, row, element, flag.pointer, flag.notes)

		return take(flag.name, flag.pointer, row, element)
	}

	const plannedFlags = new Map<DraftFlag, PlannedFlag>()
	const flagOf = (flag: DraftFlag): PlannedFlag =>
		plannedFlags.getOrInsertComputed(flag, () => ({
			boolean: flag.boolean,
			identifier: flagIdentifier(flag),
			name: flag.name,
			source: flag.source
		}))
	const flags = Arr.map(draft.flags, (flag) => flagOf(flag))
	const parameters = Arr.map(draft.parameters, (drafted): PlannedParameter => {
		switch (drafted._tag) {
			case "Constant": {
				return drafted
			}
			case "Positional": {
				const { key, parameter } = drafted

				return { _tag: "Positional", key, parameter, positional: positionalOf(drafted.positional) }
			}
			case "Flag": {
				const { input, key, parameter } = drafted

				return { _tag: "Flag", flag: flagOf(drafted.flag), input, key, parameter }
			}
		}
	})

	return { constants: draft.constants, flags, parameters, positionals }
}

/**
 * Command identifiers of one emitted module. The scope reserves the names its module holds (the
 * fixed namespaces, and the root's own names or a group's `group`) and the api namespace aliases
 * (its own and those its alias commands call). Commands claim names in module order: an alias its
 * identifier, a primary its identifier with every name its api module declares for it (`apiNamesOf`),
 * all at once, so a base is kept only when its whole family is free and a clash renames the whole
 * family by suffix (SM-6). Identifiers compare exactly. Visible names never change.
 */
const planModule = (
	entries: readonly Drafted[],
	reserved: ReadonlySet<string>,
	flagPlans: FlagPlans,
	collector: Collector
): readonly PlannedCommand[] => {
	const taken = new Set(reserved)

	return Arr.map(entries, (entry) => {
		const base = identifierOf(entry.name, "camel")
		const { operation } = entry
		collector.folded(operation, "OPR-06", "Operation", operation.origin.pointer, [
			...entry.notes,
			...base.notes
		])

		const flags = flagPlans.of(entry)
		const claim = (identifier: SafeIdentifier): Option.Option<Claim> =>
			(entry.alias.kind === "primary"
				? Option.map(apiNamesOf(identifier, operation, flags.partKeys), (api): CommandRole => ({
						_tag: "Primary",
						api
					}))
				: Option.some<CommandRole>({ _tag: "Alias", index: entry.alias.index })
			).pipe(
				Option.map((role): Claim => ({
					identifier,
					names: role._tag === "Primary" ? apiNameList(role.api) : [identifier],
					role
				})),
				Option.filter(({ names }) => !Arr.some(names, (name) => taken.has(name)))
			)
		const { identifier, names, role } = Option.getOrElse(claim(base.name), () =>
			suffixedAdmitted(base.name, claim)
		)
		for (const name of names) {
			taken.add(name)
		}

		if (identifier !== base.name) {
			collector.report(
				operation,
				code("OPR-06", "renamed"),
				"Operation",
				"The command identifier was renamed.",
				{
					scope: "element",
					severity: "notice"
				}
			)
		}

		return {
			configKey: entry.site.configKey,
			identifier,
			name: entry.name,
			operation,
			role,
			sources: { command: entry.commandSource, group: entry.groupSource },
			...flags
		}
	})
}

/** A command's identifier, the names it claims in its module, and its role, which names them. */
interface Claim {
	readonly identifier: SafeIdentifier
	readonly names: readonly SafeIdentifier[]
	readonly role: CommandRole
}

type CommandFlags = Pick<
	PlannedCommand,
	"constants" | "flags" | "parameters" | "partKeys" | "positionals"
>

interface FlagPlans {
	readonly of: (entry: Drafted) => CommandFlags
}

/**
 * Every command of one operation has the same flags and positionals; they are planned, with
 * their notices, once.
 */
const makeFlagPlans = (collector: Collector): FlagPlans => {
	const plans = new Map<Operation, CommandFlags>()

	return {
		of: (entry) => {
			const known = plans.get(entry.operation)
			if (known !== undefined) {
				return known
			}

			const planned = {
				...planFlags(entry, collector),
				partKeys: partKeysOf(entry.operation)
			}
			plans.set(entry.operation, planned)

			return planned
		}
	}
}

interface GroupNamespace {
	readonly base: string
	readonly namespace: SafeIdentifier
}

/**
 * A group's api namespace alias: the Pascal fold of its name, suffixed past every name a cli
 * module that imports it already binds.
 */
const namespaceOf = (node: GroupNode, blocked: (candidate: string) => boolean): GroupNamespace => {
	const base = identifierOf(node.name, "pascal")

	return {
		base: base.name,
		namespace: blocked(base.name) ? suffixedIdentifier(base.name, blocked) : base.name
	}
}

/** The depth of a group in its chain: 0 for a top-level group. */
const depthOf = (node: GroupNode, byTag: ReadonlyMap<string, GroupNode>): number => {
	let depth = 0
	let above = parentGroup(node.parent, byTag)
	while (Option.isSome(above)) {
		depth += 1
		above = parentGroup(above.value.parent, byTag)
	}

	return depth
}

/**
 * Every group's api namespace, planned once and unique across all api modules: `Root` is
 * `api/root.ts`, a namespace `N` also claims `NCli`, the alias its `cli/` module is imported under,
 * and neither may be a fixed namespace every cli module imports or a name `cli/root.ts` holds. Groups take their
 * namespace shallowest first, then by group path (`tag`), so the first group to fold to a name keeps it and
 * every later one takes the next free numeric suffix (`Accounts`, `Accounts2`, ...) past the
 * claimed names. A cli module reads domain schemas through its one `Domain` namespace, so no domain name binds
 * beside a namespace.
 */
const planNamespaces = (nodes: readonly GroupNode[]): ReadonlyMap<GroupNode, GroupNamespace> => {
	const byTag = new Map(Arr.map(nodes, (node) => [node.tag, node] as const))
	const order = Order.combine(
		Order.mapInput(Order.Number, (node: GroupNode) => depthOf(node, byTag)),
		Order.mapInput(Order.String, (node: GroupNode) => node.tag)
	)
	const claimed = new Set([
		rootNamespace,
		`${rootNamespace}Cli`,
		...fixedNamespaces,
		...rootModuleNames
	])
	const planned = new Map<GroupNode, GroupNamespace>()
	for (const node of Arr.sort(nodes, order)) {
		const blocked = (candidate: string): boolean =>
			claimed.has(candidate) || claimed.has(`${candidate}Cli`)
		const namespace = namespaceOf(node, blocked)
		claimed.add(namespace.namespace)
		claimed.add(`${namespace.namespace}Cli`)
		planned.set(node, namespace)
	}

	return planned
}

/**
 * The modules (by container) an alias command calls into: an alias in one container calls its
 * primary's builder in the primary's container (design 4.4), so each container maps to the
 * containers of the primaries its aliases call.
 */
const aliasTargets = (entries: readonly Named[]): ReadonlyMap<string, ReadonlySet<string>> => {
	const primaries = new Map<Operation, string>()
	for (const entry of entries) {
		if (entry.alias.kind === "primary") {
			primaries.set(entry.operation, entry.container)
		}
	}

	const targets = new Map<string, Set<string>>()
	for (const entry of entries) {
		const primary = primaries.get(entry.operation)
		if (entry.alias.kind === "alias" && primary !== undefined && primary !== entry.container) {
			targets.getOrInsertComputed(entry.container, () => new Set<string>()).add(primary)
		}
	}

	return targets
}

const planGroup = (
	node: GroupNode,
	entries: readonly Drafted[],
	first: Named,
	{ base, namespace }: GroupNamespace,
	foreign: ReadonlySet<string>,
	flagPlans: FlagPlans,
	collector: Collector
): PlannedGroup => {
	collector.folded(first.operation, "TAG-02", "Tag", first.tagPointer, node.notes)
	if (namespace !== base) {
		collector.report(
			first.operation,
			code("TAG-02", "renamed"),
			"Tag",
			"The api namespace alias was renamed.",
			{
				pointer: first.tagPointer,
				scope: "element",
				severity: "notice"
			}
		)
	}

	const group: Mutable<PlannedGroup> = {
		commands: planModule(
			entries,
			new Set([...fixedNamespaces, ...groupModuleNames, namespace, ...foreign]),
			flagPlans,
			collector
		),
		name: node.name,
		namespace,
		parent: node.parent,
		segment: node.segment,
		tag: node.tag
	}

	return group
}

const byScheme = Order.mapInput(
	Order.String,
	(credential: { readonly scheme: string }) => credential.scheme
)

/**
 * Builds the name plan for an `Api` (design 4.4, 4.5, D-NAME1 to D-NAME3, D-AD11). Visible names
 * (groups, commands, flags and their `no-` negations, file segments, credential names) that collide
 * are refused at `operation` scope with both pointers and the config key that resolves them, never
 * renamed. Internal identifiers rename by a numeric suffix with a notice. Every check runs over all
 * candidate operations, so one refusal never hides another. An `UnresolvedBodyRef` or an
 * unfollowable `$ref` chain is a defect: earlier stages refuse every input that produces one. A
 * group's namespace is also imported by every cli module holding one of its aliases, and
 * `cli/root.ts` is offered every api namespace beside its own bindings, so no namespace may take
 * one of the root module's names; a container's aliases also import the api namespaces they call
 * into. Domain schemas are read through the one `Domain` namespace, so their names bind nowhere
 * a plan's name does.
 */
export const planNames = (api: Api, options: PlanOptions): Effect.Effect<NamePlan> =>
	Effect.gen(function* plan() {
		const { config, configDocument } = options
		const collector = makeCollector(configDocument, options.strict)
		const authorCommands = new Set(config.commands?.names)
		const sites = matchOverrides(api, config, collector)
		const { candidates, skipped } = groupOperations(api, options, sites, collector)
		checkGroups(candidates, authorCommands, collector)

		const named = nameCommands(candidates, authorCommands, collector)
		const credentials = planCredentials(api, config, named, collector)
		const context: DraftContext = {
			collector,
			credentialFlags: credentials.flags,
			defs: api.schemas.defs,
			line: api.line
		}
		const drafts = new Map<Operation, Draft>()
		const drafted: Drafted[] = []
		for (const entry of named) {
			const draft = yield* Option.match(Option.fromUndefinedOr(drafts.get(entry.operation)), {
				onNone: () => draftFlags(entry, context),
				onSome: Effect.succeed
			})
			drafts.set(entry.operation, draft)
			drafted.push({ ...entry, draft })
		}

		const domain = domainIdentifiers(Record.keys(context.defs))
		const finals = Arr.filter(drafted, (entry) => !collector.refused.has(entry.operation))
		const byContainer = new Map<string, Drafted[]>()
		for (const entry of finals) {
			byContainer.getOrInsertComputed(entry.container, () => []).push(entry)
		}

		const targets = aliasTargets(finals)
		const firsts = firstUses(finals)
		const namespacesOf = planNamespaces([...firsts.keys()])
		const used = Arr.flatMap([...firsts], ([node, first]) => {
			const namespace = namespacesOf.get(node)

			return namespace === undefined ? [] : [{ first, namespace, node }]
		})
		const namespaces = new Map(
			Arr.map(used, ({ namespace, node }) => [node.tag, namespace.namespace] as const)
		)
		const foreign = (container: string): ReadonlySet<string> =>
			new Set(
				Arr.flatMap([...(targets.get(container) ?? [])], (target) => {
					const namespace = target === root ? rootNamespace : namespaces.get(target)

					return namespace === undefined ? [] : [namespace]
				})
			)
		const rootEntries = byContainer.get(root) ?? []
		const rootReserved = new Set([...fixedNamespaces, ...rootModuleNames, ...foreign(root)])
		const flagPlans = makeFlagPlans(collector)
		const rootCommands = planModule(rootEntries, rootReserved, flagPlans, collector)
		const groups = Arr.map(used, ({ first, namespace, node }) =>
			planGroup(
				node,
				byContainer.get(node.tag) ?? [],
				first,
				namespace,
				foreign(node.tag),
				flagPlans,
				collector
			)
		)
		const planned = new Set(
			Arr.flatMap(finals, (entry) =>
				Arr.map(credentials.usesOf(entry.operation), (scheme) => scheme.name)
			)
		)
		const plannedNames = Arr.filter([...credentials.names], ([scheme]) => planned.has(scheme))
		const plannedCredentials = Arr.flatMap(plannedNames, ([scheme, names]) =>
			names._tag === "Token" ? [{ env: names.env, flag: names.flag, kind: names.kind, scheme }] : []
		)
		const plannedCertificates = Arr.flatMap(plannedNames, ([scheme, names]) =>
			names._tag === "Certificate"
				? [{ caEnv: names.caEnv, certEnv: names.certEnv, keyEnv: names.keyEnv, scheme }]
				: []
		)
		const diagnostics = yield* Effect.forEach(collector.findings, (finding) =>
			toDiagnostic(api, finding)
		)

		return {
			certificates: Arr.sort(plannedCertificates, byScheme),
			credentials: Arr.sort(plannedCredentials, byScheme),
			diagnostics: sortDiagnostics([...api.documents, configDocument], diagnostics),
			domain,
			groups,
			root: rootCommands,
			skipped
		}
	})
