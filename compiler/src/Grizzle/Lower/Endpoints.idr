||| The endpoints a login serves, lowered from the check's endpoints and C-ACCESS's proofs onto the lowered programs:
||| each HTTP endpoint one EndpointRoutes, its ProvedEndpoint and one route per proved program, in the proof's order,
||| each route at its checked method and path (Check.Access's CheckedPath, its parameters the program's input members
||| by position). What Emit.Http prints into the login's module and Emit.OpenApi into its document.
module Grizzle.Lower.Endpoints

import Data.Fin
import Data.Nat
import Data.List
import Data.List1
import Data.List.Quantifiers
import Data.Either
import Grizzle.Check.Schema.Keys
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
import Grizzle.Roster
import Grizzle.Schema.Env
import Grizzle.Check.Program
import Grizzle.Check.Access
import Grizzle.Access.Program
import Grizzle.Access.Endpoint
import Grizzle.Emit.TsAst
import Grizzle.Emit.Codecs
import Grizzle.Emit.Contract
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
boundPath : (s : CheckedSchema) -> {0 progs : AdmittedPrograms s} -> BoundProgram s progs -> DeclPath
boundPath s (BoundQuery q) = declPath (envOf s) (queryDecl q)
boundPath s (BoundSnapshot sn) = declPath (envOf s) (snapshotDecl sn)
boundPath s (BoundWrite w) = declPath (envOf s) (writeDecl w)

-- A bound program's node.
boundAt : (s : CheckedSchema) -> {0 progs : AdmittedPrograms s} -> BoundProgram s progs -> JsonPath
boundAt s (BoundQuery q) = declAt (envOf s) (queryDecl q)
boundAt s (BoundSnapshot sn) = declAt (envOf s) (snapshotDecl sn)
boundAt s (BoundWrite w) = declAt (envOf s) (writeDecl w)

-- The lowered program of a declaration.
specOf : List (ProgramSpec ev) -> DeclPath -> Outcome (ProgramSpec ev)
specOf ps p = case findFirst (\x => x.programPath == p) ps of
  Found x => Done x
  Missing => ice (Missed (LookupDecl p))

-- Whether a program is one a route may serve (a read, a snapshot, a page or a write), with the proof, or a load.
data Routable : CaseSpec ev k -> Type where
  IsRoute : (0 ok : RouteCase c) -> Routable c
  IsLoad : Routable c

routable : (c : CaseSpec ev k) -> Routable c
routable (ReadCase _ _ _ _) = IsRoute RouteRead
routable (RoleReadCase _ _) = IsRoute RouteRoleRead
routable (PageCase _ _ _) = IsRoute RoutePage
routable (WriteCase _ _ _ _ _ _) = IsRoute RouteWrite
routable (LoadCase _ _ _ _ _) = IsLoad
routable (SnapshotCase _ _) = IsRoute RouteSnapshot
routable (RoleSnapshotCase _ _) = IsRoute RouteRoleSnapshot

-- Whether an input member is the one a parameter is (admission and the lowering name both by the parameter).
isMember : ParamSpec r -> InputMember -> Bool
isMember (ScalarParam n _) m = keyText (memberName m) == n
isMember (RowsParam n _) m = keyText (memberName m) == n

-- A parameter's input member, by position.
memberFor : (ms : List InputMember) -> ParamSpec r -> Lookup (Fin (length ms))
memberFor [] _ = Missing
memberFor (m :: ms) p = if isMember p m then Found FZ else mapLookup FS (memberFor ms p)

-- A checked path's method, segments, query parameters, cache policy and If-Match binding.
methodOf : CheckedPath ps -> Method
methodOf (GetPath _ _ _ _ _) = MethodGet
methodOf (BodyPath m _ _ _ _) = bodyMethodOf m

segmentsOf : CheckedPath ps -> NonEmpty (PathSegment ps)
segmentsOf (GetPath segs _ _ _ _) = segs
segmentsOf (BodyPath _ segs _ _ _) = segs

queryOf : CheckedPath ps -> List (CheckedQueryParam ps)
queryOf (GetPath _ qs _ _ _) = qs
queryOf (BodyPath _ _ qs _ _) = qs

cacheOf : CheckedPath ps -> CheckedCache ps
cacheOf (GetPath _ _ c _ _) = c
cacheOf (BodyPath _ _ _ _ _) = CheckedNoStore

