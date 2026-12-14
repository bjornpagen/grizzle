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
import Data.Fin
import Decidable.Equality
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
import Grizzle.Plan.Statement
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Robust
import Grizzle.Analysis.LockId
import Grizzle.Lower.Locks
import Grizzle.Lower.Login
import Grizzle.Check.Access
import Grizzle.Check.Installation
import Grizzle.Sql.PlPgSql
import Grizzle.Sql.Print
import Grizzle.Sql.Advice
import Grizzle.Program
import Grizzle.Ddl.Object
import Grizzle.Ddl.Function
import Grizzle.Ddl.Objects
import Grizzle.Ddl.ConstraintName
import Grizzle.Ddl.Computed
import Grizzle.Ddl.TupleCheck
import Grizzle.Ddl.Print
import Grizzle.Ddl.Roster
import Grizzle.Ddl.Role
import Grizzle.Ddl.Functions
import Grizzle.Ddl.Access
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
baseWire _ _ (TypeNumeric (PrecisionFixed p s)) = Done (Scalar (WNumeric (NumericFixed (cast p.value) (cast s.value))))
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
-- A refinement type is its domain over its base's wire, its predicate (when it states one) the domain's CHECK, checked
-- by PostgreSQL alone. Its base's patterns are no wire pattern here.
wireOf env p (TypeRefinement n) = case lookupMap n.text env.refinements of
  Found (layer, r) => mapOutcome (Domain (MkDomainRef layer r.name.text NoPattern)) (baseWire env p r.base)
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
-- ---------------------------------------------------------------------------------------------------------------
-- A read's spelling: the planner binds each parameter itself

