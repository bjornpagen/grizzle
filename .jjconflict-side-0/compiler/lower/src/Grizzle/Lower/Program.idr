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
import Grizzle.Encoding.Sha256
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
import Grizzle.Ddl.Roster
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
scalarWire _ ScalarNatural = Done WNatural
scalarWire _ ScalarFloat4 = Done WFloat4
scalarWire _ ScalarFloat8 = Done WFloat8
scalarWire _ ScalarMoney = Done WMoney
scalarWire _ ScalarDate = Done WDate
scalarWire _ ScalarTimestamp = Done WTimestamp
scalarWire _ ScalarUuid = Done WUuid
scalarWire _ ScalarSha256 = Done WSha256
scalarWire _ ScalarInet = Done WInet
scalarWire _ ScalarCidr = Done WCidr

||| What a declared type's wire reads beyond the type: the codebook's rosters and the schema's refinement types by name
||| (each with its layer).
public export
record WireEnv where
  constructor MkWireEnv
  codebook : Codebook
  refinements : TotalMap String (String, RefinementDesc)

||| The schema's refinement types by name, each with its layer (names are unique across an installation's layers).
export
wireEnvOf : Codebook -> SemanticDesc -> WireEnv
wireEnvOf cb d = MkWireEnv cb (mapFromList (concatMap (\s => map (\r => (r.name.text, (s.name.text, r))) s.refinements)
                                                      (neToList d.schemas)))

||| A type's wire other than a refinement type's: a refinement over a refinement is not built (as Ddl.Objects'
||| resolveBase), so no chain unfolds.
baseWire : WireEnv -> JsonPath -> TypeDesc -> Outcome Wire
baseWire _ p (TypeScalar k) = mapOutcome Scalar (scalarWire p k)
baseWire _ _ (TypeNumeric PrecisionAny) = Done (Scalar (WNumeric NumericAny))
baseWire _ _ (TypeNumeric PrecisionIntegral) = Done (Scalar (WNumeric NumericIntegral))
baseWire _ p (TypeNumeric (PrecisionFixed _ _)) = notYet p "a fixed-precision numeric's wire"
baseWire _ _ (TypeText _ b) = Done (Text (MkTextFacts (boundOf b) CheckNfc))
baseWire _ _ (TypeBytea b ContentOpaque) = Done (Bytea (boundOf b))
baseWire _ p (TypeBytea _ ContentUtf8) = notYet p "a UTF-8 bytea's wire"
baseWire env p (TypeEnum n SubsetEvery) = case findFirst (\r => r.name.name == n.text) env.codebook.rosters of
  Found r => case liveHandles r of
    (h :: hs) => case (author r.name.schema.schemaText, author r.name.name) of
      (Found l, Found e) => Done (Roster (wireTypeText (TyNamed (spellIn (UserSchema l) (UserRelation e)))) (h ::: hs))
      _ => ice ("the enumeration " ++ n.text ++ " reached the lowering under a name the checker refuses")
    [] => ice ("the roster of " ++ n.text ++ " holds no live handle")
  Missing => ice ("the codebook holds no roster for the enumeration " ++ n.text)
baseWire _ p (TypeEnum _ (SubsetSome _)) = notYet p "the wire of an attribute admitting only some of an enumeration's handles"
baseWire _ p (TypeRefinement _) = notYet p "a refinement type over a refinement type"
baseWire _ p _ = notYet p "this type's wire"

||| A declared type's wire: its scalar, its text with its byte bound (NFC checked by the encoder), its bytes with
||| theirs, an enumeration's roster, a refinement type's domain over its base's wire; every other type is refused here
||| until its wire is lowered.
export
wireOf : WireEnv -> JsonPath -> TypeDesc -> Outcome Wire
-- A refinement type is its domain over its base's wire. Its base's patterns are no wire pattern: Ddl.Objects states
-- none but those every text matches, which check nothing (a pattern some text fails is refused there and here).
wireOf env p (TypeRefinement n) = case lookupMap n.text env.refinements of
  Found (layer, r) => case r.check of
    CheckNone => mapOutcome (Domain (MkDomainRef layer r.name.text NoPattern)) (baseWire env p r.base)
    CheckPredicate _ => notYet p "the wire of a refinement type with a predicate"
  Missing => ice ("a checked refinement type not declared: " ++ n.text)
