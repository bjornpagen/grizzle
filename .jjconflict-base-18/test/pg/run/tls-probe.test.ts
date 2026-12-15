/**
 * The TLS probe (packages/run/src/tls-probe.ts, scripts/pg/tls-probe.ts) against a stock PostgreSQL 19 test member,
 * the OpenSSL this machine's Node and the member's build carry: the runtime's policy handshake (TLS 1.3,
 * X25519MLKEM768 alone) completes and is verified against the member's CA, so the policy connects; against a CA the
 * member's certificate does not chain to, the same handshake is unverified and the probe does not pass it. The probe
 * sends SSLRequest and the handshake only: no startup message, no credential, no SQL.
 *
 * @unit the TLS probe's policy and open handshakes and its verdict
 * @scope one member of the test cluster, its TLS certificate and CA
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Database, Template } from "@bjornpagen/testing/resources"
import { Effect } from "effect"
import { isPolicy, lineOf, probe } from "#run/tls-probe.ts"

/**
 * The CPU a worker may spend building the template: an empty database.
 *
 * @limitKind provisional
 * @owner the runtime's PostgreSQL tests (test/pg/run)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 10_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "tls-probe",
	content: "an empty database: the probe reads no relation",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

/** Which CA the probe verifies the member against. */
type Trust = "the member's CA" | "another CA"

export const thePolicyHandshakeCompletesAgainstPostgres19AndIsVerifiedOnlyByItsCa =
	property.exhaust(
		finite((source) => source.draw(element(["the member's CA", "another CA"] as const))),
		{
			needs: { db: Database.fresh(empty) },
			situations: ["the member's CA", "another CA"] satisfies ReadonlyArray<Reached<Trust>>,
			check:
				({ db }, c: Case<Trust>) =>
				(trust) =>
					Effect.gen(function* () {
						c.note(trust)
						const { member } = yield* db
						if (member.tls.kind !== "tls") {
							return assert.fail("the test cluster serves TLS")
						}
						const target = {
							host: "localhost",
							port: member.port,
							servername: "localhost",
							trust: {
								tag: "Ca" as const,
								pem: trust === "the member's CA" ? member.tls.ca : member.tls.wrongCa
							}
						}
						const policy = yield* probe(target, "policy")
						const open = yield* probe(target, "open")
						assert.equal(
							policy.tag === "Negotiated" &&
								policy.protocol === "TLSv1.3" &&
								policy.group === "X25519MLKEM768",
							true,
							`the policy's handshake completes: ${lineOf("policy", policy)}`
						)
						assert.equal(open.tag, "Negotiated", lineOf("open", open))
						assert.equal(
							isPolicy(policy),
							trust === "the member's CA",
							`the probe passes the policy only verified: ${lineOf("policy", policy)}`
						)
					}),
			oracle: {
				kind: "specification",
				name: "TLS 1.3 (RFC 8446) with the X25519MLKEM768 group, verify-full against the member's CA"
			},
			box: "one stock PostgreSQL 19 member, verified against its CA and against another",
			kept: [],
			kills: [
				{
					file: "packages/run/src/tls-probe.ts",
					original: '\th.group === "X25519MLKEM768" &&\n\th.verification.tag === "Verified"\n',
					replacement: '\th.group === "X25519MLKEM768"\n',
					why: "An unverified handshake passes the probe: a server presenting another's certificate reads as the policy's."
				}
			]
		}
	)
