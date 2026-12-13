||| Every endpoint's access proof and the catalogue's entry point (architecture 2.12). An endpoint's proof exists only
||| when every program it serves is proved for its principal at the digest it serves, and an MCP endpoint whose apps
||| may only read (`apps: reads`) has no app-callable tool whose program writes (`AppsRead`). The policy review report
||| is computed from the proofs (`EndpointReview`); the confinement digest fixes what every endpoint touches.
|||
||| This first slice proves programs for their principals and refuses every endpoint `NotImplemented` at its node.
module Grizzle.Access.Endpoint

import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Json
import Grizzle.Encoding.Sha256
import Grizzle.Logical.Build
import Grizzle.Check.Schema
import Grizzle.Check.Access
import Grizzle.Analysis.Entails
import Grizzle.Analysis.Storage
import Grizzle.Access.Views
import Grizzle.Access.ReadWrite
import Grizzle.Access.ErrorChannel
import Grizzle.Access.Program

%default total

||| How a route or tool reaches its program: an HTTP route; an MCP tool its apps may call (a tool with no view, or one
||| whose view's visibility holds `app`, as the edge reads it); an MCP tool only the model may call.
public export
data ProgramUse : Type where
  RouteProgram : ProgramRef -> ProgramUse
  AppToolProgram : ProgramRef -> ProgramUse
  ModelToolProgram : ProgramRef -> ProgramUse

||| Every app-callable tool of an MCP endpoint whose apps may only read serves a read. Constructed here alone.
export
data AppsRead : (endpoint : DeclPath) -> Type where
  MkAppsRead : AppsRead endpoint

public export
data McpApps : (endpoint : DeclPath) -> Type where
  AppsReadsOnly : (0 ok : AppsRead e) -> McpApps e
  AppsReadsAndWrites : McpApps e

public export
data EndpointApps : (endpoint : DeclPath) -> Type where
  HttpRoutes : EndpointApps e
  McpTools : McpApps e -> EndpointApps e

||| One program an endpoint serves, with its proof for the endpoint's principal.
public export
record EndpointMember (principal : DeclPath) where
  constructor MkEndpointMember
  use : ProgramUse
  ref : ProgramRef
  access : ProgramAccess principal ref

public export
refsOf : List (EndpointMember p) -> List ProgramRef
refsOf [] = []
refsOf (m :: ms) = m.ref :: refsOf ms

||| What the policy review report lists of one endpoint.
public export
record EndpointReview where
  constructor MkEndpointReview
  endpoint : DeclPath
  principal : DeclPath
  releases : List QualName
  hiddenReads : List QualName
  disclosures : List DeclPath
  privilegeWrites : List QualName
  cascades : List (QualName, QualName)
  handoffs : List (QualName, List String)
  channels : List (DeclPath, ChannelKind)
  touches : List Touch

||| An endpoint whose every program is proved for its principal, in its routes' or tools' order. Constructed here
||| alone; this slice constructs none.
export
data EndpointProof : (endpoint : DeclPath) -> (principal : DeclPath) -> (0 programs : List ProgramRef) -> Type where
  MkEndpointProof : (members : List (EndpointMember p)) -> EndpointApps e -> EndpointReview ->
                    EndpointProof e p (refsOf members)

export
reviewOf : EndpointProof e p ps -> EndpointReview
reviewOf (MkEndpointProof _ _ r) = r

export
appsOf : EndpointProof e p ps -> EndpointApps e
appsOf (MkEndpointProof _ a _) = a

export
membersOf : EndpointProof e p ps -> List (EndpointMember p)
membersOf (MkEndpointProof ms _ _) = ms

public export
record ProvedEndpoint where
  constructor MkProvedEndpoint
  endpoint : DeclPath
  principal : DeclPath
  0 programs : List ProgramRef
  endpointProof : EndpointProof endpoint principal programs

||| Every proof the lowerings and emitters take.
public export
record AccessProofs where
  constructor MkAccessProofs
  views : PolicyViews
  programs : TotalMap DeclPath (List ProvedProgram)
  endpoints : List ProvedEndpoint
  confinement : Digest

||| Every principal's proof of one program, by the program's path (one function per principal for a write).
export
provedFor : AccessProofs -> DeclPath -> List ProvedProgram
provedFor ap path = lookupOr [] (Collections.lookupMap path ap.programs)

export
reviewsOf : AccessProofs -> List (DeclPath, EndpointReview)
reviewsOf ap = map (\pe => (pe.endpoint, reviewOf pe.endpointProof)) ap.endpoints

-- ---------------------------------------------------------------------------------------------------------------
-- Confinement

opText : Op -> String
opText Read = "read"
opText Insert = "insert"
opText Update = "update"
opText Delete = "delete"

touchJson : Touch -> Json
touchJson t = JObject [("columns", JArray (map JString t.cols)), ("op", JString (opText t.op)),
                       ("relation", JString (qualNameKey t.relation))]

||| Every endpoint's principal and what its programs touch, keyed canonically, hashed by SHA-256 under the confinement's own prefix.
export
confinementDigest : List ProvedEndpoint -> Digest
confinementDigest eps = jsonDigest (digestDomain "grizzle.access.confinement.v1" Refl) (JArray (map snd (Collections.mapToList (foldl add Collections.emptyMap eps))))
  where
    endpointJson : ProvedEndpoint -> Json
    endpointJson pe =
      JObject [("endpoint", JString (declPathKey pe.endpoint)), ("principal", JString (declPathKey pe.principal)),
               ("touches", JArray (map snd (Collections.mapToList (foldl (\m, t => Collections.insertMap (touchKey t) (touchJson t) m)
                                                                                      Collections.emptyMap (reviewOf pe.endpointProof).touches))))]
      where
        touchKey : Touch -> String
        -- Injective: qualNameKey is length-prefixed, and every column is its length, a colon, then itself.
        touchKey t = qualNameKey t.relation ++ "|" ++ opText t.op ++ "|" ++ concatMap (\c => show (length c) ++ ":" ++ c) t.cols
    add : TotalMap String Json -> ProvedEndpoint -> TotalMap String Json
    add m pe = Collections.insertMap (declPathKey pe.endpoint ++ "|" ++ declPathKey pe.principal) (endpointJson pe) m

-- ---------------------------------------------------------------------------------------------------------------
-- The entry point

refusedAt : JsonPath -> RefusalKind -> Outcome a
refusedAt at k = Refused (MkNonEmpty (MkRefusal (InDescription at) k) [])

||| One program for every principal serving it.
proveProgram : CheckedSchema -> CheckedPolicies -> PolicyViews -> LogicalSet -> LogicalProgram ->
               Outcome (List ProvedProgram)
proveProgram cs cp views ls prog =
  gatherAll one (programPrincipals ls prog)
  where
    one : DeclPath -> Outcome ProvedProgram
    one principal = case proveFor cs cp views principal prog of
      ProgramProved access => Done (MkProvedProgram principal (MkProvedFor (MkProgramRef (programPath prog) (programDigest prog)) access))
      ProgramRefused k => refusedAt (programAt prog) k
      ProgramInternal why => Internal (MkIce why)

byPath : List ProvedProgram -> TotalMap DeclPath (List ProvedProgram)
byPath = foldl (\m, pp => Collections.insertWithMap (++) pp.proved.ref.path [pp] m) Collections.emptyMap

||| The access proofs of a whole catalogue: the views, every program for every principal serving it, every endpoint.
export
proveAccess : CheckedSchema -> CheckedPolicies -> ConstraintPlans -> StoragePlan -> LogicalSet -> Outcome AccessProofs
proveAccess cs cp _ _ ls =
  andThen (buildViews cp ls) $ \views =>
  andThen (both (gatherAll (proveProgram cs cp views ls) (logicalPrograms ls))
                (gatherAll (\e => refusedAt {a = ProvedEndpoint} e.endpointAt (NotImplemented "an endpoint"))
                           (bindingEndpoints (bindingsOf ls)))) $ \(proved, eps) =>
  Done (MkAccessProofs views (byPath (concat proved)) eps (confinementDigest eps))
