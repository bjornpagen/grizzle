||| The values of a generated module (`<m>.schema.g.js`, docs/generated-module.md "Exports"): one frozen object literal
||| per program and per login, each the contract's JSON data (Emit.Contract) with its codecs (Emit.Codecs) beside it,
||| typed by the declarations Emit.Dts names, and one guard per pattern refinement type its decoders narrow by. A
||| `DConst` carries its type and its value, so the printer writes the value to `.g.js` and `export declare const` to
||| `.g.d.ts` from one declaration, and the two cannot drift.
|||
||| The endpoints export is Emit.Mcp's (it demands the access proofs); the pipeline merges its declarations into the
||| same module's list with `mergeDecls`.
module Grizzle.Emit.Js

import Data.List
import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Json
import Grizzle.Emit.TsAst
import Grizzle.Emit.Contract
import Grizzle.Emit.Codecs

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- Pieces

str : String -> TsExpr
str = EString

strs : List String -> TsExpr
strs ss = EArray (map EString ss)

ice : String -> Outcome a
ice msg = Internal (MkIce msg)

||| A name the checker admitted, as a TypeScript name; one that is no identifier is an ICE (never mangled).
exportedName : String -> Outcome TsName
exportedName s = case tsName s of
  ValidTsName n => Done n
  InvalidTsName _ => ice ("Emit.Js: export name " ++ s ++ " is no TypeScript identifier")

||| `{ statement, encode }`: a prepared statement bound by a call (`R.Prepared<I>`); a parameter outside its root is an
||| ICE naming the program.
prepared : String -> InputRoot -> Bits64 -> PreparedSpec -> Outcome TsExpr
prepared prog root maxBytes ps = case preparedEncoder root maxBytes (params ps) of
  Found enc => Done (EObject [("statement", jsonExpr (statement ps)), ("encode", enc)])
  Missing => ice ("Emit.Js: a statement of program " ++ prog ++ " binds a page or refresh parameter outside its form")

cardinalityText : Cardinality -> String
cardinalityText One  = "One"
cardinalityText Many = "Many"

-- ---------------------------------------------------------------------------------------------------------------
-- Programs

