||| A claim a term reads, as every pass after the check carries it: one field of one checked claims declaration, with
||| where the edge reads it and the type it has. Check.Claims mints each from a HeldClaim (a field of claims its
||| principal holds) and nothing else: no pass re-resolves a claim by its name.
module Grizzle.Logical.Claim

import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name

%default total

||| Where in a verified token a claims declaration's fields stand: at the payload's top, or under one of its claims.
public export
data TokenPath = AtPayload | AtClaim String

export
Eq TokenPath where
  AtPayload == AtPayload = True
  AtClaim a == AtClaim b = a == b
  _ == _ = False

||| Who states a claim: the caller's verified token, or the server's attestation (read on every call), so nothing a token
||| states passes for an attested fact.
public export
data ClaimOrigin = FromToken TokenPath | FromAttested

export
Eq ClaimOrigin where
  FromToken a == FromToken b = a == b
  FromAttested == FromAttested = True
  _ == _ = False

||| Where a claim stands among its declaration's arms: in every arm (a product's, or one every arm of a sum carries),
||| read anywhere; in some arms only, named, read only as one side of an `=` conjunct, which is false outside them
||| (its accessor holds no value there, so the comparison never matches); or a sum's `arm`, the name of the arm its
||| decoder chose, which no token carries: the edge writes it per call, so it is read anywhere, as `arm = 'Verified'`.
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
data ClaimPresence = InEveryArm | InArms (List1 IdentName) | ArmName
=======
data ClaimPresence = InEveryArm | InArms (List1 UserName) | ArmName
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
data ClaimPresence = InEveryArm | InArms (List1 UserName) | ArmName
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

export
Eq ClaimPresence where
  InEveryArm == InEveryArm = True
  InArms a == InArms b = a == b
  ArmName == ArmName = True
  _ == _ = False

||| One arm of a checked claims sum: its name and the fields it carries, in the declaration's field order.
public export
record ClaimArm where
  constructor MkClaimArm
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  name : IdentName
  fields : List1 IdentName
=======
  name : UserName
  fields : List1 UserName
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  name : UserName
  fields : List1 UserName
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| How a token holds a checked claims declaration: every field (a product), or exactly one arm's, the first in order
||| whose every field decodes (decided once per call by the edge's decoder).
public export
data ClaimsArms = ProductClaims | SumClaims (List1 ClaimArm)

||| One field of one checked claims declaration: its declaration, its declaration's and its own checked names, its origin,
||| its declared type (its accessor's NOT NULL domain is over it) and the type it compares by (a refinement type's base,
||| whose operators a comparison at the refinement prints to; any other type itself). Opaque; minted by Check.Claims
||| alone (mintClaimSpec), from a field of claims a principal holds.
export
record ClaimSpec (0 r : Roster) where
  constructor MkClaimSpec
  declaration : QualName
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  claimsName : IdentName
  fieldName : IdentName
=======
  claimsName : UserName
  fieldName : UserName
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  claimsName : UserName
  fieldName : UserName
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  origin : ClaimOrigin
  type : ScalarTy r
  base : ScalarTy r
  presence : ClaimPresence

||| The one mint. Check.Claims calls it from a HeldClaim and from nowhere else.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
mintClaimSpec : QualName -> IdentName -> IdentName -> ClaimOrigin -> ScalarTy r -> ScalarTy r -> ClaimPresence -> ClaimSpec r
=======
mintClaimSpec : QualName -> UserName -> UserName -> ClaimOrigin -> ScalarTy r -> ScalarTy r -> ClaimPresence -> ClaimSpec r
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
mintClaimSpec : QualName -> UserName -> UserName -> ClaimOrigin -> ScalarTy r -> ScalarTy r -> ClaimPresence -> ClaimSpec r
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
mintClaimSpec = MkClaimSpec

||| Where the claim stands among its declaration's arms.
export
claimPresence : ClaimSpec r -> ClaimPresence
claimPresence = (.presence)

export
claimDeclaration : ClaimSpec r -> QualName
claimDeclaration = (.declaration)

export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
claimClaims : ClaimSpec r -> IdentName
claimClaims = (.claimsName)

export
claimField : ClaimSpec r -> IdentName
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
claimClaims : ClaimSpec r -> UserName
claimClaims = (.claimsName)

export
claimField : ClaimSpec r -> UserName
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
claimField = (.fieldName)

export
claimOrigin : ClaimSpec r -> ClaimOrigin
claimOrigin = (.origin)

export
claimType : ClaimSpec r -> ScalarTy r
claimType = (.type)

||| The type a comparison at the claim's type prints its operator at: a refinement type's base, any other type itself.
export
claimBase : ClaimSpec r -> ScalarTy r
claimBase = (.base)

||| The claims declaration's checked name as text (a projection of the spec, never resolved back).
export
claimsText : ClaimSpec r -> String
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
claimsText c = identNameText c.claimsName
=======
claimsText c = userNameText c.claimsName
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
claimsText c = userNameText c.claimsName
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| The field's checked name as text.
export
fieldText : ClaimSpec r -> String
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
fieldText c = identNameText c.fieldName

||| The claim's member in a role's claims record, `<claims>__<field>`: two checked names joined by `__`, which no
||| IdentName holds (its `_` stand single, between runs), so the member splits one way and two claims never share one.
export
claimMember : ClaimSpec r -> String
claimMember c = identNameText c.claimsName ++ "__" ++ identNameText c.fieldName
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
fieldText c = userNameText c.fieldName

||| The claim's member in a role's claims record, `<claims>__<field>`: two checked names joined by `__`, which no
||| UserName holds (its `_` stand single, between runs), so the member splits one way and two claims never share one.
export
claimMember : ClaimSpec r -> String
claimMember c = userNameText c.claimsName ++ "__" ++ userNameText c.fieldName
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| Where the edge reads the claim under its origin's member: the field at the payload's top, or under its claim.
export
claimJsonPath : ClaimSpec r -> List1 String
claimJsonPath c = case c.origin of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  FromToken AtPayload => identNameText c.fieldName ::: []
  FromToken (AtClaim k) => k ::: [identNameText c.fieldName]
  FromAttested => identNameText c.fieldName ::: []
=======
  FromToken AtPayload => userNameText c.fieldName ::: []
  FromToken (AtClaim k) => k ::: [userNameText c.fieldName]
  FromAttested => userNameText c.fieldName ::: []
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  FromToken AtPayload => userNameText c.fieldName ::: []
  FromToken (AtClaim k) => k ::: [userNameText c.fieldName]
  FromAttested => userNameText c.fieldName ::: []
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| Two specs are one claim when they name one field of one declaration (the rest is that field's, decided once).
export
Eq (ClaimSpec r) where
  a == b = a.declaration == b.declaration && a.fieldName == b.fieldName
