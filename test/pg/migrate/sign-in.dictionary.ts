import { dictionary } from "@bjornpagen/testing/dictionary"

/**
 * How a login's sign-in reaches the cluster at `grizzle migrate` (adapter/migrate/sign-in.ts): set by its password, by
 * the operating-system account (peer), refused before anything runs (IAM on a cluster without rds_iam, a password that
 * is not printable ASCII, a server whose pg_stat_statements records nested statements), or refused by the server as it
 * sets it, the login a superuser, which no migration identity that is none may alter.
 */
export const signIns = dictionary([
	"by its password",
	"by peer",
	"by IAM where no rds_iam stands",
	"by a password not printable ASCII",
	"under pg_stat_statements tracking nested statements",
	"refused by the server"
] as const)
