module Grizzle.Logical.Build

import Decidable.Equality
import Data.Vect
import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.TypeSpelling
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Scalar.Registry
import Grizzle.Check.Schema
import Grizzle.Check.Schema.Resolved
import Grizzle.Check.Schema.SetWise
import Grizzle.Check.Schema.Side
import Grizzle.Check.Schema.Derived
import Grizzle.Check.Schema.TupleConstraint
import Grizzle.Check.Program
import Grizzle.Check.Access
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Logical.Write
import Grizzle.Logical.Program
import Grizzle.Logical.Sql
import Grizzle.Logical.Tuple
import Grizzle.Logical.Typing
import Grizzle.Logical.Computed
import Grizzle.Logical.Position
import Grizzle.Check.Schema.Position
import Grizzle.Check.Schema.Stamp
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Scalar.Sql
import Grizzle.Base.Bytes
import Grizzle.Encoding.Sha256

%default total

-- The logical set of a checked installation: its relations (a base relation's write mode, position and checks, a
-- derived relation's body built by the program checker's rule builders, Check.Program), its admitted programs (each
-- built once, by admission's one walk), its policies (each predicate built at its node), its set-wise inclusions'
-- sides, the installation's spelling of catalogue names, and each program's digest.

------------------------------------------------------------------------------------------------------------------------
-- Small helpers
------------------------------------------------------------------------------------------------------------------------

export
nameText : Name -> String
nameText (MkName t _) = t

export
qualText : QualName -> String
qualText (MkQualName _ n) = n

ice : Fault -> Outcome a
ice f = Internal (MkIce InLogicalBuild f)

lookupMapOr : Ord k => val -> k -> TotalMap k val -> val
lookupMapOr d k m = case lookupMap k m of
  Found x => x
  Missing => d

outcomeList : (a -> Outcome b) -> List a -> Outcome (List b)
outcomeList f [] = Done []
outcomeList f (x :: xs) = andThen (f x) (\y => mapOutcome (y ::) (outcomeList f xs))

export
indexed : List a -> List (Nat, a)
indexed = go Z
  where
    go : Nat -> List a -> List (Nat, a)
    go _ [] = []
    go n (x :: xs) = (n, x) :: go (S n) xs

||| The declared functions as the typer reads them, by name, with the layer that declares each.
catFunction : CheckedSchema -> String -> Lookup (String, FunctionSig)
catFunction cat n = case (lookupDecl cat DeclFunction n, (typeResolver cat).functionOf n) of
  (Found d, Found f) => Found (schemaText (declName d).schema, f)
  _ => Missing

------------------------------------------------------------------------------------------------------------------------
-- Policies and relations
------------------------------------------------------------------------------------------------------------------------

||| The rows of a relation of heading `h` a policy admits: every row, or those its predicate over `h` holds of.
public export
data PolicyRows : Heading -> Type where
  AllRows : PolicyRows h
  RowsWhere : RowPred h -> PolicyRows h

public export
data PolicyArm : Heading -> Type where
  ReadArm : (cols : List String) -> PolicyRows h -> PolicyArm h
  InsertArm : PolicyRows h -> PolicyArm h
  UpdateArm : (cols : List String) -> (usingRows : PolicyRows h) -> (checkRows : PolicyRows h) -> PolicyArm h
  DeleteArm : PolicyRows h -> PolicyArm h

||| One policy: a principal's authorization view of one relation (its heading's) for one operation.
public export
record BuiltPolicy where
  constructor MkBuiltPolicy
  principal : DeclPath
  policyRelation : QualName
  policyHeading : Heading
  arm : PolicyArm policyHeading
  policyAt : JsonPath