||| A program's value: its case's members in the contract's order (docs/generated-module.md "The five cases").
export
programValue : ProgramSpec -> Outcome TsExpr
programValue p =
  case shape p of
    ReadCase card ps =>
      mapOutcome
        (\pr => EObject (common "Read" ++
           [("prepared", pr), ("cardinality", str (cardinalityText card)), ("decode", rowsDecoder card src out)]))
        (prepared prog WholeInput m ps)
    PageCase form cursorKey =>
      andThen (pageForm form) (\f =>
        mapOutcome (\cursorOf => EObject (common "Page" ++ [("form", f), ("decode", rowDecoder src out), ("cursorOf", cursorOf)]))
          (pageCursor form cursorKey))
    WriteCase calls refusals =>
      andThen (byRole calls) (\cs =>
        mapOutcome (\rs => EObject (common "Write" ++ [("calls", cs), ("outcome", rowsDecoder One src out), ("refusals", EArray rs)]))
          (gatherAll refusal refusals))
    LoadCase copies calls refusals =>
      andThen (gatherAll copyTable (forget copies)) (\ts =>
        andThen (byRole calls) (\cs =>
          mapOutcome
            (\rs => EObject (common "Load" ++
               [ ("stagingTables", EArray ts), ("calls", cs), ("outcome", rowsDecoder One src out)
               , ("refusals", EArray rs) ]))
            (gatherAll refusal refusals)))
    WatchCase ps liveKey relation keyPositions refresh =>
      andThen (prepared prog WholeInput m ps) (\snap =>
        andThen (prepared prog RefreshInput m refresh) (\re =>
          mapOutcome
            (\keyOf => EObject (common "Watch" ++
               [ ("snapshot", snap), ("decode", rowDecoder src out), ("keyOf", keyOf)
               , ("live", EObject [ ("relation", str relation)
                                  , ("key", EArray (map (EInteger . natToInteger) keyPositions)), ("refresh", re) ]) ]))
            (keyFor LiveKeyForm "live key" liveKey)))
  where
    prog : String
    prog = programName p

    m : Bits64
    m = maxInputBytes p

    src : RowSource
    src = source p

    out : List (String, Wire)
    out = output p

    common : String -> List (String, TsExpr)
    common tag = [("tag", str tag), ("name", str prog), ("roles", strs (roles p))]

    ||| A key encoder over the row's fields; an empty key, or a member the row does not hold, is an ICE.
    keyFor : KeyForm -> String -> List String -> Outcome TsExpr
    keyFor _ what [] = ice ("Emit.Js: the " ++ what ++ " of program " ++ prog ++ " has no member")
    keyFor form what key = case keyEncoder form out key of
      Found e => Done e
      Missing => ice ("Emit.Js: the " ++ what ++ " of program " ++ prog ++ " names a member its row does not hold")

    ||| A keyset page's cursor holds its key; a positioned page's the next position, its one int8 position member.
    pageCursor : PageSpec -> List String -> Outcome TsExpr
    pageCursor (PositionedSpec _) [position] = case lookupAssoc position out of
      Found (Scalar WInt8) => Done (positionCursor position)
      Found (Domain _ (Scalar WInt8)) => Done (positionCursor position)
      _ => ice ("Emit.Js: positioned page " ++ prog ++ "'s position " ++ position ++ " is no int8 member of its row")
    pageCursor (PositionedSpec _) _ = ice ("Emit.Js: positioned page " ++ prog ++ " has other than one position member")
    pageCursor _ key = keyFor CursorForm "cursor" key

    ||| `{ tag: "Keyset", first, after }`, the bidirectional form, or `{ tag: "Positioned", at }`.
    pageForm : PageSpec -> Outcome TsExpr
    pageForm (KeysetSpec first after) =
      andThen (prepared prog PageInput m first) (\f =>
        mapOutcome (\a => EObject [("tag", str "Keyset"), ("first", f), ("after", a)]) (prepared prog PageInput m after))
    pageForm (BidirectionalSpec first after last before) =
      andThen (gatherAll (prepared prog PageInput m) [first, after, last, before]) (\ss => case ss of
        [f, a, l, b] => Done (EObject [("tag", str "Bidirectional"), ("first", f), ("after", a), ("last", l), ("before", b)])
        _ => ice "Emit.Js: four page statements answered other than four")
    pageForm (PositionedSpec at) =
      mapOutcome (\a => EObject [("tag", str "Positioned"), ("at", a)]) (prepared prog PageInput m at)

    ||| Each role's call of its own function, keyed by role (`RoleCalls<I, R>`): its keys are exactly the program's
    ||| roles, each once, or it is an ICE (a role without a call, or a call without a role).
    byRole : List1 (String, PreparedSpec) -> Outcome TsExpr
    byRole (c ::: cs) =
      if sort (map fst (c :: cs)) == sort (roles p) && length (nub (map fst (c :: cs))) == length (c :: cs)
        then mapOutcome EObject
               (gatherAll (\(r, ps) => mapOutcome (\e => (r, e)) (prepared prog WholeInput m ps)) (c :: cs))
        else ice ("Emit.Js: the calls of program " ++ prog ++ " are not one per role")

    ||| A refusal: `{ sqlstate, constraint, id, violating }`, its violating keys from DETAIL or by a read after the
    ||| rollback under the same principal.
    refusal : RefusalSpec -> Outcome TsExpr
    refusal r =
      mapOutcome
        (\v => EObject [ ("sqlstate", str (sqlstate r)), ("constraint", str (constraintName r))
                       , ("id", str (constraintId r)), ("violating", v) ])
        (violatingExpr (violating r))
      where
        violatingExpr : ViolatingSpec -> Outcome TsExpr
        violatingExpr ViolatingFromDetail = Done (EObject [("tag", str "Detail"), ("decode", violatingDetail)])
        violatingExpr (ViolatingFromRead _ []) =
          ice ("Emit.Js: a violating-row read of program " ++ prog ++ " reads no key column")
        violatingExpr (ViolatingFromRead ps key) =
          mapOutcome (\pr => EObject [("tag", str "Read"), ("prepared", pr), ("decode", violatingRow (length key))])
            (prepared prog WholeInput m ps)

    ||| A load's COPY: `{ copy, columns, encode }`; a column COPY cannot write in binary is an ICE.
    copyTable : CopySpec -> Outcome TsExpr
    copyTable c = case copyEncoder m (inputPath c) (fields c) of
      Found enc => Done (EObject [("copy", str (copy c)), ("columns", jsonExpr (columns c)), ("encode", enc)])
      Missing => ice ("Emit.Js: a COPY of program " ++ prog ++ " has a composite, array or sum column")

