||| Browser-safe typed HTTP client emitter (`clients/<root>/<login>.client.g.ts`): one self-contained TypeScript module
||| per login with HTTP endpoints, with zero imports from Node built-ins, `pg`, `@bjornpagen/grizzle-run`,
||| `@bjornpagen/grizzle-edge` or `effect`.
|||
||| Exports:
||| - `routes`: readonly literal route manifest array (`{ name, method, path, program, role, kind, status, bodyMode, cache, ifMatch } as const`);
||| - `routeCodecs`: pure per-route path/query builders, request body encoders, header encoders and response decoders;
||| - `createClient(transport)`: typed client factory over a plain Web `fetch` transport with zero optional fields,
|||   decoding responses into the closed `Ok | NotModified | Refused` discriminated union with `ETag` and `Cache-Control`.
module Grizzle.Emit.Client

import Data.List
import Data.List1
import Data.Fin
import Data.String
import Data.Vect
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Name
import Grizzle.Desc.Ast
import Grizzle.Desc.Spec
import Grizzle.Refusal
import Grizzle.Encoding.Sha256
import Grizzle.Program
import Grizzle.Emit.TsAst
import Grizzle.Emit.Contract
import Grizzle.Emit.Codecs
import Grizzle.Emit.Http

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- Emitted client module carrier

||| One emitted browser-safe client module (`clients/<root>/<login>.client.g.ts`).
public export
record ClientModule where
  constructor MkClientModule
  source : String

public export
Eq ClientModule where
  a == b = a.source == b.source

-- ---------------------------------------------------------------------------------------------------------------
-- Prelude names and collision-free domain / route identifiers

public export
preludeTypeNames : List String
preludeTypeNames =
  [ "HttpMethod", "SuccessStatus", "BodyMode", "RouteKind"
  , "RouteCachePolicy", "RouteIfMatchPolicy", "NonEmpty", "NoContent"
  , "QueryDefault", "IfMatchValue", "DateRange", "VectorInput"
  , "JsonNull", "JsonNumber", "JsonArray", "JsonObject", "Json"
  , "PageFrom", "BidirectionalPageFrom", "PageRequest", "PageEdge", "PageOf"
  , "HeaderValue", "RequestHeaders", "EtagValue", "StaleReason", "ViolatingKeys"
  , "ExpectedRefusal", "ClientError", "ClientResult", "DecodeResult", "EncodedBody"
  , "QueryParamEntry", "HeaderEntry", "ClientTransport", "RouteManifestEntry", "RouteCodec"
  , "ClientRouteCodecs", "Client" ]

||| A refinement domain's TypeScript type name in the browser client: its declared name, or `<name>$Domain` when it
||| would shadow one of the client prelude's exported type names.
public export
clientDomainName : DomainRef -> TsName
clientDomainName d =
  let raw = d.decl.name.userNameText in
  if elem raw preludeTypeNames then tsIdent (raw ++ "$Domain") else tsIdent raw

||| One checked HTTP route with its resolved, unique client method identifier.
public export
record ClientRoute (0 login : IdentName) where
  constructor MkClientRoute
  clientName : String
  endpoint   : EndpointRoutes login
  route      : Route

