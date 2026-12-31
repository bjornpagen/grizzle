||| An installation's logins lowered to the generated module's login values (Emit.Codecs' LoginSpec): each declared login
||| role's Program Login, made by Program's mkLogin from its declaration and the installation's own facts, never written
||| by hand. What a login holds beside its declaration:
|||
||| - its contract id, the content address of what it serves: SHA-256 (domain "grizzle.contract.v1") of its programs'
|||   printed module (Emit.Js, the code its runtime executes), its members but the contract id and fingerprint
|||   themselves, and every served principal's contract (Check.Contract.principalContract: claims, policies, scopes and
|||   opened layers); its fingerprint is that digest's hex (one binding is one contract). N-MIGRATE's apply stores
|||   exactly this id for each login it serves.
||| - its domains: every CHECK of every domain the installation creates (refinements, enumerations and sums), with
|||   the domain's name, the pair the runtime answers DomainRefused by (a 23514's DATATYPE and CONSTRAINT).
||| - its load connections: none unless a principal it serves runs a load, whose count the declaration does not state yet
|||   (refused at the login until it does).
||| - its verifier's lock key: the first eight bytes of the installation root's SHA-256 (domain "grizzle.verifier.v1"),
|||   one key an installation, so one verifier is elected per installation.
||| - its verifier's cases: each planned read, page, snapshot, call-gate, refusal-probe, and write/load statement the
|||   login serves whose parameters admit typed dummy literals (its PREPARE, EXPLAIN EXECUTE per mode, DEALLOCATE and
|||   expected plan specification JSON for cold-boot and `grizzle verify` verification under AdviceOff and AdviceOn).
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
import Grizzle.Sql.Advice
import Grizzle.Program
import Grizzle.Ddl.Object
import Grizzle.Emit.TsAst
import Grizzle.Emit.Runtime
import Grizzle.Emit.Contract
import Grizzle.Emit.Codecs
import Grizzle.Emit.Js
import Grizzle.Check.Catalogue
import Grizzle.Roster
import Grizzle.Schema.Env
import Grizzle.Check.Access
import Grizzle.Check.Claims
import Grizzle.Check.Contract
import Grizzle.Logical.Claim

%default total

notYet : JsonPath -> Unimplemented -> Outcome a
notYet p what = Refused (neSingleton (MkRefusal (InDescription p) (NotImplemented what)))

ice : Fault -> Outcome a
ice f = Internal (MkIce InLowerLogin f)

traverseO : (a -> Outcome b) -> List a -> Outcome (List b)
traverseO _ [] = Done []
traverseO f (x :: xs) = andThen (f x) (\y => mapOutcome (y ::) (traverseO f xs))

||| The installation's verifier lock key: the first eight bytes of its root's SHA-256, big-endian, as a signed int8.
verifierLockKeyOf : RootName -> Int64
verifierLockKeyOf root =
  let bytes = take 8 (bytesToList (digestBytes (sha256Domain (digestDomain "grizzle.verifier.v1" Refl) (bytesFromUtf8 (identNameText root)))))
      unsigned = foldl (\acc, b => acc * 256 + cast {to = Integer} b) 0 bytes in
  cast (if unsigned >= 9223372036854775808 then unsigned - 18446744073709551616 else unsigned)

||| Every CHECK of every domain the installation creates, with its domain's name.
domainChecksOf : List DomainObj -> List DomainCheck
domainChecksOf = concatMap (\d => map (\c => MkDomainCheck d.name.schema c.name d.name.name) d.checks)

||| A login's contract id: the SHA-256 (domain "grizzle.contract.v1") of its programs' printed module, its whole data
||| JSON (its name, members, verifier and roles) minus the contract id and fingerprint themselves, and every served
||| principal's contract (claims, RLS policies, scopes and opened layers, Check.Contract.principalContract).
contractIdOf : List TsDecl -> Login -> List Json -> Digest
contractIdOf decls l contracts =
  let members = case loginJson l of
        JObject ms => filter (\(k, _) => k /= "contractId" && k /= "fingerprint") ms
        other => [("login", other)]
      text = printTs Js (MkTsModule decls) ++ "\n" ++ printJson (JObject members) ++ "\n" ++ printJson (JArray contracts) in
  sha256Domain (digestDomain "grizzle.contract.v1" Refl) (bytesFromUtf8 text)