ifMatchOf : CheckedPath ps -> CheckedIfMatch ps
ifMatchOf (GetPath _ _ _ _ _) = CheckedIfMatchNone
ifMatchOf (BodyPath _ _ _ im _) = im

-- One NonEmpty's every element lowered, every refusal gathered.
gatherNE : (a -> Outcome b) -> NonEmpty a -> Outcome (NonEmpty b)
gatherNE f (MkNonEmpty x xs) = mapOutcome (\(y, ys) => MkNonEmpty y ys) (both (f x) (gatherAll f xs))

-- Whether a scalar wire reads as a structured JSON value (a pgvector array or a range object, bare or refined),
-- which cannot be bound in a URL path segment, URL query parameter or HTTP header (the edge reads those as JSON
-- string, number or boolean, while JsonCheck.vector requires an array and range codecs require an object).
isStructuredScalar : ScalarWire -> Bool
isStructuredScalar (VectorOf _ _ _) = True
isStructuredScalar (ScalarOf WInt4Range) = True
isStructuredScalar (ScalarOf WInt8Range) = True
isStructuredScalar (ScalarOf WDateRange) = True
isStructuredScalar (ScalarOf WTstzRange) = True
isStructuredScalar (DomainOf _ inner) = isStructuredScalar inner
isStructuredScalar _ = False

-- Whether a non-scalar wire comes from a scalar-level schema type (enumeration or sum) not yet lowered as a URL/header
-- scalar, as opposed to a composite/array relation parameter which Check.Access already ruled out.
isUnloweredUrlWire : NonScalarWire -> Bool
isUnloweredUrlWire WireEnumeration = True
isUnloweredUrlWire WireSum = True
isUnloweredUrlWire WireNestedSum = True
isUnloweredUrlWire WireSet = True
isUnloweredUrlWire _ = False

