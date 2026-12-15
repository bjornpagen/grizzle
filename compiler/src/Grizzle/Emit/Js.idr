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
import Data.Fin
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
import Grizzle.Sql.Print

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- Pieces


strs : List String -> TsExpr
strs ss = EArray (map EString ss)

ice : Fault -> Outcome a
ice f = Internal (MkIce InEmitJs f)

||| A name the checker admitted, as a TypeScript name; one that is no identifier is an ICE (never mangled).
export
exportedName : String -> Outcome TsName
exportedName s = case tsName s of
  ValidTsName n => Done n
  InvalidTsName => ice (Unadmitted (AdmittedTsName WholeInstallation))

||| `{ statement, encode }`: a prepared statement bound by a call (`R.Prepared<I>`), its parameters under its root by
||| type.
prepared : {root : InputRoot} -> Bits64 -> (ms : List InputMember) -> PreparedSpec ev (length ms) root -> TsExpr
prepared maxBytes ms ps =
  EObject [("statement", jsonExpr (statementJson (statement ps))), ("encode", preparedEncoder maxBytes ms (params ps))]

cardinalityExpr : Cardinality -> TsExpr
cardinalityExpr One  = EString "One"
cardinalityExpr Many = EString "Many"
cardinalityExpr AtLeastOne = EString "AtLeastOne"

-- ---------------------------------------------------------------------------------------------------------------
-- Programs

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
  where
    m : Bits64
    m = maxInputBytes p

    src : RowSource
    src = source p

    out : List (PropKey, Wire)
    out = output p

<<<<<<< 1ee6c7d4ab3ad0341b433a7808104bc2b69cc3ba:compiler/src/Grizzle/Emit/Js.idr
    common : TsExpr -> List (PropKey, TsExpr)
    common tag = [("tag", tag), ("name", EString (programName p)), ("logins", strs (forget logins)), ("roles", strs (roleNames p))
                 , ("patterns", EArray (map (\(c, path) => EObject [("constraint", EString c), ("path", strs (forget path))]) (inputPatterns (input p))))]
=======
    common : String -> List (PropKey, TsExpr)
    common tag = [("tag", str tag), ("name", str prog), ("logins", strs (forget logins)), ("roles", strs (map (.userNameText) (roleNames p)))
                 , ("patterns", EArray (map (\(c, path) => EObject [("constraint", str c), ("path", strs (forget path))]) (inputPatterns (input p))))]