||| One checked policy as the builder lowers it: its principal, relation and operation from its indices, its rows'
||| predicates typed over the relation's heading at their own nodes, its columns by name from their slots.
buildPolicy : {s : CheckedSchema} -> SomePolicy s -> Outcome BuiltPolicy
buildPolicy p =
  let h = heading p.relation
      at = Check.Catalogue.declAt p.principal
      rows : CheckedRows s p.principal p.relation -> Outcome (PolicyRows h)
      rows cr = case rowsView cr of
        AllOf => Done AllRows
        -- typed reading exactly the claims its admission resolved, each p's own
        Restricted w e hs => mapOutcome RowsWhere
          (buildRowPred (withClaims (heldTermClaims p.principal hs) (declEnv s RowRule (declName p.principal).schema w)) h e)
      names : NonEmpty (Column s p.relation) -> List String
      names cs = map columnName (neToList cs)
      armOf : PolicyRule s p.principal p.relation o -> Outcome (PolicyArm h)
      armOf (ReadRule cs u) = mapOutcome (ReadArm (names cs)) (rows u)
      armOf (InsertRule c) = mapOutcome InsertArm (rows c)
      armOf (UpdateRule cs u c) = andThen (rows u) (\u' => mapOutcome (UpdateArm (names (neMap callerColumn cs)) u') (rows c))
      armOf (DeleteRule u) = mapOutcome DeleteArm (rows u) in
  mapOutcome (\a => MkBuiltPolicy (declPath p.principal) (declName p.relation) h a at) (armOf (policyRule p.policy))