||| The programs a login serves: each whose roles include one of its principals.
programsOfPrincipals : List UserName -> List (ProgramSpec ev) -> List (ProgramSpec ev)
programsOfPrincipals principals =
  let ps = foldl (\m, u => insertMap u () m) emptyMap principals in
  filter (\p => any (\r => memberMap r ps) (roleNames p))

-- Whether a program is a load (its staging tables stream on the login's load connections).
isLoad : (ProgramSpec ev) -> Bool
isLoad p = case p.shape of
  LoadCase _ _ _ _ _ => True
  _ => False

||| A claim as a login role's claims record holds it: under its member (`<claims>__<field>`, the key its accessor reads
||| of the claims setting), read by the edge at its origin's member and path, by its wire.
claimOf : (ClaimSpec r -> Outcome ClaimWire) -> ClaimSpec r -> Outcome (PropKey, Claim)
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
principalClaimsOf : (s : CheckedSchema) -> (ClaimSpec (rosterOf (envOf s)) -> Outcome ClaimWire) -> Decl (envOf s) KPrincipal -> Outcome RoleClaimSet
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
    sumArms : Decl (envOf s) KClaims -> List (List1 (QualName, IdentName))
    sumArms d = case (claimsSig (envOf s) d).arms of
      ProductClaims => []
      SumClaims as => [map (\a => (declName (envOf s) d, a.name)) as]
    -- every combination of one arm of each sum, in order
    combos : List1 (QualName, IdentName) -> List (List1 (QualName, IdentName)) -> List1 (List1 (QualName, IdentName))
    combos a [] = map singleton a
    combos a (b :: bs) = do
      x <- a
      rest <- combos b bs
      pure (x ::: forget rest)
    -- a combination's arm: its name, the claims its arms carry alone, and each of its sums' `arm` member (ArmName)
    -- with that sum's arm name
    armOf : List (ClaimSpec (rosterOf (envOf s)), (PropKey, Claim)) -> List1 (QualName, IdentName) -> ClaimsArm
    armOf pairs combo =
      MkClaimsArm (joinBy "/" (map (\(_, n) => identNameText n) (forget combo)))
        (mapFromList (map snd (filter (\(k, _) => inCombo k (forget combo)) pairs)))
        (concatMap armNameOf pairs)
      where
        inCombo : ClaimSpec (rosterOf (envOf s)) -> List (QualName, IdentName) -> Bool
        inCombo k cs = case claimPresence k of
          InEveryArm => False
          ArmName => False
          InArms ns => any (\(q, n) => q == claimDeclaration k && elem n (forget ns)) cs
        armNameOf : (ClaimSpec (rosterOf (envOf s)), (PropKey, Claim)) -> List (PropKey, String)
        armNameOf (k, (m, _)) = case claimPresence k of
          ArmName => map (\(_, n) => (m, identNameText n)) (filter (\(q, _) => q == claimDeclaration k) (forget combo))
          _ => []

-- The seconds of a list of pairs, as long as its firsts.
seconds : (xs : List (a, b)) -> Vect (length (map Builtin.fst xs)) b
seconds [] = []
seconds ((_, y) :: xs) = y :: seconds xs

-- Verifier cases for every planned read, page, snapshot, gate, refusal-probe, and write/load statement a login serves.
keepJust : (a -> Maybe b) -> List a -> List b
keepJust _ [] = []
keepJust f (x :: xs) = case f x of
  Just y => y :: keepJust f xs
  Nothing => keepJust f xs

mutual
  childStmts : ChildSpec ev k -> List (Stmt ev)
  childStmts (MkChildSpec _ _ sp _ grand) = sp.statement :: childrenStmts grand

  childrenStmts : List (ChildSpec ev k) -> List (Stmt ev)
  childrenStmts [] = []
  childrenStmts (c :: cs) = childStmts c ++ childrenStmts cs

pageStmts : PageSpec ev k -> List (Stmt ev)
pageStmts (KeysetSpec f a _) = [f.statement, a.statement]
pageStmts (BidirectionalSpec f a l b _) = [f.statement, a.statement, l.statement, b.statement]
pageStmts (PositionedSpec at) = [at.statement]

bodyStmts : BodySpec ev k -> List (Stmt ev)
bodyStmts b = b.prepared.statement :: childrenStmts b.children

gateStmts : CallGate ev -> List (Stmt ev)
gateStmts Ungated = []
gateStmts (GatedBy s) = [s]

refusalStmts : List (RefusalSpec ev k) -> List (Stmt ev)
refusalStmts = concatMap (\r => case r.violating of
  ViolatingColumn _ => []
  ViolatingPeriod _ => []
  ViolatingFromDetail => []
  ViolatingFromRead sp => [sp.statement])