>>>>>>> 825496a3f9e6726ccd969655f6c5d63584621c80:compiler/lower/src/Grizzle/Emit/Js.idr

    ||| Each role's call of its own function, keyed by role (`RoleCalls<I, R>`).
    ms : List InputMember
    ms = input p

    byRole : TotalMap UserName (PreparedSpec ev (length (input p)) WholeInput) -> TsExpr
    byRole calls = EObject (map (\(r, ps) => (propKey r.userNameText, prepared m ms ps)) (mapToList calls))

    ||| `{ tag: "Keyset", first, after, cursorOf }` (its cursor its edge row's key), the bidirectional form, or
    ||| `{ tag: "Positioned", at }` (its cursor the position after its last row, which the runtime counts).
    pageForm : PageSpec ev (length (input p)) -> TsExpr
    pageForm (KeysetSpec first after key) =
      EObject [("tag", EString "Keyset"), ("first", prepared m ms first), ("after", prepared m ms after), ("cursorOf", keyEncoder key)]
    pageForm (BidirectionalSpec first after last before key) =
      EObject [ ("tag", EString "Bidirectional"), ("first", prepared m ms first), ("after", prepared m ms after)
              , ("last", prepared m ms last), ("before", prepared m ms before), ("cursorOf", keyEncoder key) ]
    pageForm (PositionedSpec at) = EObject [("tag", EString "Positioned"), ("at", prepared m ms at)]

    ||| A refusal: `{ sqlstate, constraint, id, violating, keyJson }`, its violating keys, typed by its key's columns, from
    ||| DETAIL or by a read after the rollback under the same principal, and its key's JSON (each column by its wire).
    refusal : RefusalSpec ev (length (input p)) -> TsExpr
    refusal r =
      EObject [ ("sqlstate", EString (pack (sqlstateChars (sqlstate r)))), ("constraint", EString (constraintName r))
              , ("id", EString (constraintId r)), ("violating", violatingExpr (violating r))
              , ("keyJson", jsonRecordEncoder (forget r.key)) ]
      where
        violatingExpr : ViolatingSpec ev (length (input p)) -> TsExpr
        violatingExpr ViolatingFromDetail = EObject [("tag", EString "Detail"), ("decode", violatingDetail r.key)]
        violatingExpr (ViolatingFromRead ps) =
          EObject [("tag", EString "Read"), ("prepared", prepared m ms ps), ("decode", violatingRow r.key)]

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
        mapOutcome (\e => EObject [("copy", EString (copyText c.table)), ("columns", jsonExpr (stagingTableColumnsJson c.table)), ("encode", e)])
          (copyEncoder m n fs))

    ||| A nested read's children: each `{ name, prepared, children }`, its statement over the call's input and its
    ||| parents' rows.
    children : List (ChildSpec ev (length (input p))) -> TsExpr
    children kids = EArray (go kids)
      where
        go : List (ChildSpec ev (length (input p))) -> List TsExpr
        go [] = []
        go (MkChildSpec key _ ps _ grand :: rest) =
          EObject [("name", EString (keyText key)), ("prepared", prepared m ms ps), ("children", EArray (go grand))] :: go rest

    ||| A write's outcome, `(rows) => ({ <name>: R.kit.back(rows, at, width).map(decode), ... })`: each read-back's rows,
    ||| which the call's one row answers as `width` arrays from column `at` on (the commit mark is column 0, then each
    ||| read-back's columns in the program's order), each row its columns' values at one position.
    ||| An expected conflict: the key's constraint name (the compiler's own), and the answer the call gives when a unique
    ||| violation of it rolled the call back.
    expectedArm : ExpectedArmSpec -> TsExpr
<<<<<<< 37393afaa677886ae424005ae85143ba9222d181:compiler/src/Grizzle/Emit/Js.idr
    expectedArm a = EObject [("constraint", str (identText a.constraint)), ("answer", EObject [("tag", str (userNameText a.arm))])]
=======
    expectedArm a = EObject [("constraint", str a.constraintName), ("answer", EObject [("tag", str a.arm)])]
