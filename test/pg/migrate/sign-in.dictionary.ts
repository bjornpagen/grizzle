import { dictionary } from "@bjornpagen/testing/dictionary"

/**
 * How a login's sign-in reaches the cluster at `grizzle migrate` (adapter/migrate/sign-in.ts): set by its password, by
 * the operating-system account (peer), refused before anything runs (IAM on a cluster without rds_iam, a password that
 * is not printable ASCII, a server whose pg_stat_statements records nested statements, a login standing that the
 * migration identity may not alter: made a superuser, or its ADMIN OPTION on the login revoked, each by hand), or
 * refused by the server as it sets it, the login dropped by hand, which no folder pending creates again.
 */
export const signIns = dictionary([
	"by its password",
	"by peer",
	"by IAM where no rds_iam stands",
	"by a password not printable ASCII",
	"under pg_stat_statements tracking nested statements",
	"a login made a superuser by hand",
	"the migration identity's ADMIN on a login revoked by hand",
	"refused by the server"
] as const)