wireOf env p t = baseWire env p t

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

||| A read's declared result types, by result attribute name: each projected attribute's declared type (the attribute it
||| projects, of a base relation or of a relation parameter). The result's names and order are its heading's (the IR's);
||| only the byte bounds a wire carries are read here, until the IR's attributes carry them (Types.Attribute).
outputTypes : TotalMap String (List BaseAttributeDesc) -> JsonPath -> QueryDesc -> Outcome (List (String, TypeDesc))
outputTypes bases p q = case q.body of
  RelRules (MkNonEmpty r []) =>
    let at = p ++ [AtKey "body", AtKey "arms", AtIndex 0, AtKey "projection"] in
    traverseO (column r at) (zip (indices (neToList r.projection)) (neToList r.projection))
  _ => notYet (p ++ [AtKey "body"]) "a result other than one rule's"
  where
    indices : List a -> List Nat
    indices xs = go 0 xs
      where
        go : Nat -> List a -> List Nat
        go _ [] = []
        go k (_ :: ys) = k :: go (S k) ys

    atomTypes : AtomDesc -> List (String, TypeDesc)
    atomTypes a = case a.source of
      SourceRelation n => case lookupMap n.text bases of
        Found as => map (\b => (b.name.text, b.type)) as
        Missing => []
      SourceRelationParam n => case findFirst (\x => x.name == n) q.params of
        Found (MkParam _ (ParamRelation h)) => map (\(MkAttribute an t) => (an.text, t)) (neToList h)
        _ => []
      _ => []

    column : RuleDesc -> JsonPath -> (Nat, ProjectedDesc) -> Outcome (String, TypeDesc)
    column r at (j, pr) =
      let here = at ++ [AtIndex j, AtKey "head"] in
      case pr.head of
        HeadTerm (ExprAttribute i a) => case indexList i r.atoms of
          Found atom => case lookup a.text (atomTypes atom) of
            Just t => Done (pr.name.text, t)
            Nothing => notYet here "a result column of an atom this slice does not type"
          Missing => ice ("a projection names atom " ++ show i ++ ", which its rule lacks")
        _ => notYet here "a result column that is no attribute of an atom"

||| A heading's wires, in the heading's order (the IR's), each attribute's from its declared type (by its name).
headingWires : WireEnv -> JsonPath -> List (String, TypeDesc) -> Heading -> Outcome (List (String, Wire))
headingWires cb at declared h = traverseO one h.attributes
  where
    one : Attribute -> Outcome (String, Wire)
    one a = case lookup a.attributeName declared of
      Just t => mapOutcome (\w => (a.attributeName, w)) (wireOf cb at t)
      Nothing => ice ("the attribute " ++ a.attributeName ++ " of " ++ h.relation.name ++ " has no declared type")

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
-- A read's parameters as its statement binds them, from its logical IR, in declaration order: `$1` the first

||| A read's parameter as its statement binds it at `$k`, k its position among the read's parameters: a scalar of its SQL
||| type, or a relation parameter as one array of its heading's composite. The one derivation every reader of a binding
||| reads: the planner's spelling (`$k` and the array's cast), the statement's types, the input's composite name and
||| the DDL's composite types.
data Binding : Type where
  BindScalar : (name : String) -> SqlType -> Binding
  BindRows : (name : String) -> Heading -> RowsType -> Binding

bindingName : Binding -> String
bindingName (BindScalar n _) = n
bindingName (BindRows n _ _) = n

||| A binding's SQL type: a scalar's, or the array of a relation parameter's composite.
bindingType : Binding -> SqlType
bindingType (BindScalar _ t) = t
bindingType (BindRows _ _ rt) = TyArray (TyNamed rt.qual)

||| A read's bindings, Missing where a relation parameter's attribute is no author's name.
bindingsOf : RootName -> List ParamSpec -> Lookup (List Binding)
bindingsOf root = lookups one
  where
    one : ParamSpec -> Lookup Binding
    one (ScalarParam n t) = Found (BindScalar n (sqlTypeOf (sqlNamesOf root) t))
    one (RowsParam n h) = mapLookup (BindRows n h) (rowsTypeOf root h)

||| A parameter's binding by name, with its `$k`.
bindingAt : List Binding -> String -> Lookup (Nat, Binding)
bindingAt bs n = go 0 bs
  where
    go : Nat -> List Binding -> Lookup (Nat, Binding)
    go _ [] = Missing
    go k (b :: rest) = if bindingName b == n then Found (k, b) else go (S k) rest

||| The reads of a logical set by path.
readsByPath : LogicalSet -> List (DeclPath, ReadIR)
readsByPath ls = concatMap (\p => case p of
                                    ReadLogical r => [(r.readPath, r)]
                                    _ => []) (logicalPrograms ls)

||| A read's statement half: its columns are its FROM items' (the planner's), each parameter the `$n` of its position;
||| a name no parameter has, a correlation row and a claim cannot occur in a flat read the checker admitted, and are
||| spelled so PostgreSQL refuses them (Lower never names another object instead).
readSpelling : List Binding -> StatementSpelling
readSpelling bs =
  MkStatementSpelling
    (\_, _ => ECol unspellable unspellable)
    (\n, _ => case bindingAt bs n of
                Found (k, _) => EParam k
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
      mapOutcome (\render => MkSpelling render (statementOf root reads) (arraysOf root reads) (indexName cs))
        (baseRender cat (sqlNamesOf root) sums)))
  where
    sumsOf : (cat : Catalog) -> Outcome (Sums cat)
    sumsOf cat = case sumFree cat of
      SumFree free => Done (NoSums free)
      HoldsSums => notYet [] "an installation declaring a sum type"
    -- A read whose bindings Lower cannot spell binds nothing here: its lowering refuses it (lowerRead).
    bindingsAt : RootName -> List (DeclPath, ReadIR) -> DeclPath -> List Binding
    bindingsAt root reads p = case readOfPath p reads of
      Found r => case bindingsOf root r.readParams of
        Found bs => bs
        Missing => []
      Missing => []
    statementOf : RootName -> List (DeclPath, ReadIR) -> DeclPath -> StatementSpelling
    statementOf root reads p = readSpelling (bindingsAt root reads p)
    arraysOf : RootName -> List (DeclPath, ReadIR) -> DeclPath -> String -> Heading -> List1 (SqlExpr NotNull)
    arraysOf root reads p n _ = case bindingAt (bindingsAt root reads p) n of
      Found (k, b@(BindRows _ _ _)) => ECast (EParam k) (bindingType b) ::: []
      _ => ECol unspellable unspellable ::: []

-- ---------------------------------------------------------------------------------------------------------------
-- A planned read's program

||| What a lowered read holds beside its program: the composite types its relation parameters read.
public export
record LoweredRead where
  constructor MkLoweredRead
  program : ProgramSpec
  composites : List CompositeObj

||| A read's input, in its bindings' order (the IR's parameters', the order its statement binds them): each parameter's
||| member and wire. A relation parameter's fields are its heading's, in the heading's order, the order of its
||| binding's composite (one RowsType: its name here is the name the statement casts to and the DDL creates).
inputOf : WireEnv -> JsonPath -> QueryDesc -> List Binding -> Outcome (List InputMember)
inputOf cb at q bs = traverseO one bs
  where
    declared : String -> Lookup ParamTypeDesc
    declared n = mapLookup (.type) (findFirst (\x => x.name.text == n) (QueryDesc.params q))
    one : Binding -> Outcome InputMember
    one (BindScalar n _) = case declared n of
      Found (ParamScalar t) => mapOutcome (FieldInput n) (wireOf cb at t)
      _ => ice ("the read's parameter " ++ n ++ " is no scalar parameter of its query")
    one (BindRows n h rt) = case declared n of
      Found (ParamRelation as) =>
        mapOutcome (RowsInput n (wireTypeText (TyNamed rt.qual)))
          (headingWires cb at (map (\(MkAttribute an t) => (an.text, t)) (neToList as)) h)
      _ => ice ("the read's parameter " ++ n ++ " is no relation parameter of its query")

||| The composite types a read's bindings take.
compositesOf : List Binding -> List CompositeObj
compositesOf = concatMap (\b => case b of
                                  BindRows _ _ rt => [compositeOf rt]
                                  BindScalar _ _ => [])

||| A planned read lowered: its parameters, result type and cardinality are the read the planner planned (its ReadIR,
||| carried by the PlannedRead), never looked up again.
lowerRead : CheckedSchema -> WireEnv -> RootName -> PlannedRead v -> Outcome LoweredRead
lowerRead cs cb root pr =
  let d = checkedDesc cs
      path = (readRef pr).path
      r = readIR pr in
  case (r.readTy, findFirst (\q => q.at == r.readAt) (queriesOf d), bindingsOf root r.readParams) of
      (_, _, Missing) => ice ("a relation parameter of " ++ path.declName.name ++ " has an attribute that is no author's name")
      (OutNode h _, Found q, Found bs) =>
        andThen (inputOf cb r.readAt q.desc bs) (\members =>
        andThen (andThen (outputTypes (baseAttributes d) r.readAt q.desc) (\ts => headingWires cb r.readAt ts h)) (\outs =>
            let ns = sqlNamesOf root
                stmt = mkStmt (readStatement pr) (readAdvice pr) (map bindingType bs) (map (\a => MkColumn a.attributeName (sqlTypeOf ns a.attributeTy)) h.attributes)
                roles = mapFromList (map (\p => (p.principal.declName.name, ())) (neToList (readProofs pr))) in
            mapOutcome (\prepared => MkLoweredRead
              (MkProgramSpec path (readRef pr).digest path.declName.name members outs
                 Columns varlenaMax (ReadCase r.readCardinality prepared) roles)
              (compositesOf bs))
              (preparedOf stmt (everyMember members))))
      (_, Missing, _) => ice ("a read at " ++ printJsonPath r.readAt ++ " has no query declaration there")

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
  ||| The catalogue's spelling the planner planned the reads under (spellingOf), which the DDL spells by too.
  render : CatalogRender
  ||| Every enumeration's roster (Ddl.Roster): installation history, an input of the lowering, never recomputed here.
  codebook : Codebook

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
lowerPrograms : CheckedSchema -> LogicalSet -> Codebook -> Spelling -> PlannedCatalogue ap -> Outcome LoweredPrograms
lowerPrograms cs ls cb sp pc =
  let d = checkedDesc cs in
  case author d.root.text of
    Missing => ice ("the root " ++ d.root.text ++ " is no author's name")
    Found root =>
      andThen (both (gatherAll (lowerRead cs (wireEnvOf cb d) root) (plannedReads pc)) (gatherAll writeRefused (logicalPrograms ls))) (\(lowered, _) =>
        Done (MkLoweredPrograms (map (.program) lowered) (catalogueIndexes pc) (distinctComposites (concatMap (.composites) lowered)) root sp.catalogue cb))
  where
    writeRefused : LogicalProgram -> Outcome ()
    writeRefused (WriteLogical w) = notYet w.at "lowering a write"
    writeRefused (ReadLogical _) = Done ()

||| The DDL of an installation: its internals schema, its layers' objects (Ddl.Objects, over the planner's index plan)
||| and the composite types its reads take, one statement per object, in creation order: the schemas, the domains, the
||| composite types, the tables, the foreign keys, the indexes.
export
installationDdl : CheckedSchema -> LogicalSet -> LoweredPrograms -> Outcome (List String)
installationDdl cs ls lp =
  andThen (tupleChecks lp.render (relationsIR ls)) (\tc =>
  andThen (entailConstraints cs ls) (\plans =>
  andThen (decideStorage cs plans ls) (\sp =>
  andThen (rosterDomains lp.codebook) (\rosters =>
  mapOutcome (\os => map (++ ";") (concatMap (\o => neToList (printDdl o))
      (the (List (DbObject (\_, _ => ()))) [DbSchema (spell (InternalsSchema lp.root))] ++ map DbSchema os.schemas
        ++ map DbDomain rosters ++ map DbDomain os.domains ++ map DbComposite lp.composites ++ map DbTable os.tables
        ++ map DbForeignKey os.foreignKeys ++ map DbIndex os.indexes)))
    (schemaObjects cs tc lp.indexPlan sp)))))