||| A program's statement half: its columns are its FROM items' (the planner's), each parameter the `$n` the planner
||| binds it to (Plan.Catalogue's params, which override this half's parameter spelling), each claim its side's accessor
||| in the internals schema (`cr__<claims>__<field>()` over grizzle_r.claims for a read, `cw__…()` over grizzle_w.claims
||| for a write), never a parameter its caller could send; a correlation row cannot occur in a flat read the checker
||| admitted, and is spelled so PostgreSQL refuses it (Lower never names another object instead).
-- Which claims a program's statements read: an update program's, the write side (its function copies the prologue's
-- claims into grizzle_w.claims); every other's, the read side the prologue sets.
sideOf : DeclKind -> ClaimSide
sideOf DeclUpdateProgram = WriterClaims
sideOf _ = ReaderClaims

statementSpelling : RootName -> ClaimSide -> StatementSpelling
statementSpelling root side =
  MkStatementSpelling
    (\_, _ => ECol unspellable unspellable)
    (\_, _ => ECol unspellable unspellable)
    (\c, a, _ => case (author c, author a) of
                  (Found cu, Found au) => Done (EFnCall (Installed (spellIn (InternalsSchema root) (ClaimAccessor side cu au))) [])
                  _ => Internal (MkIce ("Lower.Program: the claim " ++ c ++ "." ++ a ++ " is no author's name")))
    (EFnCall (Catalog FnNow) [])

||| The lowering's spellings the planner reads (Plan.Catalogue.Spelling): the catalogue's names (Logical.Build's
||| baseRender), each read's statement half, each index's name (Ddl.Objects.indexName, the name CREATE INDEX gives)
||| and each declared constraint's (Ddl.ConstraintName.constraintIdent, the name a refusal carries).
export
spellingOf : CheckedSchema -> LogicalSet -> Outcome Spelling
spellingOf cs ls =
  let d = checkedDesc cs in
  case author d.root.text of
    Missing => ice ("the root " ++ d.root.text ++ " is no author's name")
    Found root =>
      andThen (catalogOf d) (\cat =>
      andThen (sumsOf cat) (\sums =>
      mapOutcome (\render => MkSpelling render (\p => statementSpelling root (sideOf p.declKind)) (indexName cs) (constraintIdent cs))
        (baseRender cat (sqlNamesOf root) sums)))
  where
    sumsOf : (cat : Catalog) -> Outcome (Sums cat)
    sumsOf cat = case sumFree cat of
      SumFree free => Done (NoSums free)
      HoldsSums => notYet [] "an installation declaring a sum type"

-- ---------------------------------------------------------------------------------------------------------------
-- A planned read's program

||| A read's input, in its IR parameters' order: each scalar parameter's member and wire, each relation parameter's
||| fields in its heading's order (the order the planner binds its arrays, one a field).
inputOf : WireEnv -> JsonPath -> List ParamDesc -> List ParamSpec -> Outcome (List InputMember)
inputOf env at params ps = traverseO one ps
  where
    declared : String -> Lookup ParamTypeDesc
    declared n = mapLookup (.type) (findFirst (\x => x.name.text == n) params)
    one : ParamSpec -> Outcome InputMember
    one (ScalarParam n _) = case declared n of
      Found (ParamScalar t) => mapOutcome (FieldInput n) (wireOf env at t)
      _ => ice ("the read's parameter " ++ n ++ " is no scalar parameter of its query")
    one (RowsParam n h) = case declared n of
      Found (ParamRelation as) =>
        mapOutcome (RowsInput n) (headingWires env at (map (\(MkAttribute an t) => (an.text, t)) (neToList as)) h)
      _ => ice ("the read's parameter " ++ n ++ " is no relation parameter of its query")

||| A statement parameter's SQL type: a scalar's, or a relation parameter's field as the array of the field's type.
stmtParamType : SqlNames -> StmtParam -> Outcome SqlType
stmtParamType ns (ScalarArg _ t) = Done (sqlTypeOf ns t)
stmtParamType ns (RowsField _ a) = Done (TyArray (sqlTypeOf ns a.attributeTy))
stmtParamType _ (SplitColumn _ _) = ice "a statement binds a split read's column, which no program lowers yet"

||| An input member by name, with its position.
memberAt : (ms : List InputMember) -> String -> Lookup (Fin (length ms))
memberAt [] _ = Missing
memberAt (m :: ms) n = if memberName m == n then Found FZ else mapLookup FS (memberAt ms n)

||| A statement's parameters as they bind: a scalar argument, or one relation parameter's run of field arrays.
data Bound = BoundScalar String | BoundRun String (List1 String)

||| A statement's parameters grouped into runs: each relation parameter's consecutive field arrays one run.
runsOf : List StmtParam -> Outcome (List Bound)
runsOf [] = Done []
runsOf (ScalarArg n _ :: rest) = mapOutcome (BoundScalar n ::) (runsOf rest)
runsOf (RowsField n a :: rest) = mapOutcome join (runsOf rest)
  where
    join : List Bound -> List Bound
    join (BoundRun m (f ::: fs) :: more) =
      if m == n then BoundRun n (a.attributeName ::: f :: fs) :: more else BoundRun n (a.attributeName ::: []) :: BoundRun m (f ::: fs) :: more
    join gs = BoundRun n (a.attributeName ::: []) :: gs
runsOf (SplitColumn _ _ :: _) = ice "a read binds a split read's column"

||| A statement's parameters as the input members they read, each once, in the order they bind: a scalar argument its
||| field member, a relation parameter's run of field arrays its relation member (every field, in its heading's order;
||| anything else is an internal error, the planner having bound them so).
rootParamsOf : (ms : List InputMember) -> List StmtParam -> Outcome (List (RootParam (length ms) root))
rootParamsOf ms ps = andThen (runsOf ps) (traverseO one)
  where
    one : Bound -> Outcome (RootParam (length ms) root)
    one (BoundScalar n) = case memberAt ms n of
      Found i => case index' ms i of
        FieldInput _ _ => Done (FromInput i)
        RowsInput _ _ => ice ("the scalar argument " ++ n ++ " names a relation input")
      Missing => ice ("a statement binds " ++ n ++ ", which is no member of its input")
    one (BoundRun n names) = case memberAt ms n of
      Found i => case index' ms i of
        RowsInput _ fs =>
          if map fst fs == forget names then Done (FromInput i)
          else ice ("the relation input " ++ n ++ "'s arrays bind other than its heading, in its order")
        FieldInput _ _ => ice ("the field arrays of " ++ n ++ " name a scalar input")
      Missing => ice ("a statement binds " ++ n ++ ", which is no member of its input")

||| A planned read lowered: its parameters (the planner's `$n`, Plan.Catalogue's readParams), result type and
||| cardinality are the read the planner planned (its ReadIR, carried by the PlannedRead), never looked up again.
lowerRead : CheckedSchema -> WireEnv -> RootName -> PlannedRead v p -> Outcome ProgramSpec
lowerRead cs env root pr =
  let d = checkedDesc cs
      path = (readRef pr).path
      r = readIR pr
      ns = sqlNamesOf root in
  case (r.readTy, findFirst (\q => q.at == r.readAt) (queriesOf d), readShape pr) of
      (OutNode h _, Found q, Flat) =>
        andThen (inputOf env r.readAt (QueryDesc.params q.desc) r.readParams) (\members =>
        andThen (andThen (outputTypes (baseAttributes d) r.readAt q.desc) (\ts => headingWires env r.readAt ts h)) (\outs =>
        andThen (traverseO (stmtParamType ns) (readParams pr)) (\types =>
        andThen (rootParamsOf members (readParams pr)) (\rps =>
          let stmt = mkStmt (readStatement pr) (readAdvice pr) types
                       (map (\a => MkColumn a.attributeName (sqlTypeOf ns a.attributeTy)) h.attributes)
              roles = mapFromList (map (\p => ((readPrincipal p).declName.name, ())) (neToList (readProofs pr))) in
          mapOutcome (\prepared =>
            MkProgramSpec path (readRef pr).digest path.declName.name members outs
              Columns varlenaMax (ReadCase r.readCardinality prepared) roles)
            (preparedOf stmt members rps)))))
      (_, Missing, _) => ice ("a read at " ++ printJsonPath r.readAt ++ " has no query declaration there")

