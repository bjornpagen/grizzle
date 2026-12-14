||| The lowering of an installation's planned programs to the generated module's programs (Emit.Codecs' ProgramSpec)
||| and of its schema to its DDL: what Emit.Js and Emit.Dts print and what `grizzle migrate` installs, from the
||| pipeline's verified values alone (the checked schema, the logical set, the planner's PlannedCatalogue).
|||
||| The planner (Plan.Catalogue) optimizes, orders and plans every proved read against the installation's one index
||| plan; this module gives it the lowering's spellings (`spellingOf`: the catalogue's names, each read's parameters as
||| `$n` in declaration order, each relation parameter as one `$n` array of the installation's composite type of its
||| heading, `t_<content>` in the internals schema, and Ddl's index names) and turns each PlannedRead into one
||| content-addressed statement (Program.mkStmt) and its ProgramSpec: its input and output wires, its roles (the
||| principals its proofs serve). The DDL is the schema's objects over the planner's index plan, and the composite
||| types the reads take.
|||
||| What this slice does not lower yet is refused NotImplemented at the program's node, never guessed: a write, a
||| watch, a claim read by a read, a result column that is no attribute of an atom, a refinement-typed wire.
module Grizzle.Lower.Program

import Data.List
import Data.List1
import Data.String
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Json
import Grizzle.Desc.Ast
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Scalar.Sql
import Grizzle.Check.Schema
import Grizzle.Logical.Rel
import Grizzle.Logical.Sql
import Grizzle.Logical.Build
import Grizzle.Logical.Write
import Grizzle.Analysis.Index
import Grizzle.Analysis.Entails
import Grizzle.Analysis.Storage
import Grizzle.Access.Views
import Grizzle.Access.Program
import Grizzle.Access.Endpoint
import Grizzle.Plan.Catalogue
import Grizzle.Sql.PlPgSql
import Grizzle.Program
import Grizzle.Ddl.Object
import Grizzle.Ddl.Function
import Grizzle.Ddl.Objects
import Grizzle.Ddl.TupleCheck
import Grizzle.Ddl.Print
import Grizzle.Emit.Contract
import Grizzle.Emit.Codecs

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- Outcomes

notYet : JsonPath -> String -> Outcome a
notYet p what = Refused (neSingleton (MkRefusal (InDescription p) (NotImplemented what)))

ice : String -> Outcome a
ice m = Internal (MkIce ("Lower.Program: " ++ m))

traverseO : (a -> Outcome b) -> List a -> Outcome (List b)
traverseO _ [] = Done []
traverseO f (x :: xs) = andThen (f x) (\y => mapOutcome (y ::) (traverseO f xs))

lookups : (a -> Lookup b) -> List a -> Lookup (List b)
lookups _ [] = Found []
lookups f (x :: xs) = case (f x, lookups f xs) of
  (Found y, Found ys) => Found (y :: ys)
  _ => Missing

||| A read of the logical set by its path.
readOfPath : DeclPath -> List (DeclPath, ReadIR) -> Lookup ReadIR
readOfPath p xs = mapLookup snd (findFirst (\x => fst x == p) xs)

-- ---------------------------------------------------------------------------------------------------------------
-- Names

-- The spelling of a name Grizzle.Name cannot spell: unreachable for a checked description, whose every declared name
-- is an author's name. Reached, PostgreSQL refuses the statement (no object is named `x_4294967295`), never another
-- object read instead.
unspellable : SqlIdent
unspellable = spell (Variable 4294967295)

author : String -> Lookup UserName
author s = case userName s of
  IsUserName u => Found u
  NotUserName _ _ => Missing

||| The installation's spelling of a named type (a refinement, enumeration, sum or set's element) in its layer.
sqlNamesOf : RootName -> SqlNames
sqlNamesOf r = MkSqlNames r named
  where
    named : QualName -> QualIdent
    named q = case (author q.schema.schemaText, author q.name) of
      (Found l, Found n) => spellIn (UserSchema l) (UserRelation n)
      _ => MkQualIdent unspellable unspellable

