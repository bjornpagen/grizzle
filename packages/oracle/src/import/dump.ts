/**
 * The importer's dumper, as text the oracle writes beside a reference (v1) configuration (`oracle-dump.ts`): it loads
 * the configuration file its first argument names, reads each installation's schema description and each login's
 * description through v1's own engine (the `engine/src` directory its second argument names: `schemaDescOf`,
 * `loginDescOf`), and prints one JSON text: `roots`, the installation's root layers by name; `layers`, every layer the
 * roots reach, each after its bases, its bases by name; and `logins`, each login's description (an MCP endpoint,
 * v1's `g.mcp(login, declaration)`, unwrapped to its login, marked by `endpoint`; its declaration, which holds the endpoint's handlers, is not dumped) and its workloads: the role or schema each is over
 * (`over`) and its description (v1's WorkloadDesc: each program's query or ChangeSet, read through `parseWorkload`). JavaScript's values JSON has no form for are
 * written as objects that name them (`{"$bigint": "<decimal>"}`, `{"$undefined": true}`, `{"$map": [[k, v], …]}`,
 * `{"$set": […]}`). Every object and list is written once, numbered by `$id` (a list as `{"$id": n, "$array": […]}`),
 * and each later meeting of it as `{"$ref": n}`, so a description that shares a value writes it once; every source
 * location is left out, so the dump is the description alone. It is a test tool: nothing in it is any deployment's.
 */
export const dumperText = `import { pathToFileURL } from "node:url"
const [configPath, engine] = process.argv.slice(2)
const config = (await import(pathToFileURL(configPath).href)).default
const installation = await config.installations()
const { schemaDescOf } = await import(pathToFileURL(engine + "/schema/schema.ts").href)
const { loginDescOf } = await import(pathToFileURL(engine + "/schema/world.ts").href)
const { parseWorkload } = await import(pathToFileURL(engine + "/program/workload/value.ts").href)
const ids = new Map()
const plain = (v) => {
	if (typeof v === "bigint") return { $bigint: v.toString() }
	if (typeof v === "function") return { $function: v.name }
	if (typeof v === "symbol") return { $symbol: String(v) }
	if (v === undefined) return { $undefined: true }
	if (typeof v === "number" && !Number.isFinite(v)) return { $number: String(v) }
	if (v === null || typeof v !== "object") return v
	if (ids.has(v)) return { $ref: ids.get(v) }
	const id = ids.size
	ids.set(v, id)
	if (Array.isArray(v)) return { $id: id, $array: v.map(plain) }
	if (v instanceof Map) return { $id: id, $map: [...v].map(([k, x]) => [plain(k), plain(x)]) }
	if (v instanceof Set) return { $id: id, $set: [...v].map(plain) }
	if (v instanceof RegExp) return { $id: id, $regex: v.source, flags: v.flags }
	const o = { $id: id }
	for (const [k, x] of Object.entries(v)) if (k !== "loc") o[k] = plain(x)
	return o
}
const layers = new Map()
const collect = (d) => {
	if (layers.has(d.name)) return
	for (const b of d.bases) collect(b)
	layers.set(d.name, d)
}
for (const s of installation.schemas) collect(schemaDescOf(s))
process.stdout.write(JSON.stringify({
	roots: installation.schemas.map((s) => schemaDescOf(s).name),
	layers: [...layers.values()].map((d) => plain({ ...d, bases: d.bases.map((b) => b.name) })),
	logins: installation.logins.map((entry) => {
		const l = entry?.kind === "mcp" ? entry.login : entry
		return plain({
			name: l.name,
			login: loginDescOf(l),
			workloads: (Array.isArray(l.workload) ? l.workload : [l.workload]).map((w) => ({
				over: w?.schema?.name ?? "",
				desc: parseWorkload(w)?.desc ?? null
			})),
			endpoint: { kind: entry?.kind === "mcp" ? "mcp" : "none" }
		})
	})
}))
`
