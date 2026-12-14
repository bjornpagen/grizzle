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
import Grizzle.Program
import Grizzle.Name
import Grizzle.Emit.Codecs
import Grizzle.Emit.Runtime
import Data.Vect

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

||| `{ statement, encode }`: a prepared statement bound by a call (`R.Prepared<I>`), its parameters under its root by
||| type.
prepared : {root : InputRoot} -> Bits64 -> PreparedSpec root -> TsExpr
prepared maxBytes ps = EObject [("statement", jsonExpr (statement ps)), ("encode", preparedEncoder maxBytes (params ps))]

cardinalityText : Cardinality -> String
cardinalityText One  = "One"
cardinalityText Many = "Many"

-- ---------------------------------------------------------------------------------------------------------------
-- Programs

||| A program's value: its case's members in the contract's order (docs/generated-module.md "The five cases"). Its
||| roles are a map, each once, and a write's or load's calls are that map's values, one per role by type.
export
programValue : ProgramSpec -> Outcome TsExpr
programValue p = valueOf (shape p) (roles p)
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
    common tag = [("tag", str tag), ("name", str prog), ("roles", strs (roleNames p))]

    ||| Each role's call of its own function, keyed by role (`RoleCalls<I, R>`).
    byRole : TotalMap String (PreparedSpec WholeInput) -> TsExpr
    byRole calls = EObject (map (\(r, ps) => (r, prepared m ps)) (mapToList calls))

    ||| A keyset page's cursor holds its key; a positioned page's the next position.
    pageCursor : PageSpec -> TsExpr
    pageCursor (KeysetSpec _ _ key) = keyEncoder CursorForm key
    pageCursor (BidirectionalSpec _ _ _ _ key) = keyEncoder CursorForm key
    pageCursor (PositionedSpec _ position w isPosition) = positionCursor position w isPosition

    ||| `{ tag: "Keyset", first, after }`, the bidirectional form, or `{ tag: "Positioned", at }`.
    pageForm : PageSpec -> TsExpr
    pageForm (KeysetSpec first after _) =
      EObject [("tag", str "Keyset"), ("first", prepared m first), ("after", prepared m after)]
    pageForm (BidirectionalSpec first after last before _) =
      EObject [ ("tag", str "Bidirectional"), ("first", prepared m first), ("after", prepared m after)
              , ("last", prepared m last), ("before", prepared m before) ]
    pageForm (PositionedSpec at _ _ _) = EObject [("tag", str "Positioned"), ("at", prepared m at)]

    ||| A refusal: `{ sqlstate, constraint, id, violating }`, its violating keys from DETAIL or by a read after the
    ||| rollback under the same principal.
    refusal : RefusalSpec -> TsExpr
    refusal r =
      EObject [ ("sqlstate", str (sqlstate r)), ("constraint", str (constraintName r))
              , ("id", str (constraintId r)), ("violating", violatingExpr (violating r)) ]
      where
        violatingExpr : ViolatingSpec -> TsExpr
        violatingExpr ViolatingFromDetail = EObject [("tag", str "Detail"), ("decode", violatingDetail)]
        violatingExpr (ViolatingFromRead ps key) =
          EObject [("tag", str "Read"), ("prepared", prepared m ps), ("decode", violatingRow key)]

    ||| A load's COPY: `{ copy, columns, encode }`.
    copyTable : CopySpec -> Outcome TsExpr
    copyTable c =
      mapOutcome (\e => EObject [("copy", str (copy c)), ("columns", jsonExpr (columns c)), ("encode", e)])
        (copyEncoder m (inputPath c) (fields c))

    ||| The value of a program of each case, its roles' map typed by the case (a write's or load's role holds its call).
    valueOf : (sh : CaseSpec) -> TotalMap String (CallOf sh) -> Outcome TsExpr
    valueOf (ReadCase card ps) _ =
      Done (EObject (common "Read" ++
        [("prepared", prepared m ps), ("cardinality", str (cardinalityText card)), ("decode", rowsDecoder card src out)]))
    valueOf (PageCase form) _ =
      Done (EObject (common "Page" ++ [("form", pageForm form), ("decode", rowDecoder src out), ("cursorOf", pageCursor form)]))
    valueOf (WriteCase refusals) calls =
      Done (EObject (common "Write" ++
          [("calls", byRole calls), ("outcome", rowsDecoder One src out), ("refusals", EArray (map refusal refusals))]))
    valueOf (LoadCase copies refusals) calls =
      mapOutcome
        (\tables => EObject (common "Load" ++
           [ ("stagingTables", EArray tables), ("calls", byRole calls), ("outcome", rowsDecoder One src out)
           , ("refusals", EArray (map refusal refusals)) ]))
        (gatherAll copyTable (forget copies))
    valueOf (WatchCase ps liveKey relation refresh) _ =
      Done (EObject (common "Watch" ++
        [ ("snapshot", prepared m ps), ("decode", rowDecoder src out), ("keyOf", rowKeyOf liveKey)
        , ("live", EObject [ ("relation", str relation)
                           , ("key", EArray (map (str . keyColumn) (forget liveKey)))
                           , ("keyOf", changeKeyOf liveKey)
                           , ("refresh", prepared m refresh) ]) ]))

