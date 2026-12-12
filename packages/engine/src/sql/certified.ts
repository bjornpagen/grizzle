/**
 * How a printed statement names the functions an installation installs certified (sql/ast.ts FunctionForm, pending-lanes
 * item 172): the printer writes each one's name as a mark of its schema and its spec name (`certifiedMark`), and every
 * text leaving the printer is spelled under a Naming (`spelledNames`):
 *
 * - `spec`: each by its spec name, `"<schema>"."<spec>"`, a text no file, served program, fingerprint or record holds:
 *   what install compile prints before it has certified the installation's functions (a routine's plan and binding,
 *   isolation's analysis), which reads each function as the one it is, whatever it will be named. Its texts are
 *   SpecSql.
 * - `certified`: each by the name its CREATE FUNCTION certifies (core/addressed.ts), `CertifiedNames` mapping its spec
 *   name to it: every text that becomes a file, a served program, a fingerprint or a record. Its texts are
 *   CertifiedSql, the only text a sink of them takes, so a spec print reaching a file is a type error.
 *
 * CertifiedNames is made once per installation by install compile (physical/install/compile.ts), certifying each
 * certified function of its manifest in its order, so each one's callees are certified before it is (a Merkle chain:
 * a callee's change names its callers anew); the names hub mints a reference to a certified function only from the
 * functions the installation creates, so the map holds every name a statement of the installation marks, and a mark it
 * lacks is an internal compiler error.
 */
import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import { nominal } from "#compiler/core/brand.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { type NameKey, nameKey, type ObjectName } from "#compiler/sql/ast.ts"

declare const certifiedSqlBrand: unique symbol
declare const specSqlBrand: unique symbol

/** A text printed under certified naming: what a file, a served program, a fingerprint or a record holds. */
export type CertifiedSql = string & { readonly [certifiedSqlBrand]: true }
/** A text printed under spec naming: install compile's own, which never leaves the compiler. */
export type SpecSql = string & { readonly [specSqlBrand]: true }

/** Each certified function's certified name, by the key of its spec name (sql/ast.ts nameKey). */
export type CertifiedNames = ReadonlyMap<NameKey, string>

/** How a print names certified functions (see the header). */
export type Naming =
	| { readonly kind: "spec" }
	| { readonly kind: "certified"; readonly names: CertifiedNames }

/** The text a print under `N` gives. */
export type NamedSql<N extends Naming> = N extends { readonly kind: "certified" } ? CertifiedSql : SpecSql

/** The spec naming. */
export const specNaming: { readonly kind: "spec" } = { kind: "spec" }

/** The certified naming of `names`. */
export const certifiedNaming = (
	names: CertifiedNames
): { readonly kind: "certified"; readonly names: CertifiedNames } => ({ kind: "certified", names })

const open = "\u0001"
const between = "\u0002"
const close = "\u0003"

/**
 * The mark a certified function's name prints as: its schema and spec name between control characters no identifier
 * grizzle prints holds (a declared name of one is refused, core/identity.ts), spelled by `spelledNames`.
 */
export const certifiedMark = (name: ObjectName): string => `${open}${name.schema}${between}${name.name}${close}`

/** Whether `text` holds a mark. */
const marked = (text: string): boolean => text.includes(open)

/**
 * `text` with each mark spelled under `naming` (see the header): `"<schema>"."<name>"`, the name its spec's or its
 * certified one.
 */
export const spelledNames = <N extends Naming>(text: string, naming: N): NamedSql<N> => {
	if (!marked(text)) {
		return text as NamedSql<N>
	}
	let out = ""
	let from = 0
	for (let at = text.indexOf(open); at !== -1; at = text.indexOf(open, from)) {
		const mid = text.indexOf(between, at)
		const end = text.indexOf(close, at)
		if (mid === -1 || end === -1 || mid > end) {
			defect("a certified function's mark is unclosed")
		}
		const name: ObjectName = { schema: text.slice(at + 1, mid), name: text.slice(mid + 1, end) }
		const spelled = naming.kind === "spec" ? name.name : certifiedNameOf(naming.names, name)
		out += `${text.slice(from, at)}${quoteIdent(name.schema)}.${quoteIdent(spelled)}`
		from = end + 1
	}
	return `${out}${text.slice(from)}` as NamedSql<N>
}

/** The certified name of the function of spec name `name`, which `names` holds by construction (see the header). */
export const certifiedNameOf = (names: CertifiedNames, name: ObjectName): string => {
	const certified = names.get(nameKey(name))
	if (certified === undefined) {
		defect(
			`internal compiler error: the certified function ${name.schema}.${name.name} is named by a statement but not certified`
		)
	}
	return certified
}

/** A text the caller printed under certified naming, minted where a sink reads a record it wrote back. */
export const certifiedSql = nominal<string, CertifiedSql>()