-- ---------------------------------------------------------------------------------------------------------------
-- The installation's grizzle roles and logins

||| Each proved program's principal's grizzle role: its read role (`r__<root>__<principal>`, the role a call runs as)
||| and its writer role (`w__<root>__<principal>`, the owner of its write functions), named by the naming rule.
export
grizzleRolesOf : RootName -> List DeclPath -> Outcome DdlRoles
grizzleRolesOf root ps = mapOutcome ddlRoles (traverseO one ps)
  where
    one : DeclPath -> Outcome GrizzleRole
    one p = case author p.declName.name of
      Found u => Done (MkGrizzleRole p (spell (ReadRole root u)) (spell (WriterRole root u)))
      Missing => ice ("the principal " ++ p.declName.name ++ " is no author's name")

||| Each declared login's role (`l__<root>__<login>`) and its memberships: each principal it serves, whose read role it
||| enters by SET ROLE alone.
loginObjects : RootName -> DdlRoles -> SemanticDesc -> Outcome (List (DbObject lockEv))
loginObjects root rs d = mapOutcome concat (traverseO login (concatMap (\s => map (\l => (s, l)) s.loginRoles) (neToList d.schemas)))
  where
    login : (SchemaDesc, LoginRoleDesc) -> Outcome (List (DbObject lockEv))
    login (s, l) = case author l.name.text of
      Missing => ice ("the login " ++ l.name.text ++ " is no author's name")
      Found u =>
        let n = spell (LoginRole root u) in
        mapOutcome (\ms => DbRole (MkRoleObj n LoginRole) :: ms)
          (traverseO (member (roleRef (MkRoleObj n LoginRole))) (neToList l.principals))
      where
        member : RoleRef LoginRole -> Name -> Outcome (DbObject lockEv)
        member lr p = case findFirst (\g => g.path.declName.name == p.text && g.path.declName.schema.schemaText == s.name.text) (grizzleRoles rs) of
          Found g => case rolesOf rs g.path of
            Found (r, _) => Done (DbMembership (MkMembershipObj r lr))
            Missing => ice ("the grizzle role of " ++ p.text ++ " is not the installation's")
          Missing => notYet [] ("the login " ++ l.name.text ++ "'s principal " ++ p.text ++ ", which serves no program")

-- ---------------------------------------------------------------------------------------------------------------
-- A planned write's program: one write function a principal, its statements the planner's

||| The update programs of a description, each with where it is declared.
updatesOf : SemanticDesc -> List (JsonPath, UpdateProgramDesc)
updatesOf d = concatMap layer (zip (natsUpTo (length (neToList d.schemas))) (neToList d.schemas))
  where
    natsUpTo : Nat -> List Nat
    natsUpTo Z = []
    natsUpTo (S k) = natsUpTo k ++ [k]
    layer : (Nat, SchemaDesc) -> List (JsonPath, UpdateProgramDesc)
    layer (i, s) = zipWith (\j, u => ([AtKey "schemas", AtIndex i, AtKey "updatePrograms", AtIndex j], u))
                     (natsUpTo (length s.updatePrograms)) s.updatePrograms

||| A data-changing statement as a PL/pgSQL body statement's.
bodyOf : SqlStmt -> Outcome SqlBody
bodyOf (StmtSelect q) = Done (BodySelect q)
bodyOf (StmtInsert i) = Done (BodyInsert i)
bodyOf (StmtUpdate u) = Done (BodyUpdate u)
bodyOf (StmtDelete x) = Done (BodyDelete x)
bodyOf _ = ice "a write's statement is no query and no data-changing statement"

-- A probe's statement and key columns: its single SELECT and its select list's labels in order (the planner names each).
probeKeys : String -> Grizzle.Plan.Statement.Stmt p -> Outcome (SelectStmt, List1 SqlIdent)
probeKeys what st = case st.sql of
  StmtSelect q@(MkSelectStmt _ _ (BodySingle (MkSelectCore _ (i ::: is) _ _ _ _)) _ _ _ _) =>
    andThen (label i) (\k => mapOutcome (\ks => (q, k ::: ks)) (traverseO label is))
  _ => ice (what ++ " is no single SELECT")
  where
    label : SelectItem -> Outcome SqlIdent
    label (SelectExpr _ (Labelled n)) = Done n
    label _ = ice (what ++ " answers a column the planner did not name")

