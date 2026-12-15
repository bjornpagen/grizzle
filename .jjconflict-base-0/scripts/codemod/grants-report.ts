/**
 * The grant report (`v1-to-next.ts --grants <file>`): every v1 role's grants as the codemod ports them to policies
 * (project.ts grantsOf: whole reads of a layer, variables, `g.writesUnder`, gated entries and den's flow state apart),
 * each marked by whether a program the role's workloads serve reaches the relation (project.ts workloadReaches:
 * `g.clocked` and `g.answered` bodies, aliases through imports), one tab-separated row per grant, the grant texts that
 * name nothing known among them. A role under `generated/` is den's and has no row.
 */

import { child, childList, identName, memberName } from "#scripts/codemod/ast.ts"
import type { Project } from "#scripts/codemod/project.ts"
import type { ModuleTree } from "#scripts/codemod/syntax.ts"

/** The report of every role the modules declare, as its rows' text. */
export const grantsReport = (trees: ReadonlyArray<ModuleTree>, project: Project): string => {
	const roles: Array<{ readonly file: string; readonly binding: string; readonly name: string }> =
		[]
	const workloads: Array<{
		readonly file: string
		readonly binding: string
		readonly role: string
	}> = []
	for (const t of trees) {
		if (t.tree === undefined || t.file.includes("/generated/")) {
			continue
		}
		for (const stmt of childList(t.tree, "body")) {
			const decl = stmt.type === "ExportNamedDeclaration" ? child(stmt, "declaration") : stmt
			for (const d of decl?.type === "VariableDeclaration" ? childList(decl, "declarations") : []) {
				const id = identName(child(d, "id"))
				const init = child(d, "init")
				const callee = init?.type === "CallExpression" ? child(init, "callee") : undefined
				const args = init === undefined ? [] : childList(init, "arguments")
				const role = project.roleOf(t.file, id ?? "")
				if (id !== undefined && role !== undefined && role.file === t.file) {
					roles.push({ file: t.file, binding: id, name: role.name })
				}
				const over = identName(args[0])
				const at = over === undefined ? undefined : project.declaredAt(t.file, over)
				if (id !== undefined && memberName(callee) === "workload" && at !== undefined) {
					workloads.push({ file: t.file, binding: id, role: `${at.file}\u0000${at.binding}` })
				}
			}
		}
	}
	const rows = roles.flatMap((r) => {
		const mine = workloads.filter((w) => w.role === `${r.file}\u0000${r.binding}`)
		const reached = new Set(
			mine.flatMap((w) =>
				(project.workloadReaches(w.file, w.binding) ?? []).map((x) => `${x.file}\u0000${x.binding}`)
			)
		)
		const granted = project.grantsOf(r.file, r.binding)
		return [
			...(granted?.grants ?? []).map((g) =>
				[
					g.binding,
					g.kind,
					r.name,
					reached.has(`${g.file}\u0000${g.binding}`) ? "reached" : "unreached",
					String(mine.length),
					g.file
				].join("\t")
			),
			...(granted?.unresolved ?? []).map((u) =>
				[u, "unresolved", r.name, "-", String(mine.length), r.file].join("\t")
			)
		]
	})
	return `relation\tkind\trole\tprograms\tworkloads\tfile\n${rows.join("\n")}\n`
}
