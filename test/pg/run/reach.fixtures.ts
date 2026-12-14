/**
 * A test cluster member as the runtime reaches it: over the network under the TLS policy, verified against the
 * member's CA and naming `localhost`, where the member serves TLS; over its socket where it serves none.
 */
import type { Routing, ServerReach } from "@bjornpagen/grizzle-run"
import type { PgMember } from "@bjornpagen/testing/resources"

/** The CA a member's certificate chains to. */
export const memberCa = (tls: { readonly ca: string }): string => tls.ca

/** The reach of `database` on `member`, its network sessions' role named by `routing`, verified against `ca`. */
export const reachOf = (
	member: PgMember,
	database: string,
	routing: Routing,
	ca: (tls: { readonly ca: string; readonly wrongCa: string }) => string
): ServerReach =>
	member.tls.kind === "tls"
		? {
				tag: "Network",
				host: "localhost",
				port: member.port,
				database,
				servername: "localhost",
				ca: [ca(member.tls)],
				routing,
				endpoint: { tag: "Server" }
			}
		: { tag: "Socket", directory: member.socket, port: member.port, database }
