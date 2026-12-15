||| The catalogue's access proofs (architecture 2.12): the principals' views, every program proved for every principal
||| serving it, and every endpoint proved for its one principal. An endpoint's proof is built from the program proofs
||| alone: it exists only when every program the endpoint serves, in its members' order, holds a proof for the
||| endpoint's principal against the same views (each ReadsWithin, and for a write ChangesWithin and
||| ErrorChannelWithin, indexed by that principal and program), and, for an MCP endpoint whose apps may only read,
||| every app-callable tool's program is a read. A principal-specific endpoint therefore serves nothing its principal's
||| proofs do not cover, and no proof of one principal or program stands for another's.
module Grizzle.Access.Endpoint

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Logical.Build
import Grizzle.Check.Schema
import Grizzle.Check.Access
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Scalar.Registry
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Logical.Program
import Grizzle.Logical.Build
import Grizzle.Logical.Write
import Grizzle.Check.Schema
import Grizzle.Check.Catalogue
import Grizzle.Schema.Env
import Grizzle.Schema.Names
import Grizzle.Check.Access
import Grizzle.Check.Program
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Analysis.Entails
import Grizzle.Analysis.Storage
import Grizzle.Analysis.Storage.Decide
import Grizzle.Access.Views
import Grizzle.Access.Program
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Access.ReadWrite
import Grizzle.Access.Terms
import public Grizzle.Access.Privileges
import Grizzle.Logical.Rel
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

%default total

||| A program proved for one principal, at the program's own reference.
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
record ProvedProgram (0 views : PolicyViews) where
=======
record ProvedProgram {0 r : Roster} (0 views : (PolicyViews r)) where
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
record ProvedProgram {0 r : Roster} (0 views : (PolicyViews r)) where
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
record ProvedProgram {0 r : Roster} (0 views : (PolicyViews r)) where
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
record ProvedProgram {0 r : Roster} (0 views : (PolicyViews r)) where
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  constructor MkProvedProgram
  principal : DeclPath
  ref : ProgramRef
  access : ProgramAccess views principal ref

||| An endpoint whose every program, in its members' order, is proved for its principal. Minted by `proveEndpoint`
||| alone, from the program proofs.
export
data EndpointProof : (endpoint : DeclPath) -> (principal : DeclPath) -> (0 programs : List ProgramRef) -> Type where
  MkEndpointProof : EndpointProof endpoint principal programs

||| Every app-callable tool of an MCP endpoint whose apps may only read serves a read. Minted by `proveEndpoint` alone.
export
data AppsRead : (endpoint : DeclPath) -> Type where
  MkAppsRead : AppsRead endpoint

||| What an MCP endpoint's apps may call.
public export
data McpApps : (endpoint : DeclPath) -> Type where
  AppsReadsOnly : (0 ok : AppsRead e) -> McpApps e
  AppsReadsAndWrites : McpApps e

