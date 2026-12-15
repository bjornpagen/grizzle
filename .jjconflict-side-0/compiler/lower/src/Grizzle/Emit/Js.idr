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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Data.Fin
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Data.Fin
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Data.Fin
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Data.Fin
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
import Grizzle.Program
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Print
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

-- ---------------------------------------------------------------------------------------------------------------
-- Pieces

str : String -> TsExpr
str = EString

strs : List String -> TsExpr
strs ss = EArray (map EString ss)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
ice : String -> Outcome a
ice msg = Internal (MkIce msg)
=======
ice : Fault -> Outcome a
ice f = Internal (MkIce InEmitJs f)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9

||| A name the checker admitted, as a TypeScript name; one that is no identifier is an ICE (never mangled).
exportedName : String -> Outcome TsName
exportedName s = case tsName s of
  ValidTsName n => Done n
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  InvalidTsName _ => ice ("Emit.Js: export name " ++ s ++ " is no TypeScript identifier")

||| `{ statement, encode }`: a prepared statement bound by a call (`R.Prepared<I>`), its parameters under its root by
||| type.
prepared : {root : InputRoot} -> Bits64 -> PreparedSpec root -> TsExpr
prepared maxBytes ps = EObject [("statement", jsonExpr (statement ps)), ("encode", preparedEncoder maxBytes (params ps))]
=======
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
ice : Fault -> Outcome a
ice f = Internal (MkIce InEmitJs f)

||| A name the checker admitted, as a TypeScript name; one that is no identifier is an ICE (never mangled).
export
exportedName : String -> Outcome TsName
exportedName s = case tsName s of
  ValidTsName n => Done n
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  InvalidTsName => ice (Unadmitted (AdmittedTsName WholeInstallation))

||| `{ statement, encode }`: a prepared statement bound by a call (`R.Prepared<I>`), its parameters under its root by
||| type.
prepared : {root : InputRoot} -> Bits64 -> (ms : List InputMember) -> PreparedSpec ev (length ms) root -> TsExpr
prepared maxBytes ms ps =
  EObject [("statement", jsonExpr (statementJson (statement ps))), ("encode", preparedEncoder maxBytes ms (params ps))]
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

cardinalityText : Cardinality -> String
cardinalityText One  = "One"
cardinalityText Many = "Many"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
cardinalityText AtLeastOne = "AtLeastOne"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
cardinalityText AtLeastOne = "AtLeastOne"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
cardinalityText AtLeastOne = "AtLeastOne"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
cardinalityText AtLeastOne = "AtLeastOne"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- ---------------------------------------------------------------------------------------------------------------
-- Programs

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A program's value: its case's members in the contract's order (docs/generated-module.md "The five cases"). Its
||| roles are a map, each once, and a write's or load's calls are that map's values, one per role by type.
export
programValue : ProgramSpec -> Outcome TsExpr
programValue p = valueOf (shape p) (roles p)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A program as a module prints it: its spec and the logins that serve it, each a login holding a role among the
||| program's roles, by PostgreSQL login name ascending, at least one by type. A login's calls of the program run on that
||| login's sessions (the runtime keys a call by its principal's login, one of these).
public export
record Served (0 ev : Evidence) where
  constructor MkServed
  spec : ProgramSpec ev
  logins : List1 String

||| The logins of an installation that serve a program, or an ICE where none does: the checker admits no program
||| outside every login's reach, so a program no login serves was lowered for nothing.
export
servedBy : List LoginSpec -> ProgramSpec ev -> Outcome (Served ev)
servedBy ls p =
  case sort (nub (map loginName (filter serves ls))) of
    [] => ice (WasEmpty (EmptyOf MLogin) (SubjectDecl p.programPath))
    (x :: xs) => Done (MkServed p (x ::: xs))
  where
    serves : LoginSpec -> Bool
    serves l = any (\r => elem r (roleNames p)) (mapKeys (loginRoles l))

