||| The principal contract, run: a fixture whose principals hold claims (Session's `sub` from the token's payload, Org's
||| `id` under the token's `org` claim) beside an anonymous one, its edits refused at their nodes, and the negative
||| controls, each a `failing` block the type checker must refuse: no HeldClaim or CheckedRows is built outside the
||| check, and one principal's claims are no other's.
module ClaimsRun

import Grizzle.PgAxiom
import Data.List
import Data.List1
import Data.String
import System
import System.File
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Types
import Grizzle.TypeSpelling
import Grizzle.Name
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Json
import Grizzle.Desc.Ast
import Grizzle.Desc.Decode
import Grizzle.Logical.Claim
import Grizzle.Roster
import Grizzle.Schema.Env
import Grizzle.Check.Resolve
import Grizzle.Check.Catalogue
import Grizzle.Check.Claims
import Grizzle.Check.Access
import Grizzle.Check.Contract
import Grizzle.Check.Installation
import Grizzle.Desc.History

%default total

--------------------------------------------------------------------------------
-- Negative controls: each must fail to elaborate
--------------------------------------------------------------------------------

-- A held claim forged outside the check: its constructor is Check.Claims' own.
failing "MkHeldClaim"
  forgedHeld : (p : Decl (envOf s) KPrincipal) -> (c : Decl (envOf s) KClaims) -> ClaimField s c -> HeldClaim s p
  forgedHeld p c f = MkHeldClaim c ?held f

-- A field forged outside the check.
failing "MkClaimField"
  forgedField : (c : Decl (envOf s) KClaims) -> ClaimField s c
  forgedField c = MkClaimField ?name ?type

-- A policy's rows forged outside the check, claims and all: its constructor is Check.Access's own.
failing "RowsWhere"
  forgedRows : (p : Decl (envOf s) KPrincipal) -> (r : Decl (envOf s) KRelation) -> List (HeldClaim s p) -> CheckedRows s p r
  forgedRows p r hs = RowsWhere [] ExprValue hs

-- One principal's held claim is no other's.
failing "Mismatch between: p1 and p2"
  otherPrincipal : (p1, p2 : Decl (envOf s) KPrincipal) -> HeldClaim s p1 -> HeldClaim s p2
  otherPrincipal p1 p2 h = h

-- Nor are its rows: p1's checked rows never stand as p2's, so no claim of p1's reaches p2's policy.
failing "Mismatch between: p1 and p2"
  otherRows : (p1, p2 : Decl (envOf s) KPrincipal) -> (r : Decl (envOf s) KRelation) -> CheckedRows s p1 r -> CheckedRows s p2 r
  otherRows p1 p2 r rows = rows

||| The control of the controls: the same principal's claims and rows elaborate.
sameRows : (p : Decl (envOf s) KPrincipal) -> (r : Decl (envOf s) KRelation) -> CheckedRows s p r -> CheckedRows s p r
sameRows _ _ rows = rows

--------------------------------------------------------------------------------
-- Cases
--------------------------------------------------------------------------------

replaceFirst : String -> String -> String -> String
replaceFirst old new s = pack (go (unpack s))
  where
    pre : List Char
    pre = unpack old
    go : List Char -> List Char
    go [] = []
    go cs@(c :: rest) = if isPrefixOf pre cs then unpack new ++ drop (length pre) cs else c :: go rest

shownRefusals : NonEmpty Refusal -> String
shownRefusals rs = joinBy "; " (map (\r => refusalCode r ++ " " ++ renderDoc (refusalMessage r)) (neToList rs))

-- Every refusal of a description's installation, by path and code.
refusedAt : (0 pg : Pg19Assumed) -> String -> Either String (List (String, String))
refusedAt pg text = case decodeInputBytes (bytesFromUtf8 text) of
  NotDecoded _ => Left "the description does not decode"
  Decoded i => case (checkInstallation pg) Fresh authorsOnly i of
    Done _ => Left "admitted"
    Refused rs => Right (map (\r => case r of
                    MkRefusal (InDescription p) _ => (printJsonPath p, refusalCode r)
                    MkRefusal _ _ => ("", refusalCode r)) (neToList rs))
    Internal m => Left ("internal: " ++ (renderDoc (iceDoc m)))

refusedOnce : (0 pg : Pg19Assumed) -> String -> String -> String -> Either String ()
refusedOnce pg text p code = case (refusedAt pg) text of
  Right [(q, c)] => if q == p && c == code then Right () else Left ("refused " ++ c ++ " at " ++ q)
  Right rs => Left ("refused " ++ show (length rs) ++ " times: " ++ joinBy ", " (map (\(q, c) => c ++ " at " ++ q) rs))
  Left e => Left e

originText : ClaimOrigin -> String
originText (FromToken AtPayload) = "token"
originText (FromToken (AtClaim k)) = "token." ++ k
originText FromAttested = "attested"

-- A held claim as the checks read it: member, origin, edge path and type.
specText : (e : SchemaEnv) -> ClaimSpec (rosterOf e) -> String
specText e c = claimMember c ++ " " ++ originText (claimOrigin c) ++ " " ++ joinBy "." (forget (claimJsonPath c))
             ++ " " ++ spellingText (spellTy e (claimType c))

sliceText : (s : CheckedSchema) -> {0 p : Decl (envOf s) KPrincipal} -> PrincipalClaims s p -> String
sliceText _ Anonymous = "anonymous"
sliceText s (Authenticated hs) = joinBy ", " (map (specText (envOf s) . heldSpec s) (neToList hs))

-- Each policy of the principal named, as its claims (`every row` for none).
policyClaims : (s : CheckedSchema) -> CheckedPolicies s -> String -> List String
policyClaims s cp who = concatMap one (policies cp)
  where
    rowsText : CheckedRows s p r -> String
    rowsText rows = case rowsView rows of
      AllOf => "every row"
      Restricted _ _ hs => joinBy ", " (map (claimMember . heldSpec s) hs)
    one : SomePolicy s -> List String
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
    one (MkSomePolicy p _ pol) = if (declName (envOf s) p).name.userNameText /= who then [] else [rowsText (policyRows pol)]
=======
    one (MkSomePolicy p _ pol) = if (declName (envOf s) p).name /= who then [] else [rowsText (policyRows pol)]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    one (MkSomePolicy p _ pol) = if (declName (envOf s) p).name /= who then [] else [rowsText (policyRows pol)]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- The fixture's checks: its principals' slices and its policies' held claims, and the whole installation admitted.
fixtureChecks : (0 pg : Pg19Assumed) -> String -> List (String, Either String ())
fixtureChecks pg text = case decodeInputBytes (bytesFromUtf8 text) of
  NotDecoded u => [("the fixture decodes", Left (printJsonPath u.path ++ " " ++ u.message))]
  Decoded i => case (checkSchema pg) i of
    Refused rs => [("the fixture is admitted", Left (shownRefusals rs))]
    Internal m => [("the fixture is admitted", Left (renderDoc (iceDoc m)))]
    Done (s ** adm) =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      let slice : Name -> String
          slice = \n => case lookupName (admissionNames adm) KPrincipal n of
                          Found p => sliceText s (principalSlice s p)
                          Missing => "no principal " ++ n.text
          is = \want, got => if got == want then Right () else Left ("got [" ++ got ++ "]") in
      [ ("an anonymous principal holds no claim (Anonymous, never an empty slice)", is "anonymous" (slice (MkName "visitor" Refl)))
      , ("a principal holds every field of every claims it names, each with its origin, edge path and type",
          is "Org__id token.org org.id text, Session__sub token sub refinement(3:Web6:UserId)" (slice (MkName "member" Refl)))
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      let slice = \n => case lookupName (admissionNames adm) KPrincipal n of
                          Found p => sliceText s (principalSlice s p)
                          Missing => "no principal " ++ n
          is = \want, got => if got == want then Right () else Left ("got [" ++ got ++ "]") in
      [ ("an anonymous principal holds no claim (Anonymous, never an empty slice)", is "anonymous" (slice "visitor"))
      , ("a principal holds every field of every claims it names, each with its origin, edge path and type",
          is "Org__id token.org org.id text, Session__sub token sub refinement(3:Web6:UserId)" (slice "member"))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      , ("each policy's rows hold exactly the claims its predicate reads, each its principal's",
          case checkPolicies s adm of
            Done cp => is "Org__id, Session__sub" (joinBy " | " (policyClaims s cp "member"))
            Refused rs => Left (shownRefusals rs)
            Internal m => Left (renderDoc (iceDoc m)))
      , ("the installation is checked through the logical IR", case (checkInstallation pg) Fresh authorsOnly i of
          Done _ => Right ()
          Refused rs => Left (shownRefusals rs)
          Internal m => Left (renderDoc (iceDoc m))) ]

-- A principal's contract as checked from a description, or why there is none.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
contractOf : (0 pg : Pg19Assumed) -> Name -> String -> Either String String
=======
contractOf : (0 pg : Pg19Assumed) -> String -> String -> Either String String
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
contractOf : (0 pg : Pg19Assumed) -> String -> String -> Either String String
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
contractOf : (0 pg : Pg19Assumed) -> String -> String -> Either String String
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
contractOf pg who text = case decodeInputBytes (bytesFromUtf8 text) of
  NotDecoded _ => Left "the description does not decode"
  Decoded i => case (checkSchema pg) i of
    Done (s ** adm) => case (checkPolicies s adm, lookupName (admissionNames adm) KPrincipal who) of
      (Done cp, Found p) => Right (printJson (principalContract cp p))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      (Done _, Missing) => Left ("no principal " ++ who.text)
=======
      (Done _, Missing) => Left ("no principal " ++ who)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      (Done _, Missing) => Left ("no principal " ++ who)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      (Done _, Missing) => Left ("no principal " ++ who)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      (Refused rs, _) => Left (shownRefusals rs)
      (Internal m, _) => Left (renderDoc (iceDoc m))
    Refused rs => Left (shownRefusals rs)
    Internal m => Left (renderDoc (iceDoc m))

-- The fixture's read policy's claim, and the claims and principal it may be edited to.
readsClaim : String -> String -> String
readsClaim c a = "{\"kind\":\"compare\",\"left\":{\"attribute\":\"owner\",\"kind\":\"field\"},\"op\":\"eq\",\"right\":{\"attribute\":\"" ++ a ++ "\",\"claims\":\"" ++ c ++ "\",\"kind\":\"claim\"}}"

readsSub : String
readsSub = readsClaim "Session" "sub"

-- claims-arms.desc's read policy's claim side, folded, and the same claim under concat (which may make a value of none).
armFold : String
armFold = "{\"args\":[{\"attribute\":\"email\",\"claims\":\"Session\",\"kind\":\"claim\"}],\"fn\":\"lowerAscii\",\"kind\":\"compute\"}"

armConcat : String
armConcat = "{\"args\":[{\"attribute\":\"email\",\"claims\":\"Session\",\"kind\":\"claim\"},{\"kind\":\"literal\",\"value\":{\"kind\":\"text\",\"text\":\"x\"}}],\"fn\":\"concat\",\"kind\":\"compute\"}"

-- claims-arms.desc's arms in decode order, and reversed (Unverified first: Verified never decodes).
armsVerifiedFirst : String
armsVerifiedFirst = "[{\"attributes\":[\"email\",\"sub\"],\"name\":\"Verified\"},{\"attributes\":[\"sub\"],\"name\":\"Unverified\"}]"

armsUnverifiedFirst : String
armsUnverifiedFirst = "[{\"attributes\":[\"sub\"],\"name\":\"Unverified\"},{\"attributes\":[\"email\",\"sub\"],\"name\":\"Verified\"}]"

-- The Session claims' one field.
sessionFields : String
sessionFields = "[{\"name\":\"sub\",\"type\":{\"kind\":\"refinement\",\"name\":\"UserId\"}}]"

-- The member's policy's Session.sub claim node (its rows' conjunction's second right side), as a refusal states it.
claimNode : String
claimNode = "$.schemas[0].policies[0].rows.predicate.args[1].right"

-- The policy's other claim node (its conjunction's first right side: Org.id).
insertNodes : List String
insertNodes = ["$.schemas[0].policies[0].rows.predicate.args[0].right"]

-- Every refusal of a description, exactly these (path, code), in order.
refusedExactly : (0 pg : Pg19Assumed) -> String -> List (String, String) -> Either String ()
refusedExactly pg text want = case (refusedAt pg) text of
  Right got => if got == want then Right () else Left ("refused " ++ joinBy ", " (map (\(q, c) => c ++ " at " ++ q) got))
  Left e => Left e

-- What a description decodes to: decoded, or the reader's refusal.
decodes : String -> String
decodes text = case decodeInputBytes (bytesFromUtf8 text) of
  Decoded _ => "decoded"
  NotDecoded u => "not decoded at " ++ printJsonPath u.path

covering
main : IO ()
main = do
  pg <- assumePg19
  Right text <- readFile "claims/claims.desc"
    | Left e => do putStrLn ("FAIL the claims fixture is unreadable: " ++ show e); exitFailure
  Right gated <- readFile "claims/claims-gated-derived.desc"
    | Left e => do putStrLn ("FAIL the gated derived fixture is unreadable: " ++ show e); exitFailure
  Right released <- readFile "claims/claims-released-gated.desc"
    | Left e => do putStrLn ("FAIL the released gated fixture is unreadable: " ++ show e); exitFailure
  Right arms <- readFile "claims/claims-arms.desc"
    | Left e => do putStrLn ("FAIL the claims-arms fixture is unreadable: " ++ show e); exitFailure
  let edits =
        [ ("claims a principal does not hold are refused GZ0713 at the claim, never read as no restriction",
            (refusedOnce pg) (replaceFirst readsSub (readsClaim "Attest" "member") text) claimNode "GZ0713")
        , ("a field its claims lack is refused GZ0712 at the claim",
            (refusedOnce pg) (replaceFirst readsSub (readsClaim "Session" "nope") text) claimNode "GZ0712")
        , ("claims not declared are refused GZ0105 at the claim",
            (refusedOnce pg) (replaceFirst readsSub (readsClaim "Ghost" "x") text) claimNode "GZ0105")
        , ("an anonymous principal's every claim leaf is refused GZ0713 at its node",
            (refusedExactly pg) (replaceFirst "\"claims\":[\"Org\",\"Session\"]" "\"claims\":[]" text)
                           (map (\p => (p, "GZ0713")) (insertNodes ++ [claimNode])))
        , ("a claims field named twice is no description: the reader refuses the repeat, its set not canonical",
            let twice = replaceFirst sessionFields "[{\"name\":\"sub\",\"type\":{\"kind\":\"refinement\",\"name\":\"UserId\"}},{\"name\":\"sub\",\"type\":{\"kind\":\"refinement\",\"name\":\"UserId\"}}]" text in
            if decodes twice == "not decoded at $.description.schemas[0].claims[2].attributes[1]" then Right () else Left (decodes twice))
        , ("a principal naming claims twice is no description: the reader refuses the repeat, its set not canonical",
            let twice = replaceFirst "\"claims\":[\"Org\",\"Session\"]" "\"claims\":[\"Org\",\"Session\",\"Session\"]" text in
            if decodes twice == "not decoded at $.description.schemas[0].principals[0].claims[2]" then Right () else Left (decodes twice))
        , ("a claim's type changing changes its principal's contract, its policies the same",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
            case ((contractOf pg) (MkName "member" Refl) text, (contractOf pg) (MkName "member" Refl) (replaceFirst "{\"name\":\"id\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}}"
=======
            case ((contractOf pg) "member" text, (contractOf pg) "member" (replaceFirst "{\"name\":\"id\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}}"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
            case ((contractOf pg) "member" text, (contractOf pg) "member" (replaceFirst "{\"name\":\"id\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}}"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
            case ((contractOf pg) "member" text, (contractOf pg) "member" (replaceFirst "{\"name\":\"id\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}}"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                                                                          "{\"name\":\"id\",\"type\":{\"kind\":\"refinement\",\"name\":\"UserId\"}}" text)) of
              (Right a, Right b) => if a /= b then Right () else Left "the contract is unchanged"
              (Left e, _) => Left e
              (_, Left e) => Left e)
        , ("a policy moved from Session.sub to Org.id changes its principal's contract, its claims held the same",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
            case ((contractOf pg) (MkName "member" Refl) text, (contractOf pg) (MkName "member" Refl) (replaceFirst readsSub (readsClaim "Org" "id") text)) of
=======
            case ((contractOf pg) "member" text, (contractOf pg) "member" (replaceFirst readsSub (readsClaim "Org" "id") text)) of
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
            case ((contractOf pg) "member" text, (contractOf pg) "member" (replaceFirst readsSub (readsClaim "Org" "id") text)) of
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
            case ((contractOf pg) "member" text, (contractOf pg) "member" (replaceFirst readsSub (readsClaim "Org" "id") text)) of
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
              (Right a, Right b) => if a /= b then Right () else Left "the contract is unchanged"
              (Left e, _) => Left e
              (_, Left e) => Left e)
        , ("a claim's origin moving from the payload to a token claim changes the contract, its policies the same",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
            case ((contractOf pg) (MkName "member" Refl) text, (contractOf pg) (MkName "member" Refl) (replaceFirst "\"name\":\"Session\",\"shape\":{\"kind\":\"product\"},\"source\":{\"at\":{\"kind\":\"payload\"}" "\"name\":\"Session\",\"shape\":{\"kind\":\"product\"},\"source\":{\"at\":{\"claim\":\"sess\",\"kind\":\"claim\"}" text)) of
=======
            case ((contractOf pg) "member" text, (contractOf pg) "member" (replaceFirst "\"name\":\"Session\",\"shape\":{\"kind\":\"product\"},\"source\":{\"at\":{\"kind\":\"payload\"}" "\"name\":\"Session\",\"shape\":{\"kind\":\"product\"},\"source\":{\"at\":{\"claim\":\"sess\",\"kind\":\"claim\"}" text)) of
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
            case ((contractOf pg) "member" text, (contractOf pg) "member" (replaceFirst "\"name\":\"Session\",\"shape\":{\"kind\":\"product\"},\"source\":{\"at\":{\"kind\":\"payload\"}" "\"name\":\"Session\",\"shape\":{\"kind\":\"product\"},\"source\":{\"at\":{\"claim\":\"sess\",\"kind\":\"claim\"}" text)) of
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
            case ((contractOf pg) "member" text, (contractOf pg) "member" (replaceFirst "\"name\":\"Session\",\"shape\":{\"kind\":\"product\"},\"source\":{\"at\":{\"kind\":\"payload\"}" "\"name\":\"Session\",\"shape\":{\"kind\":\"product\"},\"source\":{\"at\":{\"claim\":\"sess\",\"kind\":\"claim\"}" text)) of
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
              (Right a, Right b) => if a /= b then Right () else Left "the contract is unchanged"
              (Left e, _) => Left e
              (_, Left e) => Left e)
        , ("the contract of one description is one text, and another principal's is another",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
            case ((contractOf pg) (MkName "member" Refl) text, (contractOf pg) (MkName "member" Refl) text, (contractOf pg) (MkName "visitor" Refl) text) of
=======
            case ((contractOf pg) "member" text, (contractOf pg) "member" text, (contractOf pg) "visitor" text) of
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
            case ((contractOf pg) "member" text, (contractOf pg) "member" text, (contractOf pg) "visitor" text) of
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
            case ((contractOf pg) "member" text, (contractOf pg) "member" text, (contractOf pg) "visitor" text) of
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
              (Right a, Right b, Right v) => if a == b && a /= v then Right () else Left "not deterministic, or not the principal's"
              _ => Left "a contract is refused") ]
        ++ [ ("a derived relation's gate is inherited by every program reading it: the anonymous visitor's itemsByTag, reading the gated GatedTag, is refused GZ0713 at its principal (it lacks Org), never answered fewer rows",
               (refusedOnce pg) gated "$.schemas[0].principals[1]" "GZ0713")
           , ("a release of a gated derived relation reads its gates: the anonymous visitor releasing GatedTag, gated on Org.id, is refused GZ0713 at its principal",
               (refusedOnce pg) released "$.schemas[0].principals[1]" "GZ0713") ]
        ++ [ ("a claims sum admits a policy reading a claim of one arm as one side of its equality, folded (Session.email, Verified's alone)",
               case (refusedAt pg) arms of
                 Left "admitted" => Right ()
                 Left e => Left e
                 Right rs => Left ("refused " ++ joinBy ", " (map (\(q, c) => c ++ " at " ++ q) rs)))
           , ("a claim of one arm read under a function that may make a value of no value (concat) is refused GZ0717 at the claim",
               (refusedOnce pg) (replaceFirst armFold armConcat arms) "$.schemas[0].policies[0].rows.predicate.right.args[0]" "GZ0717")
           , ("an arm no token can reach (Unverified first, its attributes a subset of Verified's) is refused GZ0716 at the claims. shape",
               (refusedOnce pg) (replaceFirst armsVerifiedFirst armsUnverifiedFirst arms) "$.schemas[0].claims[0].shape" "GZ0716")
           , ("an arm naming an attribute the claims do not declare is refused GZ0716",
               (refusedOnce pg) (replaceFirst "\"attributes\":[\"sub\"],\"name\":\"Unverified\"" "\"attributes\":[\"nope\",\"sub\"],\"name\":\"Unverified\"" arms) "$.schemas[0].claims[0].shape" "GZ0716")
           , ("an attribute a claims sum declares as `arm`, the name it holds its decoded arm by, is refused GZ0716 at the claims' shape",
               (refusedOnce pg) (replaceFirst "\"attributes\":[\"email\",\"sub\"],\"name\":\"Verified\"" "\"attributes\":[\"arm\",\"email\",\"sub\"],\"name\":\"Verified\""
                 (replaceFirst "\"attributes\":[{\"name\":\"email\"" "\"attributes\":[{\"name\":\"arm\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}},{\"name\":\"email\"" arms))
                 "$.schemas[0].claims[0].shape" "GZ0716") ]
      results = (fixtureChecks pg) text ++ edits
  traverse_ (\(l, r) => putStrLn (case r of { Right () => "ok   " ++ l; Left e => "FAIL " ++ l ++ ": " ++ e })) results
  if all (\(_, r) => case r of { Right () => True; Left _ => False }) results
    then putStrLn (show (length results) ++ " claims checks hold") else exitFailure
