import { dictionary } from "@bjornpagen/testing/dictionary"

/** The probe law's own cases (plans.test.ts): a plan of each standing a session table's scan may have. */
export const lawNames = dictionary([
	"a session table hashed under a SubPlan, built once",
	"a session table scanned under a SubPlan",
	"a session table on a Nested Loop's inner side",
	"a session table hashed with a parameter of the row outside it",
	"a session table scanned once, a statement's own parameter aside",
	"a session table hashed into a DISTINCT on a Nested Loop's inner side, built once",
	"a session table on a Nested Loop's inner side beside a one-row plain aggregate",
	"a session table written on a Nested Loop's inner side, never scanned",
	"a session table read by an uncorrelated InitPlan under a SubPlan, once",
	"a stored relation read whole by a Seq Scan",
	"a stored relation hashed whole for a session table's join",
	"a session table hashed under a SubPlan, a cast's schema-qualified type in its condition",
	"a CTE over a session table scanned on a Nested Loop's inner side",
	"a session table read by a parameter-free InitPlan under a rescanned LATERAL, once"
])
