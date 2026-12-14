||| The endpoints a login serves, lowered from the check's endpoints and C-ACCESS's proofs onto the lowered programs:
||| each HTTP endpoint one EndpointRoutes, its ProvedEndpoint and one route per proved program, in the proof's order,
||| each route at its checked method and path (Check.Access's CheckedPath, its parameters the program's input members
||| by position). What Emit.Http prints into the login's module and Emit.OpenApi into its document.
module Grizzle.Lower.Endpoints

import Data.Fin
import Data.List
import Decidable.Equality
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Name
import Grizzle.Desc.Ast
import Grizzle.Program
import Grizzle.Logical.Write
import Grizzle.Logical.Build
import Grizzle.Check.Catalogue
import Grizzle.Check.Program
import Grizzle.Check.Access
import Grizzle.Access.Program
import Grizzle.Access.Endpoint
import Grizzle.Emit.TsAst
import Grizzle.Emit.Codecs
import Grizzle.Emit.Http
import Grizzle.Emit.Mcp

%default total

||| A login's endpoints: its HTTP endpoints' routes and its MCP endpoints, each indexed by the login.
public export
record LoginEndpoints where
  constructor MkLoginEndpoints
  spec : LoginSpec
  http : List (EndpointRoutes spec.login.declared)
  mcp : List (McpEndpoint spec.login.declared)

ice : Fault -> Outcome a
ice f = Internal (MkIce InEmitHttp f)

-- A bound program's declaration.
boundPath : BoundProgram s progs -> DeclPath
boundPath (BoundQuery q) = declPath (queryDecl q)
boundPath (BoundWrite w) = declPath (writeDecl w)

-- A bound program's node.
boundAt : BoundProgram s progs -> JsonPath
boundAt (BoundQuery q) = declAt (queryDecl q)
boundAt (BoundWrite w) = declAt (writeDecl w)

-- The lowered program of a declaration.
specOf : List ProgramSpec -> DeclPath -> Outcome ProgramSpec
specOf ps p = case findFirst (\x => x.programPath == p) ps of
  Found x => Done x
  Missing => ice (Missed (LookupDecl p))

-- Whether a program is one a route may serve (a read, a page or a write), with the proof, or a load.
data Routable : CaseSpec k -> Type where
  IsRoute : (0 ok : RouteCase c) -> Routable c
  IsLoad : Routable c

routable : (c : CaseSpec k) -> Routable c
routable (ReadCase _ _) = IsRoute RouteRead
routable (PageCase _) = IsRoute RoutePage
routable (WriteCase _) = IsRoute RouteWrite
routable (LoadCase _ _) = IsLoad

-- Whether an input member is the one a parameter is (admission and the lowering name both by the parameter).
isMember : ParamSpec -> InputMember -> Bool
isMember (ScalarParam n _) m = keyText (memberName m) == n
isMember (RowsParam n _) m = keyText (memberName m) == n

-- A parameter's input member, by position.
memberFor : (ms : List InputMember) -> ParamSpec -> Lookup (Fin (length ms))
memberFor [] _ = Missing
memberFor (m :: ms) p = if isMember p m then Found FZ else mapLookup FS (memberFor ms p)

-- A checked path's method and segments.
methodOf : CheckedPath ps -> Method
methodOf (GetPath _ _ _) = MethodGet
methodOf (PostPath _ _) = MethodPost

segmentsOf : CheckedPath ps -> NonEmpty (PathSegment ps)
segmentsOf (GetPath segs _ _) = segs
segmentsOf (PostPath segs _) = segs

-- One NonEmpty's every element lowered, every refusal gathered.
gatherNE : (a -> Outcome b) -> NonEmpty a -> Outcome (NonEmpty b)
gatherNE f (MkNonEmpty x xs) = mapOutcome (\(y, ys) => MkNonEmpty y ys) (both (f x) (gatherAll f xs))