||| A program's value: its case's members in the contract's order (docs/generated-module.md "The five cases"). Its
||| roles are a map, each once, and a write's or load's calls are that map's values, one per role by type; its
||| `logins` the logins that serve it.
export
programValue : (ProgramSpec ev) -> List1 String -> Outcome TsExpr
programValue p logins = valueOf (shape p) (roles p)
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
  where
    prog : String
    prog = programName p

    m : Bits64
    m = maxInputBytes p

    src : RowSource
    src = source p

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    out : List (String, Wire)
    out = output p

    common : String -> List (String, TsExpr)
    common tag = [("tag", str tag), ("name", str prog), ("roles", strs (roleNames p))]

    ||| Each role's call of its own function, keyed by role (`RoleCalls<I, R>`).
    byRole : TotalMap String (PreparedSpec WholeInput) -> TsExpr
    byRole calls = EObject (map (\(r, ps) => (r, prepared m ps)) (mapToList calls))

    ||| A keyset page's cursor holds its key; a positioned page's the next position.
    pageCursor : PageSpec -> TsExpr
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    out : List (PropKey, Wire)
    out = output p

    common : String -> List (PropKey, TsExpr)
    common tag = [("tag", str tag), ("name", str prog), ("logins", strs (forget logins)), ("roles", strs (roleNames p))
                 , ("patterns", EArray (map (\(c, path) => EObject [("constraint", str c), ("path", strs (forget path))]) (inputPatterns (input p))))]

    ||| Each role's call of its own function, keyed by role (`RoleCalls<I, R>`).
    ms : List InputMember
    ms = input p

    byRole : TotalMap String (PreparedSpec ev (length (input p)) WholeInput) -> TsExpr
    byRole calls = EObject (map (\(r, ps) => (propKey r, prepared m ms ps)) (mapToList calls))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    ||| A keyset page's cursor holds its key; a positioned page's the next position.
    pageCursor : PageSpec ev (length (input p)) -> TsExpr
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
    pageCursor (KeysetSpec _ _ key) = keyEncoder key
    pageCursor (BidirectionalSpec _ _ _ _ key) = keyEncoder key
    pageCursor (PositionedSpec _ position w isPosition) = positionCursor position w isPosition

    ||| `{ tag: "Keyset", first, after }`, the bidirectional form, or `{ tag: "Positioned", at }`.
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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

export
programDecl : ProgramSpec -> Outcome TsDecl
programDecl p =
  andThen (exportedName (exportName p)) (\n => mapOutcome (DConst n (programType p) . frozen) (programValue p))