export
programDecl : ProgramSpec -> Outcome TsDecl
programDecl p =
  andThen (exportedName (exportName p)) (\n => mapOutcome (DConst n (programType p) . frozen) (programValue p))

-- ---------------------------------------------------------------------------------------------------------------
-- Logins and roles

||| A role: `{ name, dbRole, claims, json }`, its claims decoded from a verified Clerk payload and printed as the
||| canonical JSON the prologue sets.
roleValue : RoleSpec -> TsExpr
roleValue r =
  EObject [ ("name", str (roleName r)), ("dbRole", str (dbRole r))
          , ("claims", claimsDecoder (claims r)), ("json", claimsJson (claims r)) ]

||| One verifier case: `{ statement, prepare, explain, verdictOf }`, its verdict the runtime's judgement of an EXPLAIN
||| document against the plan the compiler chose (`R.kit.verdictOf(expected)`).
verifyCaseValue : VerifySpec -> TsExpr
verifyCaseValue v =
  EObject [ ("statement", str (verifyStatement v)), ("prepare", str (verifyPrepare v))
          , ("explain", str (verifyExplain v)), ("verdictOf", ECall (kitOf "verdictOf") [jsonExpr (expected v)]) ]

||| A login's value: its name, its data members (Emit.Contract's JSON, in the contract's order), the verifier with its
||| cases, and its roles by name, each once (two roles of one name are an ICE).
||| A claim's wire is a scalar, a text, bytes, or a refinement type over one: claims are flat token members.
scalarClaim : Wire -> Bool
scalarClaim (Domain _ b) = scalarClaim b
scalarClaim (Record _ _) = False
scalarClaim (Array _)    = False
scalarClaim (Sum _)      = False
scalarClaim _            = True

export
loginValue : LoginSpec -> Outcome TsExpr
loginValue l =
  let names = map roleName (loginRoles l) in
  if length (nub names) /= length names
    then ice ("Emit.Js: login " ++ loginName l ++ " has two roles of one name")
    else if any (\(k, _) => elem k ["name", "verifier", "roles"]) (loginMembers l)
    then ice ("Emit.Js: login " ++ loginName l ++ "'s data members hold one this module prints itself")
    else if any (\r => any (not . scalarClaim . wire) (claims r)) (loginRoles l)
    then ice ("Emit.Js: login " ++ loginName l ++ " has a claim that is no scalar (claims' JSON is canonical only flat)")
    else Done (EObject (("name", str (loginName l)) :: map (\(k, j) => (k, jsonExpr j)) (loginMembers l)
       ++ [ ("verifier", EObject [ ("lockKey", str (verifierLockKey l)), ("record", jsonExpr (verifierRecord l))
                                 , ("cases", EArray (map verifyCaseValue (verifyCases l))) ])
          , ("roles", EObject (map (\r => (roleName r, roleValue r)) (loginRoles l))) ]))

export
loginDecl : LoginSpec -> Outcome TsDecl
loginDecl l = andThen (exportedName (loginExport l)) (\n => mapOutcome (DConst n (loginType l) . frozen) (loginValue l))

-- ---------------------------------------------------------------------------------------------------------------
-- One module's values

||| One guard per pattern refinement type the module's decoders narrow by: `const isItemId = (_t) => true`, typed
||| `(_t): _t is ItemId => true` in the tests' `.ts` form, declared once so no row allocates it.
guards : List ProgramSpec -> List LoginSpec -> Outcome (List TsDecl)
guards ps ls = case moduleRefinements ps ls of
  NameShared n => ice ("Emit.Js: two refinement types named " ++ n ++ " in one generated module")
  Distinct refs => Done (concatMap guardOf (map snd (mapToList refs)))
  where
    guardOf : (DomainRef, Wire) -> List TsDecl
    guardOf (d, _) = case pattern d of
      Pattern _ => [DLocal (guardName d) (EGuard (domainType d))]
      NoPattern => []

