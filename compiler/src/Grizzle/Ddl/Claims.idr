||| The installation's claim accessors: one STABLE, fail-closed SQL function per claim a principal holds and side,
||| reading the claims setting its side's roles carry (`cr__<claims>__<field>` over grizzle_r.claims for read roles,
||| `cw__<claims>__<field>` over grizzle_w.claims for writer roles), each callable by exactly the roles of the principals
||| that hold it (Check.Claims.principalSlice). An accessor casts the claim's member of the setting to the claim's own
||| NOT NULL domain (`cd__<claims>__<field>` over the claim's declared type, whatever that type is), so a setting
||| missing, empty or lacking the member raises: a missing claim never reads as no restriction, and the author declares
||| no domain for it. A claim-bound policy compares its column with its side's accessor (Ddl.Access).
module Grizzle.Ddl.Claims

import Data.List
import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
import Grizzle.Refusal
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Scalar.Sql
import Grizzle.Logical.Claim
import Grizzle.Ddl.Role
import Grizzle.Ddl.Object
import Grizzle.Ddl.Functions
import Grizzle.Ddl.Function
import Grizzle.Check.Catalogue
import Grizzle.Schema.Env
import Grizzle.Schema.Names
import Grizzle.Check.Claims

%default total

ice : Fault -> Outcome a
ice f = Internal (MkIce InDdlClaims f)

||| A claim's accessor on one side, in the installation's internals schema.
export
accessorName : RootName -> ClaimSide -> (ClaimSpec r) -> QualIdent
accessorName root side c = spellIn (InternalsSchema root) (ClaimAccessor side (claimClaims c) (claimField c))

||| A claim's NOT NULL domain, in the installation's internals schema.
export
domainName : RootName -> (ClaimSpec r) -> QualIdent
domainName root c = spellIn (InternalsSchema root) (ClaimDomain (claimClaims c) (claimField c))

settingOf : ClaimSide -> Setting
settingOf ReaderClaims = ClaimsRead
settingOf WriterClaims = ClaimsWrite

||| A claim's accessor call on one side: what a claim-bound policy compares its column with.
export
accessorCall : {0 ar : Nat} -> RootName -> ClaimSide -> (ClaimSpec r) -> SqlExpr ar NotNull
accessorCall root side c = EFnCall (Installed (Internals root (ClaimAccessor side (claimClaims c) (claimField c)))) []

-- A claim's domain: NOT NULL over its declared type's SQL type (a domain over a refinement's own domain keeps that
-- domain's checks).
claimDomain : RosterSpell r -> SqlNames -> ClaimSpec r -> DomainObj
claimDomain sp names c = MkDomainObj (domainName names.root c) (sqlTypeOf sp names (claimType c)) []

||| A claim's typed extraction expression on one claims side: `jsonb_extract_path_text(current_setting('<setting>')::jsonb,
||| '<member>')::<domain>` (casting to the NOT NULL claim domain when present in every arm, or to its base type when
||| carried by only some arms so an absent arm evaluates to NULL and fails closed). Shared by `accessorSpec` and
||| `PolicyReaderRole` roster helper functions (Ddl.Access).
export
accessorExpr : RosterSpell r -> SqlNames -> ClaimSide -> (ClaimSpec r) -> Outcome (SqlExpr 0 NotNull)
accessorExpr sp names side c = case textLit (claimMember c) of
  IsTextLit member =>
    let domain = case claimPresence c of
          InEveryArm => TyNamed (domainName names.root c)
          ArmName => TyNamed (domainName names.root c)
          InArms _ => sqlTypeOf sp names (claimBase c) in
    Done (ECast (EFnCall (Catalog FnJsonbExtractPathText)
                   [ECast (ECurrentSetting (settingOf side)) (TyBuiltin TJsonb), ELit member]) domain)
  TextHasNul => ice (Unadmitted (AdmittedNul WholeInstallation))

-- An accessor's spec: `SELECT (jsonb_extract_path_text(current_setting('<setting>')::jsonb, '<member>'))::<domain>`.
-- A claim some arms carry only casts to its base type instead: outside its arms the member is absent and the accessor
-- holds no value, so the `=` conjunct reading it (the only place one may stand, Check.Claims.armSafeLeaves) is false.
accessorSpec : RosterSpell r -> SqlNames -> ClaimSide -> (ClaimSpec r) -> Outcome AccessorSpec
accessorSpec sp names side c =
  let domain = case claimPresence c of
        InEveryArm => TyNamed (domainName names.root c)
        ArmName => TyNamed (domainName names.root c)
        InArms _ => sqlTypeOf sp names (claimBase c) in
  mapOutcome (\value =>
    let body = MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (singleton (SelectExpr value DerivedLabel)) [] NoWhere [] NoHaving))
                 [] NoLimit NoOffset in
    MkAccessorSpec (accessorName names.root side c) domain body) (accessorExpr sp names side c)

||| Every claim a principal holds, with the principal.
export
heldBy : (s : CheckedSchema) -> List ((ClaimSpec (rosterOf (envOf s))), DeclPath)
heldBy s = concatMap one (declarations (envOf s) KPrincipal)
  where
    one : Decl (envOf s) KPrincipal -> List ((ClaimSpec (rosterOf (envOf s))), DeclPath)
    one p = case principalSlice s p of
      Anonymous => []
      Authenticated hs => map (\h => (heldSpec s h, declPath (envOf s) p)) (neToList hs)

-- Each claim once, with every principal holding it, in first-held order.
grouped : {0 r : Roster} -> List ((ClaimSpec r), DeclPath) -> List ((ClaimSpec r), List DeclPath)
grouped = foldl add []
  where
    add : List ((ClaimSpec r), List DeclPath) -> ((ClaimSpec r), DeclPath) -> List ((ClaimSpec r), List DeclPath)
    add [] (c, p) = [(c, [p])]
    add ((d, ps) :: rest) (c, p) = if d == c then (d, ps ++ [p]) :: rest else (d, ps) :: add rest (c, p)

||| Whether any read of the installation is gated (Check.Program's readGates): then the read gate function stands beside
||| the accessors.
public export
data ReadGates = NoReadGated | SomeReadGated

||| Every claim accessor of the installation: for each claim a principal holds, its NOT NULL domain, its reader accessor
||| callable by the read roles of exactly the principals holding it, and its writer accessor callable by their writer
||| roles; and USAGE on the internals schema, where the domains and accessors stand, to each of those roles once.
export
claimAccessors : (s : CheckedSchema) -> SqlNames -> DdlRoles -> ReadGates -> Outcome (List (DbObject ev))
claimAccessors s names roles gated =
  let claims = grouped (heldBy s) in
  andThen (gatherAll one claims) $ \fns =>
  andThen (holderRoles (nubPaths [] (concatMap snd claims))) $ \rs =>
  let internals = spell (InternalsSchema names.root) in
  Done (map (\(c, _) => DbDomain (claimDomain (spellerOf (rosterNames (envOf s))) names c)) claims
        ++ concatMap (\(r, w) => [DbGrant ReadRole (GrantUsage internals r), DbGrant WriterRole (GrantUsage internals w)]) rs
        ++ concat fns
        ++ gateFunction (map fst rs))
  where
    -- The read gate function (Ddl.Function.mintGate), callable by every claim-holding read role: a gated read's
    -- principal holds the claims its gates read (its binding's ClaimsCovered), so its read role is among them.
    gateFunction : List (RoleRef ReadRole) -> List (DbObject ev)
    gateFunction readers = case gated of
      NoReadGated => []
      SomeReadGated => [DbFunction (mintGate (spellIn (InternalsSchema names.root) (Fixed GateFn)) readers)]
    holderRoles : List DeclPath -> Outcome (List (RoleRef ReadRole, RoleRef WriterRole))
    holderRoles = gatherAll (\p => case rolesOf roles p of
      Found rs => Done rs
      Missing => ice (Missed (LookupMember MPrincipal (SubjectDecl p))))
    nubPaths : List DeclPath -> List DeclPath -> List DeclPath
    nubPaths _ [] = []
    nubPaths seen (p :: ps) = if elem p seen then nubPaths seen ps else p :: nubPaths (p :: seen) ps
    internalsOwner : RoleRef InternalsRole
    internalsOwner = roleRef (MkRoleObj (spell (InternalsRole names.root)) InternalsRole ())
    one : (ClaimSpec (rosterOf (envOf s)), List DeclPath) -> Outcome (List (DbObject ev))
    one (c, ps) =
      andThen (holderRoles ps) $ \rs =>
      andThen (accessorSpec (spellerOf (rosterNames (envOf s))) names ReaderClaims c) $ \r =>
      mapOutcome (\w => [readAccessor r (map fst rs), writeAccessor w (map snd rs) internalsOwner]) (accessorSpec (spellerOf (rosterNames (envOf s))) names WriterClaims c)
