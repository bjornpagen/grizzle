/**
 * The names the DbConfig agreement's generated program reads (test/support/agreement/dbconfig.ts), its prelude
 * (test/support/prelude.ts): the program imports these alone, each through this module, but for the driver and the
 * socket module it reads as a caller does.
 */
export { Effect, Redacted, Result } from "effect"
export type {
	DbConfigShape,
	ClosingPool,
	PoolBounds,
	DirectTlsTransport,
	UnixSocketTransport,
	Verify,
	WebSocketTransport
} from "#adapter/types/layer.ts"
export { DbLayer } from "#adapter/public/layer.ts"
export { served } from "#adapter/served/served.ts"
export type { CredentialFailure } from "#index.ts"
export { PlainLogin, WebLogin } from "#test/support/agreement/access-schema.ts"
