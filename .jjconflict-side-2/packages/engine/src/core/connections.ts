/**
 * A login's connection limit: how many of its sessions PostgreSQL admits at once, which every login declaration states
 * (program/workload/login.ts) and every installation installs, migrates and drift-checks (sql/ast.ts RoleAttributes).
 */

/**
 * How many sessions of a login PostgreSQL admits at once, as pg_authid.rolconnlimit holds it: a count of sessions, at
 * least one, which a login declaration states (program/workload/login.ts), or unbounded, PostgreSQL's -1, which no
 * declaration states: the decoder login of a live source (physical/ddl/live.ts), and a login a record crossed from a
 * format before the limit was declared holds (core/crossing.ts). A superuser's sessions and a replication
 * connection's walsender are never counted against it (PostgreSQL 19 src/backend/utils/init/miscinit.c
 * InitializeSessionUserId), and the session past it is refused at its startup, 53300 too_many_connections.
 */
export type ConnectionLimit =
	| { readonly kind: "sessions"; readonly count: number }
	| { readonly kind: "unbounded" }

/**
 * The most sessions any login may declare: PostgreSQL holds a role's connection limit as an int4.
 *
 * @limitKind published
 * @owner PostgreSQL 19 src/include/catalog/pg_authid.h
 * @unit sessions
 * @scope one login's CONNECTION LIMIT (ConnectionLimit)
 * @constraint the column's type, int4
 * @source https://github.com/postgres/postgres/blob/REL_19_0/src/include/catalog/pg_authid.h
 * @quote int32		rolconnlimit;
 * @verified 2026-12-10
 */
export const mostConnections = 2_147_483_647

/** A connection limit a login declaration states: a count of sessions, from 1 to mostConnections (ConnectionLimit). */
export type SessionsLimit = Extract<ConnectionLimit, { readonly kind: "sessions" }>