export
programDecl : ProgramSpec -> Outcome TsDecl
programDecl p =
  andThen (exportedName (exportName p)) (\n => mapOutcome (DConst n (programType p) . frozen) (programValue p))

-- ---------------------------------------------------------------------------------------------------------------
-- Logins and roles

||| A role: `{ name, dbRole, claims, json }`, its claims decoded from a verified Clerk payload and printed as the
||| canonical JSON the prologue sets.
roleValue : (String, RoleSpec) -> (String, TsExpr)
roleValue (name, r) =
  ( name
  , EObject [ ("name", str name), ("dbRole", str (dbRole r))
            , ("claims", claimsDecoder (claims r)), ("json", claimsJson (claims r)) ] )

-- A case's advice as the runtime's CaseAdvice: `{ tag: "Advised", text }` or `{ tag: "Unadvised" }`.
adviceValue : CaseAdvice -> TsExpr
adviceValue (Advised t) = EObject [("tag", str "Advised"), ("text", str t)]
adviceValue Unadvised = EObject [("tag", str "Unadvised")]

||| One verifier case: `R.kit.verifyCase({ statement, role, advice, prepare, explain, expected })`, the runtime's one
||| binding of the case and the plan the compiler chose, its verdict decided against that case's own advice.
verifyCaseValue : VerifySpec -> TsExpr
verifyCaseValue v =
  let c = verifyCase v in
  ERun KitVerifyCase
    [ EObject [ ("statement", str (identText (caseStatement c))), ("role", str (identText (caseRole c)))
              , ("advice", adviceValue (caseAdvice c)), ("prepare", str (casePrepare c))
              , ("explain", str (caseExplain c)), ("expected", jsonValue (expected v)) ] ]

||| A login's value: its name, its data members (Emit.Contract's JSON, in the contract's order), the verifier with its
||| cases, and its roles by name. Every member is the record's, each once, and every claim flat, by type.
export
loginValue : LoginSpec -> TsExpr
loginValue l =
  EObject (("name", str (loginName l)) :: map (\(k, j) => (k, jsonExpr j)) (loginDataMembers (loginData l))
    ++ [ ("verifier", EObject [ ("lockKey", str (verifierLockKey l)), ("record", jsonExpr (verifierRecord l))
                              , ("cases", EArray (map verifyCaseValue (verifyCases l))) ])
       , ("roles", EObject (map roleValue (mapToList (loginRoles l)))) ])

export
loginDecl : LoginSpec -> Outcome TsDecl
loginDecl l = mapOutcome (\n => DConst n (loginType l) (frozen (loginValue l))) (exportedName (loginExport l))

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
    mapOutcome (\ds => DImport Runtime :: gs ++ ds)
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
  BindsLocal  : String -> Binds

bindsOf : TsDecl -> Binds
bindsOf (DImport i)        = BindsImport (importAlias i) (importSpecifier i)
bindsOf (DTypeAlias n _)   = BindsType (tsNameText n)
bindsOf (DInterface n _)   = BindsType (tsNameText n)
bindsOf (DConst n _ _)     = BindsValue (tsNameText n)
bindsOf (DLocal n _)       = BindsLocal (tsNameText n)

boundName : Binds -> String
boundName (BindsImport a _) = a
boundName (BindsType n)     = n
boundName (BindsValue n)    = n
boundName (BindsLocal n)    = n

||| One name, one declaration. An import is kept once per (alias, specifier); a type or a guard kept once when two
||| installations declare it equally (one refinement type's alias or guard); anything else declared twice under one name, an import alias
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
      (BindsLocal _, BindsLocal _) =>
        if d == e then Done (seen, kept)
        else ice ("Emit.Js: " ++ n ++ " is declared twice, differently, in one generated module")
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
