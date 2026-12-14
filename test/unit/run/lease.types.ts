/**
 * A deployment's sessions, held by the type checker (packages/run/src/lessor.ts, layers.ts, reach.ts): every layer
 * states its host's kind, a long-lived process or an instance that freezes between requests, and a freezable host
 * states where its background work goes; no layer takes an instance's share of a login's connections (the login's limit
 * is one budget every instance leases from); and an SQL tool's reach is the server itself, never a transaction pooler,
 * which would lend what an agent's statement set (a session-level advisory lock, a session setting) to another client.
 * The bugs each refusal holds: pools sized to one instance's share filled a login (13 Dec 22:27Z: 48 of 48 sessions idle
 * from two stacks), and frozen Vercel instances kept pooled sessions idle so other instances' calls timed out at
 * acquire (14 Dec). An unused directive is itself an error, so a type that loosens fails the typecheck.
 */

import * as R from "@bjornpagen/grizzle-run"

declare const login: Parameters<typeof R.NodeDb.layer>[0]["login"]
declare const toolLogin: R.SqlToolLogin

const socket: R.Reach = { tag: "Socket", directory: "/run/postgresql", port: 5432, database: "app" }

const network = {
	tag: "Network",
	host: "db.example",
	port: 6432,
	database: "app",
	servername: "db.example",
	ca: ["-----BEGIN CERTIFICATE-----"],
	routing: { tag: "Direct" }
} as const

const peer: R.Credential = { tag: "Peer" }

export const accepted = {
	longLived: R.NodeDb.layer({
		login,
		reach: socket,
		credential: peer,
		host: { tag: "LongLived" },
		deploymentId: "d"
	}),
	freezable: R.NodeDb.layer({
		login,
		reach: { ...network, endpoint: { tag: "TransactionPooler" } },
		credential: peer,
		host: { tag: "Freezable", waitUntil: () => undefined },
		deploymentId: "d"
	}),
	toolOnServer: R.NodeDb.sqlTool({
		login: toolLogin,
		reach: { ...network, endpoint: { tag: "Server" } },
		credential: peer,
		host: { tag: "LongLived" },
		deploymentId: "d"
	})
}

export const refused = {
	// @ts-expect-error a layer states its host's kind: nothing defaults it
	noHost: R.NodeDb.layer({ login, reach: socket, credential: peer, deploymentId: "d" }),
	freezableWithoutWaitUntil: R.NodeDb.layer({
		login,
		reach: socket,
		credential: peer,
		// @ts-expect-error a freezable host states where its background work goes
		host: { tag: "Freezable" },
		deploymentId: "d"
	}),
	shareOfALogin: R.NodeDb.layer({
		login,
		reach: socket,
		credential: peer,
		host: { tag: "LongLived" },
		// @ts-expect-error no instance takes a share of the login's connections: its limit is one budget
		pool: { instances: 1, queries: 4, loads: 1 },
		deploymentId: "d"
	}),
	networkWithoutEndpoint: R.NodeDb.layer({
		login,
		// @ts-expect-error a network reach states whether it reaches the server or a transaction pooler
		reach: network,
		credential: peer,
		host: { tag: "LongLived" },
		deploymentId: "d"
	}),
	toolThroughAPooler: R.NodeDb.sqlTool({
		login: toolLogin,
		// @ts-expect-error an SQL tool's session is the server's own, never one a transaction pooler lends
		reach: { ...network, endpoint: { tag: "TransactionPooler" } },
		credential: peer,
		host: { tag: "LongLived" },
		deploymentId: "d"
	})
}