||| Assigns deterministic, collision-free method names to a login's checked HTTP routes: each route takes its program's
||| declared name when unique within the login, else `<program>$<n>` for subsequent occurrences.
assignRouteNames : List (EndpointRoutes lg, Route) -> List (ClientRoute lg)
assignRouteNames rs = go emptyMap rs
  where
    fresh : TotalMap String Nat -> String -> (String, TotalMap String Nat)
    fresh counts base = case lookupMap base counts of
      Missing => (base, insertMap base 1 counts)
      Found n => (base ++ "$" ++ show n, insertMap base (S n) counts)

    go : TotalMap String Nat -> List (EndpointRoutes lg, Route) -> List (ClientRoute lg)
    go _ [] = []
    go counts ((e, r) :: rest) =
      let (nm, counts') = fresh counts (programName (program r)) in
      MkClientRoute nm e r :: go counts' rest

||| The login's checked HTTP routes with assigned client method names.
export
clientRoutes : (l : LoginSpec) -> List (EndpointRoutes l.login.declared) -> Outcome (List (ClientRoute l.login.declared))
clientRoutes l es = mapOutcome assignRouteNames (checkedRoutes l es)

-- ---------------------------------------------------------------------------------------------------------------
-- Browser-safe TypeScript types (zero Runtime / Edge / Effect references)

clientScalarType : WireScalar -> TsType
clientScalarType WBool      = TBoolean
clientScalarType WInt2      = TNumber
clientScalarType WInt4      = TNumber
clientScalarType WInt8      = TBigint
clientScalarType WNatural   = TBigint
clientScalarType WFloat4    = TNumber
clientScalarType WFloat8    = TNumber
clientScalarType (WNumeric NumericIntegral) = TBigint
clientScalarType (WNumeric _) = TString
clientScalarType WTimestamp = TBigint
clientScalarType WDate      = TNumber
clientScalarType WDateRange = TRef (tsNameLit "DateRange") []
clientScalarType WUuid      = TString
clientScalarType WInet      = TString
clientScalarType WCidr      = TString
clientScalarType WMoney     = TString
clientScalarType WSha256    = TBytes

mutual
  clientWireType : WireDir -> Wire -> TsType
  clientWireType _ (Scalar s)            = clientScalarType s
  clientWireType _ (Text _)              = TString
  clientWireType _ (Bytea _ _)           = TBytes
  clientWireType InputWire  (Vector _ _ _) = TRef (tsNameLit "VectorInput") []
  clientWireType OutputWire (Vector _ _ _) = TArray TNumber
  clientWireType _ (Domain d _)          = TRef (clientDomainName d) []
  clientWireType dir (Record fs)         = TRecord (clientFieldTypes dir fs)
  clientWireType dir (Array w)           = TArray (clientWireType dir w)
  clientWireType dir (Sum _ _ (a ::: as)) = TUnion (clientArmType dir a ::: clientArmTypes dir as)
  clientWireType _ (EnumCodes _ hs)      = literals (map (keyText . snd) hs)

  clientFieldTypes : WireDir -> List (PropKey, Wire) -> List TsField
  clientFieldTypes _ [] = []
  clientFieldTypes dir ((k, w) :: fs) = MkTsField k (clientWireType dir w) :: clientFieldTypes dir fs

  clientArmType : WireDir -> (PropKey, List (PropKey, Wire)) -> TsType
  clientArmType dir (tag, fs) = TRecord (MkTsField "tag" (TLitString (keyText tag)) :: clientFieldTypes dir fs)

  clientArmTypes : WireDir -> List (PropKey, List (PropKey, Wire)) -> List TsType
  clientArmTypes _ [] = []
  clientArmTypes dir (a :: as) = clientArmType dir a :: clientArmTypes dir as

bodyAsChild : BodyShape -> ChildShape
bodyAsChild (MkBodyShape key card out kids) = MkChildShape key card out kids

mutual
  clientDeliveredShapeType : Cardinality -> List (PropKey, Wire) -> List ChildShape -> TsType
  clientDeliveredShapeType One out kids = TRecord (clientFieldTypes OutputWire out ++ clientChildShapeFieldTypes kids)
  clientDeliveredShapeType Many out kids = TArray (TRecord (clientFieldTypes OutputWire out ++ clientChildShapeFieldTypes kids))
  clientDeliveredShapeType AtLeastOne out kids = TRef (tsNameLit "NonEmpty") [TRecord (clientFieldTypes OutputWire out ++ clientChildShapeFieldTypes kids)]

  clientChildShapeFieldTypes : List ChildShape -> List TsField
  clientChildShapeFieldTypes [] = []
  clientChildShapeFieldTypes (MkChildShape key card out kids :: rest) =
    MkTsField key (clientDeliveredShapeType card out kids) :: clientChildShapeFieldTypes rest

-- ---------------------------------------------------------------------------------------------------------------
-- Property access & literal key formatting

readProp : String -> PropKey -> String
readProp obj ProtoKey = obj ++ ".__proto__"
readProp obj (BareKey k _) = obj ++ "." ++ k
readProp obj (QuotedKey k _) = obj ++ "[" ++ tsString k ++ "]"

objPropKey : PropKey -> String
objPropKey ProtoKey = "[\"__proto__\"]"
objPropKey (BareKey k _) = k
objPropKey (QuotedKey k _) = tsString k

-- ---------------------------------------------------------------------------------------------------------------
-- Path segment encoding (matching packages/edge/src/serve.ts memberJson)

pathScalarExpr : ScalarWire -> String -> String
pathScalarExpr (ScalarOf WBool)      v = "wire.pathBool(" ++ v ++ ")"
pathScalarExpr (ScalarOf WInt2)      v = "wire.pathInt(" ++ v ++ ")"
pathScalarExpr (ScalarOf WInt4)      v = "wire.pathInt(" ++ v ++ ")"
pathScalarExpr (ScalarOf WInt8)      v = "wire.pathBigInt(" ++ v ++ ")"
pathScalarExpr (ScalarOf WNatural)   v = "wire.pathBigInt(" ++ v ++ ")"
pathScalarExpr (ScalarOf WFloat4)    v = "wire.pathFloat(" ++ v ++ ")"
pathScalarExpr (ScalarOf WFloat8)    v = "wire.pathFloat(" ++ v ++ ")"
pathScalarExpr (ScalarOf (WNumeric NumericIntegral)) v = "wire.pathBigInt(" ++ v ++ ")"
pathScalarExpr (ScalarOf (WNumeric _)) v = v
pathScalarExpr (ScalarOf WTimestamp) v = "wire.timestampToText(" ++ v ++ ")"
pathScalarExpr (ScalarOf WDate)      v = "wire.dateToText(" ++ v ++ ")"
pathScalarExpr (ScalarOf WDateRange) v = "wire.dateToText(" ++ v ++ ".start) + \",\" + wire.dateToText(" ++ v ++ ".end)"
pathScalarExpr (ScalarOf WUuid)      v = v
pathScalarExpr (ScalarOf WInet)      v = v
pathScalarExpr (ScalarOf WCidr)      v = v
pathScalarExpr (ScalarOf WMoney)     v = v
pathScalarExpr (ScalarOf WSha256)    v = "wire.bytesToBase64(" ++ v ++ ")"
pathScalarExpr (TextOf _)            v = v
pathScalarExpr (ByteaOf _ _)         v = "wire.bytesToBase64(" ++ v ++ ")"
pathScalarExpr (VectorOf _ _ _)      _ = "\"\""
pathScalarExpr (DomainOf _ w)        v = pathScalarExpr w v

hasPathMember : List (RouteSegment k) -> Bool
hasPathMember [] = False
hasPathMember (SegLiteral _ :: rest) = hasPathMember rest
hasPathMember (SegMember _ _ :: _) = True

hasDefaultedQuery : List (RouteQueryParam k) -> Bool
hasDefaultedQuery [] = False
hasDefaultedQuery (q :: qs) = case q.presence of
  QueryDefaulted _ => True
  QueryRequired => hasDefaultedQuery qs

allPositions : (xs : List InputMember) -> List (Fin (length xs), InputMember)
allPositions [] = []
allPositions (x :: xs) = (FZ, x) :: map (\(i, m) => (FS i, m)) (allPositions xs)

isDefaultedQuery : Fin k -> List (RouteQueryParam k) -> Bool
isDefaultedQuery _ [] = False
isDefaultedQuery i (q :: qs) = case q.presence of
  QueryDefaulted _ => if q.memberIdx == i then True else isDefaultedQuery i qs
  QueryRequired => isDefaultedQuery i qs

isValidatorParam : Fin k -> RouteCache k -> Bool
isValidatorParam i (EmitValidator j _ _ _) = i == j
isValidatorParam _ _ = False

isIfMatchParam : Fin k -> RouteIfMatch k -> Bool
isIfMatchParam i (EmitIfMatchParam j _) = i == j
isIfMatchParam _ EmitIfMatchNone = False

routeInputFields : (r : Route) -> List TsField
routeInputFields (MkRoute p _ (Declared _ _ qs _ cache im)) = go (allPositions (input p))
  where
    go : List (Fin (length (input p)), InputMember) -> List TsField
    go [] = []
    go ((i, m) :: rest) =
      if isValidatorParam i cache then go rest
      else
        let baseTy = clientWireType InputWire (memberWire m)
            ty = if isDefaultedQuery i qs
                   then TRef (tsNameLit "QueryDefault") [baseTy]
                   else if isIfMatchParam i im
                     then TRef (tsNameLit "IfMatchValue") [baseTy]
                     else baseTy in
        MkTsField (memberName m) ty :: go rest

-- ---------------------------------------------------------------------------------------------------------------
-- JSON encoding expressions (matching packages/run/src/json.ts `decode` expectations)

encScalarExpr : WireScalar -> String -> String
encScalarExpr WBool      v = v
encScalarExpr WInt2      v = "wire.encInt(" ++ v ++ ")"
encScalarExpr WInt4      v = "wire.encInt(" ++ v ++ ")"
encScalarExpr WInt8      v = "wire.encBigInt(" ++ v ++ ")"
encScalarExpr WNatural   v = "wire.encBigInt(" ++ v ++ ")"
encScalarExpr WFloat4    v = "wire.encFloat(" ++ v ++ ")"
encScalarExpr WFloat8    v = "wire.encFloat(" ++ v ++ ")"
encScalarExpr (WNumeric NumericIntegral) v = "wire.encBigInt(" ++ v ++ ")"
encScalarExpr (WNumeric _) v = "wire.encNumeric(" ++ v ++ ")"
encScalarExpr WTimestamp v = "wire.timestampToText(" ++ v ++ ")"
encScalarExpr WDate      v = "wire.dateToText(" ++ v ++ ")"
encScalarExpr WDateRange v = "wire.encDateRange(" ++ v ++ ")"
encScalarExpr WUuid      v = v
encScalarExpr WInet      v = v
encScalarExpr WCidr      v = v
encScalarExpr WMoney     v = v
encScalarExpr WSha256    v = "wire.bytesToBase64(" ++ v ++ ")"

mutual
  encWireExpr : Nat -> Wire -> String -> String
  encWireExpr _ (Scalar s)      v = encScalarExpr s v
  encWireExpr _ (Text _)        v = v
  encWireExpr _ (Bytea _ _)     v = "wire.bytesToBase64(" ++ v ++ ")"
  encWireExpr _ (Vector _ _ _)  v = "wire.encVector(" ++ v ++ ")"
  encWireExpr d (Domain _ w)    v = encWireExpr d w v
  encWireExpr d (Record fs)     v = "wire.jsonObject([" ++ commaSep (encFieldPairs d fs v) ++ "])"
  encWireExpr d (Array w)       v =
    let ev = "e" ++ show d
        et = printType (clientWireType InputWire w) in
    "wire.jsonArray(" ++ v ++ ".map((" ++ ev ++ ": " ++ et ++ "): Json => " ++ encWireExpr (S d) w ev ++ "))"
  encWireExpr d s@(Sum _ _ (a ::: as)) v =
    let sv = "s" ++ show d
        st = printType (clientWireType InputWire s)
        cases = encArmCase d sv a :: encArmCases d sv as in
    "((" ++ sv ++ ": " ++ st ++ "): Json => { switch (" ++ sv ++ ".tag) { " ++ joinBy " " cases ++ " } })(" ++ v ++ ")"
  encWireExpr _ (EnumCodes _ []) v = "wire.encNever(" ++ v ++ ")"
  encWireExpr _ (EnumCodes _ (_ :: _)) v = v

  encFieldPairs : Nat -> List (PropKey, Wire) -> String -> List String
  encFieldPairs _ [] _ = []
  encFieldPairs d ((k, w) :: fs) v =
    ("[" ++ tsString (keyText k) ++ ", " ++ encWireExpr d w (readProp v k) ++ "]") :: encFieldPairs d fs v

  encArmCase : Nat -> String -> (PropKey, List (PropKey, Wire)) -> String
  encArmCase d sv (tag, fs) =
    let tagPair = "[\"tag\", " ++ tsString (keyText tag) ++ "]"
        allPairs = tagPair :: encFieldPairs (S d) fs sv in
    "case " ++ tsString (keyText tag) ++ ": return wire.jsonObject([" ++ commaSep allPairs ++ "]);"

  encArmCases : Nat -> String -> List (PropKey, List (PropKey, Wire)) -> List String
  encArmCases _ _ [] = []
  encArmCases d sv (a :: as) = encArmCase d sv a :: encArmCases d sv as

-- ---------------------------------------------------------------------------------------------------------------
-- JSON decoding expressions (matching packages/run/src/json.ts `of` output)

decScalarExpr : WireScalar -> String -> String
decScalarExpr WBool      j = "wire.decBool(" ++ j ++ ")"
decScalarExpr WInt2      j = "wire.decInt2(" ++ j ++ ")"
decScalarExpr WInt4      j = "wire.decInt4(" ++ j ++ ")"
decScalarExpr WInt8      j = "wire.decInt8(" ++ j ++ ")"
decScalarExpr WNatural   j = "wire.decNatural(" ++ j ++ ")"
decScalarExpr WFloat4    j = "wire.decFloat(" ++ j ++ ")"
decScalarExpr WFloat8    j = "wire.decFloat(" ++ j ++ ")"
decScalarExpr (WNumeric NumericIntegral) j = "wire.decNumericIntegral(" ++ j ++ ")"
decScalarExpr (WNumeric _) j = "wire.decNumeric(" ++ j ++ ")"
decScalarExpr WTimestamp j = "wire.decTimestamp(" ++ j ++ ")"
decScalarExpr WDate      j = "wire.decDate(" ++ j ++ ")"
decScalarExpr WDateRange j = "wire.decDateRange(" ++ j ++ ")"
decScalarExpr WUuid      j = "wire.decText(" ++ j ++ ")"
decScalarExpr WInet      j = "wire.decText(" ++ j ++ ")"
decScalarExpr WCidr      j = "wire.decText(" ++ j ++ ")"
decScalarExpr WMoney     j = "wire.decText(" ++ j ++ ")"
decScalarExpr WSha256    j = "wire.decSha256(" ++ j ++ ")"

mutual
  decWireExpr : Nat -> Wire -> String -> String
  decWireExpr _ (Scalar s)       j = decScalarExpr s j
  decWireExpr _ (Text _)         j = "wire.decText(" ++ j ++ ")"
  decWireExpr _ (Bytea _ _)      j = "wire.decBytes(" ++ j ++ ")"
  decWireExpr _ (Vector dim _ _) j = "wire.decVector(" ++ j ++ ", " ++ show (cast {to = Integer} dim) ++ ")"
  decWireExpr d (Domain _ w)     j = decWireExpr d w j
  decWireExpr _ (Record [])      j = "wire.decZeroObject(" ++ j ++ ")"
  decWireExpr d (Record fs@(_ :: _)) j =
    let ty = printType (clientWireType OutputWire (Record fs))
        ov = "o" ++ show d
        keys = "[" ++ commaSep (map (tsString . keyText . fst) fs) ++ "]"
        (stmts, entries) = decFieldStmts d 0 ov fs in
    "wire.decObject<" ++ ty ++ ">(" ++ j ++ ", " ++ keys ++ ", (" ++ ov ++ "): DecodeResult<" ++ ty ++ "> => { "
      ++ joinBy " " stmts ++ " return wire.ok({ " ++ commaSep entries ++ " }); })"
  decWireExpr d (Array w)        j =
    let ty = printType (clientWireType OutputWire w)
        ev = "e" ++ show d in
    "wire.decArray<" ++ ty ++ ">(" ++ j ++ ", (" ++ ev ++ "): DecodeResult<" ++ ty ++ "> => " ++ decWireExpr (S d) w ev ++ ")"
  decWireExpr d s@(Sum _ _ (a ::: as)) j =
    let ty = printType (clientWireType OutputWire s)
        ov = "o" ++ show d
        tv = "t" ++ show d
        cases = decArmCase (S d) ty ov a :: decArmCases (S d) ty ov as in
    "wire.decTag<" ++ ty ++ ">(" ++ j ++ ", (" ++ ov ++ ", " ++ tv ++ "): DecodeResult<" ++ ty ++ "> => { switch (" ++ tv ++ ") { "
      ++ joinBy " " cases ++ " default: return wire.fail(\"unknown tag: \" + " ++ tv ++ "); } })"
  decWireExpr _ (EnumCodes _ []) _ = "wire.fail(\"uninhabited enumeration\")"
  decWireExpr d (EnumCodes _ hs@(_ :: _)) j =
    let ty = printType (literals (map (keyText . snd) hs))
        ev = "h" ++ show d
        cond = joinBy " || " (map (\(_, h) => ev ++ " === " ++ tsString (keyText h)) hs) in
    "((" ++ ev ++ ": Json): DecodeResult<" ++ ty ++ "> => " ++ cond ++ " ? wire.ok(" ++ ev ++ ") : wire.fail(\"expected enumeration handle\"))(" ++ j ++ ")"

  decFieldStmts : Nat -> Nat -> String -> List (PropKey, Wire) -> (List String, List String)
  decFieldStmts _ _ _ [] = ([], [])
  decFieldStmts d i ov ((k, w) :: fs) =
    let fv = "f" ++ show d ++ "_" ++ show i
        stmt = "const " ++ fv ++ " = " ++ decWireExpr (S d) w ("wire.member(" ++ ov ++ ", " ++ tsString (keyText k) ++ ")") ++ "; if (" ++ fv ++ ".tag === \"Malformed\") return " ++ fv ++ ";"
        entry = objPropKey k ++ ": " ++ fv ++ ".value"
        (moreStmts, moreEntries) = decFieldStmts d (S i) ov fs in
    (stmt :: moreStmts, entry :: moreEntries)

  decArmCase : Nat -> String -> String -> (PropKey, List (PropKey, Wire)) -> String
  decArmCase d sumTy ov (tag, []) =
    let av = "_a" ++ show d in
    "case " ++ tsString (keyText tag) ++ ": return wire.decArm<" ++ sumTy ++ ">(" ++ ov ++ ", [\"tag\"], (" ++ av ++ "): DecodeResult<" ++ sumTy ++ "> => wire.ok({ tag: " ++ tsString (keyText tag) ++ " }));"
  decArmCase d sumTy ov (tag, fs@(_ :: _)) =
    let av = "a" ++ show d
        keys = "[" ++ commaSep ("\"tag\"" :: map (tsString . keyText . fst) fs) ++ "]"
        (stmts, entries) = decFieldStmts (S d) 0 av fs in
    "case " ++ tsString (keyText tag) ++ ": return wire.decArm<" ++ sumTy ++ ">(" ++ ov ++ ", " ++ keys ++ ", (" ++ av ++ "): DecodeResult<" ++ sumTy ++ "> => { "
      ++ joinBy " " stmts ++ " return wire.ok({ " ++ commaSep (("tag: " ++ tsString (keyText tag)) :: entries) ++ " }); });"

  decArmCases : Nat -> String -> String -> List (PropKey, List (PropKey, Wire)) -> List String
  decArmCases _ _ _ [] = []
  decArmCases d sumTy ov (a :: as) = decArmCase d sumTy ov a :: decArmCases d sumTy ov as

mutual
  decNestedShapeRowExpr : Nat -> String -> List (PropKey, Wire) -> List ChildShape -> String -> String
  decNestedShapeRowExpr _ _ [] [] j = "wire.decZeroObject(" ++ j ++ ")"
  decNestedShapeRowExpr d rowTy fs kids j =
    let ov = "o" ++ show d
        allKeys = map (tsString . keyText . fst) fs ++ childShapeKeyStrings kids
        (fStmts, fEntries) = decFieldStmts (S d) 0 ov fs
        (cStmts, cEntries) = decChildShapeStmts (S d) (length fs) ov kids in
    "wire.decObject<" ++ rowTy ++ ">(" ++ j ++ ", [" ++ commaSep allKeys ++ "], (" ++ ov ++ "): DecodeResult<" ++ rowTy ++ "> => { "
      ++ joinBy " " (fStmts ++ cStmts) ++ " return wire.ok({ " ++ commaSep (fEntries ++ cEntries) ++ " }); })"

  childShapeKeyStrings : List ChildShape -> List String
  childShapeKeyStrings [] = []
  childShapeKeyStrings (MkChildShape key _ _ _ :: rest) = tsString (keyText key) :: childShapeKeyStrings rest

  decChildShapeStmts : Nat -> Nat -> String -> List ChildShape -> (List String, List String)
  decChildShapeStmts _ _ _ [] = ([], [])
  decChildShapeStmts d i ov (MkChildShape key card out grand :: rest) =
    let fv = "f" ++ show d ++ "_" ++ show i
        childRowTy = printType (TRecord (clientFieldTypes OutputWire out ++ clientChildShapeFieldTypes grand))
        raw = "wire.member(" ++ ov ++ ", " ++ tsString (keyText key) ++ ")"
        ev = "c" ++ show d ++ "_" ++ show i
        decExpr = case card of
          One => decNestedShapeRowExpr (S d) childRowTy out grand raw
          Many => "wire.decArray<" ++ childRowTy ++ ">(" ++ raw ++ ", (" ++ ev ++ "): DecodeResult<" ++ childRowTy ++ "> => " ++ decNestedShapeRowExpr (S (S d)) childRowTy out grand ev ++ ")"
          AtLeastOne => "wire.decNonEmpty<" ++ childRowTy ++ ">(" ++ raw ++ ", (" ++ ev ++ "): DecodeResult<" ++ childRowTy ++ "> => " ++ decNestedShapeRowExpr (S (S d)) childRowTy out grand ev ++ ")"
        stmt = "const " ++ fv ++ " = " ++ decExpr ++ "; if (" ++ fv ++ ".tag === \"Malformed\") return " ++ fv ++ ";"
        entry = objPropKey key ++ ": " ++ fv ++ ".value"
        (moreStmts, moreEntries) = decChildShapeStmts d (S i) ov rest in
    (stmt :: moreStmts, entry :: moreEntries)

-- ---------------------------------------------------------------------------------------------------------------
-- Per-route types, path builder, body encoder, header encoder, output decoder, expected decoder

routeKindText : {0 ev : Evidence} -> CaseSpec ev k -> String
routeKindText (ReadCase _ _ _ _) = "Read"
routeKindText (RoleReadCase _ _) = "RoleRead"
routeKindText (PageCase _ _ _)   = "Page"
routeKindText (WriteCase _ _ _ _ _) = "Write"
routeKindText (LoadCase _ _ _ _ _) = "Write"
routeKindText (SnapshotCase _ _) = "Snapshot"
routeKindText (RoleSnapshotCase _ _) = "RoleSnapshot"

uniqueExpectedArms : List ExpectedArmSpec -> List IdentName
uniqueExpectedArms = nub . map (.arm)

routeExpectedArms : {0 ev : Evidence} -> ProgramSpec ev -> List IdentName
routeExpectedArms p = case shape p of
  WriteCase _ _ _ arms _ => uniqueExpectedArms arms
  _ => []

routeInputTypeName : ClientRoute lg -> TsName
routeInputTypeName cr = tsIdent (cr.clientName ++ "$Input")

routeRowTypeName : ClientRoute lg -> TsName
routeRowTypeName cr = tsIdent (cr.clientName ++ "$Row")

routeRequestTypeName : ClientRoute lg -> TsName
routeRequestTypeName cr = tsIdent (cr.clientName ++ "$Request")

routeOutputTypeName : ClientRoute lg -> TsName
routeOutputTypeName cr = tsIdent (cr.clientName ++ "$Output")

routeExpectedTypeName : ClientRoute lg -> TsName
routeExpectedTypeName cr = tsIdent (cr.clientName ++ "$Expected")

routeErrorTypeName : ClientRoute lg -> TsName
routeErrorTypeName cr = tsIdent (cr.clientName ++ "$Error")

routeRowFields : {0 ev : Evidence} -> ProgramSpec ev -> List TsField
routeRowFields p = case shape p of
  ReadCase _ _ kids _   => clientFieldTypes OutputWire (output p) ++ clientChildShapeFieldTypes (shapesOf kids)
  PageCase _ kids _     => clientFieldTypes OutputWire (output p) ++ clientChildShapeFieldTypes (shapesOf kids)
  SnapshotCase bs _     => clientChildShapeFieldTypes (map (bodyAsChild . bodyShape) (forget bs))
  RoleSnapshotCase sh _ => clientChildShapeFieldTypes (map bodyAsChild (forget sh))
  _ => clientFieldTypes OutputWire (output p)

printNamedRecord : TsName -> List TsField -> String
printNamedRecord n [] = "export type " ++ tsNameText n ++ " = Readonly<Record<string, never>>;"
printNamedRecord n fs = printInterface n fs

routeTypeDecls : ClientRoute lg -> List String
routeTypeDecls cr =
  let p = program cr.route
      inName = routeInputTypeName cr
      rowName = routeRowTypeName cr
      reqName = routeRequestTypeName cr
      outName = routeOutputTypeName cr
      errName = routeErrorTypeName cr
      inDecl = printNamedRecord inName (routeInputFields cr.route)
      rowDecl = printNamedRecord rowName (routeRowFields p)
      reqType = case shape p of
        PageCase (BidirectionalSpec _ _ _ _ _) _ _ =>
          TRef (tsNameLit "PageRequest") [TRef inName [], TRef (tsNameLit "BidirectionalPageFrom") []]
        PageCase _ _ _ =>
          TRef (tsNameLit "PageRequest") [TRef inName [], TRef (tsNameLit "PageFrom") []]
        _ => TRef inName []
      reqDecl = "export type " ++ tsNameText reqName ++ " = " ++ printType reqType ++ ";"
      rowRef = TRef rowName []
      outType = if routeStatus cr.route == Status204
        then TRef (tsNameLit "NoContent") []
        else case shape p of
          ReadCase One _ _ _        => rowRef
          ReadCase Many _ _ _       => TArray rowRef
          ReadCase AtLeastOne _ _ _ => TRef (tsNameLit "NonEmpty") [rowRef]
          RoleReadCase One _        => rowRef
          RoleReadCase Many _       => TArray rowRef
          RoleReadCase AtLeastOne _ => TRef (tsNameLit "NonEmpty") [rowRef]
          PageCase _ _ _            => TRef (tsNameLit "PageOf") [rowRef]
          SnapshotCase _ _          => rowRef
          RoleSnapshotCase _ _      => rowRef
          WriteCase _ _ _ [] _      => rowRef
          WriteCase _ _ _ arms@(_ :: _) _ =>
            let committed = TRecord [MkTsField "tag" (TLitString "committed"), MkTsField "row" rowRef]
                okArms = uniqueExpectedArms (filter (\a => a.status == ExpectedOk) arms) in
            case okArms of
              [] => committed
              _  => TUnion (committed ::: map (\a => TRecord [MkTsField "tag" (TLitString (identNameText a))]) okArms)
          _ => rowRef
      outDecl = "export type " ++ tsNameText outName ++ " = " ++ printType outType ++ ";"
      expDecls = case routeExpectedArms p of
        [] => ["export type " ++ tsNameText errName ++ " = ClientError;"]
        arms@(_ :: _) =>
          let expName = routeExpectedTypeName cr
              expType = literals (map identNameText arms) in
          [ "export type " ++ tsNameText expName ++ " = " ++ printType expType ++ ";"
          , "export type " ++ tsNameText errName ++ " = ExpectedRefusal<" ++ tsNameText expName ++ "> | ClientError;" ] in
  [inDecl, rowDecl, reqDecl, outDecl] ++ expDecls

routeBuildPathExpr : ClientRoute lg -> String
routeBuildPathExpr cr@(MkClientRoute _ _ (MkRoute p _ (Declared _ segs qs _ _ _))) =
  let reqTy = tsNameText (routeRequestTypeName cr)
      list = neToList segs
      root = case shape p of
        PageCase _ _ _ => "input.input"
        _ => "input"
      baseExpr = if not (hasPathMember list)
        then tsString (fastConcat (concatMap (\s => ["/", case s of { SegLiteral t => t.text; SegMember _ _ => "" }]) list))
        else
          let parts = map (\s => case s of
                SegLiteral t => tsString ("/" ++ t.text)
                SegMember idx w =>
                  let member = memberName (index' (input p) idx) in
                  "\"/\" + encodeURIComponent(" ++ pathScalarExpr w (readProp root member) ++ ")") list in
          joinBy " + " parts in
  case qs of
    [] =>
      if not (hasPathMember list)
        then "(_input: " ++ reqTy ++ "): string => " ++ baseExpr
        else "(input: " ++ reqTy ++ "): string => " ++ baseExpr
    _ =>
      if not (hasDefaultedQuery qs)
        then
          let pairs = map (\q =>
                let member = memberName (index' (input p) q.memberIdx) in
                "[" ++ tsString q.queryName.text ++ ", " ++ pathScalarExpr q.wire (readProp root member) ++ "]") qs in
          "(input: " ++ reqTy ++ "): string => wire.appendQuery(" ++ baseExpr ++ ", [" ++ commaSep pairs ++ "])"
        else
          let stmts = map (\q =>
                let member = memberName (index' (input p) q.memberIdx)
                    acc = readProp root member in
                case q.presence of
                  QueryRequired =>
                    "q.push([" ++ tsString q.queryName.text ++ ", " ++ pathScalarExpr q.wire acc ++ "]);"
                  QueryDefaulted _ =>
                    "if (" ++ acc ++ ".tag === \"Value\") q.push([" ++ tsString q.queryName.text ++ ", " ++ pathScalarExpr q.wire (acc ++ ".value") ++ "]);") qs in
          "(input: " ++ reqTy ++ "): string => { const q: Array<QueryParamEntry> = []; " ++ joinBy " " stmts ++ " return wire.appendQuery(" ++ baseExpr ++ ", q); }"

unindexedFilter : (ms : List InputMember) -> List (Fin (length ms)) -> List (PropKey, Wire)
unindexedFilter ms bound = go (allPositions ms)
  where
    go : List (Fin (length ms), InputMember) -> List (PropKey, Wire)
    go [] = []
    go ((i, m) :: rest) =
      if elem i bound then go rest
      else (memberName m, memberWire m) :: go rest

routeEncodeBodyExpr : ClientRoute lg -> String
routeEncodeBodyExpr cr =
  let r = cr.route
      reqTy = tsNameText (routeRequestTypeName cr) in
  case routeBodyMode r of
    BodyNone => "(_input: " ++ reqTy ++ "): EncodedBody => wire.noBody"
    BodyEmptyOrJson => "(_input: " ++ reqTy ++ "): EncodedBody => wire.noBody"
    BodyJson => case shape (program r) of
      PageCase _ _ _ =>
        let allFs = inputFields (input (program r))
            inObj = case allFs of
              [] => "wire.jsonObject([])"
              _  => "wire.jsonObject([" ++ commaSep (encFieldPairs 0 allFs "input.input") ++ "])" in
        "(input: " ++ reqTy ++ "): EncodedBody => wire.body(wire.encPageRequest(" ++ inObj ++ ", input.size, input.from))"
      _ =>
        let bodyFs = unindexedFilter (input (program r)) (routeBoundMembers r) in
        case bodyFs of
          [] => "(_input: " ++ reqTy ++ "): EncodedBody => wire.noBody"
          _  => "(input: " ++ reqTy ++ "): EncodedBody => wire.body(wire.jsonObject([" ++ commaSep (encFieldPairs 0 bodyFs "input") ++ "]))"

routeEncodeHeadersExpr : ClientRoute lg -> String
routeEncodeHeadersExpr cr@(MkClientRoute _ _ (MkRoute p _ (Declared _ _ _ _ _ im))) =
  let reqTy = tsNameText (routeRequestTypeName cr) in
  case im of
    EmitIfMatchNone => "(_input: " ++ reqTy ++ "): ReadonlyArray<HeaderEntry> => wire.noRouteHeaders"
    EmitIfMatchParam idx w =>
      let member = memberName (index' (input p) idx)
          root = case shape p of
            PageCase _ _ _ => "input.input"
            _ => "input"
          vTy = printType (clientWireType InputWire (scalarWire w)) in
      "(input: " ++ reqTy ++ "): ReadonlyArray<HeaderEntry> => wire.ifMatchHeader(" ++ readProp root member ++ ", (v: " ++ vTy ++ "): string => " ++ pathScalarExpr w "v" ++ ")"

routeRowDecoderExpr : ClientRoute lg -> String -> String
routeRowDecoderExpr cr j =
  let p = program cr.route
      rowTy = tsNameText (routeRowTypeName cr) in
  case shape p of
    ReadCase _ _ kids _ => decNestedShapeRowExpr 0 rowTy (output p) (shapesOf kids) j
    PageCase _ kids _   => decNestedShapeRowExpr 0 rowTy (output p) (shapesOf kids) j
    _ => decNestedShapeRowExpr 0 rowTy (output p) [] j

routeOutputDecoderDecl : ClientRoute lg -> String
routeOutputDecoderDecl cr =
  let p = program cr.route
      nm = cr.clientName
      fnName = tsNameText (tsIdent ("decode$" ++ nm))
      rowTy = tsNameText (routeRowTypeName cr)
      outTy = tsNameText (routeOutputTypeName cr)
      body = if routeStatus cr.route == Status204
        then "wire.decNoContentJson(j)"
        else case shape p of
          ReadCase One _ _ _        => routeRowDecoderExpr cr "j"
          ReadCase Many _ _ _       => "wire.decArray<" ++ rowTy ++ ">(j, (r): DecodeResult<" ++ rowTy ++ "> => " ++ routeRowDecoderExpr cr "r" ++ ")"
          ReadCase AtLeastOne _ _ _ => "wire.decNonEmpty<" ++ rowTy ++ ">(j, (r): DecodeResult<" ++ rowTy ++ "> => " ++ routeRowDecoderExpr cr "r" ++ ")"
          RoleReadCase One _        => routeRowDecoderExpr cr "j"
          RoleReadCase Many _       => "wire.decArray<" ++ rowTy ++ ">(j, (r): DecodeResult<" ++ rowTy ++ "> => " ++ routeRowDecoderExpr cr "r" ++ ")"
          RoleReadCase AtLeastOne _ => "wire.decNonEmpty<" ++ rowTy ++ ">(j, (r): DecodeResult<" ++ rowTy ++ "> => " ++ routeRowDecoderExpr cr "r" ++ ")"
          PageCase _ _ _            => "wire.decPage<" ++ rowTy ++ ">(j, (r): DecodeResult<" ++ rowTy ++ "> => " ++ routeRowDecoderExpr cr "r" ++ ")"
          SnapshotCase bs _         => decNestedShapeRowExpr 0 outTy [] (map (bodyAsChild . bodyShape) (forget bs)) "j"
          RoleSnapshotCase sh _     => decNestedShapeRowExpr 0 outTy [] (map bodyAsChild (forget sh)) "j"
          WriteCase _ _ _ [] _      => routeRowDecoderExpr cr "j"
          WriteCase _ _ _ arms@(_ :: _) _ =>
            let okArms = uniqueExpectedArms (filter (\a => a.status == ExpectedOk) arms)
                rowFn = "((r: Json): DecodeResult<" ++ rowTy ++ "> => " ++ routeRowDecoderExpr cr "r" ++ ")"
                armCases = concatMap (\a =>
                  "case " ++ tsString (identNameText a) ++ ": return wire.decArm<" ++ outTy ++ ">(o, [\"tag\"], (_a): DecodeResult<" ++ outTy ++ "> => wire.ok({ tag: " ++ tsString (identNameText a) ++ " })); ") okArms in
            "wire.decTag<" ++ outTy ++ ">(j, (o, t): DecodeResult<" ++ outTy ++ "> => { switch (t) { case \"committed\": return wire.decArm<" ++ outTy ++ ">(o, [\"tag\", \"row\"], (a): DecodeResult<" ++ outTy ++ "> => { const row = " ++ rowFn ++ "(wire.member(a, \"row\")); if (row.tag === \"Malformed\") return row; return wire.ok({ tag: \"committed\", row: row.value }); }); "
              ++ armCases ++ "default: return wire.fail(\"unknown write outcome tag: \" + t); } })"
          _ => routeRowDecoderExpr cr "j" in
  "const " ++ fnName ++ " = (j: Json): DecodeResult<" ++ outTy ++ "> => " ++ body ++ ";"

routeExpectedDecoderDecl : ClientRoute lg -> List String
routeExpectedDecoderDecl cr =
  let p = program cr.route
      nm = cr.clientName in
  case routeExpectedArms p of
    [] => []
    arms@(_ :: _) =>
      let fnName = tsNameText (tsIdent ("expected$" ++ nm))
          errTy = tsNameText (routeErrorTypeName cr)
          cond = joinBy " || " (map (\a => "code === " ++ tsString (identNameText a)) arms) in
      [ "const " ++ fnName ++ " = (code: string, constraint: string): DecodeResult<" ++ errTy ++ "> => "
          ++ cond ++ " ? wire.ok({ tag: \"ExpectedRefusal\", code, constraint }) : wire.fail(\"unknown expected refusal code: \" + code);" ]

-- ---------------------------------------------------------------------------------------------------------------
-- Manifest, codecs object and createClient

routeManifestEntry : LoginSpec -> ClientRoute lg -> String
routeManifestEntry l cr@(MkClientRoute nm ep r@(MkRoute p _ (Declared m _ _ st cache im))) =
  let bodyModeTxt = case routeBodyMode r of
        BodyNone => "none"
        BodyEmptyOrJson => "emptyOrJson"
        BodyJson => "json"
      cacheTxt = case cache of
        EmitNoStore => "{ kind: \"noStore\" }"
        EmitNoCache => "{ kind: \"noCache\" }"
        EmitPrivateMaxAge s => "{ kind: \"privateMaxAge\", seconds: " ++ show s.value ++ " }"
        EmitImmutable => "{ kind: \"immutable\" }"
        EmitValidator _ _ _ _ => "{ kind: \"validator\" }"
      ifMatchTxt = case im of
        EmitIfMatchNone => "{ kind: \"none\" }"
        EmitIfMatchParam j _ => "{ kind: \"param\", name: " ++ tsString (keyText (memberName (index' (input p) j))) ++ " }" in
  "\t{\n"
  ++ "\t\tname: " ++ tsString nm ++ ",\n"
  ++ "\t\tmethod: " ++ tsString (wireWord methodWords m) ++ ",\n"
  ++ "\t\tpath: " ++ tsString (routePath l r) ++ ",\n"
  ++ "\t\tprogram: " ++ tsString (programName p) ++ ",\n"
  ++ "\t\trole: " ++ tsString (roleOf ep).userNameText ++ ",\n"
  ++ "\t\tkind: " ++ tsString (routeKindText (shape p)) ++ ",\n"
  ++ "\t\tstatus: " ++ show (statusCode st) ++ ",\n"
  ++ "\t\tbodyMode: " ++ tsString bodyModeTxt ++ ",\n"
  ++ "\t\tcache: " ++ cacheTxt ++ ",\n"
  ++ "\t\tifMatch: " ++ ifMatchTxt ++ "\n"
  ++ "\t}"

routeCodecInterfaceMember : ClientRoute lg -> String
routeCodecInterfaceMember cr =
  let k = objPropKey (propKey cr.clientName)
      reqTy = tsNameText (routeRequestTypeName cr)
      outTy = tsNameText (routeOutputTypeName cr)
      stTxt = show (statusCode (routeStatus cr.route)) in
  "\treadonly " ++ k ++ ": RouteCodec<" ++ reqTy ++ ", " ++ outTy ++ ", " ++ stTxt ++ ">;"

routeCodecValueMember : LoginSpec -> ClientRoute lg -> String
routeCodecValueMember l cr =
  let k = objPropKey (propKey cr.clientName)
      nm = cr.clientName
      decFn = tsNameText (tsIdent ("decode$" ++ nm))
      outTy = tsNameText (routeOutputTypeName cr)
      st = routeStatus cr.route
      bodyModeTxt = case routeBodyMode cr.route of
        BodyNone => "none"
        BodyEmptyOrJson => "emptyOrJson"
        BodyJson => "json"
      decTextExpr = if st == Status204
        then "(text: string): DecodeResult<" ++ outTy ++ "> => wire.decNoContentText(text)"
        else "(text: string): DecodeResult<" ++ outTy ++ "> => wire.decodeText(text, " ++ decFn ++ ")" in
  "\t" ++ k ++ ": Object.freeze({\n"
  ++ "\t\tmethod: " ++ tsString (wireWord methodWords (routeMethod cr.route)) ++ ",\n"
  ++ "\t\tstatus: " ++ show (statusCode st) ++ ",\n"
  ++ "\t\tbodyMode: " ++ tsString bodyModeTxt ++ ",\n"
  ++ "\t\tpathTemplate: " ++ tsString (routePath l cr.route) ++ ",\n"
  ++ "\t\tbuildPath: " ++ routeBuildPathExpr cr ++ ",\n"
  ++ "\t\tencodeBody: " ++ routeEncodeBodyExpr cr ++ ",\n"
  ++ "\t\tencodeHeaders: " ++ routeEncodeHeadersExpr cr ++ ",\n"
  ++ "\t\tdecodeOutputText: " ++ decTextExpr ++ ",\n"
  ++ "\t\tdecodeOutputJson: " ++ decFn ++ "\n"
  ++ "\t})"

clientInterfaceMember : ClientRoute lg -> String
clientInterfaceMember cr =
  let k = objPropKey (propKey cr.clientName)
      reqTy = tsNameText (routeRequestTypeName cr)
      outTy = tsNameText (routeOutputTypeName cr)
      errTy = tsNameText (routeErrorTypeName cr)
      stTxt = show (statusCode (routeStatus cr.route)) in
  "\treadonly " ++ k ++ ": (input: " ++ reqTy ++ ", headers: RequestHeaders) => Promise<ClientResult<" ++ outTy ++ ", " ++ errTy ++ ", " ++ stTxt ++ ">>;"

clientMethodMember : ClientRoute lg -> String
clientMethodMember cr =
  let k = objPropKey (propKey cr.clientName)
      nm = cr.clientName
      reqTy = tsNameText (routeRequestTypeName cr)
      outTy = tsNameText (routeOutputTypeName cr)
      errTy = tsNameText (routeErrorTypeName cr)
      stTxt = show (statusCode (routeStatus cr.route))
      codecRef = readProp "routeCodecs" (propKey nm)
      expRef = case routeExpectedArms (program cr.route) of
        [] => "wire.noExpected"
        (_ :: _) => tsNameText (tsIdent ("expected$" ++ nm)) in
  "\t\t" ++ k ++ ": (input: " ++ reqTy ++ ", headers: RequestHeaders): Promise<ClientResult<" ++ outTy ++ ", " ++ errTy ++ ", " ++ stTxt ++ ">> => sendRoute(transport, " ++ codecRef ++ ", input, headers, " ++ expRef ++ ")"

domainAliasDecl : (DomainRef, Wire) -> String
domainAliasDecl (d, base) =
  "export type " ++ tsNameText (clientDomainName d) ++ " = " ++ printType (clientWireType OutputWire base) ++ ";"

-- ---------------------------------------------------------------------------------------------------------------
-- Zero-dependency browser-safe runtime preamble

preambleLines : List String
preambleLines =
  [ "// Generated by grizzle generate. Do not edit."
  , ""
  , "export type HttpMethod = \"GET\" | \"POST\" | \"PUT\" | \"PATCH\" | \"DELETE\";"
  , ""
  , "export type SuccessStatus = 200 | 201 | 202 | 204;"
  , ""
  , "export type BodyMode = \"none\" | \"emptyOrJson\" | \"json\";"
  , ""
  , "export type RouteKind = \"Read\" | \"RoleRead\" | \"Page\" | \"Write\" | \"Snapshot\" | \"RoleSnapshot\";"
  , ""
  , "export type RouteCachePolicy ="
  , "\t| { readonly kind: \"noStore\" }"
  , "\t| { readonly kind: \"noCache\" }"
  , "\t| { readonly kind: \"privateMaxAge\"; readonly seconds: number }"
  , "\t| { readonly kind: \"immutable\" }"
  , "\t| { readonly kind: \"validator\" };"
  , ""
  , "export type RouteIfMatchPolicy ="
  , "\t| { readonly kind: \"none\" }"
  , "\t| { readonly kind: \"param\"; readonly name: string };"
  , ""
  , "export type NonEmpty<A> = readonly [A, ...ReadonlyArray<A>];"
  , ""
  , "export interface NoContent {"
  , "\treadonly tag: \"NoContent\";"
  , "}"
  , ""
  , "export const noContent: NoContent = Object.freeze({ tag: \"NoContent\" });"
  , ""
  , "export type QueryDefault<A> ="
  , "\t| { readonly tag: \"Default\" }"
  , "\t| { readonly tag: \"Value\"; readonly value: A };"
  , ""
  , "export const queryDefaultUse: { readonly tag: \"Default\" } = Object.freeze({ tag: \"Default\" });"
  , ""
  , "export const queryValue = <A>(value: A): QueryDefault<A> => ({ tag: \"Value\", value });"
  , ""
  , "export interface DateRange {"
  , "\treadonly start: number;"
  , "\treadonly end: number;"
  , "}"
  , ""
  , "export type VectorInput = Float32Array | ReadonlyArray<number>;"
  , ""
  , "export interface JsonNull {"
  , "\treadonly tag: \"JsonNull\";"
  , "}"
  , ""
  , "export interface JsonNumber {"
  , "\treadonly tag: \"JsonNumber\";"
  , "\treadonly text: string;"
  , "}"
  , ""
  , "export interface JsonArray {"
  , "\treadonly tag: \"JsonArray\";"
  , "\treadonly items: ReadonlyArray<Json>;"
  , "}"
  , ""
  , "export interface JsonObject {"
  , "\treadonly tag: \"JsonObject\";"
  , "\treadonly members: ReadonlyMap<string, Json>;"
  , "}"
  , ""
  , "export type Json = boolean | string | JsonNull | JsonNumber | JsonArray | JsonObject;"
  , ""
  , "export type PageFrom ="
  , "\t| { readonly tag: \"First\" }"
  , "\t| { readonly tag: \"After\"; readonly cursor: string };"
  , ""
  , "export type BidirectionalPageFrom ="
  , "\t| { readonly tag: \"First\" }"
  , "\t| { readonly tag: \"After\"; readonly cursor: string }"
  , "\t| { readonly tag: \"Last\" }"
  , "\t| { readonly tag: \"Before\"; readonly cursor: string };"
  , ""
  , "export interface PageRequest<Input, From> {"
  , "\treadonly input: Input;"
  , "\treadonly size: number;"
  , "\treadonly from: From;"
  , "}"
  , ""
  , "export type PageEdge ="
  , "\t| { readonly tag: \"End\" }"
  , "\t| { readonly tag: \"More\"; readonly cursor: string };"
  , ""
  , "export interface PageOf<Row> {"
  , "\treadonly rows: ReadonlyArray<Row>;"
  , "\treadonly before: PageEdge;"
  , "\treadonly after: PageEdge;"
  , "}"
  , ""
  , "export type HeaderValue ="
  , "\t| { readonly tag: \"Absent\" }"
  , "\t| { readonly tag: \"Present\"; readonly value: string };"
  , ""
  , "export interface RequestHeaders {"
  , "\treadonly ifNoneMatch: HeaderValue;"
  , "\treadonly ifMatch: HeaderValue;"
  , "\treadonly idempotencyKey: HeaderValue;"
  , "\treadonly extra: Readonly<Record<string, string>>;"
  , "}"
  , ""
  , "export const headerAbsent: HeaderValue = Object.freeze({ tag: \"Absent\" });"
  , ""
  , "export const headerValue = (value: string): HeaderValue => ({ tag: \"Present\", value });"
  , ""
  , "export const noHeaders: RequestHeaders = Object.freeze({"
  , "\tifNoneMatch: headerAbsent,"
  , "\tifMatch: headerAbsent,"
  , "\tidempotencyKey: headerAbsent,"
  , "\textra: Object.freeze({})"
  , "});"
  , ""
  , "export type EtagValue ="
  , "\t| { readonly tag: \"NoEtag\" }"
  , "\t| { readonly tag: \"Etag\"; readonly value: string };"
  , ""
  , "export const noEtag: EtagValue = Object.freeze({ tag: \"NoEtag\" });"
  , ""
  , "export const etagHeader = (etag: EtagValue): HeaderValue => (etag.tag === \"Etag\" ? headerValue(etag.value) : headerAbsent);"
  , ""
  , "export const withIfNoneMatch = (etag: EtagValue): RequestHeaders => ({"
  , "\tifNoneMatch: etagHeader(etag),"
  , "\tifMatch: headerAbsent,"
  , "\tidempotencyKey: headerAbsent,"
  , "\textra: noHeaders.extra"
  , "});"
  , ""
  , "export const withIfMatch = (etag: EtagValue): RequestHeaders => ({"
  , "\tifNoneMatch: headerAbsent,"
  , "\tifMatch: etagHeader(etag),"
  , "\tidempotencyKey: headerAbsent,"
  , "\textra: noHeaders.extra"
  , "});"
  , ""
  , "export type IfMatchValue<A> ="
  , "\t| { readonly tag: \"Absent\" }"
  , "\t| { readonly tag: \"Stamp\"; readonly value: A }"
  , "\t| { readonly tag: \"Etag\"; readonly value: string };"
  , ""
  , "export const ifMatchAbsent: { readonly tag: \"Absent\" } = Object.freeze({ tag: \"Absent\" });"
  , ""
  , "export const ifMatchStamp = <A>(value: A): IfMatchValue<A> => ({ tag: \"Stamp\", value });"
  , ""
  , "export const ifMatchEtag = (etag: EtagValue): IfMatchValue<never> => (etag.tag === \"Etag\" ? { tag: \"Etag\", value: etag.value } : ifMatchAbsent);"
  , ""
  , "export type StaleReason = \"Behind\" | \"Migrating\" | \"Migrated\" | \"Incompatible\";"
  , ""
  , "export type ViolatingKeys ="
  , "\t| { readonly tag: \"Confirmed\"; readonly keys: ReadonlyArray<Json> }"
  , "\t| { readonly tag: \"ConcurrentChange\" }"
  , "\t| { readonly tag: \"NotReported\" };"
  , ""
  , "export interface ExpectedRefusal<Code extends string> {"
  , "\treadonly tag: \"ExpectedRefusal\";"
  , "\treadonly code: Code;"
  , "\treadonly constraint: string;"
  , "}"
  , ""
  , "export type ClientError ="
  , "\t| { readonly tag: \"InputRefused\"; readonly path: ReadonlyArray<string>; readonly fault: string }"
  , "\t| { readonly tag: \"DomainRefused\"; readonly schema: string; readonly domain: string; readonly constraint: string }"
  , "\t| { readonly tag: \"RequestRefused\"; readonly kind: string; readonly message: string }"
  , "\t| { readonly tag: \"ConstraintRefused\"; readonly constraint: string; readonly violating: ViolatingKeys }"
  , "\t| { readonly tag: \"OverShare\"; readonly taking: number; readonly share: number }"
  , "\t| { readonly tag: \"Unauthorized\"; readonly kind: string; readonly message: string }"
  , "\t| { readonly tag: \"Forbidden\"; readonly kind: string; readonly message: string }"
  , "\t| { readonly tag: \"MethodNotAllowed\"; readonly allow: ReadonlyArray<string>; readonly message: string }"
  , "\t| { readonly tag: \"PreconditionFailed\"; readonly message: string }"
  , "\t| { readonly tag: \"PreconditionRequired\"; readonly message: string }"
  , "\t| { readonly tag: \"UpgradeRequired\"; readonly message: string }"
  , "\t| { readonly tag: \"Stale\"; readonly reason: StaleReason }"
  , "\t| { readonly tag: \"Unavailable\"; readonly retry: \"safe\"; readonly phase: string; readonly detail: string }"
  , "\t| { readonly tag: \"CommitUnknown\"; readonly retry: \"never\"; readonly phase: string }"
  , "\t| { readonly tag: \"EngineFault\"; readonly sqlstate: string; readonly message: string }"
  , "\t| { readonly tag: \"Unexpected\"; readonly detail: string; readonly body: string };"
  , ""
  , "export type ClientResult<Output, Err, Status extends SuccessStatus = SuccessStatus> ="
  , "\t| { readonly tag: \"Ok\"; readonly status: Status; readonly data: Output; readonly etag: EtagValue; readonly cacheControl: HeaderValue }"
  , "\t| { readonly tag: \"NotModified\"; readonly etag: EtagValue; readonly cacheControl: HeaderValue }"
  , "\t| { readonly tag: \"Refused\"; readonly status: number; readonly error: Err };"
  , ""
  , "export type DecodeResult<A> ="
  , "\t| { readonly tag: \"Decoded\"; readonly value: A }"
  , "\t| { readonly tag: \"Malformed\"; readonly detail: string };"
  , ""
  , "export type EncodedBody ="
  , "\t| { readonly tag: \"NoBody\" }"
  , "\t| { readonly tag: \"Body\"; readonly text: string };"
  , ""
  , "export type QueryParamEntry = readonly [string, string];"
  , ""
  , "export type HeaderEntry = readonly [string, string];"
  , ""
  , "export interface ClientTransport {"
  , "\treadonly baseUrl: string;"
  , "\treadonly fetch: typeof globalThis.fetch;"
  , "\treadonly headers: () => Readonly<Record<string, string>>;"
  , "}"
  , ""
  , "export interface RouteManifestEntry {"
  , "\treadonly name: string;"
  , "\treadonly method: HttpMethod;"
  , "\treadonly path: string;"
  , "\treadonly program: string;"
  , "\treadonly role: string;"
  , "\treadonly kind: RouteKind;"
  , "\treadonly status: SuccessStatus;"
  , "\treadonly bodyMode: BodyMode;"
  , "\treadonly cache: RouteCachePolicy;"
  , "\treadonly ifMatch: RouteIfMatchPolicy;"
  , "}"
  , ""
  , "export interface RouteCodec<Req, Out, Status extends SuccessStatus = SuccessStatus> {"
  , "\treadonly method: HttpMethod;"
  , "\treadonly status: Status;"
  , "\treadonly bodyMode: BodyMode;"
  , "\treadonly pathTemplate: string;"
  , "\treadonly buildPath: (input: Req) => string;"
  , "\treadonly encodeBody: (input: Req) => EncodedBody;"
  , "\treadonly encodeHeaders: (input: Req) => ReadonlyArray<HeaderEntry>;"
  , "\treadonly decodeOutputText: (text: string) => DecodeResult<Out>;"
  , "\treadonly decodeOutputJson: (json: Json) => DecodeResult<Out>;"
  , "}"
  , ""
  , "const jsonNull: JsonNull = Object.freeze({ tag: \"JsonNull\" });"
  , "const jsonNumber = (text: string): JsonNumber => ({ tag: \"JsonNumber\", text });"
  , "const jsonArray = (items: ReadonlyArray<Json>): JsonArray => ({ tag: \"JsonArray\", items });"
  , "const jsonObject = (entries: ReadonlyArray<readonly [string, Json]>): JsonObject => ({ tag: \"JsonObject\", members: new Map(entries) });"
  , "const isJsonObject = (v: Json): v is JsonObject => typeof v === \"object\" && v.tag === \"JsonObject\";"
  , "const isJsonArray = (v: Json): v is JsonArray => typeof v === \"object\" && v.tag === \"JsonArray\";"
  , "const isJsonNumber = (v: Json): v is JsonNumber => typeof v === \"object\" && v.tag === \"JsonNumber\";"
  , "const ok = <A>(value: A): DecodeResult<A> => ({ tag: \"Decoded\", value });"
  , "const fail = (detail: string): { readonly tag: \"Malformed\"; readonly detail: string } => ({ tag: \"Malformed\", detail });"
  , "const isSpace = (c: number): boolean => c === 0x20 || c === 0x09 || c === 0x0a || c === 0x0d;"
  , "const isDigit = (c: number): boolean => c >= 0x30 && c <= 0x39;"
  , "const isHexDigit = (c: number): boolean => isDigit(c) || (c >= 0x41 && c <= 0x46) || (c >= 0x61 && c <= 0x66);"
  , "const isWellFormedString = (text: string): boolean => {"
  , "\tfor (let i = 0; i < text.length; i += 1) {"
  , "\t\tconst c = text.charCodeAt(i);"
  , "\t\tif (c >= 0xd800 && c <= 0xdbff) {"
  , "\t\t\tif (i + 1 >= text.length) return false;"
  , "\t\t\tconst next = text.charCodeAt(i + 1);"
  , "\t\t\tif (next < 0xdc00 || next > 0xdfff) return false;"
  , "\t\t\ti += 1;"
  , "\t\t} else if (c >= 0xdc00 && c <= 0xdfff) {"
  , "\t\t\treturn false;"
  , "\t\t}"
  , "\t}"
  , "\treturn true;"
  , "};"
  , "type ParseFrame ="
  , "\t| { readonly kind: \"array\"; readonly items: Array<Json> }"
  , "\t| { readonly kind: \"object\"; readonly members: Map<string, Json>; key: string };"
  , "const readJson = (text: string): DecodeResult<Json> => {"
  , "\tlet at = 0;"
  , "\tconst stack: Array<ParseFrame> = [];"
  , "\tconst skip = (): void => { while (at < text.length && isSpace(text.charCodeAt(at))) at += 1; };"
  , "\tconst readStr = (): DecodeResult<string> => {"
  , "\t\tat += 1;"
  , "\t\tlet out = \"\";"
  , "\t\tlet start = at;"
  , "\t\twhile (at < text.length) {"
  , "\t\t\tconst c = text.charCodeAt(at);"
  , "\t\t\tif (c === 0x22) {"
  , "\t\t\t\tout += text.slice(start, at);"
  , "\t\t\t\tat += 1;"
  , "\t\t\t\treturn isWellFormedString(out) ? ok(out) : fail(\"string holds lone surrogate\");"
  , "\t\t\t}"
  , "\t\t\tif (c < 0x20) return fail(\"string holds control character\");"
  , "\t\t\tif (c === 0x5c) {"
  , "\t\t\t\tout += text.slice(start, at);"
  , "\t\t\t\tconst e = text.charAt(at + 1);"
  , "\t\t\t\tif (e === \"\\\"\") { out += \"\\\"\"; at += 2; }"
  , "\t\t\t\telse if (e === \"\\\\\") { out += \"\\\\\"; at += 2; }"
  , "\t\t\t\telse if (e === \"/\") { out += \"/\"; at += 2; }"
  , "\t\t\t\telse if (e === \"b\") { out += \"\\b\"; at += 2; }"
  , "\t\t\t\telse if (e === \"f\") { out += \"\\f\"; at += 2; }"
  , "\t\t\t\telse if (e === \"n\") { out += \"\\n\"; at += 2; }"
  , "\t\t\t\telse if (e === \"r\") { out += \"\\r\"; at += 2; }"
  , "\t\t\t\telse if (e === \"t\") { out += \"\\t\"; at += 2; }"
  , "\t\t\t\telse if (e === \"u\") {"
  , "\t\t\t\t\tconst hex = text.slice(at + 2, at + 6);"
  , "\t\t\t\t\tif (hex.length !== 4 || !isHexDigit(hex.charCodeAt(0)) || !isHexDigit(hex.charCodeAt(1)) || !isHexDigit(hex.charCodeAt(2)) || !isHexDigit(hex.charCodeAt(3))) return fail(\"malformed \\\\u escape\");"
  , "\t\t\t\t\tout += String.fromCharCode(Number.parseInt(hex, 16));"
  , "\t\t\t\t\tat += 6;"
  , "\t\t\t\t} else return fail(\"unknown string escape\");"
  , "\t\t\t\tstart = at;"
  , "\t\t\t\tcontinue;"
  , "\t\t\t}"
  , "\t\t\tat += 1;"
  , "\t\t}"
  , "\t\treturn fail(\"unclosed JSON string\");"
  , "\t};"
  , "\tconst readNum = (): DecodeResult<JsonNumber> => {"
  , "\t\tconst start = at;"
  , "\t\tif (text.charCodeAt(at) === 0x2d) at += 1;"
  , "\t\tif (text.charCodeAt(at) === 0x30) at += 1;"
  , "\t\telse if (isDigit(text.charCodeAt(at))) { while (isDigit(text.charCodeAt(at))) at += 1; }"
  , "\t\telse return fail(\"number holds no digit\");"
  , "\t\tif (text.charCodeAt(at) === 0x2e) {"
  , "\t\t\tat += 1;"
  , "\t\t\tif (!isDigit(text.charCodeAt(at))) return fail(\"fraction holds no digit\");"
  , "\t\t\twhile (isDigit(text.charCodeAt(at))) at += 1;"
  , "\t\t}"
  , "\t\tif (text.charCodeAt(at) === 0x65 || text.charCodeAt(at) === 0x45) {"
  , "\t\t\tat += 1;"
  , "\t\t\tif (text.charCodeAt(at) === 0x2b || text.charCodeAt(at) === 0x2d) at += 1;"
  , "\t\t\tif (!isDigit(text.charCodeAt(at))) return fail(\"exponent holds no digit\");"
  , "\t\t\twhile (isDigit(text.charCodeAt(at))) at += 1;"
  , "\t\t}"
  , "\t\treturn ok(jsonNumber(text.slice(start, at)));"
  , "\t};"
  , "\tconst readLit = (word: string, value: Json): DecodeResult<Json> => {"
  , "\t\tif (text.startsWith(word, at)) { at += word.length; return ok(value); }"
  , "\t\treturn fail(\"unexpected token in JSON\");"
  , "\t};"
  , "\tlet done: { readonly tag: \"Pending\" } | { readonly tag: \"Done\"; readonly value: Json } = { tag: \"Pending\" };"
  , "\tconst give = (value: Json): boolean => {"
  , "\t\tconst top = stack[stack.length - 1];"
  , "\t\tif (top === undefined) return true;"
  , "\t\tif (top.kind === \"array\") top.items.push(value);"
  , "\t\telse top.members.set(top.key, value);"
  , "\t\treturn false;"
  , "\t};"
  , "\tlet afterValue = false;"
  , "\twhile (done.tag === \"Pending\") {"
  , "\t\tskip();"
  , "\t\tconst frame = stack[stack.length - 1];"
  , "\t\tif (afterValue && frame !== undefined) {"
  , "\t\t\tconst ch = text.charAt(at);"
  , "\t\t\tconst close = frame.kind === \"array\" ? \"]\" : \"}\";"
  , "\t\t\tif (ch === \",\") {"
  , "\t\t\t\tat += 1;"
  , "\t\t\t\tafterValue = false;"
  , "\t\t\t\tif (frame.kind === \"object\") {"
  , "\t\t\t\t\tskip();"
  , "\t\t\t\t\tif (text.charAt(at) !== \"\\\"\") return fail(\"object member holds no key\");"
  , "\t\t\t\t\tconst k = readStr();"
  , "\t\t\t\t\tif (k.tag === \"Malformed\") return k;"
  , "\t\t\t\t\tif (frame.members.has(k.value)) return fail(\"duplicate object key: \" + k.value);"
  , "\t\t\t\t\tskip();"
  , "\t\t\t\t\tif (text.charAt(at) !== \":\") return fail(\"missing colon after key\");"
  , "\t\t\t\t\tat += 1;"
  , "\t\t\t\t\tframe.key = k.value;"
  , "\t\t\t\t}"
  , "\t\t\t\tcontinue;"
  , "\t\t\t}"
  , "\t\t\tif (ch === close) {"
  , "\t\t\t\tat += 1;"
  , "\t\t\t\tstack.pop();"
  , "\t\t\t\tconst closed: Json = frame.kind === \"array\" ? jsonArray(frame.items) : { tag: \"JsonObject\", members: frame.members };"
  , "\t\t\t\tif (give(closed)) done = { tag: \"Done\", value: closed };"
  , "\t\t\t\tcontinue;"
  , "\t\t\t}"
  , "\t\t\treturn fail(\"expected comma or \" + close);"
  , "\t\t}"
  , "\t\tconst ch = text.charAt(at);"
  , "\t\tif (ch === \"[\") {"
  , "\t\t\tat += 1;"
  , "\t\t\tskip();"
  , "\t\t\tif (text.charAt(at) === \"]\") { at += 1; const zeroArr = jsonArray([]); if (give(zeroArr)) done = { tag: \"Done\", value: zeroArr }; afterValue = true; continue; }"
  , "\t\t\tstack.push({ kind: \"array\", items: [] });"
  , "\t\t\tcontinue;"
  , "\t\t}"
  , "\t\tif (ch === \"{\") {"
  , "\t\t\tat += 1;"
  , "\t\t\tskip();"
  , "\t\t\tif (text.charAt(at) === \"}\") { at += 1; const zeroObj = jsonObject([]); if (give(zeroObj)) done = { tag: \"Done\", value: zeroObj }; afterValue = true; continue; }"
  , "\t\t\tif (text.charAt(at) !== \"\\\"\") return fail(\"object member holds no key\");"
  , "\t\t\tconst k = readStr();"
  , "\t\t\tif (k.tag === \"Malformed\") return k;"
  , "\t\t\tskip();"
  , "\t\t\tif (text.charAt(at) !== \":\") return fail(\"missing colon after key\");"
  , "\t\t\tat += 1;"
  , "\t\t\tstack.push({ kind: \"object\", members: new Map(), key: k.value });"
  , "\t\t\tcontinue;"
  , "\t\t}"
  , "\t\tconst scalar: DecodeResult<Json> ="
  , "\t\t\tch === \"\\\"\" ? readStr()"
  , "\t\t\t: ch === \"t\" ? readLit(\"true\", true)"
  , "\t\t\t: ch === \"f\" ? readLit(\"false\", false)"
  , "\t\t\t: ch === \"n\" ? readLit(\"null\", jsonNull)"
  , "\t\t\t: readNum();"
  , "\t\tif (scalar.tag === \"Malformed\") return scalar;"
  , "\t\tif (give(scalar.value)) done = { tag: \"Done\", value: scalar.value };"
  , "\t\tafterValue = true;"
  , "\t}"
  , "\tskip();"
  , "\treturn at === text.length ? ok(done.value) : fail(\"trailing text after JSON value\");"
  , "};"
  , "const quoteJsonString = (text: string): string => {"
  , "\tlet out = \"\\\"\";"
  , "\tfor (let i = 0; i < text.length; i += 1) {"
  , "\t\tconst c = text.charCodeAt(i);"
  , "\t\tif (c === 0x22) out += \"\\\\\\\"\";"
  , "\t\telse if (c === 0x5c) out += \"\\\\\\\\\";"
  , "\t\telse if (c === 0x08) out += \"\\\\b\";"
  , "\t\telse if (c === 0x09) out += \"\\\\t\";"
  , "\t\telse if (c === 0x0a) out += \"\\\\n\";"
  , "\t\telse if (c === 0x0c) out += \"\\\\f\";"
  , "\t\telse if (c === 0x0d) out += \"\\\\r\";"
  , "\t\telse if (c < 0x20) out += \"\\\\u\" + c.toString(16).padStart(4, \"0\");"
  , "\t\telse out += text.charAt(i);"
  , "\t}"
  , "\treturn out + \"\\\"\";"
  , "};"
  , "type WriteStep ="
  , "\t| { readonly kind: \"value\"; readonly value: Json }"
  , "\t| { readonly kind: \"token\"; readonly token: string };"
  , "const writeJson = (value: Json): string => {"
  , "\tconst parts: Array<string> = [];"
  , "\tconst stack: Array<WriteStep> = [{ kind: \"value\", value }];"
  , "\twhile (stack.length > 0) {"
  , "\t\tconst step = stack.pop();"
  , "\t\tif (step === undefined) break;"
  , "\t\tif (step.kind === \"token\") { parts.push(step.token); continue; }"
  , "\t\tconst v = step.value;"
  , "\t\tif (typeof v === \"boolean\") { parts.push(v ? \"true\" : \"false\"); continue; }"
  , "\t\tif (typeof v === \"string\") { parts.push(quoteJsonString(v)); continue; }"
  , "\t\tswitch (v.tag) {"
  , "\t\t\tcase \"JsonNull\": parts.push(\"null\"); break;"
  , "\t\t\tcase \"JsonNumber\": parts.push(v.text); break;"
  , "\t\t\tcase \"JsonArray\": {"
  , "\t\t\t\tparts.push(\"[\");"
  , "\t\t\t\tstack.push({ kind: \"token\", token: \"]\" });"
  , "\t\t\t\tfor (let i = v.items.length - 1; i >= 0; i -= 1) {"
  , "\t\t\t\t\tconst item = v.items[i];"
  , "\t\t\t\t\tif (item !== undefined) stack.push({ kind: \"value\", value: item });"
  , "\t\t\t\t\tif (i > 0) stack.push({ kind: \"token\", token: \",\" });"
  , "\t\t\t\t}"
  , "\t\t\t\tbreak;"
  , "\t\t\t}"
  , "\t\t\tcase \"JsonObject\": {"
  , "\t\t\t\tparts.push(\"{\");"
  , "\t\t\t\tstack.push({ kind: \"token\", token: \"}\" });"
  , "\t\t\t\tconst entries = Array.from(v.members.entries());"
  , "\t\t\t\tfor (let i = entries.length - 1; i >= 0; i -= 1) {"
  , "\t\t\t\t\tconst entry = entries[i];"
  , "\t\t\t\t\tif (entry !== undefined) {"
  , "\t\t\t\t\t\tstack.push({ kind: \"value\", value: entry[1] });"
  , "\t\t\t\t\t\tstack.push({ kind: \"token\", token: quoteJsonString(entry[0]) + \":\" });"
  , "\t\t\t\t\t}"
  , "\t\t\t\t\tif (i > 0) stack.push({ kind: \"token\", token: \",\" });"
  , "\t\t\t\t}"
  , "\t\t\t\tbreak;"
  , "\t\t\t}"
  , "\t\t}"
  , "\t}"
  , "\treturn parts.join(\"\");"
  , "};"
  , "const b64Alphabet = \"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/\";"
  , "const b64Value = (c: number): number => {"
  , "\tif (c >= 0x41 && c <= 0x5a) return c - 0x41;"
  , "\tif (c >= 0x61 && c <= 0x7a) return c - 0x61 + 26;"
  , "\tif (c >= 0x30 && c <= 0x39) return c - 0x30 + 52;"
  , "\tif (c === 0x2b) return 62;"
  , "\tif (c === 0x2f) return 63;"
  , "\treturn -1;"
  , "};"
  , "const bytesToBase64 = (bytes: Uint8Array): string => {"
  , "\tlet out = \"\";"
  , "\tfor (let i = 0; i < bytes.length; i += 3) {"
  , "\t\tconst b0 = bytes[i] ?? 0;"
  , "\t\tconst has1 = i + 1 < bytes.length;"
  , "\t\tconst has2 = i + 2 < bytes.length;"
  , "\t\tconst b1 = has1 ? (bytes[i + 1] ?? 0) : 0;"
  , "\t\tconst b2 = has2 ? (bytes[i + 2] ?? 0) : 0;"
  , "\t\tconst n = (b0 << 16) | (b1 << 8) | b2;"
  , "\t\tout += b64Alphabet.charAt((n >> 18) & 63);"
  , "\t\tout += b64Alphabet.charAt((n >> 12) & 63);"
  , "\t\tout += has1 ? b64Alphabet.charAt((n >> 6) & 63) : \"=\";"
  , "\t\tout += has2 ? b64Alphabet.charAt(n & 63) : \"=\";"
  , "\t}"
  , "\treturn out;"
  , "};"
  , "const base64ToBytes = (text: string): DecodeResult<Uint8Array> => {"
  , "\tif (text.length % 4 !== 0) return fail(\"invalid base64 length\");"
  , "\tif (text.length === 0) return ok(new Uint8Array(0));"
  , "\tconst pad = text.endsWith(\"==\") ? 2 : text.endsWith(\"=\") ? 1 : 0;"
  , "\tconst out = new Uint8Array((text.length / 4) * 3 - pad);"
  , "\tlet pos = 0;"
  , "\tfor (let i = 0; i < text.length; i += 4) {"
  , "\t\tconst v0 = b64Value(text.charCodeAt(i));"
  , "\t\tconst v1 = b64Value(text.charCodeAt(i + 1));"
  , "\t\tconst c2 = text.charCodeAt(i + 2);"
  , "\t\tconst c3 = text.charCodeAt(i + 3);"
  , "\t\tconst last = i + 4 === text.length;"
  , "\t\tconst v2 = last && pad === 2 && c2 === 0x3d ? 0 : b64Value(c2);"
  , "\t\tconst v3 = last && pad >= 1 && c3 === 0x3d ? 0 : b64Value(c3);"
  , "\t\tif (v0 < 0 || v1 < 0 || v2 < 0 || v3 < 0) return fail(\"invalid base64 character\");"
  , "\t\tconst n = (v0 << 18) | (v1 << 12) | (v2 << 6) | v3;"
  , "\t\tout[pos] = (n >> 16) & 0xff; pos += 1;"
  , "\t\tif (!(last && pad === 2)) { out[pos] = (n >> 8) & 0xff; pos += 1; }"
  , "\t\tif (!(last && pad >= 1)) { out[pos] = n & 0xff; pos += 1; }"
  , "\t}"
  , "\treturn bytesToBase64(out) === text ? ok(out) : fail(\"non-canonical base64\");"
  , "};"
  , "const microsPerDay = 86_400_000_000n;"
  , "const civil = (days: bigint): readonly [bigint, bigint, bigint] => {"
  , "\tconst z = days + 719_468n;"
  , "\tconst era = (z >= 0n ? z : z - 146_096n) / 146_097n;"
  , "\tconst doe = z - era * 146_097n;"
  , "\tconst yoe = (doe - doe / 1460n + doe / 36_524n - doe / 146_096n) / 365n;"
  , "\tconst doy = doe - (365n * yoe + yoe / 4n - yoe / 100n);"
  , "\tconst mp = (5n * doy + 2n) / 153n;"
  , "\tconst day = doy - (153n * mp + 2n) / 5n + 1n;"
  , "\tconst month = mp < 10n ? mp + 3n : mp - 9n;"
  , "\treturn [yoe + era * 400n + (month <= 2n ? 1n : 0n), month, day];"
  , "};"
  , "const daysFromCivil = (year: bigint, month: bigint, day: bigint): bigint => {"
  , "\tconst y = month <= 2n ? year - 1n : year;"
  , "\tconst era = (y >= 0n ? y : y - 399n) / 400n;"
  , "\tconst yoe = y - era * 400n;"
  , "\tconst doy = (153n * (month > 2n ? month - 3n : month + 9n) + 2n) / 5n + day - 1n;"
  , "\tconst doe = yoe * 365n + yoe / 4n - yoe / 100n + doy;"
  , "\treturn era * 146_097n + doe - 719_468n;"
  , "};"
  , "const firstDay = Number(daysFromCivil(-4713n, 11n, 24n));"
  , "const lastDay = Number(daysFromCivil(5_874_897n, 12n, 31n));"
  , "const firstMicros = BigInt(firstDay) * microsPerDay;"
  , "const endMicros = daysFromCivil(294_277n, 1n, 1n) * microsPerDay;"
  , "const padBig = (n: bigint, width: number): string => n.toString().padStart(width, \"0\");"
  , "const civilText = (days: bigint, clock: string): string => {"
  , "\tconst [y, month, day] = civil(days);"
  , "\tconst year = y > 0n ? y : 1n - y;"
  , "\treturn padBig(year, 4) + \"-\" + padBig(month, 2) + \"-\" + padBig(day, 2) + clock + (y > 0n ? \"\" : \" BC\");"
  , "};"
  , "const dateToText = (days: number): string => civilText(BigInt(days), \"\");"
  , "const timestampToText = (micros: bigint): string => {"
  , "\tconst days = (micros >= 0n ? micros : micros - microsPerDay + 1n) / microsPerDay;"
  , "\tconst inDay = micros - days * microsPerDay;"
  , "\tconst seconds = inDay / 1_000_000n;"
  , "\treturn civilText(days, \" \" + padBig(seconds / 3600n, 2) + \":\" + padBig((seconds / 60n) % 60n, 2) + \":\" + padBig(seconds % 60n, 2) + \".\" + padBig(inDay % 1_000_000n, 6));"
  , "};"
  , "const allDigits = (s: string): boolean => {"
  , "\tif (s.length === 0) return false;"
  , "\tfor (let i = 0; i < s.length; i += 1) { if (!isDigit(s.charCodeAt(i))) return false; }"
  , "\treturn true;"
  , "};"
  , "const dateFromText = (text: string): DecodeResult<number> => {"
  , "\tconst bc = text.endsWith(\" BC\");"
  , "\tconst core = bc ? text.slice(0, -3) : text;"
  , "\tconst d1 = core.indexOf(\"-\");"
  , "\tif (d1 < 4 || d1 > 7 || core.length !== d1 + 6 || core.charCodeAt(d1 + 3) !== 0x2d) return fail(\"invalid date\");"
  , "\tconst ys = core.slice(0, d1);"
  , "\tconst ms = core.slice(d1 + 1, d1 + 3);"
  , "\tconst ds = core.slice(d1 + 4, d1 + 6);"
  , "\tif (!allDigits(ys) || !allDigits(ms) || !allDigits(ds)) return fail(\"invalid date\");"
  , "\tconst y = BigInt(ys);"
  , "\tconst days = Number(daysFromCivil(bc ? 1n - y : y, BigInt(ms), BigInt(ds)));"
  , "\treturn days >= firstDay && days <= lastDay && dateToText(days) === text ? ok(days) : fail(\"invalid date\");"
  , "};"
  , "const timestampFromText = (text: string): DecodeResult<bigint> => {"
  , "\tconst bc = text.endsWith(\" BC\");"
  , "\tconst core = bc ? text.slice(0, -3) : text;"
  , "\tconst sp = core.indexOf(\" \");"
  , "\tif (sp <= 0) return fail(\"invalid timestamp\");"
  , "\tconst dayPart = core.slice(0, sp);"
  , "\tconst timePart = core.slice(sp + 1);"
  , "\tconst days = dateFromText(bc ? dayPart + \" BC\" : dayPart);"
  , "\tif (days.tag === \"Malformed\") return days;"
  , "\tif (timePart.length < 8 || timePart.charCodeAt(2) !== 0x3a || timePart.charCodeAt(5) !== 0x3a) return fail(\"invalid timestamp\");"
  , "\tconst hs = timePart.slice(0, 2);"
  , "\tconst ms = timePart.slice(3, 5);"
  , "\tconst ss = timePart.slice(6, 8);"
  , "\tif (!allDigits(hs) || !allDigits(ms) || !allDigits(ss) || hs >= \"24\" || ms >= \"60\" || ss >= \"60\") return fail(\"invalid timestamp\");"
  , "\tlet frac = \"\";"
  , "\tif (timePart.length > 8) {"
  , "\t\tif (timePart.charCodeAt(8) !== 0x2e) return fail(\"invalid timestamp\");"
  , "\t\tfrac = timePart.slice(9);"
  , "\t\tif (frac.length < 1 || frac.length > 6 || !allDigits(frac)) return fail(\"invalid timestamp\");"
  , "\t}"
  , "\tconst seconds = BigInt(hs) * 3600n + BigInt(ms) * 60n + BigInt(ss);"
  , "\tconst micros = BigInt(days.value) * microsPerDay + seconds * 1_000_000n + BigInt(frac.padEnd(6, \"0\"));"
  , "\treturn micros >= firstMicros && micros < endMicros ? ok(micros) : fail(\"timestamp out of range\");"
  , "};"
  , "const isIntText = (text: string): boolean => allDigits(text.startsWith(\"-\") ? text.slice(1) : text);"
  , "const decPageEdge = (j: Json): DecodeResult<PageEdge> =>"
  , "\twire.decTag<PageEdge>(j, (o, tag): DecodeResult<PageEdge> => {"
  , "\t\tswitch (tag) {"
  , "\t\t\tcase \"End\": return wire.decArm<PageEdge>(o, [\"tag\"], (_a): DecodeResult<PageEdge> => ok({ tag: \"End\" }));"
  , "\t\t\tcase \"More\": return wire.decArm<PageEdge>(o, [\"tag\", \"cursor\"], (a): DecodeResult<PageEdge> => {"
  , "\t\t\t\tconst c = wire.decText(wire.member(a, \"cursor\"));"
  , "\t\t\t\treturn c.tag === \"Malformed\" ? c : ok({ tag: \"More\", cursor: c.value });"
  , "\t\t\t});"
  , "\t\t\tdefault: return fail(\"unknown page edge tag: \" + tag);"
  , "\t\t}"
  , "\t});"
  , "const encPageFrom = (from: BidirectionalPageFrom): Json => {"
  , "\tswitch (from.tag) {"
  , "\t\tcase \"First\": return jsonObject([[\"tag\", \"First\"]]);"
  , "\t\tcase \"After\": return jsonObject([[\"tag\", \"After\"], [\"cursor\", from.cursor]]);"
  , "\t\tcase \"Last\": return jsonObject([[\"tag\", \"Last\"]]);"
  , "\t\tcase \"Before\": return jsonObject([[\"tag\", \"Before\"], [\"cursor\", from.cursor]]);"
  , "\t}"
  , "};"
  , "const noBodyValue: EncodedBody = Object.freeze({ tag: \"NoBody\" });"
  , "const noRouteHeadersValue: ReadonlyArray<HeaderEntry> = Object.freeze([]);"
  , "const wire = Object.freeze({"
  , "\tok,"
  , "\tfail,"
  , "\tjsonNull,"
  , "\tjsonNumber,"
  , "\tjsonArray,"
  , "\tjsonObject,"
  , "\twriteJson,"
  , "\treadJson,"
  , "\tbytesToBase64,"
  , "\tdateToText,"
  , "\ttimestampToText,"
  , "\tnoBody: noBodyValue,"
  , "\tnoRouteHeaders: noRouteHeadersValue,"
  , "\tbody: (json: Json): EncodedBody => ({ tag: \"Body\", text: writeJson(json) }),"
  , "\tifMatchHeader: <A>(v: IfMatchValue<A>, format: (value: A) => string): ReadonlyArray<HeaderEntry> => {"
  , "\t\tif (v.tag === \"Absent\") return noRouteHeadersValue;"
  , "\t\tif (v.tag === \"Etag\") return [[\"if-match\", v.value]];"
  , "\t\treturn [[\"if-match\", format(v.value)]];"
  , "\t},"
  , "\tpathBool: (v: boolean): string => (v ? \"true\" : \"false\"),"
  , "\tpathInt: (v: number): string => String(v),"
  , "\tpathBigInt: (v: bigint): string => v.toString(),"
  , "\tpathFloat: (v: number): string => (Number.isFinite(v) ? String(v === 0 ? 0 : v) : String(v)),"
  , "\tappendQuery: (path: string, entries: ReadonlyArray<QueryParamEntry>): string => {"
  , "\t\tif (entries.length === 0) return path;"
  , "\t\tconst parts: Array<string> = [];"
  , "\t\tfor (let i = 0; i < entries.length; i += 1) {"
  , "\t\t\tconst entry = entries[i];"
  , "\t\t\tif (entry !== undefined) parts.push(encodeURIComponent(entry[0]) + \"=\" + encodeURIComponent(entry[1]));"
  , "\t\t}"
  , "\t\treturn parts.length === 0 ? path : path + \"?\" + parts.join(\"&\");"
  , "\t},"
  , "\tencInt: (v: number): Json => jsonNumber(String(v)),"
  , "\tencBigInt: (v: bigint): Json => jsonNumber(v.toString()),"
  , "\tencFloat: (v: number): Json => (Number.isFinite(v) ? jsonNumber(String(v === 0 ? 0 : v)) : String(v)),"
  , "\tencNumeric: (v: string): Json => jsonNumber(v),"
  , "\tencDateRange: (v: DateRange): Json => jsonObject([[\"start\", dateToText(v.start)], [\"end\", dateToText(v.end)]]),"
  , "\tencVector: (v: VectorInput): Json => {"
  , "\t\tconst items: Array<Json> = [];"
  , "\t\tfor (let i = 0; i < v.length; i += 1) {"
  , "\t\t\tconst x = v[i] ?? 0;"
  , "\t\t\titems.push(Number.isFinite(x) ? jsonNumber(String(x === 0 ? 0 : x)) : String(x));"
  , "\t\t}"
  , "\t\treturn jsonArray(items);"
  , "\t},"
  , "\tencNever: (_v: never): Json => jsonNull,"
  , "\tencPageRequest: (inputJson: Json, size: number, from: BidirectionalPageFrom): Json => jsonObject([[\"input\", inputJson], [\"size\", jsonNumber(String(size))], [\"from\", encPageFrom(from)]]),"
  , "\tmember: (o: JsonObject, key: string): Json => {"
  , "\t\tconst v = o.members.get(key);"
  , "\t\treturn v === undefined ? jsonNull : v;"
  , "\t},"
  , "\tdecBool: (j: Json): DecodeResult<boolean> => (typeof j === \"boolean\" ? ok(j) : fail(\"expected boolean\")),"
  , "\tdecText: (j: Json): DecodeResult<string> => (typeof j === \"string\" ? ok(j) : fail(\"expected string\")),"
  , "\tdecInt2: (j: Json): DecodeResult<number> => {"
  , "\t\tif (!isJsonNumber(j) || !isIntText(j.text)) return fail(\"expected int2\");"
  , "\t\tconst n = Number(j.text);"
  , "\t\treturn Number.isSafeInteger(n) && n >= -32_768 && n <= 32_767 ? ok(n) : fail(\"int2 out of range\");"
  , "\t},"
  , "\tdecInt4: (j: Json): DecodeResult<number> => {"
  , "\t\tif (!isJsonNumber(j) || !isIntText(j.text)) return fail(\"expected int4\");"
  , "\t\tconst n = Number(j.text);"
  , "\t\treturn Number.isSafeInteger(n) && n >= -2_147_483_648 && n <= 2_147_483_647 ? ok(n) : fail(\"int4 out of range\");"
  , "\t},"
  , "\tdecInt8: (j: Json): DecodeResult<bigint> => {"
  , "\t\tif (!isJsonNumber(j) || !isIntText(j.text)) return fail(\"expected int8\");"
  , "\t\tconst n = BigInt(j.text);"
  , "\t\treturn n >= -9_223_372_036_854_775_808n && n <= 9_223_372_036_854_775_807n ? ok(n) : fail(\"int8 out of range\");"
  , "\t},"
  , "\tdecNatural: (j: Json): DecodeResult<bigint> => {"
  , "\t\tif (!isJsonNumber(j) || !isIntText(j.text)) return fail(\"expected natural\");"
  , "\t\tconst n = BigInt(j.text);"
  , "\t\treturn n >= 0n && n <= 9_223_372_036_854_775_807n ? ok(n) : fail(\"natural out of range\");"
  , "\t},"
  , "\tdecNumericIntegral: (j: Json): DecodeResult<bigint> => (isJsonNumber(j) && isIntText(j.text) ? ok(BigInt(j.text)) : fail(\"expected integral numeric\")),"
  , "\tdecNumeric: (j: Json): DecodeResult<string> => (isJsonNumber(j) ? ok(j.text) : fail(\"expected numeric\")),"
  , "\tdecFloat: (j: Json): DecodeResult<number> => {"
  , "\t\tif (isJsonNumber(j)) { const n = Number(j.text); return Number.isFinite(n) ? ok(n) : fail(\"non-finite float\"); }"
  , "\t\tif (j === \"NaN\") return ok(Number.NaN);"
  , "\t\tif (j === \"Infinity\") return ok(Number.POSITIVE_INFINITY);"
  , "\t\tif (j === \"-Infinity\") return ok(Number.NEGATIVE_INFINITY);"
  , "\t\treturn fail(\"expected float\");"
  , "\t},"
  , "\tdecDate: (j: Json): DecodeResult<number> => (typeof j === \"string\" ? dateFromText(j) : fail(\"expected date string\")),"
  , "\tdecDateRange: (j: Json): DecodeResult<DateRange> => {"
  , "\t\tif (!isJsonObject(j) || j.members.size !== 2) return fail(\"expected date range object\");"
  , "\t\tconst s = j.members.get(\"start\");"
  , "\t\tconst e = j.members.get(\"end\");"
  , "\t\tif (typeof s !== \"string\" || typeof e !== \"string\") return fail(\"expected date range bounds\");"
  , "\t\tconst sr = dateFromText(s);"
  , "\t\tif (sr.tag === \"Malformed\") return sr;"
  , "\t\tconst er = dateFromText(e);"
  , "\t\tif (er.tag === \"Malformed\") return er;"
  , "\t\treturn sr.value < er.value ? ok({ start: sr.value, end: er.value }) : fail(\"inverted date range\");"
  , "\t},"
  , "\tdecTimestamp: (j: Json): DecodeResult<bigint> => (typeof j === \"string\" ? timestampFromText(j) : fail(\"expected timestamp string\")),"
  , "\tdecBytes: (j: Json): DecodeResult<Uint8Array> => (typeof j === \"string\" ? base64ToBytes(j) : fail(\"expected base64 string\")),"
  , "\tdecSha256: (j: Json): DecodeResult<Uint8Array> => {"
  , "\t\tif (typeof j !== \"string\") return fail(\"expected sha256 base64 string\");"
  , "\t\tconst r = base64ToBytes(j);"
  , "\t\tif (r.tag === \"Malformed\") return r;"
  , "\t\treturn r.value.length === 32 ? r : fail(\"expected 32-byte sha256 digest\");"
  , "\t},"
  , "\tdecVector: (j: Json, dims: number): DecodeResult<ReadonlyArray<number>> => {"
  , "\t\tif (!isJsonArray(j) || j.items.length !== dims) return fail(\"expected vector of \" + String(dims) + \" dimensions\");"
  , "\t\tconst out: Array<number> = [];"
  , "\t\tfor (let i = 0; i < j.items.length; i += 1) {"
  , "\t\t\tconst item = j.items[i];"
  , "\t\t\tif (item === undefined || !isJsonNumber(item)) return fail(\"expected vector number\");"
  , "\t\t\tconst n = Number(item.text);"
  , "\t\t\tif (!Number.isFinite(n)) return fail(\"expected finite vector component\");"
  , "\t\t\tout.push(n);"
  , "\t\t}"
  , "\t\treturn ok(out);"
  , "\t},"
  , "\tdecZeroObject: (j: Json): DecodeResult<Readonly<Record<string, never>>> => (isJsonObject(j) && j.members.size === 0 ? ok({}) : fail(\"expected zero-member object\")),"
  , "\tdecObject: <A>(j: Json, keys: ReadonlyArray<string>, read: (o: JsonObject) => DecodeResult<A>): DecodeResult<A> => {"
  , "\t\tif (!isJsonObject(j)) return fail(\"expected object\");"
  , "\t\tif (j.members.size !== keys.length) return fail(\"unexpected object member count\");"
  , "\t\tfor (let i = 0; i < keys.length; i += 1) {"
  , "\t\t\tconst key = keys[i];"
  , "\t\t\tif (key !== undefined && !j.members.has(key)) return fail(\"missing object member: \" + key);"
  , "\t\t}"
  , "\t\treturn read(j);"
  , "\t},"
  , "\tdecTag: <A>(j: Json, read: (o: JsonObject, tag: string) => DecodeResult<A>): DecodeResult<A> => {"
  , "\t\tif (!isJsonObject(j)) return fail(\"expected tagged object\");"
  , "\t\tconst tag = j.members.get(\"tag\");"
  , "\t\treturn typeof tag === \"string\" ? read(j, tag) : fail(\"missing string tag\");"
  , "\t},"
  , "\tdecArm: <A>(o: JsonObject, keys: ReadonlyArray<string>, read: (o: JsonObject) => DecodeResult<A>): DecodeResult<A> => {"
  , "\t\tif (o.members.size !== keys.length) return fail(\"unexpected arm member count\");"
  , "\t\tfor (let i = 0; i < keys.length; i += 1) {"
  , "\t\t\tconst key = keys[i];"
  , "\t\t\tif (key !== undefined && !o.members.has(key)) return fail(\"missing arm member: \" + key);"
  , "\t\t}"
  , "\t\treturn read(o);"
  , "\t},"
  , "\tdecArray: <A>(j: Json, read: (item: Json) => DecodeResult<A>): DecodeResult<ReadonlyArray<A>> => {"
  , "\t\tif (!isJsonArray(j)) return fail(\"expected array\");"
  , "\t\tconst out: Array<A> = [];"
  , "\t\tfor (let i = 0; i < j.items.length; i += 1) {"
  , "\t\t\tconst item = j.items[i];"
  , "\t\t\tif (item === undefined) return fail(\"missing array item\");"
  , "\t\t\tconst decoded = read(item);"
  , "\t\t\tif (decoded.tag === \"Malformed\") return decoded;"
  , "\t\t\tout.push(decoded.value);"
  , "\t\t}"
  , "\t\treturn ok(out);"
  , "\t},"
  , "\tdecNonEmpty: <A>(j: Json, read: (item: Json) => DecodeResult<A>): DecodeResult<NonEmpty<A>> => {"
  , "\t\tconst arr = wire.decArray(j, read);"
  , "\t\tif (arr.tag === \"Malformed\") return arr;"
  , "\t\tconst [first, ...rest] = arr.value;"
  , "\t\treturn first === undefined ? fail(\"expected at least one array item\") : ok([first, ...rest]);"
  , "\t},"
  , "\tdecPage: <Row>(j: Json, readRow: (item: Json) => DecodeResult<Row>): DecodeResult<PageOf<Row>> =>"
  , "\t\twire.decObject<PageOf<Row>>(j, [\"rows\", \"before\", \"after\"], (o): DecodeResult<PageOf<Row>> => {"
  , "\t\t\tconst rows = wire.decArray<Row>(wire.member(o, \"rows\"), readRow);"
  , "\t\t\tif (rows.tag === \"Malformed\") return rows;"
  , "\t\t\tconst before = decPageEdge(wire.member(o, \"before\"));"
  , "\t\t\tif (before.tag === \"Malformed\") return before;"
  , "\t\t\tconst after = decPageEdge(wire.member(o, \"after\"));"
  , "\t\t\tif (after.tag === \"Malformed\") return after;"
  , "\t\t\treturn ok({ rows: rows.value, before: before.value, after: after.value });"
  , "\t\t}),"
  , "\tdecNoContentText: (text: string): DecodeResult<NoContent> => (text === \"\" ? ok(noContent) : fail(\"expected empty 204 response body\")),"
  , "\tdecNoContentJson: (j: Json): DecodeResult<NoContent> => (isJsonObject(j) && j.members.size === 0 ? ok(noContent) : fail(\"expected empty 204 object\")),"
  , "\tdecodeText: <A>(text: string, dec: (j: Json) => DecodeResult<A>): DecodeResult<A> => {"
  , "\t\tconst parsed = readJson(text);"
  , "\t\treturn parsed.tag === \"Malformed\" ? parsed : dec(parsed.value);"
  , "\t},"
  , "\tnoExpected: (_code: string, _constraint: string): DecodeResult<ClientError> => fail(\"no expected refusal\")"
  , "});"
  , "const parseAllow = (header: string): ReadonlyArray<string> => {"
  , "\tif (header.trim() === \"\") return [];"
  , "\tconst out: Array<string> = [];"
  , "\tfor (const part of header.split(\",\")) {"
  , "\t\tconst trimmed = part.trim();"
  , "\t\tif (trimmed !== \"\") out.push(trimmed);"
  , "\t}"
  , "\treturn out;"
  , "};"
  , "const decodeViolating = (j: Json): DecodeResult<ViolatingKeys> => {"
  , "\tif (!isJsonObject(j)) return fail(\"invalid violating\");"
  , "\tconst tag = j.members.get(\"tag\");"
  , "\tif (tag === \"ConcurrentChange\") return ok({ tag: \"ConcurrentChange\" });"
  , "\tif (tag === \"NotReported\") return ok({ tag: \"NotReported\" });"
  , "\tif (tag === \"Confirmed\") {"
  , "\t\tconst keys = j.members.get(\"keys\");"
  , "\t\tif (keys !== undefined && isJsonArray(keys)) return ok({ tag: \"Confirmed\", keys: keys.items });"
  , "\t}"
  , "\treturn fail(\"invalid violating\");"
  , "};"
  , "const decodeStringArray = (j: Json): DecodeResult<ReadonlyArray<string>> => {"
  , "\tif (!isJsonArray(j)) return fail(\"expected string array\");"
  , "\tconst out: Array<string> = [];"
  , "\tfor (let i = 0; i < j.items.length; i += 1) {"
  , "\t\tconst item = j.items[i];"
  , "\t\tif (typeof item !== \"string\") return fail(\"expected string element\");"
  , "\t\tout.push(item);"
  , "\t}"
  , "\treturn ok(out);"
  , "};"
  , "const decodeError = <Err>(status: number, allowHeader: string, rawBody: string, decodeExpected: (code: string, constraint: string) => DecodeResult<Err>): Err | ClientError => {"
  , "\tconst parsed = readJson(rawBody);"
  , "\tif (parsed.tag === \"Decoded\" && isJsonObject(parsed.value)) {"
  , "\t\tconst o = parsed.value;"
  , "\t\tconst tag = o.members.get(\"_tag\");"
  , "\t\tif (typeof tag === \"string\") {"
  , "\t\t\tif (tag === \"ExpectedRefusal\") {"
  , "\t\t\t\tconst code = o.members.get(\"code\");"
  , "\t\t\t\tconst constraint = o.members.get(\"constraint\");"
  , "\t\t\t\tif (typeof code === \"string\" && typeof constraint === \"string\") {"
  , "\t\t\t\t\tconst expected = decodeExpected(code, constraint);"
  , "\t\t\t\t\tif (expected.tag === \"Decoded\") return expected.value;"
  , "\t\t\t\t}"
  , "\t\t\t}"
  , "\t\t\tif (tag === \"InputRefused\") {"
  , "\t\t\t\tconst path = o.members.get(\"path\");"
  , "\t\t\t\tconst fault = o.members.get(\"fault\");"
  , "\t\t\t\tif (path !== undefined && typeof fault === \"string\") {"
  , "\t\t\t\t\tconst ps = decodeStringArray(path);"
  , "\t\t\t\t\tif (ps.tag === \"Decoded\") return { tag: \"InputRefused\", path: ps.value, fault };"
  , "\t\t\t\t}"
  , "\t\t\t}"
  , "\t\t\tif (tag === \"DomainRefused\") {"
  , "\t\t\t\tconst schema = o.members.get(\"schema\");"
  , "\t\t\t\tconst domain = o.members.get(\"domain\");"
  , "\t\t\t\tconst constraint = o.members.get(\"constraint\");"
  , "\t\t\t\tif (typeof schema === \"string\" && typeof domain === \"string\" && typeof constraint === \"string\") {"
  , "\t\t\t\t\treturn { tag: \"DomainRefused\", schema, domain, constraint };"
  , "\t\t\t\t}"
  , "\t\t\t}"
  , "\t\t\tif (tag === \"Refused\") {"
  , "\t\t\t\tconst constraint = o.members.get(\"constraint\");"
  , "\t\t\t\tconst violating = o.members.get(\"violating\");"
  , "\t\t\t\tif (typeof constraint === \"string\" && violating !== undefined) {"
  , "\t\t\t\t\tconst dv = decodeViolating(violating);"
  , "\t\t\t\t\tif (dv.tag === \"Decoded\") return { tag: \"ConstraintRefused\", constraint, violating: dv.value };"
  , "\t\t\t\t}"
  , "\t\t\t}"
  , "\t\t\tif (tag === \"OverShare\") {"
  , "\t\t\t\tconst taking = o.members.get(\"taking\");"
  , "\t\t\t\tconst share = o.members.get(\"share\");"
  , "\t\t\t\tif (taking !== undefined && share !== undefined && isJsonNumber(taking) && isJsonNumber(share)) {"
  , "\t\t\t\t\tconst t = Number(taking.text);"
  , "\t\t\t\t\tconst s = Number(share.text);"
  , "\t\t\t\t\tif (Number.isSafeInteger(t) && Number.isSafeInteger(s)) return { tag: \"OverShare\", taking: t, share: s };"
  , "\t\t\t\t}"
  , "\t\t\t}"
  , "\t\t\tif (tag === \"Stale\") {"
  , "\t\t\t\tconst reason = o.members.get(\"reason\");"
  , "\t\t\t\tif (reason === \"Behind\" || reason === \"Migrating\" || reason === \"Migrated\" || reason === \"Incompatible\") {"
  , "\t\t\t\t\treturn { tag: \"Stale\", reason };"
  , "\t\t\t\t}"
  , "\t\t\t}"
  , "\t\t\tif (tag === \"Unavailable\") {"
  , "\t\t\t\tconst retry = o.members.get(\"retry\");"
  , "\t\t\t\tconst phase = o.members.get(\"phase\");"
  , "\t\t\t\tconst detail = o.members.get(\"detail\");"
  , "\t\t\t\tif (retry === \"safe\" && typeof phase === \"string\" && typeof detail === \"string\") {"
  , "\t\t\t\t\treturn { tag: \"Unavailable\", retry: \"safe\", phase, detail };"
  , "\t\t\t\t}"
  , "\t\t\t}"
  , "\t\t\tif (tag === \"CommitUnknown\") {"
  , "\t\t\t\tconst retry = o.members.get(\"retry\");"
  , "\t\t\t\tconst phase = o.members.get(\"phase\");"
  , "\t\t\t\tif (retry === \"never\" && typeof phase === \"string\") {"
  , "\t\t\t\t\treturn { tag: \"CommitUnknown\", retry: \"never\", phase };"
  , "\t\t\t\t}"
  , "\t\t\t}"
  , "\t\t\tif (tag === \"EngineFault\") {"
  , "\t\t\t\tconst sqlstate = o.members.get(\"sqlstate\");"
  , "\t\t\t\tconst message = o.members.get(\"message\");"
  , "\t\t\t\tif (typeof sqlstate === \"string\" && typeof message === \"string\") {"
  , "\t\t\t\t\treturn { tag: \"EngineFault\", sqlstate, message };"
  , "\t\t\t\t}"
  , "\t\t\t}"
  , "\t\t\tif (tag === \"NotPermitted\") {"
  , "\t\t\t\treturn { tag: \"Forbidden\", kind: \"notPermitted\", message: \"not permitted\" };"
  , "\t\t\t}"
  , "\t\t\tif (tag === \"RequestRefused\") {"
  , "\t\t\t\tconst kind = o.members.get(\"kind\");"
  , "\t\t\t\tconst message = o.members.get(\"message\");"
  , "\t\t\t\tif (typeof kind === \"string\" && typeof message === \"string\") {"
  , "\t\t\t\t\tif (status === 401 || kind === \"noToken\" || kind === \"unauthenticated\" || kind === \"tokenExpired\") return { tag: \"Unauthorized\", kind, message };"
  , "\t\t\t\t\tif (status === 403 || kind === \"forbidden\" || kind === \"origin\" || kind === \"insufficientScope\") return { tag: \"Forbidden\", kind, message };"
  , "\t\t\t\t\tif (status === 405 || kind === \"method\") return { tag: \"MethodNotAllowed\", allow: parseAllow(allowHeader), message };"
  , "\t\t\t\t\tif (status === 412) return { tag: \"PreconditionFailed\", message };"
  , "\t\t\t\t\tif (status === 426) return { tag: \"UpgradeRequired\", message };"
  , "\t\t\t\t\tif (status === 428 || kind === \"preconditionRequired\") return { tag: \"PreconditionRequired\", message };"
  , "\t\t\t\t\treturn { tag: \"RequestRefused\", kind, message };"
  , "\t\t\t\t}"
  , "\t\t\t}"
  , "\t\t}"
  , "\t}"
  , "\tif (status === 401) return { tag: \"Unauthorized\", kind: \"unauthenticated\", message: rawBody };"
  , "\tif (status === 403) return { tag: \"Forbidden\", kind: \"forbidden\", message: rawBody };"
  , "\tif (status === 405) return { tag: \"MethodNotAllowed\", allow: parseAllow(allowHeader), message: rawBody };"
  , "\tif (status === 412) return { tag: \"PreconditionFailed\", message: rawBody };"
  , "\tif (status === 426) return { tag: \"UpgradeRequired\", message: rawBody };"
  , "\tif (status === 428) return { tag: \"PreconditionRequired\", message: rawBody };"
  , "\tif (status === 503) return { tag: \"Unavailable\", retry: \"safe\", phase: \"http\", detail: rawBody };"
  , "\treturn { tag: \"Unexpected\", detail: \"unexpected HTTP status \" + String(status), body: rawBody };"
  , "};"
  , "const joinUrl = (baseUrl: string, path: string): string => {"
  , "\tif (baseUrl === \"\") return path;"
  , "\tconst trimmed = baseUrl.endsWith(\"/\") ? baseUrl.slice(0, -1) : baseUrl;"
  , "\treturn trimmed + path;"
  , "};"
  , "const buildHeaders = (base: Readonly<Record<string, string>>, routeHeaders: ReadonlyArray<HeaderEntry>, req: RequestHeaders, hasBody: boolean): Headers => {"
  , "\tconst h = new Headers();"
  , "\tfor (const [k, v] of Object.entries(base)) h.set(k, v);"
  , "\tfor (let i = 0; i < routeHeaders.length; i += 1) {"
  , "\t\tconst entry = routeHeaders[i];"
  , "\t\tif (entry !== undefined) h.set(entry[0], entry[1]);"
  , "\t}"
  , "\tfor (const [k, v] of Object.entries(req.extra)) h.set(k, v);"
  , "\tif (hasBody) h.set(\"content-type\", \"application/json\");"
  , "\tif (req.ifNoneMatch.tag === \"Present\") h.set(\"if-none-match\", req.ifNoneMatch.value);"
  , "\tif (req.ifMatch.tag === \"Present\") h.set(\"if-match\", req.ifMatch.value);"
  , "\tif (req.idempotencyKey.tag === \"Present\") h.set(\"idempotency-key\", req.idempotencyKey.value);"
  , "\treturn h;"
  , "};"
  , "const etagOf = (response: Response): EtagValue => {"
  , "\tconst raw = response.headers.get(\"etag\");"
  , "\treturn raw === null ? noEtag : { tag: \"Etag\", value: raw };"
  , "};"
  , "const headerOf = (response: Response, name: string): HeaderValue => {"
  , "\tconst raw = response.headers.get(name);"
  , "\treturn raw === null ? headerAbsent : headerValue(raw);"
  , "};"
  , "const sendRoute = <Req, Out, Err, Status extends SuccessStatus>(transport: ClientTransport, codec: RouteCodec<Req, Out, Status>, input: Req, requestHeaders: RequestHeaders, decodeExpected: (code: string, constraint: string) => DecodeResult<Err>): Promise<ClientResult<Out, Err | ClientError, Status>> => {"
  , "\tconst url = joinUrl(transport.baseUrl, codec.buildPath(input));"
  , "\tconst body = codec.encodeBody(input);"
  , "\tconst headers = buildHeaders(transport.headers(), codec.encodeHeaders(input), requestHeaders, body.tag === \"Body\");"
  , "\tconst init: RequestInit = body.tag === \"Body\" ? { method: codec.method, headers, body: body.text } : { method: codec.method, headers };"
  , "\treturn transport.fetch(url, init).then((response): Promise<ClientResult<Out, Err | ClientError, Status>> => {"
  , "\t\tconst etag = etagOf(response);"
  , "\t\tconst cacheControl = headerOf(response, \"cache-control\");"
  , "\t\tif (response.status === 304) return Promise.resolve({ tag: \"NotModified\", etag, cacheControl });"
  , "\t\tif (response.status === codec.status && codec.status === 204) {"
  , "\t\t\tconst decoded = codec.decodeOutputText(\"\");"
  , "\t\t\tif (decoded.tag === \"Decoded\") return Promise.resolve({ tag: \"Ok\", status: codec.status, data: decoded.value, etag, cacheControl });"
  , "\t\t\treturn Promise.resolve({ tag: \"Refused\", status: response.status, error: { tag: \"Unexpected\", detail: decoded.detail, body: \"\" } });"
  , "\t\t}"
  , "\t\treturn response.text().then((bodyText): ClientResult<Out, Err | ClientError, Status> => {"
  , "\t\t\tif (response.status === codec.status) {"
  , "\t\t\t\tconst decoded = codec.decodeOutputText(bodyText);"
  , "\t\t\t\tif (decoded.tag === \"Decoded\") return { tag: \"Ok\", status: codec.status, data: decoded.value, etag, cacheControl };"
  , "\t\t\t\treturn { tag: \"Refused\", status: response.status, error: { tag: \"Unexpected\", detail: decoded.detail, body: bodyText } };"
  , "\t\t\t}"
  , "\t\t\tconst allow = response.headers.get(\"allow\");"
  , "\t\t\treturn { tag: \"Refused\", status: response.status, error: decodeError(response.status, allow === null ? \"\" : allow, bodyText, decodeExpected) };"
  , "\t\t});"
  , "\t});"
  , "};"
  ]

-- ---------------------------------------------------------------------------------------------------------------
-- Emitting one login's browser-safe client module

routeRefinements : List (ClientRoute lg) -> Outcome (List (DomainRef, Wire))
routeRefinements crs = case foldl gatherRoute (Distinct emptyMap) crs of
  Distinct m => Done (map snd (mapToList m))
  NameShared => Internal (MkIce InEmitHttp (TwoWhereOne TwiceRefinementName WholeInstallation))
  where
    gatherChildShapes : Refinements -> List ChildShape -> Refinements
    gatherChildShapes acc [] = acc
    gatherChildShapes acc (MkChildShape _ _ out grand :: rest) =
      gatherChildShapes (gatherChildShapes (fieldRefinements acc out) grand) rest

    gatherBodies : Refinements -> List BodyShape -> Refinements
    gatherBodies acc [] = acc
    gatherBodies acc (b :: bs) =
      gatherBodies (gatherChildShapes (fieldRefinements acc b.output) b.children) bs

    gatherRoute : Refinements -> ClientRoute lg -> Refinements
    gatherRoute acc (MkClientRoute _ _ (MkRoute p _ _)) =
      let withIO = fieldRefinements (fieldRefinements acc (inputFields (input p))) (output p) in
      case shape p of
        ReadCase _ _ kids _   => gatherChildShapes withIO (shapesOf kids)
        PageCase _ kids _     => gatherChildShapes withIO (shapesOf kids)
        SnapshotCase bs _     => gatherBodies withIO (map bodyShape (forget bs))
        RoleSnapshotCase sh _ => gatherBodies withIO (forget sh)
        _ => withIO

||| A login's browser-safe typed HTTP client (`clients/<root>/<login>.client.g.ts`): none when the login declares no
||| HTTP routes, else one complete TypeScript module with zero Node/pg/run/edge/effect imports.
export
clientModule : (l : LoginSpec) -> List (EndpointRoutes l.login.declared) -> Outcome (List ClientModule)
clientModule l es =
  andThen (clientRoutes l es) $ \crs => case crs of
    [] => Done []
    _  =>
      mapOutcome (\refs => [MkClientModule (render refs crs)])
        (routeRefinements crs)
  where
    render : List (DomainRef, Wire) -> List (ClientRoute l.login.declared) -> String
    render refs crs =
      let metaDecls =
            [ "export const loginName: string = " ++ tsString (loginName l) ++ ";"
            , "export const contractId: string = " ++ tsString (digestHex l.login.contractId) ++ ";" ]
          domainDecls = map domainAliasDecl refs
          typeDecls = concatMap routeTypeDecls crs
          manifestDecl =
            "export const routes = [\n" ++ joinBy ",\n" (map (routeManifestEntry l) crs) ++ "\n] as const;"
          decDecls = map routeOutputDecoderDecl crs ++ concatMap routeExpectedDecoderDecl crs
          codecsIface =
            "export interface ClientRouteCodecs {\n" ++ joinBy "\n" (map routeCodecInterfaceMember crs) ++ "\n}"
          codecsVal =
            "export const routeCodecs: ClientRouteCodecs = Object.freeze({\n" ++ joinBy ",\n" (map (routeCodecValueMember l) crs) ++ "\n});"
          clientIface =
            "export interface Client {\n" ++ joinBy "\n" (map clientInterfaceMember crs) ++ "\n}"
          clientFn =
            "export const createClient = (transport: ClientTransport): Client =>\n\tObject.freeze({\n" ++ joinBy ",\n" (map clientMethodMember crs) ++ "\n\t});"
          sections = metaDecls ++ domainDecls ++ typeDecls ++ [manifestDecl] ++ decDecls ++ [codecsIface, codecsVal, clientIface, clientFn] in
      joinBy "\n" preambleLines ++ "\n\n" ++ joinBy "\n\n" sections ++ "\n"
