||| The program checker: each query and update program of a checked schema admitted, every refusal gathered at its
||| node's path under `description`.
|||
||| This is the first slice (the generate spine's). A query is a union of Datalog rules over base and derived relations and its
||| relation parameters, its selection's conjuncts comparisons of attributes, parameters and literals, or semijoins and
||| antijoins over such a source, its projection terms; an update program is a call whose changes insert a relation
||| parameter's tuples, one change a relation. A single insert or mutable put can require a semijoin over its submitted fields.
||| Everything else is refused NotImplemented at its node (an ordering, a nested relation, a recursive rule, a
||| literal as a projection head, an aggregation, `one` cardinality, other guards, read-backs, loads). Types
||| are not decided here: Logical.Build elaborates each admitted program, the one typing, and refuses a term's type at
||| its node.
module Grizzle.Check.Program

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Check.Schema
import Grizzle.Scalar.Registry

%default total

refuseAt : JsonPath -> RefusalKind -> Refusal
refuseAt p k = MkRefusal (InDescription p) k


notYet : JsonPath -> String -> List Refusal
notYet p what = [refuseAt p (NotImplemented what)]

indexed : List a -> List (Nat, a)
indexed = go 0
  where
    go : Nat -> List a -> List (Nat, a)
    go _ [] = []
    go n (x :: xs) = (n, x) :: go (S n) xs

--------------------------------------------------------------------------------
-- The slice: which expressions a rule may hold
--------------------------------------------------------------------------------

-- This module decides only the slice's shape, by constructor: what a rule's terms are typed as, and every refusal a
-- type makes (an unknown attribute or parameter, a comparison of two types, an equality that is not identity), is
-- Logical.Build's elaborator, the one typing.

repeatedNames : List String -> List Nat
repeatedNames xs = map fst (filter (\(j, x) => elem x (take j xs)) (indexed xs))

||| An expression of the slice by its shape: a leaf term (an attribute or a parameter), a literal (typed by the term it
||| meets, Logical.Build's comparedAt), a predicate (a comparison, a conjunction, a disjunction, a negation), or outside
||| the slice (its refusals).
data Shape : Type where
  LeafShape : Shape
  LiteralShape : Shape
  PredicateShape : Shape
  Outside : List Refusal -> Shape

-- A term a comparison or a binding reads: a leaf or a literal.
isTerm : Shape -> Bool
isTerm LeafShape = True
isTerm LiteralShape = True
isTerm _ = False

refusalsOf : Shape -> List Refusal
refusalsOf (Outside rs) = rs
refusalsOf _ = []

mutual
  shapeOf : JsonPath -> ExprDesc -> Shape
  shapeOf _ (ExprAttribute _ _) = LeafShape
  shapeOf _ (ExprParam _) = LeafShape
  shapeOf _ (ExprLiteral _) = LiteralShape
  shapeOf p (ExprCompare _ l r) = case (shapeOf (p ++ [AtKey "left"]) l, shapeOf (p ++ [AtKey "right"]) r) of
    (x, y) => if isTerm x && isTerm y then PredicateShape
              else Outside (refusalsOf x ++ refusalsOf y ++ (case (x, y) of
                (Outside _, _) => []
                (_, Outside _) => []
                _ => notYet p "a comparison of predicates"))
  shapeOf p (ExprAnd (MkNonEmpty a as)) = conjunction (p ++ [AtKey "args"]) 0 a as
  shapeOf p (ExprOr (MkNonEmpty a as)) = conjunction (p ++ [AtKey "args"]) 0 a as
  shapeOf p (ExprNot a) = case shapeOf (p ++ [AtKey "arg"]) a of
    PredicateShape => PredicateShape
    Outside rs => Outside rs
    _ => Outside (notYet p "a negation of a term")
  shapeOf p (ExprSemijoin _ _) = Outside (notYet p "a semijoin inside a predicate (only a selection conjunct)")
  shapeOf p (ExprAntijoin _ _) = Outside (notYet p "an antijoin inside a predicate (only a selection conjunct)")
  shapeOf p _ = Outside (notYet p "this expression")

  conjunction : JsonPath -> Nat -> ExprDesc -> List ExprDesc -> Shape
  conjunction p j e [] = conjunct (shapeOf (p ++ [AtIndex j]) e) (p ++ [AtIndex j]) PredicateShape
  conjunction p j e (x :: xs) = conjunct (shapeOf (p ++ [AtIndex j]) e) (p ++ [AtIndex j]) (conjunction p (S j) x xs)

  conjunct : Shape -> JsonPath -> Shape -> Shape
  conjunct PredicateShape _ PredicateShape = PredicateShape
  conjunct LeafShape at r = Outside (notYet at "a term as a conjunct" ++ refusalsOf r)
  conjunct LiteralShape at r = Outside (notYet at "a term as a conjunct" ++ refusalsOf r)
  conjunct x _ r = Outside (refusalsOf x ++ refusalsOf r)

--------------------------------------------------------------------------------
-- Rules and queries
--------------------------------------------------------------------------------

||| What a rule reads rows from (an atom, or a semijoin's or antijoin's inner side): a relation of the schema or one of
||| the query's relation parameters.
sourceRefusals : CheckedSchema -> List String -> JsonPath -> SourceDesc -> List Refusal
sourceRefusals c rows at src =
  case src of
    SourceRelation n => case lookupDecl c DeclRelation n.text of
      Found _ => []
      Missing => [refuseAt at (UnknownDeclaration DeclRelation n.text NoNearest)]
    SourceRelationParam n => if elem n.text rows then [] else [refuseAt at (UnknownDeclaration DeclQuery n.text NoNearest)]
    _ => notYet at "an atom over a query, a pattern parameter, the rule itself or a function"

||| An atom of a rule: over a relation of the schema, or over one of the query's relation parameters (`rows`, their
||| names), whose tuples it reads as a relation.
atomRefusals : CheckedSchema -> List String -> JsonPath -> (Nat, AtomDesc) -> List Refusal
atomRefusals c rows p (j, a) = sourceRefusals c rows (p ++ [AtIndex j, AtKey "source"]) a.source

bindingRefusals : JsonPath -> List BindingDesc -> List Refusal
bindingRefusals p bs = concatMap check (indexed bs)
  where
    check : (Nat, BindingDesc) -> List Refusal
    check (k, MkBinding _ v) =
      let at = p ++ [AtIndex k] in
      case shapeOf (at ++ [AtKey "value"]) v of
        LeafShape => []
        LiteralShape => []
        x => refusalsOf x ++ notYet at "a binding to a predicate"

-- A projected clock reading can be shifted or scaled by integer constants. The registry
-- types the timestamp and integer arguments. Keep division to positive literal divisors.
data Reading = FromTransaction Resolution | FromValue | NoReading

clockHead : ExprDesc -> Reading
clockHead (ExprCompute (FnEpoch res) [ExprTransactionTime]) = FromTransaction res
clockHead (ExprCompute (FnEpoch _) [ExprParam _]) = FromValue
clockHead (ExprCompute (FnEpoch _) [ExprAttribute _ _]) = FromValue
clockHead (ExprCompute FnAdd [x, ExprLiteral (ValueInteger _)]) = clockHead x
clockHead (ExprCompute FnMul [x, ExprLiteral (ValueInteger _)]) = clockHead x
clockHead (ExprCompute FnDiv [x, ExprLiteral (ValueInteger (MkIntegerText n _))]) =
  if the Integer (cast n) > 0 then clockHead x else NoReading
clockHead _ = NoReading

projectionRefusals : JsonPath -> ExprDesc -> List Refusal
projectionRefusals at e = case clockHead e of
  FromTransaction _ => []
  FromValue => []
  NoReading => case shapeOf (at ++ [AtKey "value"]) e of
    LeafShape => []
    LiteralShape => notYet at "a literal as a projection head"
    PredicateShape => notYet at "a predicate as a term"
    Outside rs => rs

ruleRefusals : CheckedSchema -> List String -> JsonPath -> RuleDesc -> List Refusal
ruleRefusals c rows p r =
  let atomRs = concatMap (atomRefusals c rows (p ++ [AtKey "atoms"])) (indexed r.atoms) in
  if not (null atomRs) then atomRs
  else concatMap (\(i, a) => bindingRefusals (p ++ [AtKey "atoms", AtIndex i, AtKey "bindings"]) a.bindings) (indexed r.atoms)
       ++ concatMap (\(j, e) => let at = p ++ [AtKey "selection", AtIndex j] in case e of
                       -- a semijoin or antijoin is a conjunct of the selection (Logical.Build lowers it to a
                       -- dependent join): its inner side a source the rule may read, its bindings terms
                       ExprSemijoin src bs => correlated at src bs
                       ExprAntijoin src bs => correlated at src bs
                       _ => case shapeOf at e of
                         PredicateShape => []
                         Outside rs => rs
                         _ => notYet at "a term as a predicate")
                    (indexed r.selection)
       ++ map (\j => refuseAt (p ++ [AtKey "projection", AtIndex j]) (NotImplemented "a projection naming an attribute twice"))
              (repeatedNames (map (.name.text) (neToList r.projection)))
       ++ concatMap (\(j, h) => let at = p ++ [AtKey "projection", AtIndex j, AtKey "head"] in case h.head of
                       HeadTerm e => projectionRefusals at e
                       _ => notYet at "an aggregation")
                    (indexed (neToList r.projection))
  where
    correlated : JsonPath -> SourceDesc -> List BindingDesc -> List Refusal
    correlated at src bs = case sourceRefusals c rows (at ++ [AtKey "source"]) src of
      [] => bindingRefusals (at ++ [AtKey "bindings"]) bs
      rs => rs

bodyRefusals : CheckedSchema -> List String -> JsonPath -> RelationExprDesc -> List Refusal
bodyRefusals c rows p (RelRules rs) =
  concatMap (\(j, r) => ruleRefusals c rows (p ++ [AtKey "arms", AtIndex j]) r) (indexed (neToList rs))
bodyRefusals _ _ p _ = notYet p "a relation expression other than a union of rules"

||| Proof that a query's every node is decided well formed. Decided only by admitPrograms.
export
data Admitted : QueryDesc -> Type where
  MkAdmitted : Admitted q

||| Proof that an update program's every change is decided well formed. Decided only by admitPrograms.
export
data AdmittedUpdate : UpdateProgramDesc -> Type where
  MkAdmittedUpdate : AdmittedUpdate w

||| An admitted query of s: its declaration and its node as admitted. STUB (the node): its rules are held as admitted
||| until N-CONSTR's rule typer (Logical.Typing.typeRules) types them here, once; then this holds the typed rules and no
||| description node.
public export
record AdmittedQuery (s : CheckedSchema) where
  constructor MkAdmittedQuery
  decl : Decl s DeclQuery
  desc : QueryDesc
  0 admitted : Admitted desc

||| An admitted update program of s: its declaration and its node as admitted (the same STUB as AdmittedQuery's).
public export
record AdmittedWrite (s : CheckedSchema) where
  constructor MkAdmittedWrite
  decl : Decl s DeclUpdateProgram
  desc : UpdateProgramDesc
  0 admitted : AdmittedUpdate desc

export
queryDecl : AdmittedQuery s -> Decl s DeclQuery
queryDecl = (.decl)

export
writeDecl : AdmittedWrite s -> Decl s DeclUpdateProgram
writeDecl = (.decl)

||| The claims declarations a program reads: none, exactly, since a program's slice refuses every claim leaf at its node
||| (shapeOf: NotImplemented) and Logical.Build types its terms reading no claim. When the slice
||| admits claim leaves, this is the set of claims its typed rules read, and a binding's ClaimsCovered holds over it.
export
queryClaims : AdmittedQuery s -> List (Decl s DeclClaims)
queryClaims _ = []

export
writeClaims : AdmittedWrite s -> List (Decl s DeclClaims)
writeClaims _ = []

||| A query's path, from its declaration.
export
queryPath : AdmittedQuery s -> DeclPath
queryPath q = declPath q.decl

||| An update program's path, from its declaration.
export
writePath : AdmittedWrite s -> DeclPath
writePath w = declPath w.decl

-- A relation parameter's heading, of a query or an update program alike: each attribute's type well formed, no
-- attribute named twice.
headingRefusals : CheckedSchema -> JsonPath -> NonEmpty AttributeDesc -> Gathered
headingRefusals c p heading =
  concatMap (\(k, a) => paramTypeChecked c (p ++ [AtIndex k, AtKey "type"]) a.type) (indexed (neToList heading))
  <+> refusing (map (\k => refuseAt (p ++ [AtIndex k]) (NotImplemented "a heading naming an attribute twice"))
                    (repeatedNames (map (.name.text) (neToList heading))))

queryRefusals : CheckedSchema -> JsonPath -> QueryDesc -> Gathered
queryRefusals c p q =
  refusing (case q.cardinality of
              One => notYet (p ++ [AtKey "cardinality"]) "a query of exactly one tuple"
              Many => [])
  <+> concatMap (\(j, x) => let at = p ++ [AtKey "params", AtIndex j] in case x.type of
                   ParamScalar t => paramTypeChecked c (at ++ [AtKey "type", AtKey "type"]) t
                   ParamRelation heading => headingRefusals c (at ++ [AtKey "type", AtKey "heading"]) heading
                   ParamPattern => refusing (notYet at "a pattern parameter of a query"))
                (indexed q.params)
  <+> refusing (map (\j => refuseAt (p ++ [AtKey "params", AtIndex j]) (NotImplemented "two parameters of one name"))
                    (repeatedNames (map (.name.text) q.params)))
  <+> refusing (bodyRefusals c (relationParams q.params) (p ++ [AtKey "body"]) q.body)
  where
    relationParams : List ParamDesc -> List String
    relationParams [] = []
    relationParams (MkParam n (ParamRelation _) :: rest) = n.text :: relationParams rest
    relationParams (_ :: rest) = relationParams rest

--------------------------------------------------------------------------------
-- Update programs
--------------------------------------------------------------------------------

-- A required match in one stored relation. Logical.Build decides the binding equalities and their types.
guardRefusals : CheckedSchema -> JsonPath -> List ExprDesc -> List Refusal
guardRefusals _ _ [] = []
guardRefusals c p [ExprSemijoin (SourceRelation src) (b :: bs)] =
  case lookupDecl c DeclRelation src.text of
    Missing => [refuseAt (p ++ [AtIndex 0, AtKey "source"]) (UnknownDeclaration DeclRelation src.text NoNearest)]
    Found r => case definition r of
      DerivedBody _ => notYet p "a guard on a derived relation"
      _ => if all rowField (b :: bs) then [] else notYet p "a guard binding other than a row field"
  where
    rowField : BindingDesc -> Bool
    rowField (MkBinding _ (ExprRow _)) = True
    rowField _ = False
guardRefusals _ p _ = notYet p "a guard other than a single semijoin on row fields"

-- A write may extend its rows with transaction readings. One atom, no filters or
-- bindings, and every input attribute passed through by name keep the input intact.
data InsertInput = Whole | Extended (List String) (List (String, Resolution))

extension : List ProjectedDesc -> Lookup (List String, List (String, Resolution))
extension [] = Found ([], [])
extension (MkProjected n (HeadTerm (ExprAttribute Z a)) :: ps) =
  if a == n then mapLookup (\(ns, ts) => (n.text :: ns, ts)) (extension ps) else Missing
extension (MkProjected n (HeadTerm e) :: ps) = case clockHead e of
  FromTransaction res => mapLookup (\(ns, ts) => (ns, (n.text, res) :: ts)) (extension ps)
  _ => Missing
extension _ = Missing

insertInput : TuplesDesc -> Lookup (Name, InsertInput)
insertInput (TuplesParam n) = Found (n, Whole)
insertInput (TuplesExpr (RelRules (MkNonEmpty (MkRule [MkAtom (SourceRelationParam n) []] [] ps) []))) =
  case extension (neToList ps) of
    Found (ns, clocks@(_ :: _)) =>
      if null (repeatedNames (ns ++ map fst clocks)) then Found (n, Extended ns clocks) else Missing
    _ => Missing
insertInput _ = Missing

-- Which keyed change a change is.
data KeyedChange = UpdateByKeyChange | DeleteByKeyChange

changeRefusals : CheckedSchema -> List ParamDesc -> JsonPath -> ChangeDesc -> Gathered
changeRefusals c params p ch =
  case lookupDecl c DeclRelation ch.relation.text of
    Missing => refusing [refuseAt (p ++ [AtKey "relation"]) (UnknownDeclaration DeclRelation ch.relation.text NoNearest)]
    Found r =>
      refusing (guardRefusals c (p ++ [AtKey "guards"]) ch.guards)
      <+> (case ch.op of
             ChangeInsert => insertRefusals r
             ChangeUpdate => keyedRefusals r UpdateByKeyChange
             ChangeDelete => keyedRefusals r DeleteByKeyChange
             ChangePut => case definition r of
               BaseMutable _ _ =>
                 if not (requiresTarget r ch.guards) then refusing (notYet p "a put without its target's full key in the guard")
                 else if not (null (relationUniques r) && null (inclusionsIn r) && null (inclusionsOut r))
                   then refusing (notYet p "a put with another unique index or an inclusion dependency")
                 else if length (callerWritten r) /= length (neToList (columns r))
                   then refusing (notYet p "a put with a database-filled attribute")
                 else insertRefusals r
               _ => refusing [refuseAt (p ++ [AtKey "relation"]) (RelationNotMutable (declName r))])
  where
    -- The admitted put requires its own target row at the submitted key. Other bindings can
    -- compare any old value with a field of the proposal, with their equality typed by Logical.Build.
    requiresTarget : Decl c DeclRelation -> List ExprDesc -> Bool
    requiresTarget r [ExprSemijoin (SourceRelation src) bs] =
      src == ch.relation && all (\col => any (matches (columnName col)) bs) (neToList (primaryKey r))
      where
        matches : String -> BindingDesc -> Bool
        matches n (MkBinding a (ExprRow f)) = a.text == n && f.text == n
        matches _ _ = False
    requiresTarget _ _ = False
    -- the relation's columns its caller writes (the catalogue's ByCaller role)
    callerWritten : (r : Decl c DeclRelation) -> List (Column c r)
    callerWritten r = filter (\col => case columnRole col of { ByCaller => True; _ => False }) (neToList (columns r))
    -- An update or a delete of a mutable relation (written inside its lock group) by its key: its input a relation
    -- parameter giving every key column, and for an update some of its caller-written columns beside; a closed
    -- (insert-only) relation is never changed but by insert (RelationNotMutable).
    keyedRefusals : Decl c DeclRelation -> KeyedChange -> Gathered
    keyedRefusals r kind = case definition r of
      BaseMutable _ _ => case ch.tuples of
        TuplesExpr _ => refusing (notYet (p ++ [AtKey "tuples"]) "an update or delete of a relation expression")
        TuplesParam n => case findFirst (\q => q.name == n) params of
          Missing => refusing [refuseAt (p ++ [AtKey "tuples"]) (UnknownDeclaration DeclUpdateProgram n.text NoNearest)]
          Found q => case q.type of
            ParamRelation heading =>
              let given = map (\x => (x.name.text, x.type)) (neToList heading)
                  key = map columnName (neToList (primaryKey r))
                  rel = declName r
                  typed = \name, t, col => case paramScalarTy c t of
                    Found ty => refusing (if ty == columnType col then [] else notYet (p ++ [AtKey "tuples"]) "an update or delete of another type")
                    Missing => paramTypeChecked c (p ++ [AtKey "tuples"]) t
              in refusing (concatMap (\k => case lookupAssoc k given of
                                         Found _ => []
                                         Missing => [refuseAt (p ++ [AtKey "tuples"]) (UnknownAttribute rel k NoNearest)]) key)
                 <+> concatMap (\(name, t) => case findFirst (\col => columnName col == name) (neToList (columns r)) of
                       Missing => refusing [refuseAt (p ++ [AtKey "tuples"]) (UnknownAttribute rel name NoNearest)]
                       Found col =>
                         if elem name key then typed name t col
                         else case (kind, columnRole col) of
                           (UpdateByKeyChange, ByCaller) => typed name t col
                           (UpdateByKeyChange, _) => refusing [refuseAt (p ++ [AtKey "tuples"]) (AttributeNotCallerWritten rel name)]
                           (DeleteByKeyChange, _) => refusing (notYet (p ++ [AtKey "tuples"]) "a delete given a column beyond its key"))
                     given
            _ => refusing (notYet (p ++ [AtKey "tuples"]) "an update or delete of a scalar or pattern parameter")
      BaseInsertOnly _ => refusing [refuseAt (p ++ [AtKey "relation"]) (RelationNotMutable (declName r))]
      DerivedBody _ => refusing [refuseAt (p ++ [AtKey "relation"]) (RelationNotMutable (declName r))]

    insertRefusals : Decl c DeclRelation -> Gathered
    insertRefusals r = case insertInput ch.tuples of
      Missing => refusing (notYet (p ++ [AtKey "tuples"]) "an insert other than rows optionally extended by transaction time")
      Found (n, source) => case findFirst (\q => q.name == n) params of
        Missing => refusing [refuseAt (p ++ [AtKey "tuples"]) (UnknownDeclaration DeclUpdateProgram n.text NoNearest)]
        Found q => case q.type of
          ParamRelation heading => case source of
            Whole => check r (neToList heading) []
            Extended names clocks =>
              if not (null ch.guards) then refusing (notYet (p ++ [AtKey "guards"]) "a guard on a projected insert")
              else if sort names == sort (map (.name.text) (neToList heading))
                then check r (neToList heading) clocks
                else refusing (notYet (p ++ [AtKey "tuples"]) "a projection that drops or replaces an input column")
          _ => refusing (notYet (p ++ [AtKey "tuples"]) "an insert of a scalar or pattern parameter")
      where
        check : (r : Decl c DeclRelation) -> List AttributeDesc -> List (String, Resolution) -> Gathered
        check r fields clocks =
            let given = map (\x => (x.name.text, x.type)) fields
                written = callerWritten r
                -- a computed column the input may also give: the write checks the given value against the computed one
                givable = filter (\col => case columnRole col of { ByCaller => True; Computed _ => True; _ => False }) (neToList (columns r))
                rel = declName r
            in concatMap (\(name, t) => case findFirst (\col => columnName col == name) givable of
                            Found col => case paramScalarTy c t of
                              Found ty => refusing (if ty == columnType col then [] else notYet (p ++ [AtKey "tuples"]) "an insert of another type")
                              Missing => paramTypeChecked c (p ++ [AtKey "tuples"]) t
                            Missing => refusing [refuseAt (p ++ [AtKey "tuples"]) (AttributeNotCallerWritten rel name)]) given
               <+> refusing (concatMap (\(name, res) => case findFirst (\col => columnName col == name) written of
                                Found col => if columnType col == sigReturn (scalarSig (FnTime (Epoch res)))
                                  then [] else notYet (p ++ [AtKey "tuples"]) "an insert of another type"
                                Missing => [refuseAt (p ++ [AtKey "tuples"]) (AttributeNotCallerWritten rel name)]) clocks)
               <+> refusing (concatMap (\col => if elem (columnName col) (map fst given ++ map fst clocks) then []
                               else [refuseAt (p ++ [AtKey "tuples"]) (UnknownAttribute rel (columnName col) NoNearest)])
                            written)

writeRefusals : CheckedSchema -> JsonPath -> UpdateProgramDesc -> Gathered
writeRefusals c p w =
  refusing (case w.mode of
              ModeLoad => notYet (p ++ [AtKey "mode"]) "a load"
              ModeCall => [])
  <+> refusing (if null w.reads then [] else notYet (p ++ [AtKey "reads"]) "a read-back")
  <+> refusing (map (\j => refuseAt (p ++ [AtKey "params", AtIndex j]) (NotImplemented "two parameters of one name"))
                    (repeatedNames (map (.name.text) w.params)))
  <+> concatMap (\(j, x) => let at = p ++ [AtKey "params", AtIndex j] in case x.type of
                   ParamRelation heading =>
                     headingRefusals c (at ++ [AtKey "type", AtKey "heading"]) heading
                     <+> refusing (if any (\ch => case insertInput ch.tuples of { Found (n, _) => n == x.name; Missing => False }) (neToList w.changes)
                                     then [] else notYet at "a parameter no change reads")
                   _ => refusing (notYet at "a scalar or pattern parameter of an update program"))
                (indexed w.params)
  <+> concatMap (\(j, ch) => changeRefusals c w.params (p ++ [AtKey "changes", AtIndex j]) ch) (indexed (neToList w.changes))
  <+> refusing (twice (indexed (neToList w.changes)))
  where
    twice : List (Nat, ChangeDesc) -> List Refusal
    twice [] = []
    twice ((j, ch) :: rest) =
      (if any (\(_, o) => o.relation == ch.relation) rest
          then case lookupDecl c DeclRelation ch.relation.text of
                 Found r => [refuseAt (p ++ [AtKey "changes", AtIndex j]) (TwoMembersOneKey (declName r))]
                 Missing => []
          else []) ++ twice rest

--------------------------------------------------------------------------------
-- Admission
--------------------------------------------------------------------------------

||| Every query and update program of s, admitted.
export
record AdmittedPrograms (s : CheckedSchema) where
  constructor MkAdmittedPrograms
  queries : List (AdmittedQuery s)
  writes : List (AdmittedWrite s)

export
admittedQueries : AdmittedPrograms s -> List (AdmittedQuery s)
admittedQueries = (.queries)

export
admittedWrites : AdmittedPrograms s -> List (AdmittedWrite s)
admittedWrites = (.writes)

-- Whether two declarations of a kind are one.
sameDecl : Decl s k -> Decl s k -> Bool
sameDecl a b = case decEqDecl a b of
  Yes _ => True
  No _ => False

||| A declared query's admission, by its declaration.
export
admittedQuery : AdmittedPrograms s -> Decl s DeclQuery -> Lookup (AdmittedQuery s)
admittedQuery ap d = findFirst (\q => sameDecl q.decl d) ap.queries

||| A declared update program's admission, by its declaration.
export
admittedWrite : AdmittedPrograms s -> Decl s DeclUpdateProgram -> Lookup (AdmittedWrite s)
admittedWrite ap d = findFirst (\w => sameDecl w.decl d) ap.writes

||| Every program refusal of s, or its admitted programs: each declared query and update program read once, through its
||| declaration and its node (Admission s: only checkInstallation runs this, before it builds the checked installation).
export
admitPrograms : (s : CheckedSchema) -> Admission s -> Outcome (AdmittedPrograms s)
admitPrograms c adm =
  let qs = declarations c DeclQuery
      ws = declarations c DeclUpdateProgram
      found : Gathered
      found = concatMap (\d => let (p, q) = queryNode adm d in queryRefusals c p q) qs
              <+> concatMap (\d => let (p, w) = updateNode adm d in writeRefusals c p w) ws
  in closeWith found $ Done (MkAdmittedPrograms
               (map (\d => MkAdmittedQuery d (snd (queryNode adm d)) MkAdmitted) qs)
               (map (\d => MkAdmittedWrite d (snd (updateNode adm d)) MkAdmittedUpdate) ws))