-- A native foreign key's refusal arm: its planned probe, answering the submitted foreign-key projection no parent row
-- holds, re-raised as 23503 naming the key.
fkRefusal : NativeCheck p -> Outcome NativeRefusal
fkRefusal c =
  mapOutcome (\(q, ks) => MkNativeRefusal ForeignKeyViolation c.probe.violation.name ks q c.probe.probe.advice)
    (probeKeys "a foreign key's probe" c.probe.probe)

-- The changes the planner plans: an insert that skips a submitted row its key already holds (ON CONFLICT DO NOTHING),
-- accepting it where the stored row is the same (ReplayIdentical's probe, a check) or where the key is the whole row
-- (IdenticalByKey). A first-writer-wins insert reads the stored row back, which no write lowers yet; an update or a
-- delete reaching the lowering is an internal error (writeReady refuses them before any statement exists).
plannedChange : JsonPath -> WriteAccess p -> Outcome ()
plannedChange _ (InsertRows _ _ IdenticalByKey) = Done ()
plannedChange _ (InsertRows _ _ (ReplayIdentical _)) = Done ()
plannedChange at (InsertRows _ _ FirstWriterWins) = notYet at "a first-writer-wins insert's read-back"
plannedChange at (UpdateByKey _ _) = ice ("an update by key reached the lowering at " ++ printJsonPath at ++ " with no native probes planned")
plannedChange at (DeleteByKey _) = ice ("a delete by key reached the lowering at " ++ printJsonPath at ++ " with no native probes planned")

||| One planned statement as its write function's: a change's statement, run for its effect under its own advice; one
||| PostgreSQL checks natively (its foreign keys) in a block of its own, each key's error re-raised with its probe's
||| keys (PlNative).
plStmtOf : JsonPath -> PlannedStmt p -> Outcome PlStmt
-- A change's lock groups are the function's lock statement's (the robust plan's takes for this program), so its
-- statement runs as it is.
plStmtOf at (ChangeStmt _ access st checks) =
  andThen (plannedChange at access) (\_ => andThen (bodyOf st.sql) (\b => case checks of
    [] => Done (PlRun st.advice b NoCapture)
    (c :: cs) => andThen (fkRefusal c) (\r => mapOutcome (\rs => PlNative st.advice b NoCapture (r ::: rs)) (traverseO fkRefusal cs))))
plStmtOf at (SplitReadAt _ _) = notYet at "a write's split read"
plStmtOf at (ReadBackStmt _) = notYet at "a write's read-back"
plStmtOf at (CommitProbeOf _ _) = ice "a commit-time probe reached the write's statements"

||| A statement of the body: every planned statement but a commit-time probe, which is a check (checksOf).
isBodyStmt : PlannedStmt p -> Bool
isBodyStmt (CommitProbeOf _ _) = False
isBodyStmt _ = True

||| The body's set-wise checks, run after every statement, each raising when its SELECT answers any row, every violating
||| row's key (its select list's columns, named by the planner) in DETAIL, so the whole call aborts and the caller learns
||| its violating rows without another read: each commit-time probe (23514, naming the violated constraint), and each
||| replayed insert's probe (23505, naming the key: a submitted row its key already holds with another row).
checksOf : List (PlannedStmt p) -> Outcome (List CheckSpec)
checksOf sts = mapOutcome concat (traverseO one sts)
  where
    one : PlannedStmt p -> Outcome (List CheckSpec)
    one (CommitProbeOf v st) =
      mapOutcome (\(q, ks) => [MkCheckSpec CheckViolation v.name ks q st.advice]) (probeKeys "a commit-time probe" st)
    one (ChangeStmt _ (InsertRows _ _ (ReplayIdentical pr)) _ _) =
      mapOutcome (\(q, ks) => [MkCheckSpec KeyConflict pr.violation.name ks q pr.probe.advice]) (probeKeys "a replayed insert's probe" pr.probe)
    one _ = Done []

-- A statement parameter's identity: what it binds, by kind and name.
paramKey : StmtParam -> String
paramKey (ScalarArg n _) = "s " ++ n
paramKey (RowsField n a) = "r " ++ n ++ " " ++ a.attributeName
paramKey (SplitColumn k a) = "x " ++ show k ++ " " ++ a.attributeName

stmtOfPlanned : PlannedStmt p -> Grizzle.Plan.Statement.Stmt p
stmtOfPlanned (SplitReadAt _ s) = s
stmtOfPlanned (ChangeStmt _ _ s _) = s
stmtOfPlanned (ReadBackStmt s) = s
stmtOfPlanned (CommitProbeOf _ s) = s

