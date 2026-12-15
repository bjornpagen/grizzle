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
import Grizzle.Desc.Ast
import Grizzle.Emit.TsAst
import Grizzle.Emit.Contract
import Grizzle.Emit.Codecs
import Grizzle.Emit.Runtime
import Data.Vect
import Grizzle.Program
import Grizzle.Ddl.Object
import Grizzle.Ddl.Objects
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Print

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- Pieces

str : String -> TsExpr
str = EString

strs : List String -> TsExpr
strs ss = EArray (map EString ss)

ice : Fault -> Outcome a
ice f = Internal (MkIce InEmitJs f)

||| A name the checker admitted, as a TypeScript name; one that is no identifier is an ICE (never mangled).
exportedName : String -> Outcome TsName
exportedName s = case tsName s of
  ValidTsName n => Done n
  InvalidTsName => ice (Unadmitted (AdmittedTsName WholeInstallation))

||| `{ statement, encode }`: a prepared statement bound by a call (`R.Prepared<I>`), its parameters under its root by
||| type.
prepared : {root : InputRoot} -> Bits64 -> (ms : List InputMember) -> PreparedSpec ev (length ms) root -> TsExpr
prepared maxBytes ms ps =
  EObject [("statement", jsonExpr (statementJson (statement ps))), ("encode", preparedEncoder maxBytes ms (params ps))]

-- ---------------------------------------------------------------------------------------------------------------
-- Laws

||| The module's laws table, `laws`: every law its programs' refusals answer, by id.
lawsName : TsName
lawsName = tsNameLit "laws"

||| How a refusal broke its law, as R.Breach spells it.
breachExpr : Breach -> TsExpr
breachExpr BreachConflict = EString "Conflict"
breachExpr BreachUnheld = EString "Unheld"
breachExpr BreachTwice = EString "Twice"
breachExpr BreachViolated = EString "Violated"

||| A member of a law, with its literal type: its key, its type and its value.
Member : Type
Member = (PropKey, TsType, TsExpr)

||| A declared constraint's rule, as R.ConstraintRule spells it.
ruleMember : LawRule -> Member
ruleMember RuleIsKey = (propKey "rule", TLitString "Key", EString "Key")
ruleMember RuleIsInclusion = (propKey "rule", TLitString "Inclusion", EString "Inclusion")
ruleMember RuleIsTuple = (propKey "rule", TLitString "Tuple", EString "Tuple")
ruleMember RuleIsDenseSequence = (propKey "rule", TLitString "DenseSequence", EString "DenseSequence")
ruleMember RuleIsSequence = (propKey "rule", TLitString "Sequence", EString "Sequence")
ruleMember RuleIsFold = (propKey "rule", TLitString "Fold", EString "Fold")

||| A domain CHECK's check, as R.DomainCheck spells it.
checkMember : CheckTag -> Member
checkMember TagBytes = (propKey "check", TLitString "Bytes", EString "Bytes")
checkMember TagNfc = (propKey "check", TLitString "Nfc", EString "Nfc")
checkMember (TagPattern _) = (propKey "check", TLitString "Pattern", EString "Pattern")
checkMember TagUtf8 = (propKey "check", TLitString "Utf8", EString "Utf8")
checkMember TagNatural = (propKey "check", TLitString "Natural", EString "Natural")
checkMember TagSha256 = (propKey "check", TLitString "Sha256", EString "Sha256")
checkMember TagIntegral = (propKey "check", TLitString "Integral", EString "Integral")
checkMember TagPredicate = (propKey "check", TLitString "Predicate", EString "Predicate")
checkMember TagOnly = (propKey "check", TLitString "Only", EString "Only")
checkMember TagArms = (propKey "check", TLitString "Arms", EString "Arms")
checkMember TagLive = (propKey "check", TLitString "Live", EString "Live")