export
programStmtsFor : TotalMap UserName () -> ProgramSpec ev -> List (Stmt ev)
programStmtsFor roles p = gateStmts p.gate ++ case p.shape of
  ReadCase _ sp kids _ => sp.statement :: childrenStmts kids
  RoleReadCase _ calls =>
    concatMap (\(r, sp) => if memberMap r roles then [sp.statement] else []) (mapToList calls)
  PageCase form kids _ => pageStmts form ++ childrenStmts kids
  SnapshotCase bodies _ =>
    concatMap bodyStmts (forget bodies)
  RoleSnapshotCase _ calls =>
    concatMap (\(r, bodies) => if memberMap r roles then concatMap bodyStmts (forget bodies) else []) (mapToList calls)
  WriteCase rs _ _ _ _ calls =>
    let served = concatMap (\(r, sp) => if memberMap r roles then [sp.statement] else []) (mapToList calls) in
    if isNil served then [] else refusalStmts rs ++ served
  LoadCase _ rs _ _ calls =>
    let served = concatMap (\(r, sp) => if memberMap r roles then [sp.statement] else []) (mapToList calls) in
    if isNil served then [] else refusalStmts rs ++ served

dedupStmts : List (Stmt ev) -> List (Stmt ev)
dedupStmts = go emptyMap []
  where
    go : TotalMap SqlIdent () -> List (Stmt ev) -> List (Stmt ev) -> List (Stmt ev)
    go _ acc [] = reverse acc
    go seen acc (s :: ss) =
      let n = stmtName s in
      if memberMap n seen then go seen acc ss else go (insertMap n () seen) (s :: acc) ss

dummyTextForBuiltin : BuiltinType -> Maybe PgText
dummyTextForBuiltin TBool = Just (pgText "false")
dummyTextForBuiltin TInt2 = Just (pgText "0")
dummyTextForBuiltin TInt4 = Just (pgText "0")
dummyTextForBuiltin TInt8 = Just (pgText "0")
dummyTextForBuiltin TFloat4 = Just (pgText "0")
dummyTextForBuiltin TFloat8 = Just (pgText "0")
dummyTextForBuiltin TNumeric = Just (pgText "0")
dummyTextForBuiltin TMoney = Just (pgText "0")
dummyTextForBuiltin TXid8 = Just (pgText "0")
dummyTextForBuiltin TText = Just (pgText "")
dummyTextForBuiltin TBytea = Just (pgText "\\x")
dummyTextForBuiltin TUuid = Just (pgText "00000000-0000-0000-0000-000000000000")
dummyTextForBuiltin TDate = Just (pgText "2000-01-01")
dummyTextForBuiltin TTime = Just (pgText "00:00:00")
dummyTextForBuiltin TTimestamp = Just (pgText "2000-01-01 00:00:00")
dummyTextForBuiltin TTimestamptz = Just (pgText "2000-01-01 00:00:00+00")
dummyTextForBuiltin TInterval = Just (pgText "0")
dummyTextForBuiltin TJson = Just (pgText "{}")
dummyTextForBuiltin TJsonb = Just (pgText "{}")
dummyTextForBuiltin TInet = Just (pgText "0.0.0.0/32")
dummyTextForBuiltin TCidr = Just (pgText "0.0.0.0/32")
dummyTextForBuiltin TInt4Range = Just (pgText "[0,1)")
dummyTextForBuiltin TInt8Range = Just (pgText "[0,1)")
dummyTextForBuiltin TDateRange = Just (pgText "[2000-01-01,2000-01-02)")
dummyTextForBuiltin TTstzRange = Just (pgText "[\"2000-01-01 00:00:00+00\",\"2000-01-02 00:00:00+00\")")
dummyTextForBuiltin _ = Nothing

isTrivialCheck : NamedCheck -> Bool
isTrivialCheck (MkNamedCheck _ (ByteBoundCheck _)) = True
isTrivialCheck (MkNamedCheck _ NfcCheck) = True
isTrivialCheck (MkNamedCheck _ IntegralCheck) = True
isTrivialCheck _ = False

enumCodeOf : List NamedCheck -> Maybe Integer
enumCodeOf [] = Nothing
enumCodeOf (MkNamedCheck _ (PredCheck (EInList EDomainValue (ELit (LitInt c) ::: _))) :: _) = Just c
enumCodeOf (_ :: rest) = enumCodeOf rest