||| A relation input's guard: its field arrays, each the function's parameter of its `$n`, checked before any statement
||| (one-dimensional, of one cardinality, holding no NULL).
guardsOf : List StmtParam -> Outcome (List RowsGuard)
guardsOf ps = mapOutcome (go 1) (runsOf ps)
  where
    upTo : Nat -> List Nat
    upTo Z = []
    upTo (S j) = upTo j ++ [S j]
    go : Bits32 -> List Bound -> List RowsGuard
    go _ [] = []
    go k (BoundScalar _ :: rest) = go (k + 1) rest
    go k (BoundRun _ (_ ::: more) :: rest) =
      MkRowsGuard (spell (ParamName k) ::: map (\j => spell (ParamName (k + cast j))) (upTo (length more)))
        :: go (k + cast (S (length more))) rest

||| A write function's parameters: `p__<n>` for `$n`, each of its statement parameter's type.
fnParamsOf : SqlNames -> List StmtParam -> Outcome (List FnParam)
fnParamsOf ns ps = go 1 ps
  where
    go : Bits32 -> List StmtParam -> Outcome (List FnParam)
    go _ [] = Done []
    go k (p :: rest) = andThen (stmtParamType ns p) (\t => mapOutcome (MkFnParam (spell (ParamName k)) t ::) (go (k + 1) rest))

||| A write's refusals, one per constraint its call can raise, each its SQLSTATE, the constraint's name and identity, its
||| key (its probe's columns, each typed by its relation's attribute's wire) and its violating keys from DETAIL (its
||| probe's): each commit-time probe (23514), each native foreign key (23503) and each replayed insert's key (23505). A
||| constraint reachable from two statements is one refusal; one name under two SQLSTATEs, identities or keys is an
||| internal error, so every case names one constraint unambiguously.
refusalsOf : CheckedSchema -> WireEnv -> List (PlannedStmt p) -> Outcome (List (RefusalSpec k))
refusalsOf cs env sts = andThen (mapOutcome concat (traverseO one sts)) (go [])
  where
    Entry : Type
    Entry = (String, String, String, List1 (String, Wire))
    column : RelationDesc -> QualName -> SqlIdent -> Outcome (String, Wire)
    column r q l = case findFirst (\(n, _) => n == identText l) (headingOf r) of
      Found (n, t) => mapOutcome (\w => (n, w)) (wireOf env [] t)
      Missing => ice ("a refusal's key column " ++ identText l ++ " is no attribute of " ++ q.name)
    entry : String -> String -> Violation -> Grizzle.Plan.Statement.Stmt p -> Outcome Entry
    entry what s v st = andThen (probeKeys what st) (\(_, l ::: ls) => case relationNamed cs v.owner.name of
      Missing => ice ("the relation " ++ v.owner.name ++ " a refusal names is not checked")
      Found (_, r) => andThen (column r v.owner l) (\c => mapOutcome (\cs' => (s, identText v.name, v.ref.constraintId, c ::: cs'))
                   (traverseO (column r v.owner) ls)))
    replay : WriteAccess p -> Outcome (List Entry)
    replay (InsertRows _ _ (ReplayIdentical pr)) =
      mapOutcome (\e => [e]) (entry "a replayed insert's probe" (checkSqlstate KeyConflict) pr.violation pr.probe)
    replay _ = Done []
    one : PlannedStmt p -> Outcome (List Entry)
    one (CommitProbeOf v st) = mapOutcome (\e => [e]) (entry "a commit-time probe" (checkSqlstate CheckViolation) v st)
    one (ChangeStmt _ access _ checks) =
      andThen (traverseO (\c => entry "a foreign key's probe" (conditionSqlstate ForeignKeyViolation) c.probe.violation c.probe.probe) checks)
        (\fks => mapOutcome (fks ++) (replay access))
    one _ = Done []
    go : List Entry -> List Entry -> Outcome (List (RefusalSpec k))
    go _ [] = Done []
    go seen (e@(s, n, i, ks) :: es) = case findFirst (\(_, m, _, _) => m == n) seen of
      Found (s', _, i', ks') => if s == s' && i == i' && map fst ks == map fst ks' then go seen es
                                else ice ("the constraint " ++ n ++ " is raised under two SQLSTATEs, identities or keys")
      Missing => mapOutcome (MkRefusalSpec s n i ks ViolatingFromDetail ::) (go (e :: seen) es)

||| A write function's signature as its lock statement reads it (Lower.Locks): each input by name, a scalar its `p__k`,
||| a relation input its field arrays, each its `p__k`, in its heading's order. No claim and no read before the lock
||| point is lowered yet: a lock key reading one is an internal error at the lock statement, never a weaker lock.
signatureOf : SqlNames -> List StmtParam -> Outcome Signature
signatureOf ns ps = mapOutcome (\ins => MkSignature ins [] (\_ => Missing) (sqlTypeOf ns) []) (andThen (runsOf ps) (go 1))
  where
    upTo : Nat -> List Nat
    upTo Z = []
    upTo (S j) = upTo j ++ [S j]
    tyOf : String -> String -> Outcome ScalarTy
    tyOf n f = case findFirst (\p => case p of { RowsField m a => m == n && a.attributeName == f; _ => False }) ps of
      Found (RowsField _ a) => Done a.attributeTy
      _ => ice ("the relation input " ++ n ++ " has no field " ++ f)
    scalarTy : String -> Outcome ScalarTy
    scalarTy n = case findFirst (\p => case p of { ScalarArg m _ => m == n; _ => False }) ps of
      Found (ScalarArg _ t) => Done t
      _ => ice ("the scalar input " ++ n ++ " is bound by no parameter")
    go : Bits32 -> List Bound -> Outcome (List (String, InputAt))
    go _ [] = Done []
    go k (BoundScalar n :: rest) =
      andThen (scalarTy n) (\t => mapOutcome ((n, ScalarParam (spell (ParamName k)) t) ::) (go (k + 1) rest))
    go k (BoundRun n (f ::: fs) :: rest) =
      andThen (traverseO (\(j, g) => mapOutcome (\t => (MkFieldSpec g t Caller, spell (ParamName (k + cast j)))) (tyOf n g))
                 (zip (0 :: upTo (length fs)) (f :: fs))) (\fields => case fields of
        [] => ice ("the relation input " ++ n ++ " has no field")
        (x :: xs) => mapOutcome ((n, RowsArrays (x ::: xs)) ::) (go (k + cast (S (length fs))) rest))

||| A planned write lowered: one SECURITY DEFINER function a principal (owned by its writer role, callable by its read
||| role alone), its parameters the write's (`$1..`, one array a relation input's field, the same in every statement),
||| its lock statement the installation's robust plan's for this very program (Lower.Locks.lockStatement, its proof
||| indexed by the plan and the write's own path, so another program's locks cannot be stated in it), its statements
||| the planner's in Analysis.Catalogue's order, its commit-time probes its checks, answering the commit mark
||| (`pg_current_xact_id()`); and the program calling it, `SELECT "<internals>".w__…($1, …)` under each principal's role.
lowerWrite : CheckedSchema -> WireEnv -> RootName -> DdlRoles -> {cat : Catalogue} -> (rp : RobustPlan cat) -> PlannedWrite v p cat
          -> Outcome (ProgramSpec, List (DbObject (InstallationLocks rp)))
