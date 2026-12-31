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
import Grizzle.TypeSpelling
import Grizzle.Desc.Ast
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
||| login's sessions (the runtime keys a call by its principal's login, one of these). Its `wakes` are the flows a
||| committed call of it can make work for (Den.Wakes), by name ascending: what the runtime rings when the call commits.
public export
record Served (0 ev : Evidence) where
  constructor MkServed
  spec : ProgramSpec ev
  logins : List1 String
  wakes : List Name

||| A program restricted to the roles present in `index`, paired with the login roles serving those roles (by PostgreSQL
||| login role name ascending, deduplicated, at least one by type), or `Missing` when no login role in `index` holds any
||| of its roles (such as a program granted exclusively to `g.psqlLogin` principals, which have no JS/TS login role
||| binding).
export
servedWith : TotalMap UserName (List1 String) -> (wakes : DeclPath -> List Name) -> ProgramSpec ev -> Lookup (Served ev)
servedWith index wakes p = case programForRoles index p of
  Missing => Missing
  Found p' =>
    let names = concatMap (\r => case lookupMap r index of
                                   Found ns => forget ns
                                   Missing => []) (roleNames p') in
    case sort (nub names) of
      [] => Missing
      (x :: xs) => Found (MkServed p' (x ::: xs) (wakes p'.programPath))

||| A program restricted to the roles of `ls`, paired with the login roles of `ls` that serve it, or `Missing` when no
||| login role of `ls` holds any of its roles.
export
servedFor : List LoginSpec -> (wakes : DeclPath -> List Name) -> ProgramSpec ev -> Lookup (Served ev)
servedFor ls = servedWith (loginRoleIndex ls)

||| The login roles of an installation that serve a program, or an ICE where none does: a program passed here must be
||| served by at least one `g.loginRole` (`LoginSpec`). Any roles outside `ls` (such as `g.psqlLogin`-only principals
||| sharing the program) are stripped from the emitted spec so neither `roles` nor per-role `calls` expose a role no
||| login role can enter. `wakes` answers the flows a program wakes, by its path (Den.Wakes.wakesOf; none where the
||| installation declares no flow).
export
servedBy : List LoginSpec -> (wakes : DeclPath -> List Name) -> ProgramSpec ev -> Outcome (Served ev)
servedBy ls wakes p = case servedFor ls wakes p of
  Found s => Done s
  Missing => ice (WasEmpty (EmptyOf MLogin) (SubjectDecl p.programPath))