-- A checked segment over the program's parameters as a route segment over its input members.
segmentOf : RefusalAt -> (ps : List (ParamSpec r)) -> (ms : List InputMember) -> DeclPath -> PathSegment ps -> Outcome (RouteSegment (length ms))
segmentOf _ _ _ _ (PathText t) = Done (SegLiteral t)
segmentOf at ps ms prog (PathBinds i _) = case memberFor ms (index' ps i) of
  Found j => case readScalar (memberWire (index' ms j)) of
    IsScalar w =>
      if isStructuredScalar w
        then Refused (neSingleton (MkRefusal at (NotImplemented TypeWireUnlowered)))
        else Done (SegMember j w)
    NotScalar k =>
      if isUnloweredUrlWire k
        then Refused (neSingleton (MkRefusal at (NotImplemented TypeWireUnlowered)))
        else ice (Unproduced ShapeNestedRead (SubjectDecl prog))
  Missing => ice (Missed (LookupMember MParameter (SubjectDecl prog)))

-- A checked query parameter over the program's parameters as a route query parameter over its input members.
queryParamOf : RefusalAt -> (ps : List (ParamSpec r)) -> (ms : List InputMember) -> DeclPath -> CheckedQueryParam ps -> Outcome (RouteQueryParam (length ms))
queryParamOf at ps ms prog (MkCheckedQueryParam qn i _ pres) = case memberFor ms (index' ps i) of
  Found j => case readScalar (memberWire (index' ms j)) of
    IsScalar w =>
      if isStructuredScalar w
        then Refused (neSingleton (MkRefusal at (NotImplemented TypeWireUnlowered)))
        else Done (MkRouteQueryParam qn j w pres)
    NotScalar k =>
      if isUnloweredUrlWire k
        then Refused (neSingleton (MkRefusal at (NotImplemented TypeWireUnlowered)))
        else ice (Unproduced ShapeNestedRead (SubjectDecl prog))
  Missing => ice (Missed (LookupMember MParameter (SubjectDecl prog)))

-- Whether a scalar wire is unchecked text (bare or refined with no pattern), which can bind `""` when `If-None-Match` is absent.
isTextScalar : ScalarWire -> Bool
isTextScalar (TextOf _) = True
isTextScalar (DomainOf d inner) = case pattern d of
  NoPattern => isTextScalar inner
  Pattern _ => False
isTextScalar _ = False

-- Whether an output wire can represent an ETag stamp (text, integer, natural, or uuid, bare or refined).
isStampWire : Wire -> Bool
isStampWire (Text _) = True
isStampWire (Scalar WInt2) = True
isStampWire (Scalar WInt4) = True
isStampWire (Scalar WInt8) = True
isStampWire (Scalar WNatural) = True
isStampWire (Scalar WUuid) = True
isStampWire (Domain _ inner) = isStampWire inner
isStampWire _ = False

-- Whether an output wire is a boolean (bare or refined).
isBoolWire : Wire -> Bool
isBoolWire (Scalar WBool) = True
isBoolWire (Domain _ inner) = isBoolWire inner
isBoolWire _ = False

hasValidatorFields : List (PropKey, Wire) -> Name -> Name -> Bool
hasValidatorFields outs sf mf =
  any (\(k, w) => keyText k == sf.text && isStampWire w) outs
  && any (\(k, w) => keyText k == mf.text && isBoolWire w) outs

validatorTargetFits : ProgramSpec ev -> ValidatorTargetDesc -> Name -> Name -> Bool
validatorTargetFits spec ValidatorRow sf mf = case shape spec of
  ReadCase One _ _ _ => hasValidatorFields (output spec) sf mf
  ReadCase Many _ _ _ => hasValidatorFields (output spec) sf mf
  RoleReadCase One _ => hasValidatorFields (output spec) sf mf
  RoleReadCase Many _ => hasValidatorFields (output spec) sf mf
  _ => False
validatorTargetFits spec (ValidatorBody bn) sf mf = case shape spec of
  SnapshotCase bs _ => any (\b => keyText b.bodyKey == bn.text && hasValidatorFields b.output sf mf) (forget bs)
  RoleSnapshotCase sh _ => any (\b => keyText b.bodyKey == bn.text && hasValidatorFields b.output sf mf) (forget sh)
  _ => False

routeCacheOf : RefusalAt -> DeclPath -> DeclPath -> (ps : List (ParamSpec r)) -> (spec : ProgramSpec ev) -> CheckedCache ps -> Outcome (RouteCache (length (input spec)))
routeCacheOf _ _ _ _ _ CheckedNoStore = Done EmitNoStore
routeCacheOf _ _ _ _ _ CheckedNoCache = Done EmitNoCache
routeCacheOf _ _ _ _ _ (CheckedPrivateMaxAge s) = Done (EmitPrivateMaxAge s)
routeCacheOf _ _ _ _ _ CheckedImmutable = Done EmitImmutable
routeCacheOf at epath prog ps spec (CheckedValidator i _ tgt sf mf) =
  case memberFor (input spec) (index' ps i) of
    Found j => case readScalar (memberWire (index' (input spec) j)) of
      IsScalar w =>
        if not (isTextScalar w) || not (validatorTargetFits spec tgt sf mf)
          then Refused (neSingleton (MkRefusal at (RoutePath epath prog CacheNotAllowed)))
          else Done (EmitValidator j tgt sf mf)
      NotScalar _ => ice (Unproduced ShapeNestedRead (SubjectDecl prog))
    Missing => ice (Missed (LookupMember MParameter (SubjectDecl prog)))

routeIfMatchOf : RefusalAt -> (ps : List (ParamSpec r)) -> (ms : List InputMember) -> DeclPath -> CheckedIfMatch ps -> Outcome (RouteIfMatch (length ms))
routeIfMatchOf _ _ _ _ CheckedIfMatchNone = Done EmitIfMatchNone
routeIfMatchOf at ps ms prog (CheckedIfMatchParam i _) = case memberFor ms (index' ps i) of
  Found j => case readScalar (memberWire (index' ms j)) of
    IsScalar w =>
      if isStructuredScalar w
        then Refused (neSingleton (MkRefusal at (NotImplemented TypeWireUnlowered)))
        else Done (EmitIfMatchParam j w)
    NotScalar k =>
      if isUnloweredUrlWire k
        then Refused (neSingleton (MkRefusal at (NotImplemented TypeWireUnlowered)))
        else ice (Unproduced ShapeNestedRead (SubjectDecl prog))
  Missing => ice (Missed (LookupMember MParameter (SubjectDecl prog)))

-- One checked route as the route Emit.Http prints: its program's lowered spec, at its checked method, path, query, status, cache and If-Match.
routeOf : (s : CheckedSchema) -> {0 pol : CheckedPolicies s} -> {0 progs : AdmittedPrograms s} -> DeclPath -> List (ProgramSpec ev) -> CheckedRoute s pol progs -> Outcome Route
routeOf s epath specs r =
  let prog = boundPath s (bindingProgram (binding r))
      at = InDescription (boundAt s (bindingProgram (binding r))) in
  andThen (specOf specs prog) $ \spec => case (routable (shape spec), methodOf (routeCheckedPath r), shape spec) of
    (IsLoad, _, _) => Refused (neSingleton (MkRefusal at (NotImplemented LoadServedByRoute)))
    (IsRoute _, MethodGet, PageCase _ _ _) => Refused (neSingleton (MkRefusal at (NotImplemented PageServedByGet)))
    (IsRoute _, MethodGet, WriteCase _ _ _ _ _ _) => Refused (neSingleton (MkRefusal at (NotImplemented WriteServedByGet)))
    (IsRoute ok, m, SnapshotCase _ _) =>
      if m == MethodGet
        then lowerRoute at prog spec ok m
        else Refused (neSingleton (MkRefusal at (NotImplemented SnapshotServedByEndpoint)))
    (IsRoute ok, m, RoleSnapshotCase _ _) =>
      if m == MethodGet
        then lowerRoute at prog spec ok m
        else Refused (neSingleton (MkRefusal at (NotImplemented SnapshotServedByEndpoint)))
    (IsRoute ok, m, _) => lowerRoute at prog spec ok m
  where
    lowerRoute : RefusalAt -> DeclPath -> (spec : ProgramSpec ev) -> (0 ok : RouteCase (shape spec)) -> Method -> Outcome Route
    lowerRoute at prog spec ok m =
      mapOutcome (\((segs, qs), (c, im)) => MkRoute spec ok (Declared m segs qs (routeCheckedStatus r) c im))
        (both
          (both (gatherNE (segmentOf at (routeParams r) (input spec) prog) (segmentsOf (routeCheckedPath r)))
                (gatherAll (queryParamOf at (routeParams r) (input spec) prog) (queryOf (routeCheckedPath r))))
          (both (routeCacheOf at epath prog (routeParams r) spec (cacheOf (routeCheckedPath r)))
                (routeIfMatchOf at (routeParams r) (input spec) prog (ifMatchOf (routeCheckedPath r)))))

-- An HTTP endpoint's routes under its proof: one route per proved program, in the proof's order.
httpRoutesOf : (s : CheckedSchema) -> {0 pol : CheckedPolicies s} -> {0 progs : AdmittedPrograms s} -> List (ProgramSpec ev) -> ProvedEndpoint -> List (CheckedRoute s pol progs) -> Outcome (EndpointRoutes lg)
httpRoutesOf s specs pe rs =
  andThen (gatherAll (routeOf s (provedEndpointPath pe) specs) rs) $ \routes =>
    if map (\r => programPath (program r)) routes /= map (.path) (provedEndpointPrograms pe)
      then ice (LengthsDiffer PairNames (SubjectDecl (provedEndpointPath pe)))
      else case decEq (length routes) (length (provedEndpointPrograms pe)) of
        Yes counted => Done (MkEndpointRoutes pe routes counted)
        No _ => ice (LengthsDiffer PairNames (SubjectDecl (provedEndpointPath pe)))

-- An MCP endpoint's refusal at a node.
mcpRefuse : JsonPath -> DeclPath -> McpFault -> Outcome a
mcpRefuse at ep f = Refused (neSingleton (MkRefusal (InDescription at) (McpRefused ep f)))

-- A resource's name as a user name.
resourceName : DeclPath -> JsonPath -> Name -> Outcome IdentName
resourceName ep at n = case identName n.text of
  IsIdentName u => Done u
  NotIdentName _ => mcpRefuse at ep (ResourceUnnamed n)

-- One CSP setting name as a setting source, validated as an identifier.
cspSettingSource : JsonPath -> (Nat, Name) -> Outcome CspSource
cspSettingSource listAt (k, n) = case identName n.text of
  IsIdentName u => Done (SettingSource u)
  NotIdentName (NameTooManyBytes _) =>
    Refused (neSingleton (MkRefusal (InDescription (listAt ++ [AtIndex k])) (NameTooLong n.text)))
  NotIdentName f =>
    Refused (neSingleton (MkRefusal (InDescription (listAt ++ [AtIndex k])) (NotAUserName n.text f)))

-- Every setting name of one CSP list lowered to SettingSource.
cspSettingSources : JsonPath -> List Name -> Outcome (List CspSource)
cspSettingSources listAt ns = gatherAll (cspSettingSource listAt) (zip [0 .. length ns] ns)

-- One resource: a text, or an MCP Apps view (no device permission asked: the description states none).
resourceOf : DeclPath -> JsonPath -> (Nat, McpResourceDesc) -> Outcome (Either TextResource AppResource)
resourceOf ep at (j, ResourceText n t) =
  mapOutcome (\u => Left (MkTextResource u t.raw)) (resourceName ep (at ++ [AtKey "resources", AtIndex j]) n)
resourceOf ep at (j, ResourceApp n h c b) =
  let rat = at ++ [AtKey "resources", AtIndex j]
      cspAt = rat ++ [AtKey "csp"]
      cspOut =
        mapOutcome (\((cs, rs), (fs, bs)) =>
                      Grizzle.Emit.Mcp.MkCsp
                        (map OriginSource c.connect ++ cs)
                        (map OriginSource c.resource ++ rs)
                        (map OriginSource c.frame ++ fs)
                        (map OriginSource c.baseUri ++ bs))
          (both (both (cspSettingSources (cspAt ++ [AtKey "connectSettings"]) c.connectSettings)
                      (cspSettingSources (cspAt ++ [AtKey "resourceSettings"]) c.resourceSettings))
                (both (cspSettingSources (cspAt ++ [AtKey "frameSettings"]) c.frameSettings)
                      (cspSettingSources (cspAt ++ [AtKey "baseUriSettings"]) c.baseUriSettings))) in
  mapOutcome
    (\(u, csp) => Right (MkAppResource u h.bytes csp
                           (MkPermissions False False False False)
                           (case b of { BorderPrefers => Visible; BorderNone => NoBorder })))
    (both (resourceName ep rat n) cspOut)

-- A resource's name.
descName : McpResourceDesc -> Name
descName (ResourceText n _) = n
descName (ResourceApp n _ _ _) = n

-- The first resource name a list holds twice.
firstTwice : List Name -> Lookup Name
firstTwice [] = Missing
firstTwice (n :: ns) = if any (\m => m.text == n.text) ns then Found n else firstTwice ns

-- A view by its name, by position.
viewAt : (vs : List AppResource) -> Name -> Lookup (Fin (length vs))
viewAt [] _ = Missing
viewAt (v :: vs) n = if identNameText v.appName == n.text then Found FZ else mapLookup FS (viewAt vs n)

-- A member by the name a confirmation field gives, by position.
memberNamed : (ms : List InputMember) -> Name -> Lookup (Fin (length ms))
memberNamed [] _ = Missing
memberNamed (m :: ms) n = if keyText (memberName m) == n.text then Found FZ else mapLookup FS (memberNamed ms n)

-- Desc's visibility as a tool's.
visibilityOf : Grizzle.Desc.Ast.Visibility -> Grizzle.Emit.Mcp.Visibility
visibilityOf VisibleModel = ModelOnly
visibilityOf VisibleApp = AppOnly
visibilityOf VisibleBoth = ModelAndApp

-- A tool's confirmation field, its member by position.
fieldOf : DeclPath -> JsonPath -> Name -> (ms : List InputMember) -> ConfirmFieldDesc -> Outcome (ConfirmField (length ms))
fieldOf ep at tool ms f = case f of
  FieldBoolean n t d => withMember n (\i => MkConfirmField i t.text d.text AskYesNo)
  FieldText n t d => withMember n (\i => MkConfirmField i t.text d.text AskText)
  FieldChoice n t d (MkNonEmpty o os) =>
    withMember n (\i => MkConfirmField i t.text d.text
                          (AskChoice (map (\x => Grizzle.Emit.Mcp.MkConfirmOption x.value.raw x.title.text) (o ::: os))))
  where
    withMember : Name -> (Fin (length ms) -> ConfirmField (length ms)) -> Outcome (ConfirmField (length ms))
    withMember n k = case memberNamed ms n of
      Found i => Done (k i)
      Missing => mcpRefuse at ep (ConfirmFieldUnknown tool n)

-- A tool's confirmation: none, or a form of its write's input members under a message.
confirmOf : DeclPath -> JsonPath -> Name -> (ms : List InputMember) -> (c : CaseSpec ev (length ms)) -> ConfirmDesc
         -> Outcome (Confirm (length ms) c)
confirmOf _ _ _ _ _ ConfirmNone = Done NoConfirm
confirmOf ep at tool ms (WriteCase rs bs _ _ _ _) (ConfirmElicit m fs) =
  mapOutcome (Elicit (MkMessage m.text (said m))) (gatherAll (fieldOf ep at tool ms) fs)
  where
    notTrue : (b : Bool) -> not b = True -> b = False
    notTrue False _ = Refl
    notTrue True prf = absurd prf
    -- Wording is never empty, so a confirmation always says something.
    0 said : (w : Wording) -> (w.text == "") = False
    said (MkWording t v) = notTrue (t == "") (andBLeft v)
confirmOf ep at tool _ _ (ConfirmElicit _ _) = mcpRefuse at ep (ConfirmOfRead tool)

-- A tool's view: none, one of its endpoint's views by name, or none of its own.
uiOf : DeclPath -> JsonPath -> Name -> (vs : List AppResource) -> ToolUiDesc -> Outcome (ToolUi (length vs))
uiOf _ _ _ _ UiNone = Done NoUi
uiOf ep at tool vs (UiApp v vis) = case viewAt vs v of
  Found i => Done (AppUi i (visibilityOf vis))
  Missing => mcpRefuse at ep (ViewUnknown tool v)
uiOf _ _ _ _ (UiViewless vis) = Done (Viewless (visibilityOf vis))

-- One program tool: its route (the tool's POST, as the endpoint's principal), title, view and confirmation.
toolOf : (s : CheckedSchema) -> {0 pol : CheckedPolicies s} -> {0 progs : AdmittedPrograms s} -> List (ProgramSpec ev) -> DeclPath -> JsonPath -> (vs : List AppResource)
      -> (Nat, ((Binding s pol progs, EndpointUse), ToolDesc)) -> Outcome (Tool (length vs))
toolOf s specs ep at vs (j, ((b, _), t)) =
  let tat = at ++ [AtKey "tools", AtIndex j] in
  andThen (specOf specs (boundPath s (bindingProgram b))) $ \spec => case (routable (shape spec), shape spec) of
    (IsLoad, _) => Refused (neSingleton (MkRefusal (InDescription tat) (NotImplemented LoadServedByTool)))
    (IsRoute _, SnapshotCase _ _) => Refused (neSingleton (MkRefusal (InDescription tat) (NotImplemented SnapshotServedByEndpoint)))
    (IsRoute _, RoleSnapshotCase _ _) => Refused (neSingleton (MkRefusal (InDescription tat) (NotImplemented SnapshotServedByEndpoint)))
    (IsRoute ok, _) =>
      andThen (uiOf ep tat t.program vs t.ui) $ \u =>
        mapOutcome (\c => Grizzle.Emit.Mcp.MkTool (MkToolCall spec ok) t.title.text u c)
          (confirmOf ep tat t.program (input spec) (shape spec) t.confirm)

-- Whether a tool's apps may call it: proved from what the endpoint's proof decided (an app-callable write under
-- `apps: reads` was refused by Access.Endpoint before this).
legalOf : DeclPath -> (a : McpApps e) -> (u : ToolUi n) -> (c : CaseSpec ev k) -> Outcome (AppLegal a u c)
legalOf _ AppsReadsAndWrites _ _ = Done UnderReadsAndWrites
legalOf _ (AppsReadsOnly ok) (AppUi _ ModelOnly) _ = Done ModelViewOnly
legalOf _ (AppsReadsOnly ok) (Viewless ModelOnly) _ = Done ModelViewlessOnly
legalOf ep (AppsReadsOnly ok) u c with (caseWrites c) proof reads
  _ | False = Done (ReadsOnly reads)
  _ | True = ice (Disagreed AdmissionAccess (SubjectDecl ep))

legalAll : DeclPath -> (a : McpApps e) -> (ts : List (Tool n)) -> Outcome (ToolsLegal a ts)
legalAll _ _ [] = Done []
legalAll ep a (t :: ts) = andThen (legalOf ep a (ui t) (shape (program (call t)))) (\p => mapOutcome (p ::) (legalAll ep a ts))

-- An SQL tool as the export states it: its login's name and role, its cursor function in the reader schema (Ddl.SqlTool),
-- its budget, and its audit's route (a tool route of the endpoint's principal).
sqlToolOf : (s : CheckedSchema) -> {0 pol : CheckedPolicies s} -> {0 progs : AdmittedPrograms s} -> List (ProgramSpec ev) -> DeclPath -> JsonPath -> (Nat, CheckedSqlTool s pol progs, Binding s pol progs)
         -> Outcome McpSqlTool
sqlToolOf s specs ep at (j, q, audit) =
  let root = schemaRoot (envOf s)
      qat = at ++ [AtKey "sqlTools", AtIndex j, AtKey "audit"] in
  let u = declIdent (envOf s) q.login in
  andThen (specOf specs (boundPath s (bindingProgram audit))) $ \spec => case (routable (shape spec), shape spec) of
    (IsLoad, _) => Refused (neSingleton (MkRefusal (InDescription qat) (NotImplemented LoadAuditingSqlTool)))
    (IsRoute _, SnapshotCase _ _) => Refused (neSingleton (MkRefusal (InDescription qat) (NotImplemented SnapshotServedByEndpoint)))
    (IsRoute _, RoleSnapshotCase _ _) => Refused (neSingleton (MkRefusal (InDescription qat) (NotImplemented SnapshotServedByEndpoint)))
    (IsRoute ok, _) => case (isItSucc (integerToNat q.budget.value), spec.input) of
      (Yes pos, [RowsInput rows [(statement, _)]]) =>
        Done (MkMcpSqlTool u (spell (PsqlLoginRole root u)) (spellIn (ReaderSchema root) (SqlToolFn u))
                (integerToNat q.budget.value) pos (MkToolCall spec ok) rows statement)
      -- Check.Access proved the audit takes one relation of one text attribute, and the budget positive.
      _ => ice (Disagreed AdmissionAccess (SubjectDecl (declPath (envOf s) q.login)))

-- An MCP endpoint under its proof: its resources (texts and views, each name once), its tools in its proof's order.
mcpOf : (s : CheckedSchema) -> {0 pol : CheckedPolicies s} -> {0 progs : AdmittedPrograms s} -> List (ProgramSpec ev) -> ProvedEndpoint -> JsonPath -> (node : EndpointDesc) -> (0 _ : IsMcp node)
     -> List ((Binding s pol progs, EndpointUse), ToolDesc) -> List (Nat, CheckedSqlTool s pol progs, Binding s pol progs)
     -> Outcome (McpEndpoint lg)
mcpOf s specs pe at (EndpointMcp _ _ about _ _ _ resources) ItIsMcp tms qs =
  let ep = provedEndpointPath pe in
  case provedEndpointApps pe of
    HttpRoutes => ice (Disagreed AdmissionAccess (SubjectDecl ep))
    McpTools apps => case firstTwice (map descName resources) of
      Found n => mcpRefuse at ep (ResourceTwice n)
      Missing =>
        andThen (gatherAll (resourceOf ep at) (zip [0 .. length resources] resources)) $ \rs =>
          let texts = lefts rs
              views = rights rs in
          case distinctCols (map identNameText (map textName texts ++ map appName views)) of
            No _ => ice (TwoWhereOne TwiceArtifact (SubjectDecl ep))
            Yes distinct =>
              andThen (gatherAll (toolOf s specs ep at views) (zip [0 .. length tms] tms)) $ \ts =>
              andThen (gatherAll (sqlToolOf s specs ep at) qs) $ \sqs =>
                if length ts /= length tms
                   || map (\t => programPath (program (call t))) ts ++ map (\q => programPath (program q.audit)) sqs
                        /= map (.path) (provedEndpointPrograms pe)
                  then ice (LengthsDiffer PairNames (SubjectDecl ep))
                  else case decEq (length ts + length sqs) (length (provedEndpointPrograms pe)) of
                    No _ => ice (LengthsDiffer PairNames (SubjectDecl ep))
                    Yes counted =>
                      mapOutcome (\legal => MkMcpEndpoint pe about.text apps texts views distinct ts legal sqs counted) (legalAll ep apps ts)

-- Whether a login is the one named.
isLogin : LoginSpec -> DeclPath -> Bool
isLogin l (MkDeclPath _ q) = q.name == identUser l.login.declared

-- An endpoint's proofs on a login: one per principal it serves there.
proofsOn : (s : CheckedSchema) -> {0 pol : CheckedPolicies s} -> {0 progs : AdmittedPrograms s} -> AccessProofs (rosterOf (envOf s)) -> LoginSpec -> CheckedEndpoint s pol progs -> List ProvedEndpoint
proofsOn s proofs l e =
  let path = declPath (envOf s) (endpointDecl e) in
  filter (\pe => provedEndpointPath pe == path && isLogin l (provedEndpointLogin pe)) (provedEndpoints proofs)

-- Whether a door's binding runs on one proved part: its login and principal the part's.
onPart : (s : CheckedSchema) -> {0 pol : CheckedPolicies s} -> {0 progs : AdmittedPrograms s} -> ProvedEndpoint -> Served s pol progs -> Bool
onPart s pe sv = declPath (envOf s) sv.login == provedEndpointLogin pe
                 && declPath (envOf s) (bindingPrincipal sv.binding) == provedEndpointPrincipal pe

-- An MCP door's SQL tools whose audits run on one proved part, each with its index and its audit's binding there.
auditsOn : (s : CheckedSchema) -> {0 pol : CheckedPolicies s} -> {0 progs : AdmittedPrograms s} -> ProvedEndpoint -> List (CheckedSqlTool s pol progs) -> List (Nat, CheckedSqlTool s pol progs, Binding s pol progs)
auditsOn s pe qs = concatMap one (zip [0 .. length qs] qs)
  where
    one : (Nat, CheckedSqlTool s pol progs) -> List (Nat, CheckedSqlTool s pol progs, Binding s pol progs)
    one (j, q) = case filter (onPart s pe) (neToList q.audit) of
      (sv :: _) => [(j, q, sv.binding)]
      [] => []

-- An MCP door's tools on one proved part: each tool served on its login for its principal, with its node.
toolsOn : (s : CheckedSchema) -> {0 pol : CheckedPolicies s} -> {0 progs : AdmittedPrograms s} -> ProvedEndpoint -> List (McpTool s pol progs) -> List ToolDesc -> List ((Binding s pol progs, EndpointUse), ToolDesc)
toolsOn s pe ts ds = concatMap one (zip ts ds)
  where
    one : (McpTool s pol progs, ToolDesc) -> List ((Binding s pol progs, EndpointUse), ToolDesc)
    one (t, d) = case filter (onPart s pe) (neToList t.served) of
      (sv :: _) => [((sv.binding, t.use), d)]
      [] => []

||| Each login's endpoints: its HTTP endpoints' routes and its MCP endpoints, each under its proof.
export
loginEndpointsOf : (ls : LogicalSet) -> AccessProofs (SetRoster ls) -> List (ProgramSpec ev) -> List LoginSpec -> Outcome (List LoginEndpoints)
loginEndpointsOf ls proofs specs logins = gatherAll forLogin logins
  where
    -- an MCP door's part on this login: its tools and/or SQL tools served here under the one principal proved here;
    -- a caller's claims choose among a door's principals on one login (the edge's choice, lane R6e's descriptor), not yet served
    doorOn : {0 pol : CheckedPolicies (schemaOf ls)} -> {0 progs : AdmittedPrograms (schemaOf ls)}
          -> JsonPath -> (node : EndpointDesc) -> (0 _ : IsMcp node) -> List (McpTool (schemaOf ls) pol progs)
          -> List (CheckedSqlTool (schemaOf ls) pol progs) -> List ProvedEndpoint -> Outcome (List (McpEndpoint lg))
    doorOn _ _ _ _ _ [] = Done []
    doorOn at (EndpointMcp n t d a ds q r) ItIsMcp ts sqls [pe] =
      let tms = toolsOn (schemaOf ls) pe ts ds
          audits = auditsOn (schemaOf ls) pe sqls in
      if isNil tms && isNil audits then Done []
      else mapOutcome (\m => [m]) (mcpOf (schemaOf ls) specs pe at (EndpointMcp n t d a ds q r) ItIsMcp tms audits)
    doorOn at _ _ _ _ (_ :: _ :: _) =
      Refused (neSingleton (MkRefusal (InDescription at) (NotImplemented McpDoorTwoPrincipals)))
    forLogin : LoginSpec -> Outcome LoginEndpoints
    forLogin l =
      let es = endpoints (bindingsOf ls) in
      mapOutcome (\(hs, mcps) => MkLoginEndpoints l (concat hs) (concat mcps))
        (both (gatherAll (\e => case (endpointBody e, proofsOn (schemaOf ls) proofs l e) of
                                  (HttpBody _ rs, [pe]) => mapOutcome (\r => [r]) (httpRoutesOf (schemaOf ls) specs pe (neToList rs))
                                  (HttpBody _ _, []) => Done []
                                  (HttpBody _ _, _ :: _ :: _) => ice (TwoWhereOne TwiceArtifact (SubjectDecl (declPath (envOf (schemaOf ls)) (endpointDecl e))))
                                  (McpBody _ _ _ _ _, _) => Done []) es)
              (gatherAll (\e => case endpointBody e of
                                  HttpBody _ _ => Done []
                                  McpBody node mcp ts qs _ => doorOn (declAt (envOf (schemaOf ls)) (endpointDecl e)) node mcp ts qs (proofsOn (schemaOf ls) proofs l e)) es))