lowerWrite cs env root rs rp w =
  let d = checkedDesc cs
      ir = writeIR w
      path = (writeRef w).path
      ns = sqlNamesOf root
      sts = writeStatements w in
  case (findFirst (\u => fst u == ir.at) (updatesOf d), sts) of
    (Missing, _) => ice ("a write at " ++ printJsonPath ir.at ++ " has no update program declared there")
    (_, []) => ice ("the write " ++ path.declName.name ++ " has no statement")
    -- Each statement the lowering cannot take yet is refused at the write first (Neon, shop-v1 finding 3): its
    -- parameters, which may bind what no lowered statement binds, are read only of a write every statement of which
    -- is lowered.
    (Found (_, u), s0 :: _) =>
      andThen (traverseO (plStmtOf ir.at) (filter isBodyStmt sts)) (\body =>
      andThen (checksOf sts) (\checks =>
      let params = (stmtOfPlanned s0).params in
      if any (\s => map paramKey (stmtOfPlanned s).params /= map paramKey params) sts
        then ice ("the statements of " ++ path.declName.name ++ " bind different parameters")
        else
          andThen (inputOf env ir.at u.params ir.params) (\members =>
          andThen (refusalsOf {k = length members} cs env sts) (\refusals =>
          andThen (fnParamsOf ns params) (\fps =>
          andThen (rootParamsOf members params) (\rps =>
          andThen (signatureOf ns params) (\sig =>
          andThen (case lockStatement rp (writeProgramIx w) sig of { Right l => Done l; Left e => Internal e }) (\lock =>
          andThen (traverseO (perRole params members rps fps body checks lock) (neToList (writeProofs w))) (\calls =>
            mapOutcome (\roles =>
              (MkProgramSpec path (writeRef w).digest path.declName.name members [] Columns varlenaMax
                 (WriteCase refusals) roles, map snd calls))
              (rolesMap (map fst calls)))))))))))
  where
    perRole : List StmtParam -> (members : List InputMember) -> List (RootParam (length members) WholeInput) -> List FnParam
           -> List PlStmt -> List CheckSpec -> LockStatement (InstallationLocks rp) (writeRef w).path
           -> WriteProof v (writeRef w) -> Outcome ((String, PreparedSpec (length members) WholeInput), DbObject (InstallationLocks rp))
    perRole params members rps fps body checks lock wp =
      let principal = writePrincipal wp in
      case rolesOf rs principal of
        Missing => ice ("the principal " ++ principal.declName.name ++ " has no grizzle role")
        Found (readRole, writerRole) =>
          case (decEq (length fps <= 100) True, guardsOf params) of
            (No _, _) => notYet (writeIR w).at "a write of more than 100 parameters"
            (_, Refused e) => Refused e
            (_, Internal e) => Internal e
            (Yes fits, Done guards) =>
              let fbody = MkFnBody [] guards [] lock body checks
                            (ReturnsValue (EFnCall (Catalog FnPgCurrentXactId) []) (TyBuiltin TXid8))
                  content = contentOf WriteFn (bytesFromUtf8 (declPathKey (writeRef w).path ++ "\n" ++ digestHex (writeRef w).digest ++ "\n"
                              ++ identText (roleIdent writerRole) ++ "\n"
                              ++ joinBy "," (map (\p => printType p.type) fps) ++ "\n" ++ printFnBody fbody))
                  name = spellIn (InternalsSchema root) (Content WriteFn content)
                  spec = MkFnSpec WriteFunction (writeRef w).path name fps fits fbody
                  call = mkStmt (selectOnly (SelectExpr (EFnCall (Installed name) (map EParam (natsBelow (length fps)))) DerivedLabel ::: []))
                           noAdvice (map (.type) fps) [MkColumn (identText name.name) (TyBuiltin TXid8)] in
              mapOutcome (\prepared => ((principal.declName.name, prepared), fnObject spec writerRole readRole))
                (preparedOf call members rps)
      where
        natsBelow : Nat -> List Nat
        natsBelow Z = []
        natsBelow (S k) = natsBelow k ++ [k]
    rolesMap : List (String, a) -> Outcome (TotalMap String a)
    rolesMap xs = Done (mapFromList xs)

