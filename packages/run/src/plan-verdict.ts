/**
 * Plan-tree verifier for `Lower.Login.expectedPlanJson` plan specifications (`requiredScans`, `allowedSeqScans`,
 * optional `rootNodeType`) and one-line plan summaries used by `grizzle verify` and the cold-start verifier.
 */
import {
	isArray,
	isObject,
	type Json,
	type JsonObject,
	readJson
} from "@bjornpagen/grizzle-text/json"
import { Array as Arr, Option } from "effect"
import type { PlanAdviceMode, PlanVerdict } from "#run/program.ts"

/** One scan node extracted from PostgreSQL 19 `EXPLAIN (FORMAT JSON)`. */
interface ObservedScan {
	readonly nodeType: string
	readonly alias: string
	readonly indexName: string
	readonly functionName: string
	readonly relationName: string
}

/** Everything collected from walking a PostgreSQL 19 `EXPLAIN (FORMAT JSON)` plan tree. */
interface WalkedPlan {
	readonly rootNodeType: string
	readonly scans: ReadonlyArray<ObservedScan>
	readonly seqScans: ReadonlyArray<{ readonly alias: string; readonly relationName: string }>
	readonly disabledNodes: ReadonlyArray<string>
}

/** A single required scan parsed from `expectedPlanJson`'s `requiredScans` entry. */
type RequiredScan =
	| {
			readonly kind: "index"
			readonly indexName: string
			readonly alias: string
			readonly nodeType: string
	  }
	| { readonly kind: "bitmapHeap"; readonly alias: string }
	| { readonly kind: "tid"; readonly alias: string }
	| { readonly kind: "function"; readonly functionName: string; readonly alias: string }
	| { readonly kind: "other"; readonly nodeType: string; readonly alias: string }

/** Parsed plan-check specification emitted by `Lower.Login.expectedPlanJson`. */
interface PlanSpec {
	readonly requiredScans: ReadonlyArray<RequiredScan>
	readonly allowedSeqScans: ReadonlySet<string>
	readonly rootNodeType:
		| { readonly kind: "any" }
		| { readonly kind: "exact"; readonly nodeType: string }
}

const jsonStringMember = (obj: JsonObject, key: string): string => {
	const value = obj.members.get(key)
	return typeof value === "string" ? value : ""
}

const parsePlanRoot = (explain: string): Option.Option<JsonObject> => {
	const read = readJson(explain)
	if (read.tag !== "Read" || !isArray(read.value)) {
		return Option.none()
	}
	return Arr.head(read.value.items).pipe(
		Option.flatMap((first) => {
			if (!isObject(first)) {
				return Option.none()
			}
			const plan = first.members.get("Plan")
			return plan !== undefined && isObject(plan) ? Option.some(plan) : Option.none()
		})
	)
}

const walkPlan = (root: JsonObject): WalkedPlan => {
	const scans: Array<ObservedScan> = []
	const seqScans: Array<{ readonly alias: string; readonly relationName: string }> = []
	const disabledNodes: Array<string> = []
	const visit = (node: JsonObject, enclosingAlias: string): void => {
		const nodeType = jsonStringMember(node, "Node Type")
		const ownAlias = jsonStringMember(node, "Alias")
		const alias = ownAlias !== "" ? ownAlias : enclosingAlias
		const indexName = jsonStringMember(node, "Index Name")
		const functionName = jsonStringMember(node, "Function Name")
		const relationName = jsonStringMember(node, "Relation Name")
		if (node.members.get("Disabled") === true) {
			disabledNodes.push(
				relationName !== ""
					? `${nodeType} on ${relationName}`
					: alias !== ""
						? `${nodeType} (${alias})`
						: nodeType
			)
		}
		if (nodeType === "Seq Scan") {
			seqScans.push({ alias, relationName })
			scans.push({ nodeType, alias, indexName: "", functionName: "", relationName })
		} else if (
			nodeType === "Index Scan" ||
			nodeType === "Index Only Scan" ||
			nodeType === "Bitmap Index Scan" ||
			nodeType === "Bitmap Heap Scan" ||
			nodeType === "Tid Scan" ||
			nodeType === "Function Scan"
		) {
			scans.push({ nodeType, alias, indexName, functionName, relationName })
		}
		const childEnclosing =
			nodeType === "Bitmap Heap Scan" && ownAlias !== "" ? ownAlias : enclosingAlias
		const children = node.members.get("Plans")
		if (children !== undefined && isArray(children)) {
			for (const child of children.items) {
				if (isObject(child)) {
					visit(child, childEnclosing)
				}
			}
		}
	}
	visit(root, "")
	return {
		rootNodeType: jsonStringMember(root, "Node Type"),
		scans,
		seqScans,
		disabledNodes
	}
}

