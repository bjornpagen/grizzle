import { readFileSync } from "node:fs"
const mod = await import("#test/unit/schema/cross-installation.test.ts")
for (const v of Object.values(mod)) {
	const kills = (v as any)?.kills ?? (v as any)?.options?.kills ?? (v as any)?.spec?.kills
	if (!kills) { console.log("no kills prop", Object.keys(v as any)); continue }
	for (const k of kills) {
		const text = readFileSync(k.file, "utf8")
		const n = text.split(k.original).length - 1
		console.log(n, k.file, JSON.stringify(k.original).slice(0, 70))
	}
}