-- ---------------------------------------------------------------------------------------------------------------
-- An installation

-- What lowering the programs builds before the installation's objects: the programs, the catalogue and its robust lock
-- plan, the grizzle roles with their objects, and the write functions.
record Parts where
  constructor MkParts
  programs : List ProgramSpec
  catalogue : Catalogue
  robust : RobustPlan catalogue
  roles : DdlRoles
  roleObjects : List (DbObject (InstallationLocks robust))
  functions : List (DbObject (InstallationLocks robust))
  root : RootName

-- Every planned read and write of an installation lowered, every refusal gathered.
lowerParts : CheckedSchema -> LogicalSet -> Codebook -> Spelling -> PlannedCatalogue ap -> Outcome Parts
lowerParts cs ls cb sp pc =
  let d = checkedDesc cs in
  case author d.root.text of
    Missing => ice ("the root " ++ d.root.text ++ " is no author's name")
    Found root =>
      let env = wireEnvOf cb d in
      -- The catalogue and its lock plan, the planned catalogue's, built once by the planner.
      andThen (rolesOf' root) (\rs =>
      andThen (both (gatherAll (lowerRead cs env root) (plannedReads pc))
                    (gatherAll (lowerWrite cs env root rs (plannedRobust pc)) (plannedWrites pc))) (\(reads, writes) =>
      andThen (loginObjects root rs d) (\logins =>
        Done (MkParts (reads ++ map fst writes) (plannedCatalogueOf pc) (plannedRobust pc) rs
                (map DbRole (concatMap (\g => [readRoleObj g, writerRoleObj g]) (grizzleRoles rs)) ++ logins)
                (the (List (DbObject (InstallationLocks (plannedRobust pc)))) (internalsUsage root rs) ++ concatMap snd writes) root))))
  where
    principals : List DeclPath
    principals = nub (concatMap (\r => map readPrincipal (neToList (readProofs r))) (plannedReads pc)
                       ++ concatMap (\w => map writePrincipal (neToList (writeProofs w))) (plannedWrites pc))
    rolesOf' : RootName -> Outcome DdlRoles
    rolesOf' root = grizzleRolesOf root principals
    -- A write's callers reach its function in the internals schema: USAGE there to each read role that calls one.
    internalsUsage : RootName -> DdlRoles -> List (DbObject lockEv)
    internalsUsage root rs =
      concatMap (\p => case rolesOf rs p of
                         Found (r, _) => [DbGrant ReadRole (GrantUsage (spell (InternalsSchema root)) r)]
                         Missing => [])
        (nub (concatMap (\w => map writePrincipal (neToList (writeProofs w))) (plannedWrites pc)))

