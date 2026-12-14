||| The catalogue's access proofs (architecture 2.12): the principals' views, every program proved for every principal
||| serving it, and every endpoint proved for its one principal. An endpoint's proof is built from the program proofs
||| alone: it exists only when every program the endpoint serves, in its members' order, holds a proof for the
||| endpoint's principal against the same views (each ReadsWithin, and for a write ChangesWithin and
||| ErrorChannelWithin, indexed by that principal and program), and, for an MCP endpoint whose apps may only read,
||| every app-callable tool's program is a read. A principal-specific endpoint therefore serves nothing its principal's
||| proofs do not cover, and no proof of one principal or program stands for another's.
module Grizzle.Access.Endpoint

import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Logical.Build
import Grizzle.Check.Schema
import Grizzle.Check.Access
import Grizzle.Analysis.Entails
import Grizzle.Analysis.Storage
import Grizzle.Analysis.Storage.Decide
import Grizzle.Access.Views
import Grizzle.Access.Program

%default total

||| A program proved for one principal, at the program's own reference.
public export
record ProvedProgram (0 views : PolicyViews) where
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

||| An endpoint proved for its principal: the programs it serves (their references, in its members' order), its proof
||| and its apps. Built by `proveEndpoint` alone (no caller pairs one endpoint's apps with another's proof), read through
||| its accessors.
export
record ProvedEndpoint where
  constructor MkProvedEndpoint
  endpoint : DeclPath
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
provedFor : (ap : AccessProofs) -> DeclPath -> ProofsOf (proofViews ap)
provedFor ap path = case lookupMap path ap.programs of
  Found ps => ProvedFor ps
  Missing => NoSuchProgram

||| One program for every principal serving it.
proveProgram : CheckedSchema -> CheckedPolicies -> (views : PolicyViews) -> LogicalSet -> LogicalProgram ->
               Outcome (DeclPath, List (ProvedProgram views))
proveProgram cs cp views ls prog =
  mapOutcome (\ps => (programPath prog, ps))
    (gatherAll (\p => mapOutcome (MkProvedProgram p (refOf prog)) (proveFor cs cp views p prog)) (programPrincipals ls prog))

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
        [] => Done (McpTools (AppsReadsOnly MkAppsRead))
        ((pp, _) :: rest) =>
          Refused (MkNonEmpty (refusalOf pp) (map (\(q, _) => refusalOf q) rest))
      where
        refusalOf : ProvedProgram views -> Refusal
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