exactBytesOf : List NamedCheck -> Maybe Nat
exactBytesOf [] = Nothing
exactBytesOf (MkNamedCheck _ (ByteLengthCheck n) :: _) = Just n
exactBytesOf (_ :: rest) = exactBytesOf rest

isEnumOrTrivial : NamedCheck -> Bool
isEnumOrTrivial (MkNamedCheck _ (PredCheck (EInList EDomainValue (ELit (LitInt _) ::: _)))) = True
isEnumOrTrivial c = isTrivialCheck c

isByteLenOrTrivial : NamedCheck -> Bool
isByteLenOrTrivial (MkNamedCheck _ (ByteLengthCheck _)) = True
isByteLenOrTrivial c = isTrivialCheck c

checkedDummy : TextLit -> Maybe SqlLit
checkedDummy (IsTextLit l) = Just l
checkedDummy TextHasNul = Nothing

dummyOf : SqlType -> TotalMap QualIdent DomainObj -> Nat -> SqlType -> Maybe SqlLit
dummyOf target _ _ (TyBuiltin b) = map (LitTyped target) (dummyTextForBuiltin b)
dummyOf target _ _ (TyNumeric _ _) = Just (LitTyped target (pgText "0"))
-- Non-zero unit basis vector `[1,0,...]` so the verifier's dummy literal satisfies `NonZeroVectors`
-- (`CHECK ((v <=> v) < 1::float8)`) and never evaluates cosine distance on a zero vector.
dummyOf target _ _ (TyVector d) = case cast {to = Nat} d of
  Z => Nothing
  S n => checkedDummy (typedLit target ("[" ++ joinBy "," ("1" :: Data.List.replicate n "0") ++ "]"))
dummyOf target _ _ (TyArray _) = Just (LitTyped target (pgText "{}"))
dummyOf target _ Z (TyNamed _) = Nothing
dummyOf target doms (S fuel) (TyNamed q) = case lookupMap q doms of
  Missing => Nothing
  Found d =>
    if all isTrivialCheck d.checks then dummyOf target doms fuel d.base
    else case (all isEnumOrTrivial d.checks, enumCodeOf d.checks) of
      (True, Just c) => checkedDummy (typedLit target (show c))
      _ => case (d.base, all isByteLenOrTrivial d.checks, exactBytesOf d.checks) of
        (TyBuiltin TBytea, True, Just n) => checkedDummy (typedLit target ("\\x" ++ pack (Data.List.replicate (2 * n) '0')))
        _ => Nothing

dummyLit : TotalMap QualIdent DomainObj -> Nat -> SqlType -> Maybe SqlLit
dummyLit _ _ (TyArray t) = Just (LitEmptyArray t)
dummyLit _ _ (TyBuiltin TBool) = Just (LitBool False)
dummyLit _ _ (TyBuiltin TInt2) = Just (LitInt 0)
dummyLit _ _ (TyBuiltin TInt4) = Just (LitInt 0)
dummyLit _ _ (TyBuiltin TInt8) = Just (LitInt 0)
dummyLit _ _ (TyBuiltin TText) = Just (LitText (pgText ""))
dummyLit _ _ (TyBuiltin TBytea) = Just (LitBytes emptyBytes)
dummyLit _ _ (TyBuiltin TNumeric) = Just (LitNumeric False 0 0)
dummyLit _ _ (TyNumeric _ _) = Just (LitNumeric False 0 0)
dummyLit doms domCount t = dummyOf t doms domCount t

requiredScanJson : AdviceItem -> Maybe Json
requiredScanJson (IndexScanItem (MkAdviceTarget a _) ix) =
  Just (JObject [("Alias", JString (identText a)), ("Index Name", JString (identText ix.name)), ("Node Type", JString "Index Scan")])
requiredScanJson (IndexOnlyScanItem (MkAdviceTarget a _) ix) =
  Just (JObject [("Alias", JString (identText a)), ("Index Name", JString (identText ix.name)), ("Node Type", JString "Index Only Scan")])
requiredScanJson (BitmapHeapScanItem (MkAdviceTarget a _)) =
  Just (JObject [("Alias", JString (identText a)), ("Node Type", JString "Bitmap Heap Scan")])
requiredScanJson (TidScanItem (MkAdviceTarget a _)) =
  Just (JObject [("Alias", JString (identText a)), ("Node Type", JString "Tid Scan")])
requiredScanJson _ = Nothing