-- ---------------------------------------------------------------------------------------------------------------
-- Wires: a declared type as the generated module carries it

||| PostgreSQL's largest varlena, the bound of a text or bytea that declares none (1 GB less one byte).
varlenaMax : Bits64
varlenaMax = 1073741823

boundOf : ByteBoundDesc -> Bits64
boundOf BytesUnbounded = varlenaMax
boundOf (BytesAtMost n) = cast n.value

scalarWire : JsonPath -> ScalarKind -> Outcome WireScalar
scalarWire _ ScalarBool = Done WBool
scalarWire _ ScalarInt2 = Done WInt2
scalarWire _ ScalarInt4 = Done WInt4
scalarWire _ ScalarInt8 = Done WInt8
scalarWire _ ScalarNatural = Done WInt8
scalarWire _ ScalarFloat4 = Done WFloat4
scalarWire _ ScalarFloat8 = Done WFloat8
scalarWire _ ScalarMoney = Done WMoney
scalarWire _ ScalarDate = Done WDate
scalarWire _ ScalarTimestamp = Done WTimestamp
scalarWire _ ScalarUuid = Done WUuid
scalarWire _ ScalarSha256 = Done WSha256
scalarWire _ ScalarInet = Done WInet
scalarWire _ ScalarCidr = Done WCidr

||| A declared type's wire: its scalar, its text with its byte bound (NFC checked by the encoder), its bytes with
||| theirs; every other type is refused here until its wire is lowered.
export
wireOf : JsonPath -> TypeDesc -> Outcome Wire
wireOf p (TypeScalar k) = mapOutcome Scalar (scalarWire p k)
wireOf _ (TypeNumeric PrecisionAny) = Done (Scalar (WNumeric NumericAny))
wireOf _ (TypeNumeric PrecisionIntegral) = Done (Scalar (WNumeric NumericIntegral))
wireOf p (TypeNumeric (PrecisionFixed _ _)) = notYet p "a fixed-precision numeric's wire"
wireOf _ (TypeText _ b) = Done (Text (MkTextFacts (boundOf b) CheckNfc))
wireOf _ (TypeBytea b ContentOpaque) = Done (Bytea (boundOf b))
wireOf p (TypeBytea _ ContentUtf8) = notYet p "a UTF-8 bytea's wire"
wireOf p _ = notYet p "this type's wire"