||| A law's tag, as R.Law's arms spell it.
tagMember : LawOf -> Member
tagMember (LawKey _) = (propKey "tag", TLitString "Key", EString "Key")
tagMember (LawConstraint _ _) = (propKey "tag", TLitString "Constraint", EString "Constraint")
tagMember (LawGuard _) = (propKey "tag", TLitString "Guard", EString "Guard")
tagMember (LawComputed _ _) = (propKey "tag", TLitString "Computed", EString "Computed")
tagMember (LawFounded _) = (propKey "tag", TLitString "Founded", EString "Founded")
tagMember (LawDomain _ _) = (propKey "tag", TLitString "Domain", EString "Domain")
tagMember (LawColumn _ _ _) = (propKey "tag", TLitString "Column", EString "Column")

||| A domain CHECK's law: its declared type's check, at the type's declaration, its id `domain <schema>.<type> <check>`
||| (the check's own spelling, so each of a type's patterns is its own law).
domainLaw : DomainCheck -> LawRef
domainLaw d = MkLawRef (propKey ("domain " ++ schemaText d.declared.schema ++ "." ++ d.declared.name ++ " " ++ checkTagText d.check))
                (LawDomain d.declared d.check) d.at

||| A table CHECK's law: a column's own, its relation's attribute's check at the relation's declaration (id
||| `column <schema>.<relation>.<attribute> <check>`), or a declared tuple constraint's, the constraint's own law (its
||| catalogue id `constraint <schema>.<name>`, the one a write's refusal of it names).
tableCheckLaw : TableCheckRef -> LawRef
tableCheckLaw c = case c.law of
  ColumnCheckLaw l => MkLawRef (propKey ("column " ++ schemaText l.relation.schema ++ "." ++ l.relation.name ++ "." ++ userNameText l.attribute ++ " " ++ checkTagText l.check))
                        (LawColumn l.relation l.attribute l.check) l.at
  TupleCheckLaw q at => MkLawRef (propKey ("constraint " ++ schemaText q.schema ++ "." ++ q.name)) (LawConstraint q RuleIsTuple) at

||| Where a law is declared in its author's source: its file (project-relative) and its 1-based line and column.
public export
record LawSpan where
  constructor MkLawSpan
  file : ProjectPath
  line : Integer
  column : Integer

||| A declaration's span: the span of the nearest node at or above its path that its author's source spans (a span table's
||| `files` and `spans`), `locate` finding each path's node in the description as its request carried it. A path no
||| spanned node holds is an internal error: every law the module states stands at its author's line.
export
spanAt : (files : List ProjectPath) -> List (NodeSpan n (length files)) -> (locate : List JsonPath -> List (Lookup Nat)) -> JsonPath
      -> Outcome LawSpan
spanAt files spans locate p =
  let prefixes = reverse (inits p) in first (zip prefixes (locate prefixes))
  where
    fileAt : Nat -> List ProjectPath -> Lookup ProjectPath
    fileAt _ [] = Missing
    fileAt Z (f :: _) = Found f
    fileAt (S k) (_ :: fs) = fileAt k fs
    spanOf : Nat -> Lookup LawSpan
    spanOf node = case findFirst (\s => s.node.value == node) spans of
      Found s => mapLookup (\f => MkLawSpan f s.line.value s.column.value) (fileAt s.file.value files)
      Missing => Missing
    first : List (JsonPath, Lookup Nat) -> Outcome LawSpan
    first [] = ice (Missed (LookupMember MSpan (SubjectNode p)))
    first ((_, Found n) :: rest) = case spanOf n of
      Found sp => Done sp
      Missing => first rest
    first ((_, Missing) :: rest) = first rest

||| A record member of a law: its key, its members' types and values.
recordMember : PropKey -> List Member -> Member
recordMember k ms = (k, TRecord (map (\(m, t, _) => MkTsField m t) ms), EObject (map (\(m, _, e) => (m, e)) ms))

||| A qualified name's member: `{ schema, name }`, each its literal.
qualMember : PropKey -> QualName -> Member
qualMember k q =
  recordMember k [ (propKey "schema", TLitString (schemaText q.schema), str (schemaText q.schema))
                 , (propKey "name", TLitString q.name, str q.name) ]

||| A law's members as R.Law states them, each with its literal type: its tag, its names, then its span.
lawMembers : LawOf -> LawSpan -> List Member
lawMembers l sp = tagMember l :: (case l of
    LawKey q => [qualMember (propKey "relation") q, span]
    LawConstraint q r => [qualMember (propKey "constraint") q, ruleMember r, span]
    LawGuard q => [qualMember (propKey "write") q, span]
    LawComputed q a => [qualMember (propKey "relation") q, (propKey "attribute", TLitString (userNameText a), str (userNameText a)), span]
    LawFounded q => [qualMember (propKey "group") q, span]
    LawDomain q c => [qualMember (propKey "domain") q, checkMember c, span]
    LawColumn q a c => [qualMember (propKey "relation") q, (propKey "attribute", TLitString (userNameText a), str (userNameText a)), checkMember c, span])
  where
    span : Member
    span = recordMember (propKey "span")
             [ (propKey "file", TLitString sp.file.text, str sp.file.text), (propKey "line", TLitNumber sp.line, EInteger sp.line)
             , (propKey "column", TLitNumber sp.column, EInteger sp.column) ]

||| The module's laws table: `export const laws = { [id]: law }`, every law its programs' refusals and its logins' domain
||| CHECKs answer, each once, in the order of their ids, each at the span `spanOf` reads its declaration's path at; a
||| module that refuses nothing has none. Its own declaration, outside every program's and login's contract, so a law
||| moved in its source changes no contract.
export
lawsDecls : (spanOf : JsonPath -> Outcome LawSpan) -> List (ProgramSpec ev) -> List LoginSpec -> Outcome (List TsDecl)
lawsDecls spanOf ps ls = case sortBy (\a, b => compare a.id b.id) (nubBy (\a, b => a.id == b.id) (concatMap lawsOf ps ++ concatMap (\l => map domainLaw l.login.domains ++ map tableCheckLaw l.login.checks) ls)) of
    [] => Done []
    ls => mapOutcome (\es => [DConst lawsName (TRecord (map fst es)) (frozen (EObject (map snd es)))]) (gatherAll entry ls)
  where
    lawsOf : ProgramSpec ev -> List LawRef
    lawsOf p = case p.shape of
      WriteCase rs _ _ => map (.law) rs
      LoadCase _ rs _ => map (.law) rs
      _ => []
    entry : LawRef -> Outcome (TsField, (PropKey, TsExpr))
    entry l = mapOutcome (\sp => let ms = lawMembers l.law sp in
                (MkTsField l.id (TRecord (map (\(m, t, _) => MkTsField m t) ms)), (l.id, EObject (map (\(m, _, e) => (m, e)) ms))))
      (spanOf l.at)

cardinalityText : Cardinality -> String
cardinalityText One  = "One"
cardinalityText Many = "Many"
cardinalityText AtLeastOne = "AtLeastOne"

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
    prog : String
    prog = programName p

    m : Bits64
    m = maxInputBytes p

    src : RowSource
    src = source p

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

    ||| A keyset page's cursor holds its key; a positioned page's the next position.
    pageCursor : PageSpec ev (length (input p)) -> TsExpr
    pageCursor (KeysetSpec _ _ key) = keyEncoder key
    pageCursor (BidirectionalSpec _ _ _ _ key) = keyEncoder key
    pageCursor (PositionedSpec _ position w isPosition) = positionCursor position w isPosition

    ||| `{ tag: "Keyset", first, after }`, the bidirectional form, or `{ tag: "Positioned", at }`.
    pageForm : PageSpec ev (length (input p)) -> TsExpr
    pageForm (KeysetSpec first after _) =
      EObject [("tag", str "Keyset"), ("first", prepared m ms first), ("after", prepared m ms after)]
    pageForm (BidirectionalSpec first after last before _) =
      EObject [ ("tag", str "Bidirectional"), ("first", prepared m ms first), ("after", prepared m ms after)
              , ("last", prepared m ms last), ("before", prepared m ms before) ]
    pageForm (PositionedSpec at _ _ _) = EObject [("tag", str "Positioned"), ("at", prepared m ms at)]

    ||| A refusal: `{ sqlstate, constraint, id, law, breach, violating, keyJson }`, its law the module's `laws` entry (by
    ||| reference, so a law's span stands in no program's contract), its violating keys, typed by its key's columns, from
    ||| DETAIL or by a read after the rollback under the same principal, and its key's JSON (each column by its wire).
    refusal : RefusalSpec ev (length (input p)) -> TsExpr
    refusal r =
      EObject [ ("sqlstate", str (pack (sqlstateChars (sqlstate r)))), ("constraint", str (constraintName r))
              , ("id", str (constraintId r)), ("law", EProp (EName lawsName) r.law.id), ("breach", breachExpr r.breach)
              , ("violating", violatingExpr (violating r))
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
    writeOutcome : List ReadBackSpec -> TsExpr
    writeOutcome [] = EArrow [unread PRows] (EObject [])
    writeOutcome bs = EArrow [param PRows] (EObject (fields 1 bs))
      where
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
      Done (EObject (common "Page" ++ [("form", pageForm form), ("gate", gateValue p.gate), ("decode", rowDecoder src out), ("cursorOf", pageCursor form)]))
    valueOf (WriteCase refusals backs fp) calls =
      Done (EObject (common "Write" ++
          [ ("calls", byRole calls), ("outcome", writeOutcome backs)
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

-- ---------------------------------------------------------------------------------------------------------------
-- Logins and roles

||| A role of login `l`: `{ login, name, dbRole, claims, json }`, its login's PostgreSQL name, its claims decoded from a verified Clerk payload and printed as the
||| canonical JSON the prologue sets.
roleValue : LoginSpec -> (String, RoleSpec) -> (PropKey, TsExpr)
roleValue l (name, r) =
  ( propKey name
  , EObject [ ("login", str (loginName l)), ("name", str name), ("dbRole", str (identText (dbRole r)))
            , ("claims", claimsDecoder (claims r)), ("json", claimsJson (claims r)) ] )

||| One verifier case: `{ statement, prepare, explain, deallocate, verdictOf }`, its verdict the runtime's judgement of an EXPLAIN
||| document against the plan the compiler chose (`R.kit.verdictOf(expected)`).
verifyCaseValue : VerifyCase -> TsExpr
verifyCaseValue v =
  EObject [ ("statement", str (identText v.statement)), ("prepare", str v.prepare)
          , ("explain", EObject [("Off", str v.explainOff), ("On", str v.explainOn)])
          , ("deallocate", str (printSql (StmtDeallocate v.prepared)))
          , ("verdictOf", ERun KitVerdictOf [jsonValue v.expected]) ]

||| A login's value: its name, its data members (Emit.Contract's JSON, in the contract's order), the verifier with its
||| cases, and its roles by name. Every member is the record's, each once, and every claim flat, by type.
export
loginValue : LoginSpec -> TsExpr
loginValue l =
  EObject (("name", str (loginName l)) :: map (\(k, j) => if k == "domains" then (propKey k, EArray (map domainValue l.login.domains)) else if k == "checks" then (propKey k, EArray (map checkValue l.login.checks)) else (propKey k, jsonExpr j)) (loginDataMembers l)
    ++ [ ("verifier", EObject [ ("lockKey", str (lockKeyText l)), ("record", jsonExpr (verifierRecordJson l))
                              , ("cases", EArray (map verifyCaseValue l.login.cases)) ])
       , ("roles", EObject (map (roleValue l) (mapToList (loginRoles l)))) ])
  where
    -- Each domain CHECK beside its law, the module's `laws` entry (by reference: the contract's JSON states the CHECK
    -- alone, so a law's span stands in no contract).
    domainValue : DomainCheck -> TsExpr
    domainValue d = EObject [ ("schema", str (identText d.schema)), ("constraint", str (identText d.constraint))
                            , ("domain", str (identText d.domain)), ("law", EProp (EName lawsName) (domainLaw d).id) ]
    -- Each table CHECK beside its law, likewise.
    checkValue : TableCheckRef -> TsExpr
    checkValue c = EObject [ ("schema", str (identText c.schema)), ("table", str (identText c.table))
                           , ("constraint", str (identText c.constraint)), ("law", EProp (EName lawsName) (tableCheckLaw c).id) ]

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
