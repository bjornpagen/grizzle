||| An installation's logins lowered to the generated module's login values (Emit.Codecs' LoginSpec): each declared login
||| role's Program Login, made by Program's mkLogin from its declaration and the installation's own facts, never written
||| by hand. What a login holds beside its declaration:
|||
||| - its contract id, the content address of what it serves: SHA-256 (domain "grizzle.contract.v1") of its programs'
|||   printed module (Emit.Js, the code its runtime executes) and its members but the contract id and fingerprint
|||   themselves; its fingerprint is that digest's hex (one binding is one contract). N-MIGRATE's apply stores exactly
|||   this id for each login it serves.
||| - its domains: every CHECK of every domain the installation creates (each refinement type's and each enumerated type's), with
|||   the domain's name, the pair the runtime answers DomainRefused by (a 23514's DATATYPE and CONSTRAINT).
||| - its load connections: none unless a principal it serves runs a load, whose count the declaration does not state yet
|||   (refused at the login until it does).
||| - its verifier's lock key: the first eight bytes of the installation root's SHA-256 (domain "grizzle.verifier.v1"),
|||   one key an installation, so one verifier is elected per installation.
||| - its verifier's cases: none yet (each read's expected plan is the planner's to state; until then the verifier checks
|||   nothing, and the login says so by its empty list).
module Grizzle.Lower.Login

import Grizzle.PgAxiom
import Data.List
import Data.List1
import Data.String
import Data.Vect
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Base.Collections
import Grizzle.Encoding.Sha256
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Json
import Grizzle.Desc.Ast
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Program
import Grizzle.Ddl.Object
import Grizzle.Emit.TsAst
import Grizzle.Emit.Contract
import Grizzle.Emit.Codecs
import Grizzle.Emit.Js
import Grizzle.Check.Catalogue
import Grizzle.Roster
import Grizzle.Schema.Env
import Grizzle.Check.Claims
import Grizzle.Logical.Claim

%default total

notYet : JsonPath -> Unimplemented -> Outcome a
notYet p what = Refused (neSingleton (MkRefusal (InDescription p) (NotImplemented what)))

ice : Fault -> Outcome a
ice f = Internal (MkIce InLowerLogin f)

traverseO : (a -> Outcome b) -> List a -> Outcome (List b)
traverseO _ [] = Done []
traverseO f (x :: xs) = andThen (f x) (\y => mapOutcome (y ::) (traverseO f xs))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
author : JsonPath -> String -> Outcome UserName
author p s = case userName s of
=======
author : JsonPath -> QualName -> Outcome UserName
author p q = case userName q.name of
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
author : JsonPath -> QualName -> Outcome UserName
author p q = case userName q.name of
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
author : JsonPath -> QualName -> Outcome UserName
author p q = case userName q.name of
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  IsUserName u => Done u
  NotUserName _ _ => ice (Unadmitted (AdmittedName (SubjectNode p)))

||| The installation's verifier lock key: the first eight bytes of its root's SHA-256, big-endian, as a signed int8.
verifierLockKeyOf : RootName -> Int64
verifierLockKeyOf root =
  let bytes = take 8 (bytesToList (digestBytes (sha256Domain (digestDomain "grizzle.verifier.v1" Refl) (bytesFromUtf8 (userNameText root)))))
      unsigned = foldl (\acc, b => acc * 256 + cast {to = Integer} b) 0 bytes in
  cast (if unsigned >= 9223372036854775808 then unsigned - 18446744073709551616 else unsigned)

||| Every CHECK of every domain the installation creates, with its domain's name.
domainChecksOf : List DomainObj -> List DomainCheck
domainChecksOf = concatMap (\d => map (\c => MkDomainCheck d.name.schema c.name d.name.name) d.checks)

||| A login's contract id: the SHA-256 (domain "grizzle.contract.v1") of its programs' printed module and its whole data
||| JSON (its name, members, verifier and roles) but the contract id and fingerprint themselves (Neon, login finding 1).
contractIdOf : List TsDecl -> Login -> Digest
contractIdOf decls l =
  let members = case loginJson l of
        JObject ms => filter (\(k, _) => k /= "contractId" && k /= "fingerprint") ms
        other => [("login", other)]
      text = printTs Js (MkTsModule decls) ++ "\n" ++ printJson (JObject members) in
  sha256Domain (digestDomain "grizzle.contract.v1" Refl) (bytesFromUtf8 text)

||| The programs a login serves: each whose roles include one of its principals.
programsOfPrincipals : List String -> List (ProgramSpec ev) -> List (ProgramSpec ev)
programsOfPrincipals principals = filter (\p => any (\r => elem r principals) (mapKeys p.roles))