const parsePlanSpec = (
	expected: Json
): { readonly kind: "spec"; readonly spec: PlanSpec } | { readonly kind: "structural" } => {
	if (!isObject(expected)) {
		return { kind: "structural" }
	}
	const reqMember = expected.members.get("requiredScans")
	const seqMember = expected.members.get("allowedSeqScans")
	if (
		reqMember === undefined ||
		seqMember === undefined ||
		!isArray(reqMember) ||
		!isArray(seqMember)
	) {
		return { kind: "structural" }
	}
	const allowedSeqScans = new Set<string>()
	for (const entry of seqMember.items) {
		if (typeof entry === "string") {
			allowedSeqScans.add(entry)
		}
	}
	const requiredScans: Array<RequiredScan> = []
	for (const entry of reqMember.items) {
		if (!isObject(entry)) {
			continue
		}
		const nodeType = jsonStringMember(entry, "Node Type")
		const alias = jsonStringMember(entry, "Alias")
		const indexName = jsonStringMember(entry, "Index Name")
		const functionName = jsonStringMember(entry, "Function Name")
		if ((nodeType === "Index Scan" || nodeType === "Index Only Scan") && indexName !== "") {
			requiredScans.push({ kind: "index", indexName, alias, nodeType })
		} else if (nodeType === "Bitmap Heap Scan") {
			requiredScans.push({ kind: "bitmapHeap", alias })
		} else if (nodeType === "Tid Scan") {
			requiredScans.push({ kind: "tid", alias })
		} else if (nodeType === "Function Scan" && functionName !== "") {
			requiredScans.push({ kind: "function", functionName, alias })
		} else if (nodeType !== "") {
			requiredScans.push({ kind: "other", nodeType, alias })
		}
	}
	const rootText = jsonStringMember(expected, "rootNodeType")
	return {
		kind: "spec",
		spec: {
			requiredScans,
			allowedSeqScans,
			rootNodeType: rootText !== "" ? { kind: "exact", nodeType: rootText } : { kind: "any" }
		}
	}
}

