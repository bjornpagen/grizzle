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
import Grizzle.Emit.Runtime
import Data.Vect
import Grizzle.Program
import Grizzle.Name
import Grizzle.Sql.Ast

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
prepared : {root : InputRoot} -> Bits64 -> (ms : List InputMember) -> PreparedSpec (length ms) root -> TsExpr
prepared maxBytes ms ps =
  EObject [("statement", jsonExpr (statementJson (statement ps))), ("encode", preparedEncoder maxBytes ms (params ps))]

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
    ms : List InputMember
    ms = input p

    byRole : TotalMap String (PreparedSpec (length (input p)) WholeInput) -> TsExpr
    byRole calls = EObject (map (\(r, ps) => (r, prepared m ms ps)) (mapToList calls))

    ||| A keyset page's cursor holds its key; a positioned page's the next position.
    pageCursor : PageSpec (length (input p)) -> TsExpr
    pageCursor (KeysetSpec _ _ key) = keyEncoder key
    pageCursor (BidirectionalSpec _ _ _ _ key) = keyEncoder key
    pageCursor (PositionedSpec _ position w isPosition) = positionCursor position w isPosition

    ||| `{ tag: "Keyset", first, after }`, the bidirectional form, or `{ tag: "Positioned", at }`.
    pageForm : PageSpec (length (input p)) -> TsExpr
    pageForm (KeysetSpec first after _) =
      EObject [("tag", str "Keyset"), ("first", prepared m ms first), ("after", prepared m ms after)]
    pageForm (BidirectionalSpec first after last before _) =
      EObject [ ("tag", str "Bidirectional"), ("first", prepared m ms first), ("after", prepared m ms after)
              , ("last", prepared m ms last), ("before", prepared m ms before) ]
    pageForm (PositionedSpec at _ _ _) = EObject [("tag", str "Positioned"), ("at", prepared m ms at)]

    ||| A refusal: `{ sqlstate, constraint, id, violating, keyJson }`, its violating keys, typed by its key's columns, from
    ||| DETAIL or by a read after the rollback under the same principal, and its key's JSON (each column by its wire).
    refusal : RefusalSpec (length (input p)) -> TsExpr
    refusal r =
      EObject [ ("sqlstate", str (sqlstate r)), ("constraint", str (constraintName r))
              , ("id", str (constraintId r)), ("violating", violatingExpr (violating r))
              , ("keyJson", jsonRecordEncoder (forget r.key)) ]
      where
        violatingExpr : ViolatingSpec (length (input p)) -> TsExpr
        violatingExpr ViolatingFromDetail = EObject [("tag", str "Detail"), ("decode", violatingDetail r.key)]
        violatingExpr (ViolatingFromRead ps) =
          EObject [("tag", str "Read"), ("prepared", prepared m ms ps), ("decode", violatingRow r.key)]

    ||| A load's COPY: `{ copy, columns, encode }`.
    ||| The fields a COPY streams: its relation input's, each a scalar wire, named as its staging table's columns in
    ||| their order; anything else is an internal error of the lowering that paired them.
    copyFields : StagingTableCopy -> InputMember -> Outcome (String, List1 (String, ScalarWire))
    copyFields st (RowsInput n fs) =
      if map fst fs /= map (identText . fst) (forget st.columns)
        then ice ("Emit.Js: a COPY of " ++ n ++ " names other columns than its relation input's fields")
        else andThen (gatherAll scalarField fs) (\ws => case ws of
               (w :: rest) => Done (n, w ::: rest)
               [] => ice ("Emit.Js: a COPY of " ++ n ++ " of no field"))
      where
        scalarField : (String, Wire) -> Outcome (String, ScalarWire)
        scalarField (k, w) = case readScalar w of
          IsScalar sw => Done (k, sw)
          NotScalar what => ice ("Emit.Js: the COPY column " ++ k ++ " of " ++ n ++ " is a " ++ what)
    copyFields _ (FieldInput n _) = ice ("Emit.Js: a COPY streams " ++ n ++ ", which is no relation input")

    ||| A load's COPY: `{ copy, columns, encode }`, its statement and columns the staging table's (Emit.Contract).
    copyTable : CopySpec (length (input p)) -> Outcome TsExpr
    copyTable c =
      andThen (copyFields c.table (index' ms c.from)) (\(n, fs) =>
        mapOutcome (\e => EObject [("copy", str (copyText c.table)), ("columns", jsonExpr (stagingTableColumnsJson c.table)), ("encode", e)])
          (copyEncoder m [n] fs))

    ||| The value of a program of each case, its roles' map typed by the case (a write's or load's role holds its call).
    valueOf : (sh : CaseSpec (length (input p))) -> TotalMap String (CallOf sh) -> Outcome TsExpr
    valueOf (ReadCase card ps) _ =
      Done (EObject (common "Read" ++
        [("prepared", prepared m ms ps), ("cardinality", str (cardinalityText card)), ("decode", rowsDecoder card src out)]))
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

||| One verifier case: `{ statement, prepare, explain, verdictOf }`, its verdict the runtime's judgement of an EXPLAIN
||| document against the plan the compiler chose (`R.kit.verdictOf(expected)`).
verifyCaseValue : VerifyCase -> TsExpr
verifyCaseValue v =
  EObject [ ("statement", str (identText v.statement)), ("prepare", str v.prepare)
          , ("explain", EObject [("Off", str v.explainOff), ("On", str v.explainOn)])
          , ("verdictOf", ERun KitVerdictOf [jsonValue v.expected]) ]

||| A login's value: its name, its data members (Emit.Contract's JSON, in the contract's order), the verifier with its
||| cases, and its roles by name. Every member is the record's, each once, and every claim flat, by type.
export
loginValue : LoginSpec -> TsExpr
loginValue l =
  EObject (("name", str (loginName l)) :: map (\(k, j) => (k, jsonExpr j)) (loginDataMembers l)
    ++ [ ("verifier", EObject [ ("lockKey", str (lockKeyText l)), ("record", jsonExpr (verifierRecordJson l))
                              , ("cases", EArray (map verifyCaseValue l.login.cases)) ])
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