-- A checked segment over the program's parameters as a route segment over its input members.
segmentOf : (ps : List ParamSpec) -> (ms : List InputMember) -> DeclPath -> PathSegment ps -> Outcome (RouteSegment (length ms))
segmentOf _ _ _ (PathText t) = Done (SegLiteral t)
segmentOf ps ms prog (PathBinds i _) = case memberFor ms (index' ps i) of
  Found j => case readScalar (memberWire (index' ms j)) of
    IsScalar w => Done (SegMember j w)
    NotScalar _ => ice (Unproduced ShapeNestedRead (SubjectDecl prog))
  Missing => ice (Missed (LookupMember MParameter (SubjectDecl prog)))

-- One checked route as the route Emit.Http prints: its program's lowered spec, at its checked method and path.
routeOf : List ProgramSpec -> CheckedRoute s pol progs -> Outcome Route
routeOf specs r =
  let prog = boundPath (bindingProgram (binding r))
      at = InDescription (boundAt (bindingProgram (binding r))) in
  andThen (specOf specs prog) $ \spec => case (routable (shape spec), methodOf (routeCheckedPath r), shape spec) of
    (IsLoad, _, _) => Refused (neSingleton (MkRefusal at (NotImplemented "a load served by an HTTP route")))
    (IsRoute _, MethodGet, PageCase _) => Refused (neSingleton (MkRefusal at (NotImplemented "a page served by a GET route")))
    (IsRoute _, MethodGet, WriteCase _) => Refused (neSingleton (MkRefusal at (NotImplemented "a write served by a GET route")))
    (IsRoute ok, m, _) =>
      mapOutcome (\segs => MkRoute spec ok (Declared m segs))
        (gatherNE (segmentOf (routeParams r) (input spec) prog) (segmentsOf (routeCheckedPath r)))

-- An HTTP endpoint's routes under its proof: one route per proved program, in the proof's order.
httpRoutesOf : List ProgramSpec -> ProvedEndpoint -> List (CheckedRoute s pol progs) -> Outcome (EndpointRoutes lg)
httpRoutesOf specs pe rs =
  andThen (gatherAll (routeOf specs) rs) $ \routes =>
    if map (\r => programPath (program r)) routes /= map (.path) (provedEndpointPrograms pe)
      then ice (LengthsDiffer PairNames (SubjectDecl (provedEndpointPath pe)))
      else case decEq (length routes) (length (provedEndpointPrograms pe)) of
        Yes counted => Done (MkEndpointRoutes pe routes counted)
        No _ => ice (LengthsDiffer PairNames (SubjectDecl (provedEndpointPath pe)))

-- Whether an endpoint is a login's.
mine : LoginSpec -> CheckedEndpoint s pol progs -> Bool
mine l e = (declName (endpointLogin e)).name == userNameText l.login.declared

-- One endpoint of a login lowered under its proof.
endpointOf : List ProgramSpec -> AccessProofs -> (l : LoginSpec) -> CheckedEndpoint s pol progs
          -> Outcome (EndpointRoutes l.login.declared)
endpointOf specs proofs l e =
  let path = declPath (endpointDecl e) in
  case findFirst (\pe => provedEndpointPath pe == path) (provedEndpoints proofs) of
    Missing => ice (Missed (LookupDecl path))
    Found pe => case endpointKind e of
      HttpEndpoint => httpRoutesOf specs pe (endpointRoutes e)
      _ => Refused (neSingleton (MkRefusal (InDescription (declAt (endpointDecl e))) (NotImplemented "an MCP endpoint's tools")))

||| Each login's endpoints: its HTTP endpoints' routes under their proofs. An MCP endpoint is refused as not lowered yet
||| (its tools' views and confirmations reach the lowering next), at its declaration.
export
loginEndpointsOf : (ls : LogicalSet) -> AccessProofs -> List ProgramSpec -> List LoginSpec -> Outcome (List LoginEndpoints)
loginEndpointsOf ls proofs specs logins =
  gatherAll (\l => mapOutcome (\hs => MkLoginEndpoints l hs []) (gatherAll (endpointOf specs proofs l) (filter (mine l) (endpoints (bindingsOf ls)))))
            logins