const evaluatePlanSpec = (spec: PlanSpec, root: JsonObject): ReadonlyArray<string> => {
	const walked = walkPlan(root)
	const failures: Array<string> = []
	if (spec.rootNodeType.kind === "exact" && walked.rootNodeType !== spec.rootNodeType.nodeType) {
		failures.push(
			`Plan.Node Type: expected ${spec.rootNodeType.nodeType}, got ${walked.rootNodeType}`
		)
	}
	for (const disabled of walked.disabledNodes) {
		failures.push(`disabled plan node: ${disabled}`)
	}
	for (const seq of walked.seqScans) {
		if (!spec.allowedSeqScans.has(seq.alias)) {
			const target =
				seq.relationName !== "" && seq.alias !== ""
					? `${seq.relationName} (${seq.alias})`
					: seq.relationName !== ""
						? seq.relationName
						: seq.alias
			failures.push(`undeclared Seq Scan on ${target}`)
		}
	}
	const used = new Set<number>()
	const claim = (matches: (scan: ObservedScan) => boolean): boolean => {
		for (let i = 0; i < walked.scans.length; i += 1) {
			if (used.has(i)) {
				continue
			}
			const scan = walked.scans[i]
			if (scan !== undefined && matches(scan)) {
				used.add(i)
				return true
			}
		}
		return false
	}
	for (const req of spec.requiredScans) {
		switch (req.kind) {
			case "index": {
				const isIdx = (s: ObservedScan): boolean =>
					(s.nodeType === "Index Scan" ||
						s.nodeType === "Index Only Scan" ||
						s.nodeType === "Bitmap Index Scan") &&
					s.indexName === req.indexName
				const matched =
					(req.alias !== "" && claim((s) => isIdx(s) && s.alias === req.alias)) || claim(isIdx)
				if (!matched) {
					failures.push(
						req.alias !== ""
							? `missing ${req.nodeType} using ${req.indexName} (${req.alias})`
							: `missing ${req.nodeType} using ${req.indexName}`
					)
				}
				break
			}
			case "bitmapHeap": {
				const isBhs = (s: ObservedScan): boolean => s.nodeType === "Bitmap Heap Scan"
				const matched =
					(req.alias !== "" && claim((s) => isBhs(s) && s.alias === req.alias)) || claim(isBhs)
				if (!matched) {
					failures.push(
						req.alias !== ""
							? `missing Bitmap Heap Scan (${req.alias})`
							: "missing Bitmap Heap Scan"
					)
				}
				break
			}
			case "tid": {
				const isTid = (s: ObservedScan): boolean => s.nodeType === "Tid Scan"
				const matched =
					(req.alias !== "" && claim((s) => isTid(s) && s.alias === req.alias)) || claim(isTid)
				if (!matched) {
					failures.push(req.alias !== "" ? `missing Tid Scan (${req.alias})` : "missing Tid Scan")
				}
				break
			}
			case "function": {
				const isFn = (s: ObservedScan): boolean =>
					s.nodeType === "Function Scan" && s.functionName === req.functionName
				const matched =
					(req.alias !== "" && claim((s) => isFn(s) && s.alias === req.alias)) || claim(isFn)
				if (!matched) {
					failures.push(`missing Function Scan on ${req.functionName}`)
				}
				break
			}
			case "other": {
				const isOther = (s: ObservedScan): boolean => s.nodeType === req.nodeType
				const matched =
					(req.alias !== "" && claim((s) => isOther(s) && s.alias === req.alias)) || claim(isOther)
				if (!matched) {
					failures.push(`missing ${req.nodeType}`)
				}
				break
			}
		}
	}
	return failures
}

/**
 * Evaluates a plan-check specification (`requiredScans`, `allowedSeqScans`, optional `rootNodeType`) against a
 * PostgreSQL 19 `EXPLAIN (FORMAT JSON)` document, returning `None` when `expected` is a structural plan object.
 */
export const evaluateSpecVerdict = (
	expected: Json,
	mode: PlanAdviceMode,
	explain: string
): Option.Option<PlanVerdict> => {
	const parsed = parsePlanSpec(expected)
	if (parsed.kind === "structural") {
		return Option.none()
	}
	const root = parsePlanRoot(explain)
	if (Option.isNone(root)) {
		const detail = "Plan: unreadable EXPLAIN (FORMAT JSON) document"
		return Option.some(
			mode === "Off" ? { tag: "Differs", detail } : { tag: "NotMatched", items: [detail] }
		)
	}
	const failures = evaluatePlanSpec(parsed.spec, root.value)
	if (failures.length === 0) {
		return Option.some(mode === "Off" ? { tag: "Agrees" } : { tag: "Matched" })
	}
	return Option.some(
		mode === "Off"
			? { tag: "Differs", detail: Arr.join(failures, "; ") }
			: { tag: "NotMatched", items: failures }
	)
}

/** Crisp one-line scan summary extracted from PostgreSQL 19 `EXPLAIN (FORMAT JSON)` for `grizzle verify` output. */
export const summarizePlan = (explain: string): string => {
	const root = parsePlanRoot(explain)
	if (Option.isNone(root)) {
		return "unreadable plan"
	}
	const walked = walkPlan(root.value)
	if (walked.scans.length === 0) {
		return walked.rootNodeType !== "" ? walked.rootNodeType : "empty plan"
	}
	return Arr.join(
		Arr.map(walked.scans, (s) =>
			s.indexName !== ""
				? `${s.nodeType} (${s.indexName})`
				: s.functionName !== ""
					? `${s.nodeType} (${s.functionName})`
					: s.relationName !== ""
						? `${s.nodeType} (${s.relationName})`
						: s.alias !== ""
							? `${s.nodeType} (${s.alias})`
							: s.nodeType
		),
		", "
	)
}