-- Whether a program is a load (its staging tables stream on the login's load connections).
isLoad : (ProgramSpec ev) -> Bool
isLoad p = case p.shape of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  LoadCase _ _ _ _ => True
=======
  LoadCase _ _ _ => True
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  LoadCase _ _ _ => True
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  _ => False

||| A claim as a login role's claims record holds it: under its member (`<claims>__<field>`, the key its accessor reads
||| of the claims setting), read by the edge at its origin's member and path, by its wire.
claimOf : (ClaimSpec r -> Outcome ScalarWire) -> ClaimSpec r -> Outcome (PropKey, Claim)
claimOf wireOfClaim c =
  mapOutcome (\w => (propKey (claimMember c), MkClaim (sourceOf (claimOrigin c)) (map propKey (claimJsonPath c)) w))
    (wireOfClaim c)
  where
    sourceOf : ClaimOrigin -> ClaimSource
    sourceOf (FromToken _) = Grizzle.Emit.Codecs.FromToken
    sourceOf FromAttested = Grizzle.Emit.Codecs.FromAttested

||| Every claim a principal holds (Check.Claims.principalSlice: none for an anonymous one), each under its member.
||| A sum's arm the decoder tries is every combination of the arms of the claims sums a principal holds, in their order
||| (the first sum's first arm with the next's first arm, ...), named by its arms' names joined by `/`: with one sum, its
||| own arms. The first combination whose every member reads is the caller's, each sum's first decodable arm.
principalClaimsOf : (s : CheckedSchema) -> (ClaimSpec (rosterOf (envOf s)) -> Outcome ScalarWire) -> Decl (envOf s) KPrincipal -> Outcome RoleClaimSet
principalClaimsOf s wireOfClaim p = case principalSlice s p of
  Anonymous => Done (ProductRole emptyMap)
  Authenticated hs =>
    andThen (traverseO (\h => mapOutcome (\c => (heldSpec s h, c)) (claimOf wireOfClaim (heldSpec s h))) (neToList hs)) $ \pairs =>
    let common = mapFromList (map snd (filter (\(k, _) => claimPresence k == InEveryArm) pairs))
        sums = concatMap sumArms (distinctClaims (map heldClaims (neToList hs))) in
    case sums of
      [] => Done (ProductRole common)
      (a :: as) => Done (SumRole common (map (armOf pairs) (combos a as)))
  where
    distinctClaims : List (Decl (envOf s) KClaims) -> List (Decl (envOf s) KClaims)
    distinctClaims = foldl (\acc, d => if elem d acc then acc else acc ++ [d]) []
    -- a claims declaration's arms, each with its name, when it is a sum
    sumArms : Decl (envOf s) KClaims -> List (List1 (QualName, UserName))
    sumArms d = case (claimsSig (envOf s) d).arms of
      ProductClaims => []
      SumClaims as => [map (\a => (declName (envOf s) d, a.name)) as]
    -- every combination of one arm of each sum, in order
    combos : List1 (QualName, UserName) -> List (List1 (QualName, UserName)) -> List1 (List1 (QualName, UserName))
    combos a [] = map singleton a
    combos a (b :: bs) = do
      x <- a
      rest <- combos b bs
      pure (x ::: forget rest)
    -- a combination's arm: its name, the claims its arms carry alone, and each of its sums' `arm` member (ArmName)
    -- with that sum's arm name
    armOf : List (ClaimSpec (rosterOf (envOf s)), (PropKey, Claim)) -> List1 (QualName, UserName) -> ClaimsArm
    armOf pairs combo =
      MkClaimsArm (joinBy "/" (map (\(_, n) => userNameText n) (forget combo)))
        (mapFromList (map snd (filter (\(k, _) => inCombo k (forget combo)) pairs)))
        (concatMap armNameOf pairs)
      where
        inCombo : ClaimSpec (rosterOf (envOf s)) -> List (QualName, UserName) -> Bool
        inCombo k cs = case claimPresence k of
          InEveryArm => False
          ArmName => False
          InArms ns => any (\(q, n) => q == claimDeclaration k && elem n (forget ns)) cs
        armNameOf : (ClaimSpec (rosterOf (envOf s)), (PropKey, Claim)) -> List (PropKey, String)
        armNameOf (k, (m, _)) = case claimPresence k of
          ArmName => map (\(_, n) => (m, userNameText n)) (filter (\(q, _) => q == claimDeclaration k) (forget combo))
          _ => []

-- The seconds of a list of pairs, as long as its firsts.
seconds : (xs : List (a, b)) -> Vect (length (map Builtin.fst xs)) b
seconds [] = []
seconds ((_, y) :: xs) = y :: seconds xs