||| An endpoint's kind as proved: HTTP routes, or MCP tools with what their apps may call.
public export
data EndpointApps : (endpoint : DeclPath) -> Type where
  HttpRoutes : EndpointApps e
  McpTools : McpApps e -> EndpointApps e

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| An endpoint proved for its principal: the programs it serves (their references, in its members' order), its proof
||| and its apps. Built by `proveEndpoint` alone (no caller pairs one endpoint's apps with another's proof), read through
||| its accessors.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| One login's part of an endpoint proved for its principal: the login its calls run on, the programs it serves there
||| (their references, in its members' order), its proof and its apps. An HTTP endpoint is one; an MCP door one per
||| principal it serves on each login, a call running on the one its caller's claims select. Built by `proveEndpoint`
||| alone (no caller pairs one endpoint's apps with another's proof), read through its accessors.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export
record ProvedEndpoint where
  constructor MkProvedEndpoint
  endpoint : DeclPath
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
  login : DeclPath
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  login : DeclPath
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  login : DeclPath
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  login : DeclPath
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  principal : DeclPath
  programs : List ProgramRef
  0 endpointProof : EndpointProof endpoint principal programs
  apps : EndpointApps endpoint

export
provedEndpointPath : ProvedEndpoint -> DeclPath
provedEndpointPath = endpoint

export
provedEndpointPrincipal : ProvedEndpoint -> DeclPath
provedEndpointPrincipal = principal

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The login this part of the endpoint runs its calls on.
export
provedEndpointLogin : ProvedEndpoint -> DeclPath
provedEndpointLogin = login

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export
provedEndpointPrograms : ProvedEndpoint -> List ProgramRef
provedEndpointPrograms = programs

||| The endpoint's proof, erased: what Emit.Http's EndpointRoutes holds at quantity 0.
export
0 provedEndpointProof : (pe : ProvedEndpoint) -> EndpointProof (provedEndpointPath pe) (provedEndpointPrincipal pe) (provedEndpointPrograms pe)
provedEndpointProof pe = pe.endpointProof

export
provedEndpointApps : (pe : ProvedEndpoint) -> EndpointApps (provedEndpointPath pe)
provedEndpointApps pe = pe.apps

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| Every proof the lowerings and emitters take. Built only by `proveAccess`.
export
record AccessProofs where
  constructor MkAccessProofs
  accessViews : PolicyViews
  programs : TotalMap DeclPath (List (ProvedProgram accessViews))
  endpoints : List ProvedEndpoint

||| Every endpoint proved for its principal.
export
provedEndpoints : AccessProofs -> List ProvedEndpoint
provedEndpoints = endpoints

export
proofViews : AccessProofs -> PolicyViews
proofViews = accessViews

||| Every principal's proof of one program, by the program's path (one function per principal for a write).
public export
data ProofsOf : (0 views : PolicyViews) -> Type where
  ||| The program's proofs, one per principal serving it (none for a program no principal serves).
  ProvedFor : List (ProvedProgram views) -> ProofsOf views
  ||| The path names no program of the catalogue: the caller's bug (an ICE).
  NoSuchProgram : ProofsOf views

export
provedFor : (ap : AccessProofs) -> DeclPath -> ProofsOf ap.accessViews
provedFor ap path = case lookupMap path ap.programs of
  Found ps => ProvedFor ps
  Missing => NoSuchProgram

||| One program for every principal serving it.
proveProgram : CheckedSchema -> CheckedPolicies -> (views : PolicyViews) -> LogicalSet -> LogicalProgram ->
               Outcome (DeclPath, List (ProvedProgram views))
proveProgram cs cp views ls prog =
  mapOutcome (\ps => (programPath prog, ps))
    (gatherAll (\p => mapOutcome (MkProvedProgram p (refOf prog)) (proveFor cs cp views p prog)) (programPrincipals ls prog))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A read with the proof of every principal serving it (at least one), keyed by the read's reference: what the planner
||| plans, so a statement is paired with its own read's proofs by construction. Built by `proveAccess` alone.
export
record ProvedRead {0 r : Roster} (0 views : (PolicyViews r)) where
  constructor MkProvedRead
  read : (ReadIR r)
  ref : ProgramRef
  proofs : NonEmpty (ReadProof views ref)

export
provedReadIR : ProvedRead {r} v -> ReadIR r
provedReadIR = (.read)

export
provedReadRef : ProvedRead v -> ProgramRef
provedReadRef = (.ref)

export
provedReadProofs : (r : ProvedRead v) -> NonEmpty (ReadProof v (provedReadRef r))
provedReadProofs r = r.proofs

||| A write with the proofs of every principal serving it (at least one), keyed by the write's reference: what its
||| lowering takes, so a write function is paired with its own write's proofs by construction. Built by `proveAccess`
||| alone.
export
record ProvedWrite {0 r : Roster} (0 views : (PolicyViews r)) where
  constructor MkProvedWrite
  write : (WriteIR r)
  ref : ProgramRef
  proofs : NonEmpty (WriteProof views ref)

export
provedWriteIR : ProvedWrite {r} v -> WriteIR r
provedWriteIR = (.write)

export
provedWriteRef : ProvedWrite v -> ProgramRef
provedWriteRef = (.ref)

export
provedWriteProofs : (w : ProvedWrite v) -> NonEmpty (WriteProof v (provedWriteRef w))
provedWriteProofs w = w.proofs

||| Every proof the lowerings and emitters take. Built only by `proveAccess`.
export
record AccessProofs (0 r : Roster) where
  constructor MkAccessProofs
  accessViews : (PolicyViews r)
  programs : TotalMap DeclPath (List (ProvedProgram accessViews))
  reads : List (ProvedRead accessViews)
  writes : List (ProvedWrite accessViews)
  endpoints : List ProvedEndpoint
  ||| Every principal's privileges, derived from the touches of the programs it serves (Access.Privileges).
  privileges : DerivedPrivileges


||| Every endpoint proved for its principal.
export
provedEndpoints : (AccessProofs r) -> List ProvedEndpoint
provedEndpoints = endpoints

export
proofViews : (AccessProofs r) -> (PolicyViews r)
proofViews = accessViews

||| Every principal's derived privileges (Ddl.Access prints its grants from them).
export
proofPrivileges : (AccessProofs r) -> DerivedPrivileges
proofPrivileges = (.privileges)

||| Every read of the catalogue with its principals' proofs, in the catalogue's program order.
export
provedReads : (ap : (AccessProofs r)) -> List (ProvedRead (proofViews ap))
provedReads ap = ap.reads

||| Every write of the catalogue with its principals' proofs, in the catalogue's program order.
export
provedWrites : (ap : (AccessProofs r)) -> List (ProvedWrite (proofViews ap))
provedWrites ap = ap.writes

||| One program for every principal serving it: a read as its ProvedRead, a write as its ProvedWrite, each answered for
||| at least one principal (a program no principal serves is refused by name).
data Proved : (0 views : (PolicyViews r)) -> Type where
  ProvedReadOf : ProvedRead views -> Proved views
  ProvedWriteOf : ProvedWrite views -> Proved views

provedEntry : Proved views -> (DeclPath, List (ProvedProgram views))
provedEntry (ProvedWriteOf w) =
  (w.ref.path, map (\wp => MkProvedProgram (writePrincipal wp) w.ref (writeAccess wp)) (neToList w.proofs))
provedEntry (ProvedReadOf r) =
  (r.ref.path, map (\rp => MkProvedProgram (readPrincipal rp) r.ref (readAccess rp)) (neToList r.proofs))

||| Whether a type reaches a refinement: the refinement itself, a range over it, or a sum an arm of which carries a field
||| reaching it (each sum walked once along a path, so a sum reaching itself ends).
reachesRefinement : (e : SchemaEnv) -> Slot (rosterOf e) KRefinement -> ScalarTy (rosterOf e) -> Bool
reachesRefinement e d = go (declarationCount e KSum) []
  where
    go : Nat -> List (Slot (rosterOf e) KSum) -> ScalarTy (rosterOf e) -> Bool
    go _ _ (TyRefinement d') = d == d'
    go _ _ (TyRange (RangeRefined d' _ _)) = d == d'
    go (S k) seen (TySum s) =
      if elem s seen then False
      else any (\(_, fs) => any (\(_, ft) => go k (s :: seen) ft) fs) (neToList (sumArms e (MkDecl s)))
    go _ _ _ = False

||| A program served under a scope takes no parameter reaching the scope's refinement (a scalar of it, a rows parameter's
||| attribute of it, a range over it, a sum carrying it): the scoped attribute is pinned only from the claim, directly or
||| through the scope's mapping, so no caller can state another subject's value, and nothing is dropped or refused at run
||| time. Each such parameter is refused at its node, once per serving principal scoped by the refinement.
scopedParameters : (cs : CheckedSchema) -> List (SomeScope cs) -> ServedProgram (rosterOf (envOf cs)) -> Outcome ()
scopedParameters cs scopes (MkServed prog who) = allOf (concatMap one scopes)
  where
    params : List (ParamSpec (rosterOf (envOf cs)))
    params = case prog of
      ReadLogical ir => ir.readParams
      WriteLogical ir => ir.params
    reaches : Slot (rosterOf (envOf cs)) KRefinement -> ParamSpec (rosterOf (envOf cs)) -> Bool
    reaches d (ScalarParam _ t) = reachesRefinement (envOf cs) d t
    reaches d (RowsParam _ h) = any (reachesRefinement (envOf cs) d . attributeTy) (attributes h)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    nameOf : ParamSpec (rosterOf (envOf cs)) -> String
    nameOf (ScalarParam n _) = n
    nameOf (RowsParam n _) = n
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    one : SomeScope cs -> List (Outcome ())
    one sc =
      let p = declPath (envOf cs) sc.principal
          d = scopeRefinement sc.scope in
      if not (elem p who) then []
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      else map (\(j, ps) => refuse (MkSite p (programPath prog) (programAt prog ++ [AtKey "params", AtIndex j]))
                                    (ParameterOfScope (declName (envOf cs) d) (nameOf ps)))
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      else map (\(j, ps) => case paramNameOf ps of
                 IsName n => refuse (MkSite p (programPath prog) (programAt prog ++ [AtKey "params", AtIndex j]))
                                    (ParameterOfScope (declName (envOf cs) d) n)
                 EmptyName => Internal (MkIce InAccessEndpoint (Unadmitted (AdmittedName (SubjectDecl (programPath prog))))))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
               (filter (\(_, ps) => reaches d.declSlot ps) (zip [0 .. length params] params))

provedOf : (cs : CheckedSchema) -> (views : PolicyViews (rosterOf (envOf cs))) -> ServedProgram (rosterOf (envOf cs)) -> Outcome (Proved views)
provedOf cs views (MkServed (ReadLogical ir) who) =
  andThen (gatherAll (\p => proveReadFor cs views p ir) who) $ \ps => case ps of
    (p :: rest) => Done (ProvedReadOf (MkProvedRead ir (refOf (spellerOf (rosterNames (envOf cs))) (ReadLogical ir)) (MkNonEmpty p rest)))
    [] => Refused (MkNonEmpty (MkRefusal (InDescription (programAt (ReadLogical ir))) (NotImplemented ReadNoPrincipalServes)) [])
provedOf cs views (MkServed (WriteLogical ir) who) =
  andThen (gatherAll (\p => proveWriteFor cs views p ir) who) $ \ps => case ps of
    (p :: rest) => Done (ProvedWriteOf (MkProvedWrite ir (refOf (spellerOf (rosterNames (envOf cs))) (WriteLogical ir)) (MkNonEmpty p rest)))
    [] => Refused (MkNonEmpty (MkRefusal (InDescription (programAt (WriteLogical ir))) (NotImplemented WriteNoPrincipalServes)) [])

||| One served program proved for every principal serving it, beside its parameters' scope check, every refusal gathered.
proveProgram : (cs : CheckedSchema) -> List (SomeScope cs) -> (views : PolicyViews (rosterOf (envOf cs))) -> ServedProgram (rosterOf (envOf cs)) -> Outcome (Proved views)
proveProgram cs scopes views served = mapOutcome snd (both (scopedParameters cs scopes served) (provedOf cs views served))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- The program proof of `path` for `principal`, among a catalogue's.
proofFor : TotalMap DeclPath (List (ProvedProgram views)) -> DeclPath -> DeclPath -> Lookup (ProvedProgram views)
proofFor proved principal path = case lookupMap path proved of
  Found ps => findFirst (\pp => pp.principal == principal) ps
  Missing => Missing

isWrite : ProgramAccess vs p ref -> Bool
isWrite access = case payloadOf access of
  ReadPayload _ => False
  WritePayload _ _ => True

||| One endpoint proved for its principal from the program proofs, or its refusal: an app-callable tool whose program
||| writes under apps that may only read is refused (AppToolWrites, at the tool's program); a program with no proof for
||| the endpoint's principal is the pipeline's bug (Check.Access admitted only programs the principal serves, and every
||| such program was proved for it or refused before this).
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
proveEndpoint : TotalMap DeclPath (List (ProvedProgram views)) -> CheckedEndpoint -> Outcome ProvedEndpoint
proveEndpoint proved e =
  let ep = checkedEndpointPath e
      pr = checkedEndpointPrincipal e in
  andThen (gatherAll (member pr) (neToList (checkedEndpointMembers e))) $ \members =>
  andThen (appsOf ep (checkedEndpointKind e) members) $ \apps =>
  Done (MkProvedEndpoint ep pr (map (\(pp, _) => pp.ref) members) MkEndpointProof apps)
  where
    member : DeclPath -> EndpointMember -> Outcome (ProvedProgram views, EndpointUse)
    member pr m = case proofFor proved pr m.memberProgram of
      Found pp => Done (pp, m.memberUse)
      Missing => Internal (MkIce "an endpoint's program has no proof for the endpoint's principal")
    appsOf : (ep : DeclPath) -> EndpointKind -> List (ProvedProgram views, EndpointUse) -> Outcome (EndpointApps ep)
    appsOf _ HttpEndpoint _ = Done HttpRoutes
    appsOf _ (McpEndpoint Desc.Ast.AppsReadsAndWrites) _ = Done (McpTools Endpoint.AppsReadsAndWrites)
    appsOf ep (McpEndpoint Desc.Ast.AppsReads) ms =
      case filter (\(pp, use) => case use of { AppTool => isWrite pp.access; _ => False }) ms of
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
proveEndpoint : {s : CheckedSchema} -> {pol : CheckedPolicies s} -> {progs : AdmittedPrograms s}
             -> TotalMap DeclPath (List (ProvedProgram views)) -> CheckedEndpoint s pol progs -> Outcome (List ProvedEndpoint)
proveEndpoint proved e = gatherAll slice (neToList (endpointSlices e))
  where
    programPath : BoundProgram s progs -> DeclPath
    programPath (BoundQuery q) = declPath (envOf s) (queryDecl q)
    programPath (BoundWrite w) = declPath (envOf s) (writeDecl w)
    member : (Binding s pol progs, EndpointUse) -> Outcome (ProvedProgram views, EndpointUse)
    member (b, use) = case proofFor proved (declPath (envOf s) (bindingPrincipal b)) (programPath (bindingProgram b)) of
      Found pp => Done (pp, use)
      Missing => Internal (MkIce InAccessEndpoint (Missed (LookupMember MProof (SubjectDecl (programPath (bindingProgram b))))))
    appsOf : (ep : DeclPath) -> DeclPath -> EndpointKind -> List (ProvedProgram views, EndpointUse) -> Outcome (EndpointApps ep)
    appsOf _ _ HttpEndpoint _ = Done HttpRoutes
    appsOf _ _ McpReadsAndWrites _ = Done (McpTools Endpoint.AppsReadsAndWrites)
    appsOf ep pr McpReadsOnly ms =
      case filter (\(pp, use) => case use of { AppTool => isWrite pp.access; RouteUse => False; ModelTool => False }) ms of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        [] => Done (McpTools (AppsReadsOnly MkAppsRead))
        ((pp, _) :: rest) =>
          Refused (MkNonEmpty (refusalOf pp) (map (\(q, _) => refusalOf q) rest))
      where
        refusalOf : ProvedProgram views -> Refusal
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
        refusalOf pp = MkRefusal (InDescription (checkedEndpointAt e))
                         (AccessRefused (checkedEndpointPrincipal e) pp.ref.path (AppToolWrites pp.ref.path))

||| The access proofs of a whole catalogue: the views, then every program for every principal serving it, then every
||| endpoint from those proofs, every refusal gathered. A maintenance write of a stored relation is a write no
||| principal's grant covers and this cut does not prove: refused, so none runs unproved.
export
proveAccess : CheckedSchema -> CheckedPolicies -> ConstraintPlans -> StoragePlan -> LogicalSet -> Outcome AccessProofs
proveAccess cs cp _ sp ls =
  andThen (both (buildViews cp ls) (noMaintenance sp.maintenance)) $ \(views, _) =>
  andThen (mapOutcome mapFromList (gatherAll (proveProgram cs cp views ls) (logicalPrograms ls))) $ \proved =>
  mapOutcome (MkAccessProofs views proved)
    (gatherAll (proveEndpoint proved) (bindingEndpoints (bindingsOf ls)))
  where
    noMaintenance : List (DeclPath, m) -> Outcome ()
    noMaintenance [] = Done ()
    noMaintenance (_ :: _) =
      Refused (MkNonEmpty (MkRefusal (InDescription []) (NotImplemented "a stored relation's maintenance write (its access proof)")) [])
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        refusalOf pp = MkRefusal (InDescription (declAt (envOf s) (endpointDecl e)))
                         (AccessRefused pr pp.ref.path (AppToolWrites pp.ref.path))
    -- one slice: each member's program proved for the slice's principal, the apps' reads checked
    slice : EndpointSlice s pol progs -> Outcome ProvedEndpoint
    slice sl =
      let ep = declPath (envOf s) (endpointDecl e)
          pr = declPath (envOf s) sl.principal in
      andThen (gatherAll member (neToList sl.members)) $ \members =>
      andThen (appsOf ep pr (endpointKind e) members) $ \apps =>
      Done (MkProvedEndpoint ep (declPath (envOf s) sl.login) pr (map (\(pp, _) => pp.ref) members) MkEndpointProof apps)

||| A Read policy on a derived relation is implied where the principal's base grants read its body: the body proved read
||| within them (Access.Terms.readingWith, the reads proof every program takes), refused at the policy's node otherwise.
export
impliedByBase : (ls : LogicalSet) -> DeclPath -> (QualName -> ReadGrant (SetRoster ls)) -> QualName -> JsonPath -> Outcome ()
impliedByBase ls p grants q at = case findFirst (\r => relationName r == q) (derivedRelations ls) of
  Found r => case relDefinition r of
    Intensional body => mapOutcome (const ()) (readingWith (MkSite p (MkDeclPath DeclRelation q) at) (refinementEqOf (rosterOf (envOf (schemaOf ls)))) grants
                                                 [MkSomeRel [] [] (relationHeading r) body])
    Extensional _ _ => Internal (MkIce InAccessEndpoint (Missed (LookupDecl (MkDeclPath DeclRelation q))))
  Missing => Internal (MkIce InAccessEndpoint (Missed (LookupDecl (MkDeclPath DeclRelation q))))

||| The access proofs of a whole catalogue: the views, then every program for every principal serving it, then every
||| endpoint from those proofs, every refusal gathered. A stored relation's maintenance is no program of its own: its
||| statements run inside the write function whose changes they follow, as its writer role, and return nothing to the
||| caller (Plan.Statement.MaintainStmt), so they disclose no row a proof would have to cover.
export
proveAccess : ConstraintPlans -> StoragePlan -> (ls : LogicalSet) -> Outcome (AccessProofs (SetRoster ls))
proveAccess _ _ ls =
  andThen (buildViews ls (impliedByBase ls)) $ \views =>
  andThen (gatherAll (proveProgram (schemaOf ls) (scopeRules (policyCheckOf ls)) views) (servedPrograms ls)) $ \all =>
  andThen (gatherAll (relationReads views) (declarations (envOf (schemaOf ls)) KPrincipal)) $ \direct =>
  andThen (derivePrivileges ls (concatMap touchesOf all ++ concat direct)) $ \privileges =>
  andThen (deadPolicies ls privileges) $ \() =>
  let proved = mapFromList (map provedEntry all) in
  mapOutcome (\es => MkAccessProofs views proved (readsOf all) (writesOf all) (concat es) privileges)
    (gatherAll (proveEndpoint proved) (endpoints (Logical.Build.bindingsOf ls)))
  where
    -- A principal's read of a relation by name (its reads list naming a relation, no program) is served as a read of
    -- its every attribute under its view, so the derived grants and the dead-policy check see it as one touch: no
    -- view is a refusal at the principal (never a grant without its policy), a released or imported relation is read
    -- through its own entry and touches nothing here, and a derived one stands for its body (derivePrivileges).
    relationReads : (views : PolicyViews (SetRoster ls)) -> Decl (envOf (schemaOf ls)) KPrincipal -> Outcome (List ServedTouches)
    relationReads views d = gatherAll one (principalReads (schemaOf ls) d)
      where
        p : DeclPath
        p = declPath (envOf (schemaOf ls)) d
        one : ReadTarget (schemaOf ls) -> Outcome ServedTouches
        one (ReadsRelation r) =
          let q = declName (envOf (schemaOf ls)) r
              site = MkSite p (MkDeclPath DeclRelation q) (declAt (envOf (schemaOf ls)) d)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
              touch = MkServedTouches p AsReader [TouchRead q (map (attrNameText . attributeName) (attributes (heading (envOf (schemaOf ls)) r)))] [] in
=======
              touch = MkServedTouches p AsReader [TouchRead q (map attributeName (attributes (heading (envOf (schemaOf ls)) r)))] [] in
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
              touch = MkServedTouches p AsReader [TouchRead q (map attributeName (attributes (heading (envOf (schemaOf ls)) r)))] [] in
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
              touch = MkServedTouches p AsReader [TouchRead q (map attributeName (attributes (heading (envOf (schemaOf ls)) r)))] [] in
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
          case viewsOf views p of
            NoViews => refuse site (NoReadPolicy q)
            ViewsFound v => case readGrant v q of
              NoRead => refuse site (NoReadPolicy q)
              ReadGranted _ => Done touch
              ReadThroughBody => Done touch
              ReadReleased _ => Done (MkServedTouches p AsReader [] [])
              ReadThroughImport => Done (MkServedTouches p AsReader [] [])
        one _ = Done (MkServedTouches p AsReader [] [])
    -- each proof's touches, by the role its program runs as
    touchesOf : {0 v : PolicyViews (SetRoster ls)} -> Proved v -> List ServedTouches
    spell : RosterSpell (rosterOf (envOf (schemaOf ls)))
    spell = spellerOf (rosterNames (envOf (schemaOf ls)))
    touchesOf (ProvedReadOf r) = map (\p => MkServedTouches (readPrincipal p) AsReader (readReport p).readTouches (paramSchemas spell r.read.readParams)) (neToList r.proofs)
    touchesOf (ProvedWriteOf w) = map (\p => let plan = writePlan p in
                                         MkServedTouches (writePrincipal p) AsWriter (plan.report.readTouches ++ plan.changeTouches) (paramSchemas spell w.write.params)) (neToList w.proofs)
    readsOf : {0 v : PolicyViews (SetRoster ls)} -> List (Proved v) -> List (ProvedRead v)
    readsOf [] = []
    readsOf (ProvedReadOf r :: rest) = r :: readsOf rest
    readsOf (ProvedWriteOf _ :: rest) = readsOf rest
    writesOf : {0 v : PolicyViews (SetRoster ls)} -> List (Proved v) -> List (ProvedWrite v)
    writesOf [] = []
    writesOf (ProvedWriteOf w :: rest) = w :: writesOf rest
    writesOf (ProvedReadOf _ :: rest) = writesOf rest
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
