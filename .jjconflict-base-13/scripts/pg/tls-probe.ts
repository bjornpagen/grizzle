/**
 * The TLS handshake probe of a PostgreSQL endpoint, read only: no credential, no startup message, no SQL.
 *
 *   node scripts/pg/tls-probe.ts <host> <port> [--ca <PEM file>]
 *
 * It prints two lines, each its own connection's handshake (packages/run/src/tls-probe.ts):
 *
 *   policy: negotiated TLSv1.3 X25519MLKEM768 TLS_AES_256_GCM_SHA384 verified
 *   open: negotiated TLSv1.3 <group> <cipher> verified
 *
 * `policy` is the runtime's one TLS policy (TLS 1.3, X25519MLKEM768 alone, verify-full naming <host>); `open` is
 * Node's defaults, what the endpoint picks unforced. The certificate is verified against Node's trust roots, or the
 * CA of `--ca`. Exit 0 when the policy line is TLS 1.3, X25519MLKEM768 and verified (the runtime connects); 1 when it is
 * anything else (the runtime cannot connect: the open line says what the endpoint offers instead); 2 for malformed
 * arguments.
 */
import { readFileSync } from "node:fs"
import { Console, Effect } from "effect"
import { isPolicy, lineOf, probe, type ProbeTarget } from "#run/tls-probe.ts"

const usage = "node scripts/pg/tls-probe.ts <host> <port> [--ca <PEM file>]"

const targetOf = (args: ReadonlyArray<string>): ProbeTarget | string => {
	const [host, portText, flag, caFile, ...rest] = args
	const port = Number(portText)
	if (
		host === undefined ||
		portText === undefined ||
		!Number.isInteger(port) ||
		port <= 0 ||
		rest.length > 0
	) {
		return usage
	}
	if (flag === undefined) {
		return { host, port, servername: host, trust: { tag: "SystemRoots" } }
	}
	return flag === "--ca" && caFile !== undefined
		? { host, port, servername: host, trust: { tag: "Ca", pem: readFileSync(caFile, "utf8") } }
		: usage
}

const main = Effect.gen(function* () {
	const target = targetOf(process.argv.slice(2))
	if (typeof target === "string") {
		yield* Console.error(target)
		return 2
	}
	const policy = yield* probe(target, "policy")
	const open = yield* probe(target, "open")
	yield* Console.log(lineOf("policy", policy))
	yield* Console.log(lineOf("open", open))
	return isPolicy(policy) ? 0 : 1
})

process.exitCode = await Effect.runPromise(main)