||| Each declared login of an installation as the module states it: its Login (mkLogin, its contract id the content
||| address of what it serves), each role's claims (its principal's slice: the edge sets them per call in the prologue,
||| so only a login role, whose calls are compiled programs, carries claims; a psql login reads claim-bound rows through
||| entries taking them as arguments, Ddl.Reader), and its verifier's cases (none yet). A role is its principal's, so
||| each role's claims are its principal's, carried beside it in the login's role order (Program.alongRoles), never
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| looked up again by the role's name. `wireOfClaim` is a claim's wire by its declared type (Lower.Program's wires).
export
loginSpecsOf : (cs : CheckedSchema) -> (ClaimSpec (rosterOf (envOf cs)) -> Outcome ScalarWire) -> List DomainObj -> List (ProgramSpec ev)
            -> Outcome (List LoginSpec)
loginSpecsOf cs wireOfClaim domains programs = traverseO login (declarations (envOf cs) KLogin)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| looked up again by the role's name. `wireOfClaim` is a claim's wire by its declared type (Lower.Program's wires);
||| `admissionOf` a role's admission of the programs it serves, by its principal's name (Lower.Program.roleAdmissionOf),
||| carried beside each role likewise.
export
loginSpecsOf : (cs : CheckedSchema) -> (ClaimSpec (rosterOf (envOf cs)) -> Outcome ScalarWire) -> List DomainObj -> List (ProgramSpec ev)
            -> (UserName -> Outcome RoleAdmission) -> Outcome (List LoginSpec)
loginSpecsOf cs wireOfClaim domains programs admissionOf = traverseO login (declarations (envOf cs) KLogin)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  where
    root : RootName
    root = schemaRoot (envOf cs)

    -- A principal's role (named for it) and its claims.
    held : JsonPath -> Decl (envOf cs) KPrincipal -> Outcome (UserName, RoleClaimSet)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    held at p = andThen (author at (declName (envOf cs) p).name) (\r => mapOutcome (\c => (r, c)) (principalClaimsOf cs wireOfClaim p))
=======
    held at p = andThen (author at (declName (envOf cs) p)) (\r => mapOutcome (\c => (r, c)) (principalClaimsOf cs wireOfClaim p))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    held at p = andThen (author at (declName (envOf cs) p)) (\r => mapOutcome (\c => (r, c)) (principalClaimsOf cs wireOfClaim p))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    held at p = andThen (author at (declName (envOf cs) p)) (\r => mapOutcome (\c => (r, c)) (principalClaimsOf cs wireOfClaim p))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

    -- A login's declaration, its roles last: its `roles` is the list given, by reduction. A load's COPY session is one of
    -- the login's own connections, so a login serving a load draws its load connections from its declared connections,
    -- the pool its calls share; one serving none has none.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    declOf : Decl (envOf cs) KLogin -> List (ProgramSpec ev) -> UserName -> String -> Digest -> List UserName -> LoginDecl
    declOf l served u fp cid rs =
      let conns : ConnLimit
          conns = loginConnections cs l in
      MkLoginDecl u fp cid conns (if any isLoad served then cast conns.value else 0) (loginSlaMillis cs l)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    declOf : Decl (envOf cs) KLogin -> List (ProgramSpec ev) -> UserName -> Digest -> List UserName -> LoginDecl
    declOf l served u cid rs =
      let conns : ConnLimit
          conns = loginConnections cs l in
      MkLoginDecl u (digestHex cid) cid conns (if any isLoad served then cast conns.value else 0) (loginSlaMillis cs l)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                             (verifierLockKeyOf root) (domainChecksOf domains) [] rs

    login : Decl (envOf cs) KLogin -> Outcome LoginSpec
    login l =
      let at = declAt (envOf cs) l
          principals = neToList (loginPrincipals cs l)
          names = map (\p => (declName (envOf cs) p).name) principals
          programs' = programsOfPrincipals names programs in
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
        andThen (author at (declName (envOf cs) l).name) (\u =>
        andThen (traverseO (held at) principals) (\hs =>
        let draft = mkLogin root (declOf l programs' u "" (sha256 emptyBytes) (map fst hs)) in
=======
        andThen (author at (declName (envOf cs) l)) (\u =>
        andThen (traverseO (held at) principals) (\hs =>
        let draft = mkLogin root (declOf l programs' u (sha256 emptyBytes) (map fst hs)) in
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
        andThen (author at (declName (envOf cs) l)) (\u =>
        andThen (traverseO (held at) principals) (\hs =>
        let draft = mkLogin root (declOf l programs' u (sha256 emptyBytes) (map fst hs)) in
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
        andThen (author at (declName (envOf cs) l)) (\u =>
        andThen (traverseO (held at) principals) (\hs =>
        let draft = mkLogin root (declOf l programs' u (sha256 emptyBytes) (map fst hs)) in
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        -- A login's contract states its programs as it serves them (its own name their logins), so another login
        -- coming to serve one of them leaves this login's contract as it was.
        andThen (moduleValues (\p => Done (MkServed p (identText draft.name ::: []))) programs' []) (\decls =>
          let cid = contractIdOf decls draft in
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
          Done (MkLoginSpec (mkLogin root (declOf l programs' u (digestHex cid) cid (map fst hs)))
                  (alongRoles root (declOf l programs' u (digestHex cid) cid (map fst hs)) (seconds hs))))))
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
          andThen (admissionsAlong hs) (\as =>
          Done (MkLoginSpec (mkLogin root (declOf l programs' u cid (map fst hs)))
                  (alongRoles root (declOf l programs' u cid (map fst hs)) (seconds hs))
                  (alongRoles root (declOf l programs' u cid (map fst hs)) as))))))
      where
        -- Each role's admission, in the roles' order.
        admissionsAlong : (xs : List (UserName, RoleClaimSet)) -> Outcome (Vect (length (map Builtin.fst xs)) RoleAdmission)
        admissionsAlong [] = Done []
        admissionsAlong ((r, _) :: xs) = andThen (admissionOf r) (\a => mapOutcome (a ::) (admissionsAlong xs))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