||| A relation's definition: written rows (its write mode), or a query over other relations.
public export
data Definition : Heading -> Type where
  ||| Written rows, in their write mode, with their position column (the catalogue's Position role). The columns
  ||| PostgreSQL computes from each written row are the catalogue's Computed roles, read there by their consumers.
  Extensional : WriteMode -> Positioning h -> Definition h
  Intensional : Rel [] [] h -> Definition h

||| One relation of the installation, base or derived: its declaration in the checked schema (its name, heading, keys
||| and node are the declaration's, read from it, never a copy), its definition and its tuple constraints, each a
||| predicate over one of its rows, typed once by the check (Check.Catalogue's tupleConstraints).
public export
record RelationIR (0 s : CheckedSchema) where
  constructor MkRelationIR
  relDecl : Decl s DeclRelation
  relDefinition : Definition (heading relDecl)
  relChecks : List (TupleCheck (heading relDecl))

public export
relationName : RelationIR s -> QualName
relationName r = declName r.relDecl

public export
relationHeading : RelationIR s -> Heading
relationHeading r = heading r.relDecl

||| Each of its keys as its columns' heading positions, the primary key first.
public export
relationKeys : RelationIR s -> NonEmpty (NonEmpty Nat)
relationKeys r = keyPositions r.relDecl

public export
relationAt : RelationIR s -> JsonPath
relationAt r = Check.Catalogue.declAt r.relDecl

||| A base relation's position: none, or the column whose role is Position (the catalogue admits at most one: its
||| primary key's last column).
positioningOf : {s : CheckedSchema} -> (r : Decl s DeclRelation) -> Outcome (Positioning (heading r))
positioningOf r = case concatMap one (neToList (columns r)) of
    [] => Done Unpositioned
    [(c, MkPositionSpec g o)] =>
      mapOutcome Positioned (positionColumn (heading r) (columnName c) (neMap columnName g) (orderNames o) (Check.Catalogue.declAt r))
    _ => ice (TwoWhereOne TwicePosition (SubjectRelation (declName r)))
  where
    specOf : ColumnRole s r t -> List (PositionSpec s r)
    specOf (Position spec) = [spec]
    specOf _ = []
    one : Column s r -> List (Column s r, PositionSpec s r)
    one c = map (\spec => (c, spec)) (specOf (columnRole c))
    orderNames : PositionOrder s r -> List String
    orderNames Unordered = []
    orderNames (OrderedBy c) = [columnName c]

||| One relation from its slot: a base relation's write mode, position and tuple checks (each typed once by the
||| check), or a derived relation's body built over its heading. A tuple constraint over a derived relation is
||| refused by the check, so a derived relation carries none here.
buildRelation : {s : CheckedSchema} -> Decl s DeclRelation -> Outcome (List (RelationIR s))
buildRelation r = case definition r of
  DerivedBody d =>
    let env = declEnv s (DerivedRule NotRecursive) (declName r).schema (Check.Catalogue.declAt r) in
    andThen (buildRelExpr (under env [AtKey "definition", AtKey "body"]) [] [] (Declared (heading r)) d.body) (\sh =>
      andThen (flatRel sh) (\o => case atHeading (heading r) o of
        Found rel => Done [MkRelationIR r (Intensional rel) []]
        Missing => ice (Mistyping (TwoHeadings (SubjectRelation (declName r))))))
  -- an imported relation is no relation of this installation's logical set: its rows are its publisher's, read
  -- through the bundle's barrier views
  ImportedFrom _ => Done []
  BaseInsertOnly _ => extensional InsertOnly
  BaseMutable _ _ => extensional Mutable
  where
    extensional : WriteMode -> Outcome (List (RelationIR s))
    extensional mode =
      andThen (columnModes r) (\_ =>
        mapOutcome (\pp => [MkRelationIR r (Extensional mode pp) (map snd (tupleConstraints r))])
          (positioningOf r))

||| Which rows of a relation of heading `h` an inclusion's side names: every one, or those its selection picks, the
||| selection typed once as a TupleCheck over one row of `h` (a row-local Boolean term, its proof carried, as a tuple
||| constraint's).
public export
data SideRowsIR : Heading -> Type where
  EveryRowIR : SideRowsIR h
  SelectedIR : TupleCheck h -> SideRowsIR h

||| A set-wise inclusion's two sides as the IR holds them: each relation's heading and the rows of it the side names.
public export
record InclusionSidesIR where
  constructor MkInclusionSidesIR
  childHeading : Heading
  childRows : SideRowsIR childHeading
  parentHeading : Heading
  parentRows : SideRowsIR parentHeading

-- One side's rows: its admitted selection's conjuncts typed by Logical.Typing over one row of `h` at the selection's
-- own node, each refusal at its leaf, the conjunction's RowLocal proof decided once.
buildSideRows : CheckedSchema -> DeclPath -> (h : Heading) -> SideFilter -> Outcome (SideRowsIR h)
buildSideRows _ _ _ EveryRowOf = Done EveryRowIR
buildSideRows cat c h (Filtered sel _) =
  mapOutcome SelectedIR
    (typeRowPredicate (typeResolver cat) faults h c sel.at (neMap rowTerm sel.conjuncts))
  where
    faults : TermFaults
    faults = MkTermFaults (\a => UnknownAttribute (relation h) a NoNearest) (TupleNotRowLocal c.declName)

-- Every set-wise inclusion's typed sides, by its constraint's path: both sides typed, every refusal of either kept.
buildInclusionSides : CheckedSchema -> List SetWiseInclusion -> Outcome (TotalMap DeclPath InclusionSidesIR)
buildInclusionSides cat incs = mapOutcome mapFromList (gatherAll one incs)
  where
    one : SetWiseInclusion -> Outcome (DeclPath, InclusionSidesIR)
    one i = case (lookupDecl cat DeclRelation i.child.name, lookupDecl cat DeclRelation i.parent.name) of
      (Found ce, Found pe) =>
        mapOutcome (\(cr, pr) => (i.path, MkInclusionSidesIR (heading ce) cr (heading pe) pr))
          (both (buildSideRows cat i.path (heading ce) i.childRows) (buildSideRows cat i.path (heading pe) i.parentRows))
      (Missing, _) => ice (Missed (LookupDecl (MkDeclPath DeclRelation i.child)))
      (Found _, Missing) => ice (Missed (LookupDecl (MkDeclPath DeclRelation i.parent)))

------------------------------------------------------------------------------------------------------------------------
-- The logical set
------------------------------------------------------------------------------------------------------------------------

||| A program with the principals it serves, carried beside it so no pass looks them up: a declared program's are
||| those whose reads or updates name it, a generated program's those of the policies granting it.
public export
record ServedProgram where
  constructor MkServed
  servedProgram : LogicalProgram
  servedBy : List DeclPath

||| Every relation, program and policy of an installation, in logical IR, with the checked bindings (principals,
||| endpoints) the later passes read.
export
record LogicalSet where
  constructor MkLogicalSet
  ||| The checked installation it was built from: the catalogue, policies and programs its bindings are indexed by.
  setSchema : CheckedSchema
  setPolicyCheck : CheckedPolicies setSchema
  setAdmitted : AdmittedPrograms setSchema
  setBindings : CheckedBindings setSchema setPolicyCheck setAdmitted
  setRelations : List (RelationIR setSchema)
  setPrograms : List ServedProgram
  setPolicies : List BuiltPolicy
  ||| Each set-wise inclusion's two sides, typed once, by its constraint's path (Check.Schema's setWiseInclusions).
  setInclusionSides : TotalMap DeclPath InclusionSidesIR

||| A set-wise inclusion's typed sides, by its constraint's path. Missing for a path of a set-wise inclusion is the
||| pipeline's own bug: every one Check.Schema admitted is built here.
export
inclusionSides : LogicalSet -> DeclPath -> Lookup InclusionSidesIR
inclusionSides s p = lookupMap p (setInclusionSides s)

export
relationsIR : (ls : LogicalSet) -> List (RelationIR (setSchema ls))
relationsIR = setRelations

||| The derived relations (each with its defining query).
export
derivedRelations : (ls : LogicalSet) -> List (RelationIR (setSchema ls))
derivedRelations s = filter intensional (setRelations s)
  where
    intensional : RelationIR c -> Bool
    intensional r = case relDefinition r of
      Intensional _ => True
      Extensional _ _ => False

export
logicalPrograms : LogicalSet -> List LogicalProgram
logicalPrograms s = map servedProgram (setPrograms s)

||| Every program with the principals it serves.
export
servedPrograms : LogicalSet -> List ServedProgram
servedPrograms = setPrograms

export
writePrograms : LogicalSet -> List WriteIR
writePrograms s = concatMap w (logicalPrograms s)
  where
    w : LogicalProgram -> List WriteIR
    w (WriteLogical x) = [x]
    w _ = []

export
builtPolicies : LogicalSet -> List BuiltPolicy
builtPolicies = setPolicies

||| The checked schema a logical set was built from.
export
schemaOf : LogicalSet -> CheckedSchema
schemaOf = setSchema

||| The admitted programs a logical set was built from (each query's and update program's node as admitted).
export
admittedOf : (ls : LogicalSet) -> AdmittedPrograms (schemaOf ls)
admittedOf = setAdmitted

export
bindingsOf : (ls : LogicalSet) -> CheckedBindings (setSchema ls) (setPolicyCheck ls) (setAdmitted ls)
bindingsOf = setBindings

||| Every program passed through a pass (the optimizer), each one run and every refusal gathered; the principals each
||| serves, relations, policies and bindings kept.
export
traversePrograms : (LogicalProgram -> Outcome LogicalProgram) -> LogicalSet -> Outcome LogicalSet
traversePrograms f s = mapOutcome (\ps => { setPrograms := ps } s) (gatherAll one (setPrograms s))
  where
    one : ServedProgram -> Outcome ServedProgram
    one sp = mapOutcome (\p => { servedProgram := p } sp) (f sp.servedProgram)

||| Programs added with the principals each serves (Logical.Crud's generated programs enter here, then take the one
||| pipeline).
export
addPrograms : List ServedProgram -> LogicalSet -> LogicalSet
addPrograms ps s = { setPrograms := setPrograms s ++ ps } s

-- Each declared program's principals, by the program's path: those whose reads or updates name it. A principal's
-- read of a relation names no program (Logical.Crud's programs carry their granting policies' principals).
servingOf : (s : CheckedSchema) -> TotalMap DeclPath (List DeclPath)
servingOf s = foldl add emptyMap (concatMap one (declarations s DeclPrincipal))
  where
    queryOf : ReadTarget s -> List DeclPath
    queryOf (ReadsQuery q) = [declPath q]
    queryOf (ReadsRelation _) = []
    one : Decl s DeclPrincipal -> List (DeclPath, DeclPath)
    one d = map (\q => (q, declPath d)) (concatMap queryOf (principalReads d))
            ++ map (\u => (declPath u, declPath d)) (principalUpdates d)
    add : TotalMap DeclPath (List DeclPath) -> (DeclPath, DeclPath) -> TotalMap DeclPath (List DeclPath)
    add m (k, v) = insertWithMap (++) k [v] m

||| The logical IR of a checked installation, read from its catalogue, checked policies and admitted programs alone.
export
buildLogical : (s : CheckedSchema) -> (pol : CheckedPolicies s) -> (progs : AdmittedPrograms s) -> CheckedBindings s pol progs
            -> Outcome LogicalSet
buildLogical s pol progs cb =
  let serving = servingOf s in
  andThen (mapOutcome concat (gatherAll buildRelation (declarations s DeclRelation))) (\rels =>
    andThen (gatherAll buildPolicy (policies pol)) (\ps =>
      mapOutcome (\sides => MkLogicalSet s pol progs cb rels (programs serving) ps sides)
        (buildInclusionSides s (setWiseOf s))))
  where
    served : TotalMap DeclPath (List DeclPath) -> DeclPath -> LogicalProgram -> ServedProgram
    served serving p prog = MkServed prog (lookupMapOr [] p serving)
    programs : TotalMap DeclPath (List DeclPath) -> List ServedProgram
    programs serving =
      map (\q => served serving (declPath (queryDecl q)) (ReadLogical (queryRead q))) (admittedQueries progs)
      ++ map (\w => served serving (declPath (writeDecl w)) (WriteLogical (writeOf w))) (admittedWrites progs)

------------------------------------------------------------------------------------------------------------------------
-- The installation's spelling of catalogue names
------------------------------------------------------------------------------------------------------------------------

||| A proof that a catalogue declares no sum type, minted only by `sumFree`.
export
data SumFreeProof : CheckedSchema -> Type where
  MkSumFreeProof : SumFreeProof c

public export
data SumFreeCheck : CheckedSchema -> Type where
  SumFree : (0 free : SumFreeProof c) -> SumFreeCheck c
  HoldsSums : SumFreeCheck c

||| Whether a catalogue declares a sum type.
export
sumFree : (cat : CheckedSchema) -> SumFreeCheck cat
sumFree cat = if isNil (declarations cat DeclSum) then SumFree MkSumFreeProof else HoldsSums

||| The sum spelling an installation renders with: none, for a catalogue proved free of sum types, or C-DDL's.
public export
data Sums : CheckedSchema -> Type where
  NoSums : (0 free : SumFreeProof c) -> Sums c
  SumsSpelled : SumSpelling -> Sums c

-- An author's name as a UserName (the checker refused every other spelling).
authorName : String -> Outcome UserName
authorName s = case userName s of
  IsUserName u => Done u
  NotUserName _ _ => ice (Unadmitted (AdmittedName WholeInstallation))

-- A map from every author name of the catalogue to its spelling, built (and every name validated) once.
nameMap : (UserName -> Obj) -> List String -> Outcome (TotalMap String SqlIdent)
nameMap obj ns = mapOutcome mapFromList (outcomeList (\n => mapOutcome (\u => (n, spell (obj u))) (authorName n)) ns)

-- The spelling of a name the catalogue lacks: unreachable for catalogue-derived terms (every name a term holds came
-- from the catalogue). If it were reached, PostgreSQL refuses the statement: `x_4294967295` is a PL/pgSQL variable
-- name no statement declares and no column has (author names hold no `_`), never another column read instead.
missingName : String -> SqlIdent
missingName _ = spell (Variable 4294967295)

||| The installation's one spelling of catalogue names, shared by every statement lowering and the DDL plan so the SQL
||| and the DDL cannot disagree on a name: tables in their author's schema, attributes, declared functions (arguments
||| in their declared order), statement aliases `g_<n>` (a name class no author's name can be: author names hold no
||| `_`), and the sum spelling. A statement's half (its rows, parameters, claims, stamp) is its lowering's.
export
baseRender : (cat : CheckedSchema) -> SqlNames -> Sums cat -> Outcome CatalogRender
baseRender cat names sums =
  let rels = declarations cat DeclRelation
      relNames = map (\r => (declName r).name) rels
      fns = declarations cat DeclFunction
      layers = nub (map (\r => schemaText (declName r).schema) rels ++ map (\f => schemaText (declName f).schema) fns)
      attrNames = nub (concatMap (\r => map attributeName (attributes (heading r))) rels) in
  andThen (nameMap UserRelation relNames) (\tables =>
    andThen (nameMap UserSchema layers) (\schemas =>
      andThen (nameMap UserColumn attrNames) (\attrs =>
        andThen (nameMap UserFunction (map (\f => (declName f).name) fns)) (\fnIdents =>
          Done (MkCatalogRender names (table schemas tables) (\a => lookupMapOr (missingName a) a attrs)
            (call schemas fnIdents) (sumRender sums) (\n => spell (Alias (cast n))))))))
  where
    sumRender : Sums c -> SumRender
    sumRender (NoSums _) = NoSumRender
    sumRender (SumsSpelled sp) = SumRendered sp
    ident : TotalMap String SqlIdent -> String -> SqlIdent
    ident m n = lookupMapOr (missingName n) n m
    table : TotalMap String SqlIdent -> TotalMap String SqlIdent -> QualName -> QualIdent
    table schemas tables (MkQualName (MkSchemaName l) n) = MkQualIdent (ident schemas l) (ident tables n)
    argNamed : List (String, SqlExpr ar NotNull) -> String -> List (SqlExpr ar NotNull)
    argNamed named a = map Builtin.snd (filter (\p => Builtin.fst p == a) named)
    argOrder : String -> List String
    argOrder f = case (typeResolver cat).functionOf f of
      Found sig => map fst sig.args
      Missing => []
    call : TotalMap String SqlIdent -> TotalMap String SqlIdent -> String -> ScalarTy -> List (String, SqlExpr ar NotNull)
        -> SqlExpr ar NotNull
    call schemas fnIdents f _ named =
      let layer = case catFunction cat f of
                    Found (l, _) => l
                    Missing => ""
          ordered = concatMap (argNamed named) (argOrder f) in
      EFnCall (Installed (MkQualIdent (ident schemas layer) (ident fnIdents f))) ordered

------------------------------------------------------------------------------------------------------------------------
-- A program's digest
------------------------------------------------------------------------------------------------------------------------

-- Every part of a program's canonical key is a self-delimiting token (its length first) or a fixed tag, so the key
-- is a prefix code: two programs have one key exactly when they are one IR.
tk : String -> String
tk s = show (length s) ++ ":" ++ s

nk : Nat -> String
nk n = show n ++ ";"

headingKey : Heading -> String
headingKey h = fastConcat (tk (qualNameKey (relation h)) :: nk (length (attributes h))
  :: concatMap (\a => [tk (attributeName a), tk (spellingText (spellTy (attributeTy a)))]) (attributes h))

atomKey : Atom renv cenv h -> List String
atomKey (AtomRel (MkRelRef q hd _)) = ["R", tk (qualNameKey q), tk (headingKey hd)]
atomKey (AtomLet hd ix) = ["L", nk (letPos ix), tk (headingKey hd)]
atomKey (AtomRows p hd) = ["W", tk p, tk (headingKey hd)]
atomKey (AtomValues hd rows) = "V" :: tk (headingKey hd) :: nk (length rows) :: map (tk . rowSpelling . litRowLiterals) rows
atomKey (AtomCall fn hd args) = ["C", tk fn, tk (headingKey hd), tk (namedSpelling args)]

atomsKey : Atoms renv cenv out -> List String
atomsKey AtomsNil = ["."]
atomsKey (AtomsSnoc rest a) = "," :: atomKey a ++ atomsKey rest

anyKey : AnyExpr ctx -> String
anyKey (MkAnyExpr t e) = tk (spellingText (spellTy t)) ++ tk (exprSpelling e)

aggTag : AggFn -> String
aggTag AggCount = "c"
aggTag AggSum = "s"
aggTag AggMean = "m"
aggTag AggMin = "<"
aggTag AggMax = ">"

groupingKey : Grouping ctx fs -> List String
groupingKey GroupNil = ["."]
groupingKey (GroupKey e rest) = "k" :: tk (exprSpelling e) :: groupingKey rest
groupingKey (GroupAgg fn {a = t} e _ rest) = "a" :: aggTag fn :: anyKey (MkAnyExpr t e) :: groupingKey rest

dirTag : Logical.Rel.Direction -> String
dirTag Asc = "+"
dirTag Desc = "-"

orderKey : OrderBy ctx -> List String
orderKey (MkOrderBy k ks) = nk (S (length ks)) :: concatMap (\(MkOrderKey {tp} a d) => [anyKey (MkAnyExpr tp a), dirTag d]) (k :: ks)

limitKey : Limit cenv -> List String
limitKey Unlimited = ["u"]
limitKey (LimitTo e) = ["t", tk (exprSpelling e)]

mutual
  relKey : Rel renv cenv h -> List String
  relKey (Join hd atoms sel p sb _) =
    "J" :: tk (headingKey hd) :: atomsKey atoms ++ nk (length sel) :: map (tk . exprSpelling) sel
    ++ [tk (projSpelling p), case sb of { SetHead => "s"; BagHead => "b" }]
  relKey (GroupBy hd input g _) = "G" :: tk (headingKey hd) :: relKey input ++ groupingKey g
  relKey (OrderLimit input spec _) =
    "O" :: (case spec of { ExactOrder _ _ => "e"; NearestFirst _ _ => "n" }) :: relKey input
    ++ orderKey (specOrder spec) ++ limitKey (specLimit spec)
  relKey (FacetUnion a b rest _) = "U" :: nk (length rest) :: relKey a ++ relKey b ++ relsKey rest
  relKey (Fix base arm _) = "F" :: relKey base ++ relKey arm
  relKey (Let bound body _) = "T" :: relKey bound ++ relKey body
  relKey (DJoin _ left right out _) = "D" :: doutKey out ++ relKey left ++ relKey right

  relsKey : List (Rel renv cenv h) -> List String
  relsKey [] = []
  relsKey (r :: rs) = relKey r ++ relsKey rs

  doutKey : DOut k cenv l r h -> List String
  doutKey SemiOut = ["s"]
  doutKey AntiOut = ["a"]
  doutKey (InnerOut hd p) = ["i", tk (headingKey hd), tk (projSpelling p)]

resultOrderKey : ResultOrder h -> List String
resultOrderKey ByResultKey = ["k"]
resultOrderKey (ByColumns cs) =
  "c" :: nk (length (neToList cs)) :: concatMap (\(MkColOrder c d) => [nk (colPos c), dirTag d]) (neToList cs)

mutual
  planKey : NestedPlan renv cenv t -> List String
  planKey (MkNestedPlan root o kids) = "P" :: relKey root ++ resultOrderKey o ++ kidsKey kids

  kidsKey : Children renv ctx cs -> List String
  kidsKey NoChildren = ["."]
  kidsKey (Child n c p ks) = "," :: tk n :: (case c of { One => "1"; Many => "*" }) :: planKey p ++ kidsKey ks

paramKey : ParamSpec -> List String
paramKey (ScalarParam n t) = ["s", tk n, tk (spellingText (spellTy t))]
paramKey (RowsParam n h) = ["r", tk n, tk (headingKey h)]

pageKey : PageSpec -> List String
pageKey Unpaged = ["u"]
pageKey (Paged f) = ["p", tk (pageFormText f)]

-- A stamp's source as key tokens: its clock (a lock group's, or a relation's own child clock) and its clock key.
stampFillKey : StampFill -> List String
stampFillKey (MkStampFill (GroupClockName g) k) = ["g", tk g.schema.schemaText, tk g.name] ++ map tk (neToList k)
stampFillKey (MkStampFill (ChildClockName r c) k) = ["c", tk r.schema.schemaText, tk r.name, tk c] ++ map tk (neToList k)

assignmentKey : Assignment ctx fs -> List String
assignmentKey AssignNil = ["."]
assignmentKey (AssignFrom e rest) = "f" :: tk (exprSpelling e) :: assignmentKey rest
assignmentKey (AssignFilled rest) = "d" :: assignmentKey rest
assignmentKey (AssignStamped fill rest) = "s" :: (stampFillKey fill ++ assignmentKey rest)
assignmentKey (AssignChecked e rest) = "c" :: tk (exprSpelling e) :: assignmentKey rest
assignmentKey (AssignNow _ rest) = "n" :: assignmentKey rest
assignmentKey (AssignKept rest) = "k" :: assignmentKey rest

opKey : Logical.Write.ChangeOp -> String
opKey (InsertOp RefuseConflict) = "i"
opKey (InsertOp FirstWriterWins) = "f"
opKey PutOp = "p"
opKey UpdateOp = "u"
opKey DeleteOp = "d"

changeKey : Change -> List String
changeKey (MkChange op th tref ih input gs asg) =
  opKey op :: tk (qualNameKey (relRefName tref)) :: tk (headingKey th) :: tk (headingKey ih) :: relKey input
  ++ nk (length gs) :: concatMap (\(MkRowPred ph b) => tk (headingKey ih) :: tk (headingKey ph) :: relKey b) gs
  ++ assignmentKey asg

pathKey : DeclPath -> String
pathKey (MkDeclPath k q) = nk (cast (declKindIndex k)) ++ tk (qualNameKey q)

readKey : String -> ReadIR -> List String
readKey tag (MkReadIR p _ card ps _ plan pg) =
  tag :: pathKey p :: (case card of { One => "1"; Many => "*" }) :: nk (length ps) :: concatMap paramKey ps
  ++ planKey plan ++ pageKey pg

||| A program's canonical key: its path and its whole IR, a prefix code (equal keys, equal programs).
export
programKey : LogicalProgram -> String
programKey (ReadLogical r) = fastConcat (readKey "r" r)
programKey (WriteLogical (MkWriteIR p _ md ps strata rbs)) = fastConcat
  ("u" :: pathKey p :: (case md of { CallMode => "c"; LoadMode => "l" }) :: nk (length ps) :: concatMap paramKey ps
   ++ nk (length strata) :: concatMap (\st => nk (length (stratumChanges st)) :: concatMap changeKey (stratumChanges st)) strata
   ++ nk (length rbs) :: concatMap (\(MkReadBack n _ plan) => tk n :: planKey plan) rbs)

||| A program's digest: the domain-separated SHA-256 of its canonical key. The access proofs and the lowered
||| program are indexed by it (taken after optimization, so it names the IR that runs).
export
programDigest : LogicalProgram -> Digest
programDigest p = sha256Domain (digestDomain "grizzle.program.v1" Refl) (bytesFromUtf8 (programKey p))