=======
    pageForm : PageSpec ev (length (input p)) -> TsExpr
    pageForm (KeysetSpec first after _) =
      EObject [("tag", str "Keyset"), ("first", prepared m ms first), ("after", prepared m ms after)]
    pageForm (BidirectionalSpec first after last before _) =
      EObject [ ("tag", str "Bidirectional"), ("first", prepared m ms first), ("after", prepared m ms after)
              , ("last", prepared m ms last), ("before", prepared m ms before) ]
    pageForm (PositionedSpec at _ _ _) = EObject [("tag", str "Positioned"), ("at", prepared m ms at)]
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    ||| `{ tag: "Keyset", first, after, cursorOf }` (its cursor its edge row's key), the bidirectional form, or
    ||| `{ tag: "Positioned", at }` (its cursor the position after its last row, which the runtime counts).
    pageForm : PageSpec ev (length (input p)) -> TsExpr
    pageForm (KeysetSpec first after key) =
      EObject [("tag", str "Keyset"), ("first", prepared m ms first), ("after", prepared m ms after), ("cursorOf", keyEncoder key)]
    pageForm (BidirectionalSpec first after last before key) =
      EObject [ ("tag", str "Bidirectional"), ("first", prepared m ms first), ("after", prepared m ms after)
              , ("last", prepared m ms last), ("before", prepared m ms before), ("cursorOf", keyEncoder key) ]
    pageForm (PositionedSpec at) = EObject [("tag", str "Positioned"), ("at", prepared m ms at)]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

    ||| A refusal: `{ sqlstate, constraint, id, violating, keyJson }`, its violating keys, typed by its key's columns, from
    ||| DETAIL or by a read after the rollback under the same principal, and its key's JSON (each column by its wire).
    refusal : RefusalSpec ev (length (input p)) -> TsExpr
    refusal r =
      EObject [ ("sqlstate", str (pack (sqlstateChars (sqlstate r)))), ("constraint", str (constraintName r))
              , ("id", str (constraintId r)), ("violating", violatingExpr (violating r))
              , ("keyJson", jsonRecordEncoder (forget r.key)) ]
      where
        violatingExpr : ViolatingSpec ev (length (input p)) -> TsExpr
        violatingExpr ViolatingFromDetail = EObject [("tag", str "Detail"), ("decode", violatingDetail r.key)]
        violatingExpr (ViolatingFromRead ps) =
          EObject [("tag", str "Read"), ("prepared", prepared m ms ps), ("decode", violatingRow r.key)]

    ||| The cells a COPY streams per row of its relation input, read off the stage's columns in their order past its
    ||| `__o int8, __document int4, __settled bool` (Lower.LoadStage's layout): a scalar field its own column, named as
    ||| the field; an enumeration's its code's (int2); a sum's its tag's (int2) and then one array column per field of
    ||| each arm with fields, in the wire's order, its element type the column's. A field of another wire (a composite,
    ||| an array, a sum or composite in an arm) is refused naming it (CopiedNonScalar), never an internal error; a stage
    ||| whose columns are not the input's layout is an internal error.
    copyFields : StagingTableCopy -> InputMember -> Outcome (PropKey, List1 CopyCell)
    copyFields st (RowsInput n fs) = case forget st.columns of
      ((o, TyBuiltin TInt8) :: (d, TyBuiltin TInt4) :: (s, TyBuiltin TBool) :: cols) =>
        if o /= spell (Fixed LoadOrdinal) || d /= spell (Fixed LoadDocument) || s /= spell (Fixed LoadSettled)
          then mismatch
          else andThen (cellsOf fs cols) (\cs => case cs of
                 (c :: rest) => Done (n, c ::: rest)
                 [] => ice (WasEmpty (EmptyOf MField) WholeInstallation))
      _ => mismatch
      where
        mismatch : Outcome a
        mismatch = ice (LengthsDiffer PairCopyColumns WholeInstallation)
        nonScalar : NonScalarWire -> PropKey -> Outcome a
        nonScalar what k = Refused (neSingleton (MkRefusal (InDescription []) (NotImplemented (CopiedNonScalar what (keyText k)))))
        named : PropKey -> SqlIdent -> Outcome ()
        named k c = if identText c == keyText k then Done () else mismatch
        elementOid : SqlType -> Outcome Bits32
        elementOid (TyBuiltin b) = Done (builtinOid b)
        elementOid (TyNumeric _ _) = Done (builtinOid TNumeric)
        elementOid _ = mismatch
        -- one arm field's array column: its element's wire and the column's element type
        armField : PropKey -> PropKey -> (PropKey, Wire) -> (SqlIdent, SqlType) -> Outcome CopyCell
        armField k arm (f, EnumCodes _ hs) (_, TyArray (TyBuiltin TInt2)) = Done (CopySumField k arm f (ElementHandle hs) (builtinOid TInt2))
        armField k arm (f, w) (_, TyArray et) = case readScalar w of
          IsScalar sw => mapOutcome (CopySumField k arm f (ElementScalar sw)) (elementOid et)
          NotScalar what => nonScalar what k
        armField _ _ _ _ = mismatch
        -- every arm's fields, in the wire's order, each taking the next column
        armCells : PropKey -> List (PropKey, List (PropKey, Wire)) -> List (SqlIdent, SqlType) -> Outcome (List CopyCell, List (SqlIdent, SqlType))
        armCells _ [] cols = Done ([], cols)
        armCells k ((_, []) :: arms) cols = armCells k arms cols
        armCells k ((arm, f :: afs) :: arms) (c :: cols) =
          andThen (armField k arm f c) (\cell => mapOutcome (\(more, rest) => (cell :: more, rest)) (armCells k ((arm, afs) :: arms) cols))
        armCells _ ((_, _ :: _) :: _) [] = mismatch
        cellsOf : List (PropKey, Wire) -> List (SqlIdent, SqlType) -> Outcome (List CopyCell)
        cellsOf [] [] = Done []
        cellsOf [] (_ :: _) = mismatch
        cellsOf (_ :: _) [] = mismatch
        cellsOf ((k, Sum hs arms) :: more) ((_, TyBuiltin TInt2) :: cols) =
          andThen (armCells k (forget arms) cols) (\(cells, rest) => mapOutcome (\cs => CopySumTag k hs :: cells ++ cs) (cellsOf more rest))
        cellsOf ((_, Sum _ _) :: _) (_ :: _) = mismatch
        cellsOf ((k, EnumCodes _ hs) :: more) ((c, TyBuiltin TInt2) :: cols) =
          andThen (named k c) (\() => mapOutcome (CopyHandle k hs ::) (cellsOf more cols))
        cellsOf ((_, EnumCodes _ _) :: _) (_ :: _) = mismatch
        cellsOf ((k, w) :: more) ((c, _) :: cols) = case readScalar w of
          IsScalar sw => andThen (named k c) (\() => mapOutcome (CopyScalar k sw ::) (cellsOf more cols))
          NotScalar what => nonScalar what k
    copyFields _ (FieldInput n _) = ice (Missed (LookupMember MParameter WholeInstallation))

    ||| A load's COPY: `{ copy, columns, encode }`, its statement and columns the staging table's (Emit.Contract).
    copyTable : CopySpec (length (input p)) -> Outcome TsExpr
    copyTable c =
      andThen (copyFields c.table (index' ms c.from)) (\(n, fs) =>
        mapOutcome (\e => EObject [("copy", str (copyText c.table)), ("columns", jsonExpr (stagingTableColumnsJson c.table)), ("encode", e)])
          (copyEncoder m n fs))

    ||| A nested read's children: each `{ name, prepared, children }`, its statement over the call's input and its
    ||| parents' rows.
    children : List (ChildSpec ev (length (input p))) -> TsExpr
    children kids = EArray (go kids)
      where
        go : List (ChildSpec ev (length (input p))) -> List TsExpr
        go [] = []
        go (MkChildSpec key _ ps _ grand :: rest) =
          EObject [("name", str (keyText key)), ("prepared", prepared m ms ps), ("children", EArray (go grand))] :: go rest

    ||| A write's outcome, `(rows) => ({ <name>: R.kit.back(rows, at, width).map(decode), ... })`: each read-back's rows,
    ||| which the call's one row answers as `width` arrays from column `at` on (the commit mark is column 0, then each
    ||| read-back's columns in the program's order), each row its columns' values at one position.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    writeOutcome : List ReadBackSpec -> TsExpr
    writeOutcome [] = EArrow [unread PRows] (EObject [])
    writeOutcome bs = EArrow [param PRows] (EObject (fields 1 bs))
      where
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    ||| An expected conflict: the key's constraint name (the compiler's own), and the answer the call gives when a unique
    ||| violation of it rolled the call back.
    expectedArm : ExpectedArmSpec -> TsExpr
    expectedArm a = EObject [("constraint", str (identText a.constraint)), ("answer", EObject [("tag", str (userNameText a.arm))])]

    ||| A program answering expected conflicts answers its committed call as `{ tag: "committed", row }`, `row` its
    ||| read-backs; one answering none, its read-backs alone.
    writeOutcome : List ExpectedArmSpec -> List ReadBackSpec -> TsExpr
    writeOutcome arms bs = EArrow [if isNil bs then unread PRows else param PRows] (answer arms (EObject (fields 1 bs)))
      where
        answer : List ExpectedArmSpec -> TsExpr -> TsExpr
        answer [] row = row
        answer (_ :: _) row = EObject [("tag", str "committed"), ("row", row)]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        fields : Integer -> List ReadBackSpec -> List (PropKey, TsExpr)
        fields _ [] = []
        fields at (b :: rest) =
          let width = natToInteger (length b.output) in
          (b.readKey, EMap (ERun KitBack [local PRows, EInteger at, EInteger width]) (rowDecoder Columns b.output)) :: fields (at + width) rest

    ||| A read's or page's gate: `{ tag: "Ungated" }`, or `{ tag: "Gated", statement }`, the statement its call runs
    ||| after the prologue, before its own.
    gateValue : CallGate ev -> TsExpr
    gateValue Ungated = EObject [("tag", str "Ungated")]
    gateValue (GatedBy s) = EObject [("tag", str "Gated"), ("statement", jsonExpr (statementJson s))]

    ||| A write's or load's lock footprint, `{ fixed, perRow: [{ input, entries }] }`: the entries one call takes whatever its
    ||| relation inputs' sizes, and per row of each relation input, by its name, the entries the row adds (packages/run packs
    ||| a batch and admits a call by it).
    footprint : CallFootprint (length (input p)) -> TsExpr
    footprint fp =
      EObject [ ("fixed", EInteger (natToInteger fp.fixed))
              , ("perRow", EArray (map (\(i, n) => EObject [("input", str (keyText (memberName (index' (input p) i)))), ("entries", EInteger (natToInteger n))]) fp.perRow)) ]

    ||| The value of a program of each case, its roles' map typed by the case (a write's or load's role holds its call).
    valueOf : (sh : CaseSpec ev (length (input p))) -> TotalMap String (CallOf sh) -> Outcome TsExpr
    valueOf (ReadCase card ps kids) _ =
      Done (EObject (common "Read" ++
        [ ("prepared", prepared m ms ps), ("gate", gateValue p.gate), ("cardinality", str (cardinalityText card)), ("children", children kids)
        , ("decode", readDecoder card out kids) ]))
    valueOf (RoleReadCase card) calls =
      Done (EObject (common "RoleRead" ++
        [("calls", byRole calls), ("gate", gateValue p.gate), ("cardinality", str (cardinalityText card)), ("decode", EArrow [param PLevel] (levelDecoder card out (local PLevel)))]))
    valueOf (PageCase form) _ =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      Done (EObject (common "Page" ++ [("form", pageForm form), ("gate", gateValue p.gate), ("decode", rowDecoder src out), ("cursorOf", pageCursor form)]))
    valueOf (WriteCase refusals backs fp) calls =
      Done (EObject (common "Write" ++
          [ ("calls", byRole calls), ("outcome", writeOutcome backs)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      Done (EObject (common "Page" ++ [("form", pageForm form), ("gate", gateValue p.gate), ("decode", rowDecoder src out)]))
    valueOf (WriteCase refusals backs fp arms) calls =
      Done (EObject (common "Write" ++
          [ ("calls", byRole calls), ("outcome", writeOutcome arms backs)
          , ("expected", EArray (map expectedArm arms))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
          , ("refusals", EArray (map refusal refusals)), ("footprint", footprint fp) ]))
    valueOf (LoadCase copies refusals fp) calls =
      mapOutcome
        (\tables => EObject (common "Load" ++
           [ ("stagingTables", EArray tables), ("calls", EObject (map applyCall (mapToList calls)))
           , ("refusals", EArray (map refusal refusals)), ("footprint", footprint fp) ]))
        (gatherAll copyTable (forget copies))
      where
        -- a role's apply call `{ statement }`, which binds nothing (ApplyCall)
        applyCall : (String, ApplyCall ev) -> (PropKey, TsExpr)
        applyCall (r, a) = (propKey r, EObject [("statement", jsonExpr (statementJson a.statement))])
    valueOf (SnapshotCase bodies) _ =
      Done (EObject (common "Snapshot" ++
        [ ("bodies", EArray (map body (forget bodies)))
        , ("decode", EArrow [param PLevels] (EObject (map decodeBody (forget bodies)))) ]))
      where
        ||| A body: `{ name, prepared, cardinality, children }`, its statement over the snapshot's whole input and its
        ||| children, as a read's.
        body : BodySpec ev (length (input p)) -> TsExpr
        body b = EObject [ ("name", str (keyText b.bodyKey)), ("prepared", prepared m ms b.prepared)
                         , ("cardinality", str (cardinalityText b.cardinality)), ("children", children b.children) ]
        ||| A body's field of the result: its level decoded as a read's (`R.kit.body(levels, name, decode)`).
        decodeBody : BodySpec ev (length (input p)) -> (PropKey, TsExpr)
        decodeBody b = (b.bodyKey, ERun KitBody [local PLevels, str (keyText b.bodyKey), readDecoder b.cardinality b.output b.children])

export
programDecl : Served ev -> Outcome TsDecl
programDecl s =
  andThen (exportedName (exportName s.spec)) (\n => mapOutcome (DConst n (programType s.spec s.logins) . frozen) (programValue s.spec s.logins))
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

-- ---------------------------------------------------------------------------------------------------------------
-- Logins and roles

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A role: `{ name, dbRole, claims, json }`, its claims decoded from a verified Clerk payload and printed as the
||| canonical JSON the prologue sets.
roleValue : (String, RoleSpec) -> (String, TsExpr)
roleValue (name, r) =
  ( name
  , EObject [ ("name", str name), ("dbRole", str (dbRole r))
            , ("claims", claimsDecoder (claims r)), ("json", claimsJson (claims r)) ] )

||| One verifier case: `{ statement, prepare, explain, verdictOf }`, its verdict the runtime's judgement of an EXPLAIN
||| document against the plan the compiler chose (`R.kit.verdictOf(expected)`).
verifyCaseValue : VerifySpec -> TsExpr
verifyCaseValue v =
  EObject [ ("statement", str (verifyStatement v)), ("prepare", str (verifyPrepare v))
          , ("explain", EObject [("Off", str (verifyExplainOff v)), ("On", str (verifyExplainOn v))])
          , ("verdictOf", ERun KitVerdictOf [jsonValue (expected v)]) ]
=======
||| A role of login `l`: `{ login, name, dbRole, claims, json }`, its login's PostgreSQL name, its claims decoded from a verified Clerk payload and printed as the
||| canonical JSON the prologue sets.
=======
||| A role of login `l`: `{ login, name, dbRole, claims, json, admission }`, its login's PostgreSQL name, its claims decoded
||| from a verified Clerk payload and printed as the canonical JSON the prologue sets, and its admission of the programs
||| it serves (R.admittedAll): `{ tag: "AllOpen", open }` or `{ tag: "Batched", open, statement, gated }`.
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
||| A role of login `l`: `{ login, name, dbRole, claims, json, admission }`, its login's PostgreSQL name, its claims decoded
||| from a verified Clerk payload and printed as the canonical JSON the prologue sets, and its admission of the programs
||| it serves (R.admittedAll): `{ tag: "AllOpen", open }` or `{ tag: "Batched", open, statement, gated }`.
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| A role of login `l`: `{ login, name, dbRole, claims, json, admission }`, its login's PostgreSQL name, its claims decoded
||| from a verified Clerk payload and printed as the canonical JSON the prologue sets, and its admission of the programs
||| it serves (R.admittedAll): `{ tag: "AllOpen", open }` or `{ tag: "Batched", open, statement, gated }`.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
roleValue : LoginSpec -> (String, RoleSpec) -> (PropKey, TsExpr)
roleValue l (name, r) =
  ( propKey name
  , EObject [ ("login", str (loginName l)), ("name", str name), ("dbRole", str (identText (dbRole r)))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
            , ("claims", claimsDecoder (claims r)), ("json", claimsJson (claims r)) ] )
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
            , ("claims", claimsDecoder (claims r)), ("json", claimsJson (claims r))
            , ("admission", admissionValue (admission r)) ] )
  where
    names : List DeclPath -> TsExpr
    names ns = EArray (map (\p => str p.declName.name) ns)
    admissionValue : RoleAdmission -> TsExpr
    admissionValue (AllOpen os) = EObject [("tag", str "AllOpen"), ("open", names os)]
    admissionValue (Batched os st gated) =
      EObject [ ("tag", str "Batched"), ("open", names os), ("statement", jsonExpr st)
              , ("gated", names (forget gated)) ]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| One verifier case: `{ statement, prepare, explain, deallocate, verdictOf }`, its verdict the runtime's judgement of an EXPLAIN
||| document against the plan the compiler chose (`R.kit.verdictOf(expected)`).
verifyCaseValue : VerifyCase -> TsExpr
verifyCaseValue v =
  EObject [ ("statement", str (identText v.statement)), ("prepare", str v.prepare)
          , ("explain", EObject [("Off", str v.explainOff), ("On", str v.explainOn)])
          , ("deallocate", str (printSql (StmtDeallocate v.prepared)))
          , ("verdictOf", ERun KitVerdictOf [jsonValue v.expected]) ]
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

||| A login's value: its name, its data members (Emit.Contract's JSON, in the contract's order), the verifier with its
||| cases, and its roles by name. Every member is the record's, each once, and every claim flat, by type.
export
loginValue : LoginSpec -> TsExpr
loginValue l =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  EObject (("name", str (loginName l)) :: map (\(k, j) => (k, jsonExpr j)) (loginDataMembers (loginData l))
    ++ [ ("verifier", EObject [ ("lockKey", str (verifierLockKey l)), ("record", jsonExpr (verifierRecord l))
                              , ("cases", EArray (map verifyCaseValue (verifyCases l))) ])
       , ("roles", EObject (map roleValue (mapToList (loginRoles l)))) ])
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  EObject (("name", str (loginName l)) :: map (\(k, j) => (propKey k, jsonExpr j)) (loginDataMembers l)
    ++ [ ("verifier", EObject [ ("lockKey", str (lockKeyText l)), ("record", jsonExpr (verifierRecordJson l))
                              , ("cases", EArray (map verifyCaseValue l.login.cases)) ])
       , ("roles", EObject (map (roleValue l) (mapToList (loginRoles l)))) ])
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
loginDecl : LoginSpec -> Outcome TsDecl
loginDecl l = mapOutcome (\n => DConst n (loginType l) (frozen (loginValue l))) (exportedName (loginExport l))

-- ---------------------------------------------------------------------------------------------------------------
-- One module's values

||| One guard per pattern refinement type the module's decoders narrow by: `const isItemId = (_t) => true`, typed
||| `(_t): _t is ItemId => true` in the tests' `.ts` form, declared once so no row allocates it.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
guards : List ProgramSpec -> List LoginSpec -> Outcome (List TsDecl)
guards ps ls = case moduleRefinements ps ls of
  NameShared n => ice ("Emit.Js: two refinement types named " ++ n ++ " in one generated module")
  Distinct refs => Done (concatMap guardOf (map snd (mapToList refs)))
=======
guards : List (ProgramSpec ev) -> List LoginSpec -> Outcome (List TsDecl)
guards ps ls = mapOutcome (concatMap guardOf) (moduleRefinements ps ls)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
guards : List (ProgramSpec ev) -> List LoginSpec -> Outcome (List TsDecl)
guards ps ls = mapOutcome (concatMap guardOf) (moduleRefinements ps ls)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
guards : List (ProgramSpec ev) -> List LoginSpec -> Outcome (List TsDecl)
guards ps ls = mapOutcome (concatMap guardOf) (moduleRefinements ps ls)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
guards : List (ProgramSpec ev) -> List LoginSpec -> Outcome (List TsDecl)
guards ps ls = mapOutcome (concatMap guardOf) (moduleRefinements ps ls)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  where
    guardOf : (DomainRef, Wire) -> List TsDecl
    guardOf (d, _) = case pattern d of
      Pattern _ => [DLocal (guardName d) (EGuard (domainType d))]
      NoPattern => []

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A module's values: the runtime import, its guards, then its programs and logins in the order given, each program
||| with the logins `served` says serve it (the installation's, servedBy; a login's contract, its own alone).
export
moduleValues : (served : ProgramSpec ev -> Outcome (Served ev)) -> List (ProgramSpec ev) -> List LoginSpec -> Outcome (List TsDecl)
moduleValues served ps ls =
  andThen (guards ps ls) (\gs =>
    mapOutcome (\ds => DImport Runtime :: gs ++ ds)
      (gatherAll id (map (\p => andThen (served p) programDecl) ps ++ map loginDecl ls)))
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

-- ---------------------------------------------------------------------------------------------------------------
-- Merging one module's declarations

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| What a name a declaration binds is: a type, a value or a local.
data NameKind = TypeName | ValueName | LocalName

||| What a declaration binds in its module: an import (its alias and specifier are which import it is, and its alias a
||| reserved word, which no declared name spells), or a name of a kind.
data Binds : Type where
  BindsImport : Import -> Binds
  BindsName   : NameKind -> TsName -> Binds

bindsOf : TsDecl -> Binds
bindsOf (DImport i)        = BindsImport i
bindsOf (DTypeAlias n _)   = BindsName TypeName n
bindsOf (DInterface n _)   = BindsName TypeName n
bindsOf (DConst n _ _)     = BindsName ValueName n
bindsOf (DLocal n _)       = BindsName LocalName n

||| Whether two declarations of one name are one when equal: two types (one refinement type's alias) or two locals
||| (its guard), which two installations may each declare; never two values.
mergeable : NameKind -> NameKind -> Bool
mergeable TypeName TypeName = True
mergeable LocalName LocalName = True
mergeable _ _ = False

||| What a module's declarations hold so far: its imports, each once, the kind and declaration of each name, and the
||| declarations kept, latest first.
record Merged where
  constructor MkMerged
  imports : List Import
  seen : TotalMap TsName (NameKind, TsDecl)
  kept : List TsDecl

||| One name, one declaration. An import is kept once; a type or a guard kept once when two installations declare it
||| equally (one refinement type's alias or guard); anything else declared twice under one name is an ICE.
admit : Merged -> TsDecl -> Outcome Merged
admit m d = case bindsOf d of
  BindsImport i => Done ({ imports $= \is => if elem i is then is else i :: is } m)
  BindsName k n => case lookupMap n m.seen of
    Missing => Done ({ seen $= insertMap n (k, d), kept $= (d ::) } m)
    Found (k', e) =>
      if mergeable k k' && d == e then Done m
      else ice (TwoWhereOne TwiceArtifact WholeInstallation)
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

admitAll : (acc -> a -> Outcome acc) -> acc -> List a -> Outcome acc
admitAll _ acc [] = Done acc
admitAll f acc (x :: xs) = andThen (f acc x) (\acc' => admitAll f acc' xs)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| One module's declarations from every emitter and installation that writes it: its imports first, one per alias,
=======
||| One module's declarations from every emitter and installation that writes it: its imports first, each once,
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
||| One module's declarations from every emitter and installation that writes it: its imports first, each once,
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
||| One module's declarations from every emitter and installation that writes it: its imports first, each once,
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| One module's declarations from every emitter and installation that writes it: its imports first, each once,
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| ascending by specifier, then the rest in first-declared order, each name once (O(n log n) in the declarations).
export
mergeDecls : List (List TsDecl) -> Outcome (List TsDecl)
mergeDecls parts =
  mapOutcome
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    (\(_, kept) => let ds = reverse kept in sortBy importOrder (filter isImport ds) ++ filter (not . isImport) ds)
    (admitAll admit (emptyMap, []) (concat parts))
  where
    importOrder : TsDecl -> TsDecl -> Ordering
    importOrder a b = case (bindsOf a, bindsOf b) of
      (BindsImport _ s, BindsImport _ t) => compare s t
      _ => EQ
=======
    (\m => map DImport (sortBy (\a, b => compare (importSpecifier a) (importSpecifier b)) m.imports) ++ reverse m.kept)
    (admitAll admit (MkMerged [] emptyMap []) (concat parts))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    (\m => map DImport (sortBy (\a, b => compare (importSpecifier a) (importSpecifier b)) m.imports) ++ reverse m.kept)
    (admitAll admit (MkMerged [] emptyMap []) (concat parts))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    (\m => map DImport (sortBy (\a, b => compare (importSpecifier a) (importSpecifier b)) m.imports) ++ reverse m.kept)
    (admitAll admit (MkMerged [] emptyMap []) (concat parts))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    (\m => map DImport (sortBy (\a, b => compare (importSpecifier a) (importSpecifier b)) m.imports) ++ reverse m.kept)
    (admitAll admit (MkMerged [] emptyMap []) (concat parts))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