-- The objects of an installation, in creation order: its internals schema, its layers' objects (Ddl.Objects, over the
-- planner's index plan and the storage decided once), the rosters' domains, its roles and logins, their authority
-- (Ddl.Access: row security, grants and policies, from the policy views the access proofs hold) and the write
-- functions: the schemas, the domains, the tables, the foreign keys, the indexes, the roles and memberships, the
-- authority, the functions.
objectsOf : CheckedSchema -> LogicalSet -> PolicyViews -> StoragePlan -> CatalogRender -> IndexPlan -> Codebook
         -> (ps : Parts) -> Outcome (List (DbObject (InstallationLocks ps.robust)))
objectsOf cs ls views sp render ip cb ps =
  andThen (tupleChecks render (relationsIR ls)) (\tc =>
  andThen (computedSqls render (relationsIR ls)) (\cc =>
  andThen (rosterDomains cb) (\rosters =>
  andThen (authorityObjects render (relationsIR ls) ps.roles views) (\authority =>
  mapOutcome (\os =>
      (the (List (DbObject (InstallationLocks ps.robust))) [DbSchema (spell (InternalsSchema ps.root))] ++ map DbSchema os.schemas
        ++ map DbDomain rosters ++ map DbDomain os.domains ++ map DbTable os.tables
        ++ map DbForeignKey os.foreignKeys ++ map DbIndex os.indexes ++ ps.roleObjects ++ authority ++ ps.functions))
    (schemaObjects cs tc cc ip sp)))))

||| The domains among an installation's objects (each refinement type's and each roster's), in creation order.
export
installationDomains : List (DbObject lockEv) -> List DomainObj
installationDomains = concatMap (\o => case o of
                                         DbDomain d => [d]
                                         _ => [])

||| What generating one checked installation writes, lowered from it once: every program's spec (its module value and
||| its prepared statements), every login's spec (its module value and served files), and every DDL object in creation
||| order, the write functions locking as the installation's robust lock plan orders (each object's lock evidence is
||| that plan's). Indexed by the installation it was lowered from; only `lower` builds one.
export
record LoweredPrograms (0 i : CheckedInstallation) where
  constructor MkLoweredPrograms
  programs : List ProgramSpec
  logins : List LoginSpec
  catalogue : Catalogue
  robust : RobustPlan catalogue
  objects : List (DbObject (InstallationLocks robust))

||| A lowering's programs.
export
loweredPrograms : LoweredPrograms i -> List ProgramSpec
loweredPrograms = (.programs)

||| A lowering's logins.
export
loweredLogins : LoweredPrograms i -> List LoginSpec
loweredLogins = (.logins)

||| The catalogue its write functions' locks are proved over.
export
loweredCatalogue : LoweredPrograms i -> Catalogue
loweredCatalogue = (.catalogue)

||| The robust lock plan its write functions lock as.
export
loweredRobust : (lp : LoweredPrograms i) -> RobustPlan (loweredCatalogue lp)
loweredRobust = (.robust)

||| Every DDL object, in creation order.
export
loweredObjects : (lp : LoweredPrograms i) -> List (DbObject (InstallationLocks (loweredRobust lp)))
loweredObjects = (.objects)

||| The one lowering of a checked installation, the one the CLI's generate answers from and every test lowers by: its
||| constraint plans, storage, access proofs, spelling and planned catalogue, each derived once from the installation,
||| then its programs, objects and logins. The codebook is the first install's (nextCodebook over the empty one) until
||| the installation carries the committed snapshot's history (N-SCHEMA's seal), when it is read from the installation.
export
lower : (i : CheckedInstallation) -> Outcome (LoweredPrograms i)
lower i =
  let cs = installationSchema i
      cp = installationPolicies i
      ls = installationLogical i in
  andThen (entailConstraints cs ls) (\plans =>
  andThen (decideStorage cs plans ls) (\sp =>
  andThen (proveAccess cs cp plans sp ls) (\proofs =>
  andThen (spellingOf cs ls) (\spelling =>
  andThen (planCatalogue cs cp ls proofs spelling) (\pc =>
  andThen (nextCodebook emptyCodebook cs) (\cb =>
  andThen (lowerParts cs ls cb spelling pc) (\ps =>
  andThen (objectsOf cs ls (proofViews proofs) sp spelling.catalogue (catalogueIndexes pc) cb ps) (\os =>
  mapOutcome (\logins => MkLoweredPrograms ps.programs logins ps.catalogue ps.robust os)
    (loginSpecsOf ps.root (checkedDesc cs) (installationDomains os) ps.programs)))))))))

||| The DDL of an installation, one statement per object, in its order.
export
installationDdl : List (DbObject lockEv) -> List String
installationDdl os = map (++ ";") (concatMap (\o => neToList (printDdl o)) os)