||| A declared type's SQL type in a composite field or a parameter: Ddl.Objects' column type, its checks left to the
||| encoder (a read's input is a filter, never stored).
sqlTypeOfDesc : JsonPath -> TypeDesc -> Outcome SqlType
sqlTypeOfDesc _ (TypeScalar ScalarBool) = Done (TyBuiltin TBool)
sqlTypeOfDesc _ (TypeScalar ScalarInt2) = Done (TyBuiltin TInt2)
sqlTypeOfDesc _ (TypeScalar ScalarInt4) = Done (TyBuiltin TInt4)
sqlTypeOfDesc _ (TypeScalar ScalarInt8) = Done (TyBuiltin TInt8)
sqlTypeOfDesc _ (TypeScalar ScalarNatural) = Done (TyBuiltin TInt8)
sqlTypeOfDesc _ (TypeScalar ScalarFloat4) = Done (TyBuiltin TFloat4)
sqlTypeOfDesc _ (TypeScalar ScalarFloat8) = Done (TyBuiltin TFloat8)
sqlTypeOfDesc _ (TypeScalar ScalarMoney) = Done (TyBuiltin TMoney)
sqlTypeOfDesc _ (TypeScalar ScalarDate) = Done (TyBuiltin TDate)
sqlTypeOfDesc _ (TypeScalar ScalarTimestamp) = Done (TyBuiltin TTimestamptz)
sqlTypeOfDesc _ (TypeScalar ScalarUuid) = Done (TyBuiltin TUuid)
sqlTypeOfDesc _ (TypeScalar ScalarSha256) = Done (TyBuiltin TBytea)
sqlTypeOfDesc _ (TypeScalar ScalarInet) = Done (TyBuiltin TInet)
sqlTypeOfDesc _ (TypeScalar ScalarCidr) = Done (TyBuiltin TCidr)
sqlTypeOfDesc _ (TypeNumeric _) = Done (TyBuiltin TNumeric)
sqlTypeOfDesc _ (TypeText _ _) = Done (TyBuiltin TText)
sqlTypeOfDesc _ (TypeBytea _ _) = Done (TyBuiltin TBytea)
sqlTypeOfDesc p _ = notYet p "this type as a parameter"

-- ---------------------------------------------------------------------------------------------------------------
-- The declarations a read lowers from

||| A query's declaration: its layer's index, its own index and the declaration.
record QueryAt where
  constructor MkQueryAt
  layer : String
  at : JsonPath
  desc : QueryDesc

queriesOf : SemanticDesc -> List QueryAt
queriesOf d = concatMap layerQueries (zip (natsUpTo (length (neToList d.schemas))) (neToList d.schemas))
  where
    natsUpTo : Nat -> List Nat
    natsUpTo Z = []
    natsUpTo (S k) = natsUpTo k ++ [k]
    layerQueries : (Nat, SchemaDesc) -> List QueryAt
    layerQueries (i, s) =
      zipWith (\j, q => MkQueryAt s.name.text [AtKey "schemas", AtIndex i, AtKey "queries", AtIndex j] q)
        (natsUpTo (length s.queries)) s.queries

||| A base relation's declared attributes, by relation name (names are unique across an installation's layers).
baseAttributes : SemanticDesc -> TotalMap String (List BaseAttributeDesc)
baseAttributes d = mapFromList (concatMap rels (neToList d.schemas))
  where
    rels : SchemaDesc -> List (String, List BaseAttributeDesc)
    rels s = concatMap (\r => case r.definition of
                                DefinitionBase _ as => [(r.name.text, neToList as)]
                                _ => []) s.relations

-- ---------------------------------------------------------------------------------------------------------------
-- One read's result wires, from the attributes its projection names

outputWires : TotalMap String (List BaseAttributeDesc) -> JsonPath -> QueryDesc -> Outcome (List (String, Wire))
outputWires bases p q = case q.body of
  RelRules (MkNonEmpty r []) =>
    let at = p ++ [AtKey "body", AtKey "arms", AtIndex 0, AtKey "projection"] in
    andThen (traverseO (column r at) (zip (indices (neToList r.projection)) (neToList r.projection))) (\cs =>
      Done (sortBy (\x, y => compare (fst x) (fst y)) cs))
  _ => notYet (p ++ [AtKey "body"]) "a result other than one rule's"
  where
    indices : List a -> List Nat
    indices xs = go 0 xs
      where
        go : Nat -> List a -> List Nat
        go _ [] = []
        go k (_ :: ys) = k :: go (S k) ys

    declared : List (String, TypeDesc) -> String -> Lookup TypeDesc
    declared [] _ = Missing
    declared ((n, t) :: rest) a = if n == a then Found t else declared rest a

    atomTypes : AtomDesc -> List (String, TypeDesc)
    atomTypes a = case a.source of
      SourceRelation n => case lookupMap n.text bases of
        Found as => map (\b => (b.name.text, b.type)) as
        Missing => []
      SourceRelationParam n => case findFirst (\x => x.name == n) q.params of
        Found (MkParam _ (ParamRelation h)) => map (\(MkAttribute an t) => (an.text, t)) (neToList h)
        _ => []
      _ => []

    column : RuleDesc -> JsonPath -> (Nat, ProjectedDesc) -> Outcome (String, Wire)
    column r at (j, pr) =
      let here = at ++ [AtIndex j, AtKey "head"] in
      case pr.head of
        HeadTerm (ExprAttribute i a) => case indexList i r.atoms of
          Found atom => case declared (atomTypes atom) a.text of
            Found t => mapOutcome (\w => (pr.name.text, w)) (wireOf here t)
            Missing => notYet here "a result column of an atom this slice does not type"
          Missing => ice ("a projection names atom " ++ show i ++ ", which its rule lacks")
        _ => notYet here "a result column that is no attribute of an atom"