allowedSeqScanAlias : AdviceItem -> Maybe String
allowedSeqScanAlias (SeqScanItem (MkAdviceTarget a _)) = Just (identText a)
allowedSeqScanAlias _ = Nothing

dedupStrings : List String -> List String
dedupStrings = go []
  where
    go : List String -> List String -> List String
    go acc [] = reverse acc
    go acc (x :: xs) = if elem x acc then go acc xs else go (x :: acc) xs

internalCallInfo : Stmt ev -> Maybe (SqlIdent, SqlIdent)
internalCallInfo s = case stmtBody s of
  (_ ** BodySelect (MkSelectStmt [] (BodySingle (MkSelectCore SelectAll _ [FromInstalled (Internals _ fn) _ a _] NoWhere [] NoHaving)) [] NoLimit NoOffset)) =>
    Just (spell fn, a)
  _ => Nothing

rootNodeMember : Stmt ev -> List (String, Json)
rootNodeMember s = case stmtBody s of
  (_ ** BodySelect (MkSelectStmt _ _ _ (LimitExpr _) _)) => [("rootNodeType", JString "Limit")]
  _ => []

||| The expected plan specification for a statement, consumed by `R.kit.verdictOf`:
||| - `allowedSeqScans`: every relation alias explicitly advised as `SeqScanItem` (empty when no `Seq Scan` is allowed).
||| - `requiredScans`: every advised `Index Scan`, `Index Only Scan`, `Bitmap Heap Scan`, or `Tid Scan` across the whole
|||   statement (outermost query, CTEs, subqueries, joins, aggregates, and union arms), or the `Function Scan` of a
|||   write/load call statement.
||| - `rootNodeType`: `"Limit"` when the outermost query has a `LIMIT` clause.
export
expectedPlanJson : Stmt ev -> Json
expectedPlanJson s =
  let items = (stmtAdvice s).items
      reqFromAdvice = keepJust requiredScanJson items
      allowedSeq = map JString (dedupStrings (keepJust allowedSeqScanAlias items))
      reqScans = case (isNil items, internalCallInfo s) of
        (True, Just (fn, a)) =>
          [JObject [("Alias", JString (identText a)), ("Function Name", JString (identText fn)), ("Node Type", JString "Function Scan")]]
        _ => reqFromAdvice in
  JObject ([("allowedSeqScans", JArray allowedSeq), ("requiredScans", JArray reqScans)] ++ rootNodeMember s)

isVerifiableStmt : Stmt ev -> Bool
isVerifiableStmt s = case (isNil (stmtAdvice s).items, internalCallInfo s) of
  (False, _) => True
  (True, Just _) => True
  (True, Nothing) => False

export
verifyCasesOf : TotalMap QualIdent DomainObj -> Nat -> List UserName -> List (ProgramSpec ev) -> List VerifyCase
verifyCasesOf doms domCount roles ps =
  let roleSet = foldl (\m, r => insertMap r () m) emptyMap roles in
  keepJust one (dedupStmts (concatMap (programStmtsFor roleSet) ps))
  where
    one : Stmt ev -> Maybe VerifyCase
    one s = if not (isVerifiableStmt s) then Nothing else case traverse (dummyLit doms domCount) (stmtParams s) of
      Nothing => Nothing
      Just lits => case verifyCase s lits (expectedPlanJson s) of
        CaseOk vc => Just vc
        ArgumentsDiffer _ _ => Nothing

-- JS-only declarations for `contractIdOf` (`printTs Js` discards every TypeScript type annotation in `DConst` and
-- `EGuard`, so building `programType` / `domainType` here would be dead work).
contractDeclsOf : List (ProgramSpec ev) -> List1 SqlIdent -> Outcome (List TsDecl)
contractDeclsOf ps logins =
  let loginNames = map identText logins in
  andThen (moduleRefinements ps []) (\refs =>
    let gs = concatMap (\(d, _) => case pattern d of { Pattern _ => [DLocal (guardName d) (EGuard TNever)]; NoPattern => [] }) refs in
    mapOutcome (\ds => DImport Runtime :: gs ++ ds)
      (gatherAll (\p => andThen (exportedName (exportName p)) (\n => mapOutcome (DConst n TNever . frozen . EObject) (programMembers p loginNames))) ps))

