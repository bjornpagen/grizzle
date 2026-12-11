export {
	CredentialRefused,
	CredentialUnavailable,
	type CredentialFailure
} from "#adapter/errors/credential.ts"
export {
	LayerError,
	type LayerReason,
	type LayerStage,
	OpenError,
	type OpenReason,
	type OpenStage
} from "#adapter/errors/execution.ts"

export {
	type AttestationFault,
	AttestationRefused,
	type ClaimFault,
	ClaimRefused,
	ConnectionEnvironmentRefused,
	DbConfigRefused,
	ExpiryRefused,
	LiveSourceMissing,
	PayloadRefused,
	RecordsUnserved,
	RoleOutsideLayers,
	ServedLoginRefused,
	type SettingFault,
	type SettingRule,
	TokenMalformed,
	type TokenMismatch,
	TokenRefused,
	TokenUnmatched,
	VerifierUnavailable
} from "#adapter/errors/failures.ts"

export { derivedLaw, namedLaws, type RefusalVerdict, refusedBy } from "#compiler/plan/runtime.ts"