-- ---------------------------------------------------------------------------------------------------------------
-- Relation parameters: one composite-array `$n` each

||| A relation parameter's composite type: its name and fields (name, SQL type) in its heading's order.
record RowsType where
  constructor MkRowsType
  qual : QualIdent
  fields : List1 (SqlIdent, SqlType)

framed : String -> Bytes
framed s = let b = bytesFromUtf8 s in concatBytesList [bytesFromUtf8 (show (byteLen b)), bytesFromList [58], b]

||| The composite of a heading, content-addressed by its fields' names and SQL types, so one heading is one type in an
||| installation, whichever program reads it, and the planner's `unnest` and the DDL name the same type.
rowsTypeOf : RootName -> Heading -> Lookup RowsType
rowsTypeOf root h = case lookups field (attributes h) of
  Found (f :: fs) =>
    let content = contentOf CompositeType (concatBytesList (concatMap (\(n, t) => [framed (identText n), framed (wireTypeText t)]) (f :: fs)))
    in Found (MkRowsType (spellIn (InternalsSchema root) (Content CompositeType content)) (f ::: fs))
  _ => Missing
  where
    field : Attribute -> Lookup (SqlIdent, SqlType)
    field a = mapLookup (\u => (spell (UserColumn u), sqlTypeOf (sqlNamesOf root) a.attributeTy)) (author a.attributeName)

compositeOf : RowsType -> CompositeObj
compositeOf rt = MkCompositeObj rt.qual (MkNonEmpty (field (head rt.fields)) (map field (tail rt.fields)))
  where
    field : (SqlIdent, SqlType) -> CompositeField
    field (n, t) = MkCompositeField n t

-- ---------------------------------------------------------------------------------------------------------------
-- A read's parameters, from its logical IR, in declaration order: `$1` the first

||| A read's parameters: each the `$n` of its position.
paramIndex : List ParamSpec -> String -> Lookup Nat
paramIndex ps n = go 0 ps
  where
    nameOf : ParamSpec -> String
    nameOf (ScalarParam m _) = m
    nameOf (RowsParam m _) = m
    go : Nat -> List ParamSpec -> Lookup Nat
    go _ [] = Missing
    go k (p :: rest) = if nameOf p == n then Found k else go (S k) rest

||| A parameter's SQL type: a scalar's, or the array of a relation parameter's composite.
paramType : RootName -> ParamSpec -> Lookup SqlType
paramType root (ScalarParam _ t) = Found (sqlTypeOf (sqlNamesOf root) t)
paramType root (RowsParam _ h) = mapLookup (\rt => TyArray (TyNamed rt.qual)) (rowsTypeOf root h)

||| The reads of a logical set by path.
readsByPath : LogicalSet -> List (DeclPath, ReadIR)
readsByPath ls = concatMap (\p => case p of
                                    ReadLogical r => [(r.readPath, r)]
                                    _ => []) (logicalPrograms ls)