||| A module's values: the runtime import, its guards, then its programs and logins in the order given.
export
moduleValues : List ProgramSpec -> List LoginSpec -> Outcome (List TsDecl)
moduleValues ps ls =
  andThen (guards ps ls) (\gs =>
    mapOutcome (\ds => DImport runtimeAlias runtimeSpecifier :: gs ++ ds)
      (gatherAll id (map programDecl ps ++ map loginDecl ls)))

||| Every module's values, by module (Emit.Dts's `byModule`). The first ICE of any module is the outcome.
export
emitJs : TotalMap String (List ProgramSpec, List LoginSpec) -> Outcome (TotalMap String (List TsDecl))
emitJs groups =
  mapOutcome mapFromList
    (gatherAll (\(k, (ps, ls)) => mapOutcome (\ds => (k, ds)) (moduleValues ps ls)) (mapToList groups))

-- ---------------------------------------------------------------------------------------------------------------
-- Merging one module's declarations

||| What a declaration binds in its module: an import's alias with its specifier, a type, or a value.
data Binds : Type where
  BindsImport : (alias : String) -> (specifier : String) -> Binds
  BindsType   : String -> Binds
  BindsValue  : String -> Binds

bindsOf : TsDecl -> Binds
bindsOf (DImport a spec)   = BindsImport (tsNameText a) spec
bindsOf (DTypeAlias n _)   = BindsType (tsNameText n)
bindsOf (DInterface n _)   = BindsType (tsNameText n)
bindsOf (DConst n _ _)     = BindsValue (tsNameText n)
bindsOf (DLocal n _)       = BindsValue (tsNameText n)

boundName : Binds -> String
boundName (BindsImport a _) = a
boundName (BindsType n)     = n
boundName (BindsValue n)    = n

||| One name, one declaration. An import is kept once per (alias, specifier); a type kept once when two installations
||| declare it equally (one refinement type's alias); anything else declared twice under one name, an import alias
||| that is also a declared name, or one alias for two specifiers, is an ICE.
admit : (TotalMap String TsDecl, List TsDecl) -> TsDecl -> Outcome (TotalMap String TsDecl, List TsDecl)
admit (seen, kept) d =
  let n = boundName (bindsOf d) in
  case lookupMap n seen of
    Missing => Done (insertMap n d seen, d :: kept)
    Found e => case (bindsOf d, bindsOf e) of
      (BindsImport _ s, BindsImport _ t) =>
        if s == t then Done (seen, kept)
        else ice ("Emit.Js: " ++ n ++ " is imported from both " ++ s ++ " and " ++ t)
      (BindsType _, BindsType _) =>
        if d == e then Done (seen, kept)
        else ice ("Emit.Js: type " ++ n ++ " is declared twice, differently, in one generated module")
      _ => ice ("Emit.Js: " ++ n ++ " is declared twice in one generated module")

isImport : TsDecl -> Bool
isImport d = case bindsOf d of
  BindsImport _ _ => True
  _ => False

admitAll : (acc -> a -> Outcome acc) -> acc -> List a -> Outcome acc
admitAll _ acc [] = Done acc
admitAll f acc (x :: xs) = andThen (f acc x) (\acc' => admitAll f acc' xs)

||| One module's declarations from every emitter and installation that writes it: its imports first, one per alias,
||| ascending by specifier, then the rest in first-declared order, each name once (O(n log n) in the declarations).
export
mergeDecls : List (List TsDecl) -> Outcome (List TsDecl)
mergeDecls parts =
  mapOutcome
    (\(_, kept) => let ds = reverse kept in sortBy importOrder (filter isImport ds) ++ filter (not . isImport) ds)
    (admitAll admit (emptyMap, []) (concat parts))
  where
    importOrder : TsDecl -> TsDecl -> Ordering
    importOrder a b = case (bindsOf a, bindsOf b) of
      (BindsImport _ s, BindsImport _ t) => compare s t
      _ => EQ