||| A program's members: its case's in the contract's order (docs/generated-module.md "The five cases"). Its
||| roles are a map, each once, and a write's or load's calls are that map's values, one per role by type; its
||| `logins` the logins that serve it. These are the database's facts alone, what its login's contract holds
||| (Lower.Login.contractDeclsOf): what the runtime rings (a served program's `wakes`, programDecl) is no member here,
||| so a flow declared or changed moves no contract.
export
programMembers : (ProgramSpec ev) -> List1 String -> Outcome (List (PropKey, TsExpr))
programMembers p logins = valueOf (shape p)
  where
    m : Bits64
    m = maxInputBytes p

    src : RowSource
    src = source p

    out : List (PropKey, Wire)
    out = output p

    common : TsExpr -> List (PropKey, TsExpr)
    common tag = [("tag", tag), ("name", EString (programName p)), ("logins", strs (forget logins)), ("roles", strs (map (.userNameText) (roleNames p)))
                 , ("patterns", EArray (map (\(c, path) => EObject [("constraint", EString c), ("path", strs (forget path))]) (inputPatterns (input p))))]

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
        violatingExpr (ViolatingColumn q) = EObject [("tag", EString "Column"), ("schema", EString q.schema.schemaText), ("table", EString q.name.userNameText)]
        violatingExpr (ViolatingPeriod q) = EObject [("tag", EString "Period"), ("schema", EString q.schema.schemaText)]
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
        isVectorScalar : ScalarWire -> Bool
        isVectorScalar (VectorOf _ _ _) = True
        isVectorScalar (DomainOf _ inner) = isVectorScalar inner
        isVectorScalar _ = False
        unwrapSet : Wire -> Maybe (List (Nat, PropKey))
        unwrapSet (EnumSet _ hs) = Just hs
        unwrapSet (Domain _ inner) = unwrapSet inner
        unwrapSet _ = Nothing
        snocStep : List1 (PropKey, PropKey) -> (PropKey, PropKey) -> List1 (PropKey, PropKey)
        snocStep (x ::: xs) y = x ::: (xs ++ [y])
        -- one arm field's staged column(s): an enumeration or scalar consumes one array column (vector or set as text[]),
        -- while a nested sum consumes an int2[] tag column followed recursively by its arms' flattened array columns.
        mutual
          armFieldCells : List1 (PropKey, PropKey) -> (PropKey, Wire) -> List (SqlIdent, SqlType)
                       -> Outcome (List CopyCell, List (SqlIdent, SqlType))
          armFieldCells steps (f, EnumCodes _ hs) ((_, TyArray (TyBuiltin TInt2)) :: cols) =
            Done ([CopySumField steps f (ElementHandle hs) (builtinOid TInt2)], cols)
          armFieldCells _ (_, EnumCodes _ _) _ = mismatch
          armFieldCells steps (f, Sum hs _ ((arm0, afs0) ::: moreArms)) ((_, TyArray (TyBuiltin TInt2)) :: cols) =
            let tagCell = CopySumField steps f (ElementSumTag hs) (builtinOid TInt2) in
            andThen (armFieldsCells (snocStep steps (f, arm0)) afs0 cols) (\(cs0, cols0) =>
              mapOutcome (\(more, rest) => (tagCell :: cs0 ++ more, rest))
                (nestedArmCells steps f moreArms cols0))
          armFieldCells _ (_, Sum _ _ _) _ = mismatch
          armFieldCells steps (f, w) ((_, TyArray et) :: cols) = case unwrapSet w of
            Just hs => case et of
              TyBuiltin TText => Done ([CopySumField steps f (ElementHandleSet hs) (builtinOid TText)], cols)
              _ => mismatch
            Nothing => case readScalar w of
              IsScalar sw =>
                if isVectorScalar sw
                  then case et of
                    TyBuiltin TText => Done ([CopySumField steps f (ElementScalar sw) (builtinOid TText)], cols)
                    _ => mismatch
                  else mapOutcome (\oid => ([CopySumField steps f (ElementScalar sw) oid], cols)) (elementOid et)
              NotScalar what => nonScalar what (fst (head steps))
          armFieldCells _ _ _ = mismatch

          armFieldsCells : List1 (PropKey, PropKey) -> List (PropKey, Wire) -> List (SqlIdent, SqlType)
                        -> Outcome (List CopyCell, List (SqlIdent, SqlType))
          armFieldsCells _ [] cols = Done ([], cols)
          armFieldsCells steps (f :: fs) cols =
            andThen (armFieldCells steps f cols) (\(cs1, cols1) =>
              mapOutcome (\(cs2, cols2) => (cs1 ++ cs2, cols2)) (armFieldsCells steps fs cols1))

          nestedArmCells : List1 (PropKey, PropKey) -> PropKey -> List (PropKey, List (PropKey, Wire)) -> List (SqlIdent, SqlType)
                        -> Outcome (List CopyCell, List (SqlIdent, SqlType))
          nestedArmCells _ _ [] cols = Done ([], cols)
          nestedArmCells steps f ((arm, afs) :: arms) cols =
            andThen (armFieldsCells (snocStep steps (f, arm)) afs cols) (\(cs1, cols1) =>
              mapOutcome (\(cs2, cols2) => (cs1 ++ cs2, cols2)) (nestedArmCells steps f arms cols1))

          rootArmCells : PropKey -> List (PropKey, List (PropKey, Wire)) -> List (SqlIdent, SqlType)
                      -> Outcome (List CopyCell, List (SqlIdent, SqlType))
          rootArmCells _ [] cols = Done ([], cols)
          rootArmCells k ((arm, afs) :: arms) cols =
            andThen (armFieldsCells ((k, arm) ::: []) afs cols) (\(cs1, cols1) =>
              mapOutcome (\(cs2, cols2) => (cs1 ++ cs2, cols2)) (rootArmCells k arms cols1))
        cellsOf : List (PropKey, Wire) -> List (SqlIdent, SqlType) -> Outcome (List CopyCell)
        cellsOf [] [] = Done []
        cellsOf [] (_ :: _) = mismatch
        cellsOf (_ :: _) [] = mismatch
        cellsOf ((k, Sum hs _ ((arm0, afs0) ::: moreArms)) :: more) ((_, TyBuiltin TInt2) :: cols) =
          andThen (armFieldsCells ((k, arm0) ::: []) afs0 cols) (\(cs0, cols0) =>
            andThen (rootArmCells k moreArms cols0) (\(cells, rest) =>
              mapOutcome (\cs => CopySumTag k hs :: cs0 ++ cells ++ cs) (cellsOf more rest)))
        cellsOf ((_, Sum _ _ _) :: _) (_ :: _) = mismatch
        cellsOf ((k, EnumCodes _ hs) :: more) ((c, TyBuiltin TInt2) :: cols) =
          andThen (named k c) (\() => mapOutcome (CopyHandle k hs ::) (cellsOf more cols))
        cellsOf ((_, EnumCodes _ _) :: _) (_ :: _) = mismatch
        cellsOf ((k, w) :: more) ((c, colTy) :: cols) = case unwrapSet w of
          Just hs => case colTy of
            TyArray (TyBuiltin TInt2) => andThen (named k c) (\() => mapOutcome (CopyHandleSet k hs ::) (cellsOf more cols))
            _ => mismatch
          Nothing => case readScalar w of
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
    ||| An expected constraint: its DDL constraint name, SQLSTATE, arm tag, HTTP status, and runtime answer when a
    ||| violation of it rolled the call back whole.
    expectedArm : ExpectedArmSpec -> TsExpr
    expectedArm a = case a.origin of
      FromConstraint c st =>
        EObject [ ("constraint", EString (identText c))
                , ("sqlstate", EString (pack (sqlstateChars st)))
                , ("arm", EString (identNameText a.arm))
                , ("status", EInteger (natToInteger (expectedStatusCode a.status)))
                , ("answer", EObject [("tag", EString (identNameText a.arm))]) ]
      FromOutcomeArm =>
        EObject [ ("sqlstate", EString (pack (sqlstateChars SqlOutcomeRefused)))
                , ("arm", EString (identNameText a.arm))
                , ("status", EInteger (natToInteger (expectedStatusCode a.status)))
                , ("answer", EObject [("tag", EString (identNameText a.arm))]) ]

    ||| A program answering expected conflicts answers its committed call as `{ tag: "committed", row }`, `row` its
    ||| read-backs; one answering none, its read-backs alone. An armed commit reads `o__1` (0-based winning arm), that
    ||| arm's 1-element array columns from `o__2` via `kit.armCell`, and read-backs via `kit.backRead` from `2 + totalArmCols`.
    writeOutcome : List ExpectedArmSpec -> CommitShape -> List ReadBackSpec -> TsExpr
    writeOutcome arms commitShape bs = case commitShape of
      PlainCommit => EArrow [if isNil bs then unread PRows else param PRows] (answer arms (EObject (fields 1 bs)))
      ArmedCommit cs =>
        let rowObj = EObject (fields (2 + natToInteger (totalArmCols cs)) bs)
            slots = committedArmSlots cs
            armTagExpr : Nat -> CommittedArmSpec -> Bool -> TsExpr
            armTagExpr idx c isLast =
              if isLast
                then ERun KitHandleOf [ERun KitAt [local PRow, natExpr 1], EObject [(propKey (show idx), EString (identNameText c.arm))]]
                else EString (identNameText c.arm)
            armObj : Nat -> Nat -> CommittedArmSpec -> Bool -> TsExpr
            armObj idx col c isLast =
              EObject (("tag", armTagExpr idx c isLast) :: readArmFieldsFrom col c.output (local PRow) ++ [("row", rowObj)])
            dispatch : (Nat, Nat, CommittedArmSpec) -> List (Nat, Nat, CommittedArmSpec) -> TsExpr
            dispatch (idx, col, c) [] = armObj idx col c True
            dispatch (idx, col, c) (next :: rest) =
              ECond (EEq (ERun (WireRead (Fixed TagInt2)) [ERun KitAt [local PRow, natExpr 1]]) (natExpr idx))
                    (armObj idx col c False)
                    (dispatch next rest) in
        EArrow [param PRows] (ERun KitOne [local PRows, EArrow [param PRow] (dispatch slots.head slots.tail)])
      where
        answer : List ExpectedArmSpec -> TsExpr -> TsExpr
        answer [] row = row
        answer (_ :: _) row = EObject [("tag", EString "committed"), ("row", row)]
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

    footprintGroupSource : CallFootprintSource (length (input p)) -> TsExpr
    footprintGroupSource s =
      EObject [ ("input", EString (keyText (memberName (index' (input p) s.input))))
              , ("fields", EArray (map (EString . keyText) (neToList s.fields))) ]

    ||| A write's or load's lock footprint, `{ fixed, perRow: [{ input, entries }], groups?: [[{ input, fields }]] }`:
    ||| the entries one call takes whatever its relation inputs' sizes, per row of each relation input the linear upper
    ||| bound, and (when row-scaled lock groups exist) the distinct-key lock groups (packages/run packs a batch and
    ||| admits a call by it).
    footprint : CallFootprint (length (input p)) -> TsExpr
    footprint fp =
      EObject ( [ ("fixed", EInteger (natToInteger fp.fixed))
                , ("perRow", EArray (map (\(i, n) => EObject [("input", EString (keyText (memberName (index' (input p) i)))), ("entries", EInteger (natToInteger n))]) fp.perRow)) ]
                ++ (if isNil fp.groups then []
                    else [("groups", EArray (map (\g => EArray (map footprintGroupSource (neToList g))) fp.groups))]) )

    ||| A snapshot body: `{ name, prepared, cardinality, children }`, its statement over the snapshot's whole input and its
    ||| children, as a read's.
    snapshotBody : BodySpec ev (length (input p)) -> TsExpr
    snapshotBody b =
      EObject [ ("name", EString (keyText b.bodyKey)), ("prepared", prepared m ms b.prepared)
              , ("cardinality", cardinalityExpr b.cardinality), ("children", children b.children) ]

    ||| A snapshot body's field of the result: its level decoded as a read's (`R.kit.body(levels, name, decode)`).
    decodeBodyShape : BodyShape -> (PropKey, TsExpr)
    decodeBodyShape b =
      (b.bodyKey, ERun KitBody [local PLevels, EString (keyText b.bodyKey), readDecoder b.cardinality b.output b.children])

    commitTagsMember : CommitShape -> List (PropKey, TsExpr)
    commitTagsMember PlainCommit = []
    commitTagsMember (ArmedCommit cs) = [("commitTags", strs (map (identNameText . (.arm)) (forget cs)))]

    ||| The value of a program of each case (each per-role case carries its own map of role calls).
    valueOf : CaseSpec ev (length (input p)) -> Outcome (List (PropKey, TsExpr))
    valueOf (ReadCase card ps kids _) =
      Done (common (EString "Read") ++
        [ ("prepared", prepared m ms ps), ("gate", gateValue p.gate), ("cardinality", cardinalityExpr card), ("children", children kids)
        , ("decode", readDecoder card out (shapesOf kids)) ])
    valueOf (RoleReadCase card calls) =
      Done (common (EString "RoleRead") ++
        [("calls", byRole calls), ("gate", gateValue p.gate), ("cardinality", cardinalityExpr card), ("decode", EArrow [param PLevel] (levelDecoder card out (local PLevel)))])
    valueOf (PageCase form kids _) =
      Done (common (EString "Page") ++ [("form", pageForm form), ("gate", gateValue p.gate), ("children", children kids), ("decode", pageDecoder src out (shapesOf kids))])
    valueOf (WriteCase refusals backs fp arms commitShape calls) =
      Done (common (EString "Write") ++
          [ ("calls", byRole calls), ("outcome", writeOutcome arms commitShape backs)
          , ("expected", EArray (map expectedArm arms)) ]
          ++ commitTagsMember commitShape
          ++ [ ("refusals", EArray (map refusal refusals)), ("footprint", footprint fp) ])
    valueOf (LoadCase copies refusals fp arms calls) =
      mapOutcome
        (\tables => common (EString "Load") ++
           [ ("stagingTables", EArray tables), ("calls", byRole calls)
           , ("expected", EArray (map expectedArm arms))
           , ("refusals", EArray (map refusal refusals)), ("footprint", footprint fp) ])
        (gatherAll copyTable (forget copies))
    valueOf (SnapshotCase bodies _) =
      Done (common (EString "Snapshot") ++
        [ ("bodies", EArray (map snapshotBody (forget bodies)))
        , ("decode", EArrow [param PLevels] (EObject (map (decodeBodyShape . bodyShape) (forget bodies)))) ])
    valueOf (RoleSnapshotCase shapes calls) =
      Done (common (EString "RoleSnapshot") ++
        [ ("calls", EObject (map (\(r, bs) => (propKey r.userNameText, EArray (map snapshotBody (forget bs)))) (mapToList calls)))
        , ("decode", EArrow [param PLevels] (EObject (map decodeBodyShape (forget shapes)))) ])

-- A write's or load's `wakes` member, after its contract's members; a read commits nothing and has none.
wakesMember : Served ev -> List (PropKey, TsExpr)
wakesMember s = case shape s.spec of
  WriteCase _ _ _ _ _ _ => [wakes]
  LoadCase _ _ _ _ _ => [wakes]
  ReadCase _ _ _ _ => []
  RoleReadCase _ _ => []
  PageCase _ _ _ => []
  SnapshotCase _ _ => []
  RoleSnapshotCase _ _ => []
  where
    wakes : (PropKey, TsExpr)
    wakes = ("wakes", EArray (map (\n => EString n.text) s.wakes))

export
programDecl : Served ev -> Outcome TsDecl
programDecl s =
  andThen (exportedName (exportName s.spec)) (\n =>
    mapOutcome (\ms => DConst n (programType s.spec s.logins s.wakes) (frozen (EObject (ms ++ wakesMember s)))) (programMembers s.spec s.logins))

-- ---------------------------------------------------------------------------------------------------------------
-- Logins and roles

||| A role of login `l`: `{ login, name, dbRole, claims, json, admission, readsAttestation }`, its login's PostgreSQL
||| name, its claims decoded from a verified Clerk payload and printed as the canonical JSON the prologue sets, its
||| admission of the programs it serves (R.admittedAll), and whether any claim it reads comes from server attestation.
roleValue : LoginSpec -> (UserName, RoleSpec) -> (PropKey, TsExpr)
roleValue l (name, r) =
  ( propKey name.userNameText
  , EObject [ ("login", EString (loginName l)), ("name", EString name.userNameText), ("dbRole", EString (identText (dbRole r)))
            , ("claims", claimsDecoder (claims r)), ("json", claimsJson (claims r))
            , ("admission", admissionValue (admission r))
            , ("readsAttestation", EBool (roleReadsAttestation (claims r))) ] )
  where
    names : List DeclPath -> TsExpr
    names ns = EArray (map (\p => EString p.declName.name.userNameText) ns)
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

||| A module's values from already-resolved served programs: the runtime import, its guards, then its programs and
||| login roles in the order given.
export
servedValues : List (Served ev) -> List LoginSpec -> Outcome (List TsDecl)
servedValues ss ls =
  andThen (guards (map (.spec) ss) ls) (\gs =>
    mapOutcome (\ds => DImport Runtime :: gs ++ ds)
      (gatherAll id (map programDecl ss ++ map loginDecl ls)))

||| A module's values: the runtime import, its guards, then its programs and logins in the order given, each program
||| with the logins `served` says serve it (the installation's, servedBy; a login's contract, its own alone).
export
moduleValues : (served : ProgramSpec ev -> Outcome (Served ev)) -> List (ProgramSpec ev) -> List LoginSpec -> Outcome (List TsDecl)
moduleValues served ps ls =
  andThen (gatherAll served ps) (\ss => servedValues ss ls)

-- ---------------------------------------------------------------------------------------------------------------
-- Merging one module's declarations

||| Every local identifier a declaration list binds (types, values, locals and named imports; never fixed namespace
||| imports, whose aliases are reserved words).
public export
boundNames : List TsDecl -> List TsName
boundNames = concatMap namesOf
  where
    namesOf : TsDecl -> List TsName
    namesOf (DImport _)          = []
    namesOf (DImportValues _ bs) = map (.localName) (forget bs)
    namesOf (DTypeAlias n _)     = [n]
    namesOf (DInterface n _)     = [n]
    namesOf (DConst n _ _)       = [n]
    namesOf (DLocal n _)         = [n]

||| What a name a declaration binds is: a type, a value, a local, or a named value imported from another generated module
||| (carrying its relative specifier and exported name so identical imports merge).
data NameKind = TypeName | ValueName | LocalName | ImportName Name TsName

||| What a declaration binds in its module: a fixed namespace import (its alias a reserved word, which no declared name
||| spells), a set of named cross-module value imports, or a declaration of one name.
data Binds : Type where
  BindsImport       : Import -> Binds
  BindsImportValues : String -> List1 ImportBinding -> Binds
  BindsName         : NameKind -> TsName -> Binds

bindsOf : TsDecl -> Binds
bindsOf (DImport i)          = BindsImport i
bindsOf (DImportValues s bs) = BindsImportValues s bs
bindsOf (DTypeAlias n _)     = BindsName TypeName n
bindsOf (DInterface n _)     = BindsName TypeName n
bindsOf (DConst n _ _)       = BindsName ValueName n
bindsOf (DLocal n _)         = BindsName LocalName n

||| Whether two declarations of one name are one when equal: two types (one refinement type's alias) or two locals
||| (its guard), which two installations or cross-module endpoints may each declare; never two values.
mergeable : NameKind -> NameKind -> Bool
mergeable TypeName TypeName = True
mergeable LocalName LocalName = True
mergeable _ _ = False

||| What a module's declarations hold so far: its fixed namespace imports, each once, its named cross-module value
||| imports grouped by specifier, the kind and declaration of each bound name, and the declarations kept, latest first.
record Merged where
  constructor MkMerged
  imports : List Import
  valueImports : TotalMap Name (List ImportBinding)
  seen : TotalMap TsName (NameKind, TsDecl)
  kept : List TsDecl

admitBinding : Name -> TsDecl -> Merged -> ImportBinding -> Outcome Merged
admitBinding spec d m b = case lookupMap b.localName m.seen of
  Missing =>
    Done ({ seen $= insertMap b.localName (ImportName spec b.imported, d)
          , valueImports $= insertWithMap (\_, old => if elem b old then old else b :: old) spec [b] } m)
  Found (ImportName spec' imp', _) =>
    if spec == spec' && b.imported == imp' then Done m
    else ice (TwoWhereOne TwiceArtifact (SubjectNode [AtKey (tsNameText b.localName)]))
  Found _ => ice (TwoWhereOne TwiceArtifact (SubjectNode [AtKey (tsNameText b.localName)]))

admitAll : (acc -> a -> Outcome acc) -> acc -> List a -> Outcome acc
admitAll _ acc [] = Done acc
admitAll f acc (x :: xs) = andThen (f acc x) (\acc' => admitAll f acc' xs)

||| One name, one declaration. A fixed import is kept once; a cross-module value import is merged by specifier when
||| identical (same specifier, exported name and local name) and refused otherwise; a type or a guard is kept once when
||| two declarations state it equally; anything else declared twice under one name is an ICE.
admit : Merged -> TsDecl -> Outcome Merged
admit m d = case bindsOf d of
  BindsImport i => Done ({ imports $= \is => if elem i is then is else i :: is } m)
  BindsImportValues spec bs => case mkName spec of
    IsName origin => admitAll (admitBinding origin d) m (forget bs)
    EmptyName => ice (Unadmitted (AdmittedName (SubjectNode [AtKey spec])))
  BindsName k n => case lookupMap n m.seen of
    Missing => Done ({ seen $= insertMap n (k, d), kept $= (d ::) } m)
    Found (k', e) =>
      if mergeable k k' && d == e then Done m
      else ice (TwoWhereOne TwiceArtifact (SubjectNode [AtKey (tsNameText n)]))

valueImportDecls : TotalMap Name (List ImportBinding) -> List TsDecl
valueImportDecls vm = concatMap one (mapToList vm)
  where
    one : (Name, List ImportBinding) -> List TsDecl
    one (spec, bs) = case nub (sort bs) of
      [] => []
      (x :: xs) => [DImportValues spec.text (x ::: xs)]

||| One module's declarations from every emitter and installation that writes it: its fixed namespace imports first,
||| each once, ascending by specifier, then any cross-module value imports, merged and ascending by specifier and
||| imported name, then the rest in first-declared order, each name once (O(n log n) in the declarations).
export
mergeDecls : List (List TsDecl) -> Outcome (List TsDecl)
mergeDecls parts =
  mapOutcome
    (\m => map DImport (sortBy (\a, b => compare (importSpecifier a) (importSpecifier b)) m.imports)
           ++ valueImportDecls m.valueImports
           ++ reverse m.kept)
    (admitAll admit (MkMerged [] emptyMap emptyMap []) (concat parts))