>>>>>>> a1762eb58b0cb7d69194d5d2fa06ab4b3ff399e7:compiler/lower/src/Grizzle/Emit/Js.idr

    ||| A program answering expected conflicts answers its committed call as `{ tag: "committed", row }`, `row` its
    ||| read-backs; one answering none, its read-backs alone.
    writeOutcome : List ExpectedArmSpec -> List ReadBackSpec -> TsExpr
    writeOutcome arms bs = EArrow [if isNil bs then unread PRows else param PRows] (answer arms (EObject (fields 1 bs)))
      where
        answer : List ExpectedArmSpec -> TsExpr -> TsExpr
        answer [] row = row
        answer (_ :: _) row = EObject [("tag", str "committed"), ("row", row)]
        -- a level's shape in the call's row, `{ width, kids }`: its own columns' count and each child's shape (a child's
        -- columns are its parent row's ordinal, then its own), and every column it and its children take
        shapeOf : Nat -> List ChildShape -> (TsExpr, Nat)
        shapeOf width kids =
          let ks = kidShapes kids in
          (EObject [("width", EInteger (natToInteger width)), ("kids", EArray (map fst ks))], width + sum (map snd ks))
          where
            kidShapes : List ChildShape -> List (TsExpr, Nat)
            kidShapes [] = []
            kidShapes (MkChildShape _ _ out grand :: more) =
              let gs = kidShapes grand
                  w = length out in
              (EObject [("width", EInteger (natToInteger w)), ("kids", EArray (map fst gs))], S w + sum (map snd gs)) :: kidShapes more
        -- each read-back's level read from the call's row from column `at` on and decoded as a Many read's is, its
        -- children by their cardinalities
        fields : Integer -> List ReadBackSpec -> List (PropKey, TsExpr)
        fields _ [] = []
        fields at (b :: rest) =
          let (shape, width) = shapeOf (length b.output) b.children in
          (b.readKey, ERun KitBackRead [local PRows, EInteger at, shape, readDecoder Many b.output b.children]) :: fields (at + natToInteger width) rest

    ||| A read's or page's gate: `{ tag: "Ungated" }`, or `{ tag: "Gated", statement }`, the statement its call runs
    ||| after the prologue, before its own.
    gateValue : CallGate ev -> TsExpr
    gateValue Ungated = EObject [("tag", EString "Ungated")]
    gateValue (GatedBy s) = EObject [("tag", EString "Gated"), ("statement", jsonExpr (statementJson s))]

    ||| A write's or load's lock footprint, `{ fixed, perRow: [{ input, entries }] }`: the entries one call takes whatever its
    ||| relation inputs' sizes, and per row of each relation input, by its name, the entries the row adds (packages/run packs
    ||| a batch and admits a call by it).
    footprint : CallFootprint (length (input p)) -> TsExpr
    footprint fp =
      EObject [ ("fixed", EInteger (natToInteger fp.fixed))
              , ("perRow", EArray (map (\(i, n) => EObject [("input", EString (keyText (memberName (index' (input p) i)))), ("entries", EInteger (natToInteger n))]) fp.perRow)) ]

    ||| The value of a program of each case, its roles' map typed by the case (a write's or load's role holds its call).
    valueOf : (sh : CaseSpec ev (length (input p))) -> TotalMap UserName (CallOf sh) -> Outcome TsExpr
    valueOf (ReadCase card ps kids) _ =
<<<<<<< d7e78bdbbc9db9f10742799df54215fc4a60da62:compiler/src/Grizzle/Emit/Js.idr
      Done (EObject (common (EString "Read") ++
        [ ("prepared", prepared m ms ps), ("gate", gateValue p.gate), ("cardinality", cardinalityExpr card), ("children", children kids)
        , ("decode", readDecoder card out kids) ]))
    valueOf (RoleReadCase card) calls =
      Done (EObject (common (EString "RoleRead") ++
        [("calls", byRole calls), ("gate", gateValue p.gate), ("cardinality", cardinalityExpr card), ("decode", EArrow [param PLevel] (levelDecoder card out (local PLevel)))]))
    valueOf (PageCase form) _ =
<<<<<<< 8dfae6da002deed7ddee9f3dcd08ec2a22febceb:compiler/src/Grizzle/Emit/Js.idr
      Done (EObject (common "Page" ++ [("form", pageForm form), ("gate", gateValue p.gate), ("decode", rowDecoder src out)]))
=======
      Done (EObject (common "Read" ++
        [ ("prepared", prepared m ms ps), ("gate", gateValue p.gate), ("cardinality", str (cardinalityText card)), ("children", children kids)
        , ("decode", readDecoder card out (shapesOf kids)) ]))
    valueOf (RoleReadCase card) calls =
      Done (EObject (common "RoleRead" ++
        [("calls", byRole calls), ("gate", gateValue p.gate), ("cardinality", str (cardinalityText card)), ("decode", EArrow [param PLevel] (levelDecoder card out (local PLevel)))]))
    valueOf (PageCase form kids) _ =
      Done (EObject (common "Page" ++ [("form", pageForm form), ("gate", gateValue p.gate), ("children", children kids), ("decode", pageDecoder src out (shapesOf kids))]))
>>>>>>> 768857ba1df8a7f67d18b61f3a28735223d46206:compiler/lower/src/Grizzle/Emit/Js.idr
    valueOf (WriteCase refusals backs fp arms) calls =
      Done (EObject (common "Write" ++
          [ ("calls", byRole calls), ("outcome", writeOutcome arms backs)
          , ("expected", EArray (map expectedArm arms))
=======
      Done (EObject (common (EString "Page") ++ [("form", pageForm form), ("gate", gateValue p.gate), ("decode", rowDecoder src out)]))
    valueOf (WriteCase refusals backs fp) calls =
      Done (EObject (common (EString "Write") ++
          [ ("calls", byRole calls), ("outcome", writeOutcome backs)
>>>>>>> feb016ac8199f681edb5fd4ce415c43ef61a088e:compiler/lower/src/Grizzle/Emit/Js.idr
          , ("refusals", EArray (map refusal refusals)), ("footprint", footprint fp) ]))
    valueOf (LoadCase copies refusals fp arms) calls =
      mapOutcome
<<<<<<< bec9d6c5e96b11ab2cb531b94bc41daccdc210c0:compiler/src/Grizzle/Emit/Js.idr
<<<<<<< d948c57c90a577196ab04d6c250f0aabf2617d8a:compiler/src/Grizzle/Emit/Js.idr
        (\tables => EObject (common (EString "Load") ++
           [ ("stagingTables", EArray tables), ("calls", EObject (map applyCall (mapToList calls)))
           , ("refusals", EArray (map refusal refusals)), ("footprint", footprint fp) ]))
        (gatherAll copyTable (forget copies))
      where
        -- a role's apply call `{ statement }`, which binds nothing (ApplyCall)
        applyCall : (UserName, ApplyCall ev) -> (PropKey, TsExpr)
        applyCall (r, a) = (propKey r.userNameText, EObject [("statement", jsonExpr (statementJson a.statement))])
<<<<<<< a76059a9bd4809c00233b3a36df8e8d6878aec07:compiler/src/Grizzle/Emit/Js.idr
=======
        (\tables => EObject (common "Load" ++
           [ ("stagingTables", EArray tables), ("calls", byRole calls)
           , ("expected", EArray (map expectedArm arms))
           , ("refusals", EArray (map refusal refusals)), ("footprint", footprint fp) ]))
        (gatherAll copyTable (forget copies))
>>>>>>> f82796458ea80a16b08b2c0d5ece4f05b5174b86:compiler/lower/src/Grizzle/Emit/Js.idr
=======
>>>>>>> 80974e9f6c25ef7bfde492b5e5e32d3c6f16d2ed:compiler/lower/src/Grizzle/Emit/Js.idr
=======
        (\tables => EObject (common "Load" ++
           [ ("stagingTables", EArray tables), ("calls", byRole calls)
           , ("expected", EArray (map expectedArm arms))
           , ("refusals", EArray (map refusal refusals)), ("footprint", footprint fp) ]))
        (gatherAll copyTable (forget copies))
>>>>>>> 717fec33c33374124c23eb530ecb77b30380d7b1:compiler/lower/src/Grizzle/Emit/Js.idr
    valueOf (SnapshotCase bodies) _ =
      Done (EObject (common (EString "Snapshot") ++
        [ ("bodies", EArray (map body (forget bodies)))
        , ("decode", EArrow [param PLevels] (EObject (map decodeBody (forget bodies)))) ]))
      where
        ||| A body: `{ name, prepared, cardinality, children }`, its statement over the snapshot's whole input and its
        ||| children, as a read's.
        body : BodySpec ev (length (input p)) -> TsExpr
        body b = EObject [ ("name", EString (keyText b.bodyKey)), ("prepared", prepared m ms b.prepared)
                         , ("cardinality", cardinalityExpr b.cardinality), ("children", children b.children) ]
        ||| A body's field of the result: its level decoded as a read's (`R.kit.body(levels, name, decode)`).
        decodeBody : BodySpec ev (length (input p)) -> (PropKey, TsExpr)
<<<<<<< d7e78bdbbc9db9f10742799df54215fc4a60da62:compiler/src/Grizzle/Emit/Js.idr
        decodeBody b = (b.bodyKey, ERun KitBody [local PLevels, EString (keyText b.bodyKey), readDecoder b.cardinality b.output b.children])
=======
        decodeBody b = (b.bodyKey, ERun KitBody [local PLevels, str (keyText b.bodyKey), readDecoder b.cardinality b.output (shapesOf b.children)])
>>>>>>> 768857ba1df8a7f67d18b61f3a28735223d46206:compiler/lower/src/Grizzle/Emit/Js.idr

export
programDecl : Served ev -> Outcome TsDecl
programDecl s =
  andThen (exportedName (exportName s.spec)) (\n => mapOutcome (DConst n (programType s.spec s.logins) . frozen) (programValue s.spec s.logins))

-- ---------------------------------------------------------------------------------------------------------------
-- Logins and roles

||| A role of login `l`: `{ login, name, dbRole, claims, json, admission }`, its login's PostgreSQL name, its claims decoded
||| from a verified Clerk payload and printed as the canonical JSON the prologue sets, and its admission of the programs
||| it serves (R.admittedAll): `{ tag: "AllOpen", open }` or `{ tag: "Batched", open, statement, gated }`.
roleValue : LoginSpec -> (UserName, RoleSpec) -> (PropKey, TsExpr)
roleValue l (name, r) =
<<<<<<< a76059a9bd4809c00233b3a36df8e8d6878aec07:compiler/src/Grizzle/Emit/Js.idr
<<<<<<< 1ee6c7d4ab3ad0341b433a7808104bc2b69cc3ba:compiler/src/Grizzle/Emit/Js.idr
  ( propKey name
  , EObject [ ("login", EString (loginName l)), ("name", EString name), ("dbRole", EString (identText (dbRole r)))
=======
  ( propKey name.userNameText
  , EObject [ ("login", str (loginName l)), ("name", str name.userNameText), ("dbRole", str (identText (dbRole r)))
>>>>>>> 825496a3f9e6726ccd969655f6c5d63584621c80:compiler/lower/src/Grizzle/Emit/Js.idr
=======
  ( propKey name.userNameText
  , EObject [ ("login", str (loginName l)), ("name", str name.userNameText), ("dbRole", str (identText (dbRole r)))
>>>>>>> 80974e9f6c25ef7bfde492b5e5e32d3c6f16d2ed:compiler/lower/src/Grizzle/Emit/Js.idr
            , ("claims", claimsDecoder (claims r)), ("json", claimsJson (claims r))
            , ("admission", admissionValue (admission r)) ] )
  where
    names : List DeclPath -> TsExpr
<<<<<<< a76059a9bd4809c00233b3a36df8e8d6878aec07:compiler/src/Grizzle/Emit/Js.idr
<<<<<<< 1ee6c7d4ab3ad0341b433a7808104bc2b69cc3ba:compiler/src/Grizzle/Emit/Js.idr
    names ns = EArray (map (\p => EString p.declName.name) ns)
=======
    names ns = EArray (map (\p => str p.declName.name.userNameText) ns)
>>>>>>> 825496a3f9e6726ccd969655f6c5d63584621c80:compiler/lower/src/Grizzle/Emit/Js.idr
=======
    names ns = EArray (map (\p => str p.declName.name.userNameText) ns)
>>>>>>> 80974e9f6c25ef7bfde492b5e5e32d3c6f16d2ed:compiler/lower/src/Grizzle/Emit/Js.idr
    admissionValue : RoleAdmission -> TsExpr
    admissionValue (AllOpen os) = EObject [("tag", EString "AllOpen"), ("open", names os)]
    admissionValue (Batched os st gated) =
      EObject [ ("tag", EString "Batched"), ("open", names os), ("statement", jsonExpr st)
              , ("gated", names (forget gated)) ]

||| One verifier case: `{ statement, prepare, explain, deallocate, verdictOf }`, its verdict the runtime's judgement of an EXPLAIN
||| document against the plan the compiler chose (`R.kit.verdictOf(expected)`).
verifyCaseValue : VerifyCase -> TsExpr
verifyCaseValue v =
  EObject [ ("statement", EString (identText v.statement)), ("prepare", EString v.prepare)
          , ("explain", EObject [("Off", EString v.explainOff), ("On", EString v.explainOn)])
          , ("deallocate", EString (printSql (StmtDeallocate v.prepared)))
          , ("verdictOf", ERun KitVerdictOf [jsonValue v.expected]) ]

||| A login's value: its name, its data members (Emit.Contract's JSON, in the contract's order), the verifier with its
||| cases, and its roles by name. Every member is the record's, each once, and every claim flat, by type.
export
loginValue : LoginSpec -> TsExpr
loginValue l =
  EObject (("name", EString (loginName l)) :: map (\(k, j) => (propKey k, jsonExpr j)) (loginDataMembers l)
    ++ [ ("verifier", EObject [ ("lockKey", EString (show l.login.verifierLockKey)), ("record", jsonExpr (verifierRecordJson l))
                              , ("cases", EArray (map verifyCaseValue l.login.cases)) ])
       , ("roles", EObject (map (roleValue l) (mapToList (loginRoles l)))) ])

export
loginDecl : LoginSpec -> Outcome TsDecl
loginDecl l = mapOutcome (\n => DConst n (loginType l) (frozen (loginValue l))) (exportedName (loginExport l))

-- ---------------------------------------------------------------------------------------------------------------
-- One module's values

||| One guard per pattern refinement type the module's decoders narrow by: `const isItemId = (_t) => true`, typed
||| `(_t): _t is ItemId => true` in the tests' `.ts` form, declared once so no row allocates it.
guards : List (ProgramSpec ev) -> List LoginSpec -> Outcome (List TsDecl)
guards ps ls = mapOutcome (concatMap guardOf) (moduleRefinements ps ls)
  where
    guardOf : (DomainRef, Wire) -> List TsDecl
    guardOf (d, _) = case pattern d of
      Pattern _ => [DLocal (guardName d) (EGuard (domainType d))]
      NoPattern => []

||| A module's values: the runtime import, its guards, then its programs and logins in the order given, each program
||| with the logins `served` says serve it (the installation's, servedBy; a login's contract, its own alone).
export
moduleValues : (served : ProgramSpec ev -> Outcome (Served ev)) -> List (ProgramSpec ev) -> List LoginSpec -> Outcome (List TsDecl)
moduleValues served ps ls =
  andThen (guards ps ls) (\gs =>
    mapOutcome (\ds => DImport Runtime :: gs ++ ds)
      (gatherAll id (map (\p => andThen (served p) programDecl) ps ++ map loginDecl ls)))

-- ---------------------------------------------------------------------------------------------------------------
-- Merging one module's declarations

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

admitAll : (acc -> a -> Outcome acc) -> acc -> List a -> Outcome acc
admitAll _ acc [] = Done acc
admitAll f acc (x :: xs) = andThen (f acc x) (\acc' => admitAll f acc' xs)

||| One module's declarations from every emitter and installation that writes it: its imports first, each once,
||| ascending by specifier, then the rest in first-declared order, each name once (O(n log n) in the declarations).
export
mergeDecls : List (List TsDecl) -> Outcome (List TsDecl)
mergeDecls parts =
  mapOutcome
    (\m => map DImport (sortBy (\a, b => compare (importSpecifier a) (importSpecifier b)) m.imports) ++ reverse m.kept)
    (admitAll admit (MkMerged [] emptyMap []) (concat parts))
