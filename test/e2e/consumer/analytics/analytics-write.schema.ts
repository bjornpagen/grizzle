/**
 * Refusal (compile): a write program reading an import. Storing what an import yields would be an internal copy
 * (GRZ-2349); SPINE §16.1 refuses an import atom in write programs, stored derived relations and lock keys, typed at
 * the node. Expected: refused at copyObjectives' fromQuery import atom (C-CHECK's import-in-write code).
 */
import * as g from "@bjornpagen/grizzle-schema"
import { Analytics, Id } from "./analytics.schema.ts"

export const CopiedObjective = Analytics.relation(
	"CopiedObjective",
	{ package: g.sha256, path: g.str.bytes(256), objective: g.str.bytes(256) },
	["package", "path", "objective"]
)
export const copyObjectives = Analytics.updateProgram(
	"copyObjectives",
	"call",
	(u) => [
		u.insert(CopiedObjective).fromQuery((q) => {
			const o = q.atom(Id)
			return { package: o.package, path: o.path, objective: o.id }
		})
	],
	[]
)