||| Each declared login of an installation as the module states it: its Login (mkLogin, its contract id the content
||| address of what it serves), each role's claims (its principal's slice: the edge sets them per call in the prologue,
||| so only a login role, whose calls are compiled programs, carries claims; a psql login reads claim-bound rows through
||| entries taking them as arguments, Ddl.Reader), and its verifier's cases (every planned read, page and snapshot
||| statement the login serves). A role is its principal's, so
||| each role's claims are its principal's, carried beside it in the login's role order (Program.alongRoles), never
||| looked up again by the role's name. `wireOfClaim` is a claim's wire by its declared type (Lower.Program's wires);
||| `admissionOf` a role's admission of the programs it serves, by its principal's name (Lower.Program.roleAdmissionOf),
||| carried beside each role likewise.
export
loginSpecsOf : AdviceMode -> (cs : CheckedSchema) -> CheckedPolicies cs -> (ClaimSpec (rosterOf (envOf cs)) -> Outcome ClaimWire) -> List DomainObj -> List (ProgramSpec ev)
            -> (IdentName -> Outcome RoleAdmission) -> Outcome (List LoginSpec)
loginSpecsOf advice cs cp wireOfClaim domains programs admissionOf =
  let root = schemaRoot (envOf cs)
      vkey = verifierLockKeyOf root
      dchecks = domainChecksOf domains
      domMap = foldl (\m, d => insertWithMap (\_, old => old) d.name d m) emptyMap domains
      domCount = length domains
      zeroCid = sha256 emptyBytes
      allLoginRoles = foldl (\m, l => foldl (\acc, p => insertMap (declName (envOf cs) p).name () acc) m (neToList (loginPrincipals cs l)))
                            emptyMap (declarations (envOf cs) KLogin)
      loginPrograms = concatMap (\p => case programForRoles allLoginRoles p of { Found p' => [p']; Missing => [] }) programs in
  traverseO (login root vkey dchecks domMap domCount zeroCid loginPrograms) (declarations (envOf cs) KLogin)
  where
    -- A principal's role (named for it) and its claims.
    held : JsonPath -> Decl (envOf cs) KPrincipal -> Outcome (IdentName, RoleClaimSet)
    held at p = let r = declIdent (envOf cs) p in mapOutcome (\c => (r, c)) (principalClaimsOf cs wireOfClaim p)

    login : RootName -> Int64 -> List DomainCheck -> TotalMap QualIdent DomainObj -> Nat -> Digest -> List (ProgramSpec ev) -> Decl (envOf cs) KLogin -> Outcome LoginSpec
    login root vkey dchecks domMap domCount zeroCid loginPrograms l =
      let at = declAt (envOf cs) l
          principals = neToList (loginPrincipals cs l)
          names = map (\p => (declName (envOf cs) p).name) principals
          programs' = programsOfPrincipals names loginPrograms
          u = declIdent (envOf cs) l
          conns = loginConnections cs l
          loadConns : Bits32
          loadConns = if any isLoad programs' then cast conns.value else 0
          sla = loginSlaMillis cs l in
        andThen (traverseO (held at) principals) (\hs =>
        let roleIdents = map fst hs
            cases = verifyCasesOf domMap domCount (map identUser roleIdents) programs'
            draftDecl = MkLoginDecl u (digestHex zeroCid) zeroCid conns loadConns sla vkey dchecks cases roleIdents
            draft = mkLogin advice root draftDecl
            contracts = map (principalContract cp) principals in
        -- A login's contract states its programs as it serves them (its own name their logins), so another login
        -- coming to serve one of them leaves this login's contract as it was.
        andThen (contractDeclsOf programs' (draft.name ::: [])) (\decls =>
          let cid = contractIdOf decls draft contracts in
          andThen (admissionsAlong hs) (\as =>
          Done (finish (MkLoginDecl u (digestHex cid) cid conns loadConns sla vkey dchecks cases (map fst hs)) (seconds hs) as))))
      where
        -- Build the final LoginSpec from one shared `LoginDecl` without recomputing `verifyCasesOf`.
        finish : (d : LoginDecl) -> Vect (length d.roles) RoleClaimSet -> Vect (length d.roles) RoleAdmission -> LoginSpec
        finish d cs' as' = MkLoginSpec (mkLogin advice root d) (alongRoles advice root d cs') (alongRoles advice root d as')
        -- Each role's admission, in the roles' order.
        admissionsAlong : (xs : List (IdentName, RoleClaimSet)) -> Outcome (Vect (length (map Builtin.fst xs)) RoleAdmission)
        admissionsAlong [] = Done []
        admissionsAlong ((r, _) :: xs) = andThen (admissionOf r) (\a => mapOutcome (a ::) (admissionsAlong xs))