||| A read's statement half: its columns are its FROM items' (the planner's), each parameter the `$n` of its position;
||| a name no parameter has, a correlation row and a claim cannot occur in a flat read the checker admitted, and are
||| spelled so PostgreSQL refuses them (Lower never names another object instead).
readSpelling : List ParamSpec -> StatementSpelling
readSpelling ps =
  MkStatementSpelling
    (\_, _ => ECol unspellable unspellable)
    (\n, _ => case paramIndex ps n of
                Found k => EParam k
                Missing => ECol unspellable unspellable)
    (\c, a, _ => Internal (MkIce ("Lower.Program: a read reads the claim " ++ c ++ "." ++ a ++ ", which no read spells yet")))
    (EFnCall (Catalog FnNow) [])

||| The lowering's spellings the planner reads (Plan.Catalogue.Spelling): the catalogue's names (Logical.Build's
||| baseRender), each read's statement half by its path, each relation parameter as its one `$n` cast to the array of
||| its composite, and each index's name (Ddl.Objects.indexName, the name CREATE INDEX gives).
export
spellingOf : CheckedSchema -> LogicalSet -> Outcome Spelling
spellingOf cs ls =
  let d = checkedDesc cs
      reads = readsByPath ls in
  case author d.root.text of
    Missing => ice ("the root " ++ d.root.text ++ " is no author's name")
    Found root =>
      andThen (catalogOf d) (\cat =>
      andThen (sumsOf cat) (\sums =>
      mapOutcome (\render => MkSpelling render (statementOf reads) (arraysOf root reads) (indexName cs))
        (baseRender cat (sqlNamesOf root) sums)))
  where
    sumsOf : (cat : Catalog) -> Outcome (Sums cat)
    sumsOf cat = case sumFree cat of
      SumFree free => Done (NoSums free)
      HoldsSums => notYet [] "an installation declaring a sum type"
    paramsAt : List (DeclPath, ReadIR) -> DeclPath -> List ParamSpec
    paramsAt reads p = case readOfPath p reads of
      Found r => r.readParams
      Missing => []
    statementOf : List (DeclPath, ReadIR) -> DeclPath -> StatementSpelling
    statementOf reads p = readSpelling (paramsAt reads p)
    arraysOf : RootName -> List (DeclPath, ReadIR) -> DeclPath -> String -> Heading -> List1 (SqlExpr NotNull)
    arraysOf root reads p n h = case (paramIndex (paramsAt reads p) n, rowsTypeOf root h) of
      (Found k, Found rt) => ECast (EParam k) (TyArray (TyNamed rt.qual)) ::: []
      _ => ECol unspellable unspellable ::: []

-- ---------------------------------------------------------------------------------------------------------------
-- A planned read's program

||| What a lowered read holds beside its program: the composite types its relation parameters read.
public export
record LoweredRead where
  constructor MkLoweredRead
  program : ProgramSpec
  composites : List CompositeObj

||| A read's input: each parameter's member and its wire (its declared type's), and where its `$n` reads it.
inputOf : TotalMap String (List BaseAttributeDesc) -> RootName -> JsonPath -> QueryDesc -> List ParamSpec
       -> Outcome (List ((String, Wire), RootParam WholeInput, List CompositeObj))
inputOf bases root at q ps = traverseO one ps
  where
    declared : String -> Lookup ParamTypeDesc
    declared n = mapLookup (.type) (findFirst (\x => x.name.text == n) q.params)
    one : ParamSpec -> Outcome ((String, Wire), RootParam WholeInput, List CompositeObj)
    one (ScalarParam n _) = case declared n of
      Found (ParamScalar t) => mapOutcome (\w => ((n, w), Member [n] w, [])) (wireOf at t)
      _ => ice ("the read's parameter " ++ n ++ " is no scalar parameter of its query")
    one (RowsParam n h) = case (declared n, rowsTypeOf root h) of
      (Found (ParamRelation as), Found rt) =>
        mapOutcome (\fields =>
          let ct = wireTypeText (TyNamed rt.qual) in
          ((n, Array (Record ct fields)), Rows [n] ct fields, [compositeOf rt]))
          (traverseO (\(MkAttribute an t) => mapOutcome (\w => (an.text, w)) (wireOf at t)) (neToList as))
      (_, Missing) => ice ("the relation parameter " ++ n ++ " has an attribute that is no author's name")
      _ => ice ("the read's parameter " ++ n ++ " is no relation parameter of its query")

lowerRead : CheckedSchema -> LogicalSet -> RootName -> PlannedRead v -> Outcome LoweredRead
lowerRead cs ls root pr =
  let d = checkedDesc cs
      path = (readRef pr).path in
  case readOfPath path (readsByPath ls) of
    Missing => ice ("a planned read of " ++ path.declName.name ++ " is no read of the logical set")
    Found r => case (r.readTy, findFirst (\q => q.at == r.readAt) (queriesOf d)) of
      (OutNode h _, Found q) =>
        andThen (inputOf (baseAttributes d) root r.readAt q.desc r.readParams) (\ins =>
        andThen (outputWires (baseAttributes d) r.readAt q.desc) (\outs =>
        case lookups (paramType root) r.readParams of
          Missing => ice ("a parameter of " ++ path.declName.name ++ " has no SQL type")
          Found types =>
            let ns = sqlNamesOf root
                stmt = mkStmt (readStatement pr) (readAdvice pr) types (map (\a => MkColumn a.attributeName (sqlTypeOf ns a.attributeTy)) h.attributes)
                roles = mapFromList (map (\p => (p.principal.declName.name, ())) (neToList (readProofs pr))) in
            Done (MkLoweredRead
              (MkProgramSpec path (readRef pr).digest q.desc.name.text q.desc.name.text (map (\(i, _, _) => i) ins) outs
                 Columns varlenaMax (ReadCase r.readCardinality (MkPreparedSpec stmt (map (\(_, s, _) => s) ins))) roles)
              (concatMap (\(_, _, c) => c) ins))))
      (_, Missing) => ice ("a read at " ++ printJsonPath r.readAt ++ " has no query declaration there")

-- ---------------------------------------------------------------------------------------------------------------
-- An installation

||| An installation's programs lowered, beside what its DDL needs from them: the planner's index plan and the
||| composite types its reads take.
public export
record LoweredPrograms where
  constructor MkLoweredPrograms
  programs : List ProgramSpec
  indexPlan : IndexPlan
  composites : List CompositeObj
  root : RootName

-- Each composite once, by name (two reads of one heading read one type).
distinctComposites : List CompositeObj -> List CompositeObj
distinctComposites = go []
  where
    go : List String -> List CompositeObj -> List CompositeObj
    go _ [] = []
    go seen (o :: os) = let k = identText o.name.schema ++ "." ++ identText o.name.name in
      if elem k seen then go seen os else o :: go (k :: seen) os

||| Every planned read of an installation lowered, every refusal gathered; a write is refused at its node until this
||| slice lowers writes.
export
lowerPrograms : CheckedSchema -> LogicalSet -> PlannedCatalogue ap -> Outcome LoweredPrograms
lowerPrograms cs ls pc =
  let d = checkedDesc cs in
  case author d.root.text of
    Missing => ice ("the root " ++ d.root.text ++ " is no author's name")
    Found root =>
      andThen (both (gatherAll (lowerRead cs ls root) (plannedReads pc)) (gatherAll writeRefused (logicalPrograms ls))) (\(lowered, _) =>
        Done (MkLoweredPrograms (map (.program) lowered) (catalogueIndexes pc) (distinctComposites (concatMap (.composites) lowered)) root))
  where
    writeRefused : LogicalProgram -> Outcome ()
    writeRefused (WriteLogical w) = notYet w.at "lowering a write"
    writeRefused (ReadLogical _) = Done ()

||| The DDL of an installation: its internals schema, its layers' objects (Ddl.Objects, over the planner's index plan)
||| and the composite types its reads take, one statement per object, in creation order: the schemas, the domains, the
||| composite types, the tables, the foreign keys, the indexes.
export
installationDdl : CheckedSchema -> LogicalSet -> CatalogRender -> LoweredPrograms -> Outcome (List String)
installationDdl cs ls render lp =
  andThen (tupleChecks render (relationsIR ls)) (\tc =>
  andThen (entailConstraints cs ls) (\plans =>
  andThen (decideStorage cs plans ls) (\sp =>
  mapOutcome (\os => map (++ ";") (concatMap (\o => neToList (printDdl o))
      (the (List (DbObject (\_, _ => ()))) [DbSchema (spell (InternalsSchema lp.root))] ++ map DbSchema os.schemas
        ++ map DbDomain os.domains ++ map DbComposite lp.composites ++ map DbTable os.tables
        ++ map DbForeignKey os.foreignKeys ++ map DbIndex os.indexes)))
    (schemaObjects cs tc lp.indexPlan sp))))
