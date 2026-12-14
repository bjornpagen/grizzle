/**
 * A policy as its authoring call states it (`g.readPolicy`, `g.insertPolicy`, `g.updatePolicy`, `g.deletePolicy`), the
 * principal and the relation by the names the module reads them by: what the codemod and the flow ports write for each
 * policy `@bjornpagen/grizzle-oracle/grants` maps a v1 grant to, every one over every tuple.
 */

import type { NonEmpty, Policy } from "@bjornpagen/grizzle-schema/desc"
import { regex } from "arkregex"

const IDENTIFIER = regex("^[A-Za-z_$][\\w$]*$", "u")

/** A policy's attribute list as its authoring call's selector states it. */
const attributesText = (attributes: NonEmpty<string>): string =>
	`(r) => [${attributes.map((a) => (IDENTIFIER.test(a) ? `r.${a}` : `r[${JSON.stringify(a)}]`)).join(", ")}]`

/** `p` as the call of namespace `ns` that declares it. */
export const policyText = (ns: string, p: Policy): string => {
	const all = `${ns}.allTuples`
	const r = p.rule
	switch (r.kind) {
		case "read":
			return `${ns}.readPolicy(${p.principal}, ${p.relation}, ${attributesText(r.attributes)}, ${all})`
		case "insert":
			return `${ns}.insertPolicy(${p.principal}, ${p.relation}, ${all})`
		case "update":
			return `${ns}.updatePolicy(${p.principal}, ${p.relation}, ${attributesText(r.attributes)}, ${all}, ${all})`
		case "delete":
			return `${ns}.deletePolicy(${p.principal}, ${p.relation}, ${all})`
	}
}
