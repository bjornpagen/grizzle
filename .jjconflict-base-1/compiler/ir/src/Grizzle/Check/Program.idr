||| The program checker: each query and update program of a checked schema admitted, every refusal gathered at its
||| node's path under `description`.
|||
||| This is the first slice (the generate spine's). A query is a union of Datalog rules over base and derived relations and its
||| relation parameters, its selection's conjuncts comparisons of attributes, parameters and literals, or semijoins and
||| antijoins over such a source, its projection terms; an update program is a call whose changes insert a relation
||| parameter's tuples, one change a relation. Everything else is refused NotImplemented at its node (an ordering, a
||| nested relation, a recursive rule, a literal as a projection head, an aggregation, `one` cardinality, guards, read-backs, loads), so an admission claims only what it decided. Types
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
                       HeadTerm e => case shapeOf (at ++ [AtKey "value"]) e of
                         LeafShape => []
                         LiteralShape => notYet at "a literal as a projection head"
                         PredicateShape => notYet at "a predicate as a term"
                         Outside rs => rs
                       _ => notYet at "an aggregation")
                    (indexed (neToList r.projection))
  where
    correlated : JsonPath -> SourceDesc -> List BindingDesc -> List Refusal
    correlated at src bs = case sourceRefusals c rows (at ++ [AtKey "source"]) src of
      [] => bindingRefusals (at ++ [AtKey "bindings"]) bs
      rs => rs

bodyRefusals : CheckedSchema -> List String -> JsonPath -> RelationExprDesc -> List Refusal
bodyRefusals c rows p (RelRules (MkNonEmpty r [])) = ruleRefusals c rows (p ++ [AtKey "arms", AtIndex 0]) r
bodyRefusals _ _ p (RelRules _) = notYet (p ++ [AtKey "arms"]) "a union of several rules"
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

||| The claims declarations a program reads. STUB: none until the typed rules carry their claim terms (N-CONSTR's
||| typeRules); a binding's ClaimsCovered then holds over them.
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
headingRefusals : CheckedSchema -> JsonPath -> NonEmpty AttributeDesc -> List Refusal
headingRefusals c p heading =
  concatMap (\(k, a) => paramTypeRefusals c (p ++ [AtIndex k, AtKey "type"]) a.type) (indexed (neToList heading))
  ++ map (\k => refuseAt (p ++ [AtIndex k]) (NotImplemented "a heading naming an attribute twice"))
         (repeatedNames (map (.name.text) (neToList heading)))

queryRefusals : CheckedSchema -> JsonPath -> QueryDesc -> List Refusal
queryRefusals c p q =
  (case q.cardinality of
     One => notYet (p ++ [AtKey "cardinality"]) "a query of exactly one tuple"
     Many => [])
  ++ concatMap (\(j, x) => let at = p ++ [AtKey "params", AtIndex j] in case x.type of
                  ParamScalar t => paramTypeRefusals c (at ++ [AtKey "type", AtKey "type"]) t
                  ParamRelation heading => headingRefusals c (at ++ [AtKey "type", AtKey "heading"]) heading
                  ParamPattern => notYet at "a pattern parameter of a query")
               (indexed q.params)
  ++ map (\j => refuseAt (p ++ [AtKey "params", AtIndex j]) (NotImplemented "two parameters of one name"))
         (repeatedNames (map (.name.text) q.params))
  ++ bodyRefusals c (relationParams q.params) (p ++ [AtKey "body"]) q.body
  where
    relationParams : List ParamDesc -> List String
    relationParams [] = []
    relationParams (MkParam n (ParamRelation _) :: rest) = n.text :: relationParams rest
    relationParams (_ :: rest) = relationParams rest

--------------------------------------------------------------------------------
-- Update programs
--------------------------------------------------------------------------------

changeRefusals : CheckedSchema -> List ParamDesc -> JsonPath -> ChangeDesc -> List Refusal
changeRefusals c params p ch =
  case lookupDecl c DeclRelation ch.relation.text of
    Missing => [refuseAt (p ++ [AtKey "relation"]) (UnknownDeclaration DeclRelation ch.relation.text NoNearest)]
    Found r =>
      (if null ch.guards then [] else notYet (p ++ [AtKey "guards"]) "a change's guards")
      ++ (case ch.op of
            ChangeInsert => insertRefusals r
            _ => notYet (p ++ [AtKey "op"]) "a change other than an insert")
  where
    -- the relation's columns its caller writes (the catalogue's ByCaller role)
    callerWritten : (r : Decl c DeclRelation) -> List (Column c r)
    callerWritten r = filter (\col => case columnRole col of { ByCaller => True; _ => False }) (neToList (columns r))
    insertRefusals : Decl c DeclRelation -> List Refusal
    insertRefusals r = case ch.tuples of
      TuplesExpr _ => notYet (p ++ [AtKey "tuples"]) "an insert of a relation expression"
      TuplesParam n => case findFirst (\q => q.name == n) params of
        Missing => [refuseAt (p ++ [AtKey "tuples"]) (UnknownDeclaration DeclUpdateProgram n.text NoNearest)]
        Found q => case q.type of
          ParamRelation heading =>
            let given = map (\x => (x.name.text, x.type)) (neToList heading)
                written = callerWritten r
                rel = declName r
            in concatMap (\(name, t) => case findFirst (\col => columnName col == name) written of
                            Found col => case paramScalarTy c t of
                              Found ty => if ty == columnType col then [] else notYet (p ++ [AtKey "tuples"]) "an insert of another type"
                              Missing => paramTypeRefusals c (p ++ [AtKey "tuples"]) t
                            Missing => [refuseAt (p ++ [AtKey "tuples"]) (AttributeNotCallerWritten rel name)]) given
               ++ concatMap (\col => case lookupAssoc (columnName col) given of
                               Found _ => []
                               Missing => [refuseAt (p ++ [AtKey "tuples"]) (UnknownAttribute rel (columnName col) NoNearest)])
                            written
          _ => notYet (p ++ [AtKey "tuples"]) "an insert of a scalar or pattern parameter"

writeRefusals : CheckedSchema -> JsonPath -> UpdateProgramDesc -> List Refusal
writeRefusals c p w =
  (case w.mode of
     ModeLoad => notYet (p ++ [AtKey "mode"]) "a load"
     ModeCall => [])
  ++ (if null w.reads then [] else notYet (p ++ [AtKey "reads"]) "a read-back")
  ++ map (\j => refuseAt (p ++ [AtKey "params", AtIndex j]) (NotImplemented "two parameters of one name"))
         (repeatedNames (map (.name.text) w.params))
  ++ concatMap (\(j, x) => let at = p ++ [AtKey "params", AtIndex j] in case x.type of
                  ParamRelation heading =>
                    headingRefusals c (at ++ [AtKey "type", AtKey "heading"]) heading
                    ++ (if any (\ch => case ch.tuples of { TuplesParam n => n == x.name; _ => False }) (neToList w.changes)
                          then [] else notYet at "a parameter no change reads")
                  _ => notYet at "a scalar or pattern parameter of an update program")
               (indexed w.params)
  ++ concatMap (\(j, ch) => changeRefusals c w.params (p ++ [AtKey "changes", AtIndex j]) ch) (indexed (neToList w.changes))
  ++ twice (indexed (neToList w.changes))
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
||| declaration and its node (Admission s: only checkInstallation runs this, before it seals the installation).
export
admitPrograms : (s : CheckedSchema) -> Admission s -> Outcome (AdmittedPrograms s)
admitPrograms c adm =
  let qs = declarations c DeclQuery
      ws = declarations c DeclUpdateProgram
      found : List Refusal
      found = concatMap (\d => let (p, q) = queryNode adm d in queryRefusals c p q) qs
              ++ concatMap (\d => let (p, w) = updateNode adm d in writeRefusals c p w) ws
  in case found of
       (x :: xs) => Refused (MkNonEmpty x xs)
       [] => Done (MkAdmittedPrograms
               (map (\d => MkAdmittedQuery d (snd (queryNode adm d)) MkAdmitted) qs)
               (map (\d => MkAdmittedWrite d (snd (updateNode adm d)) MkAdmittedUpdate) ws))

--------------------------------------------------------------------------------
-- The one typing of a Desc compute
--------------------------------------------------------------------------------

firstRange : List ScalarTy -> Lookup ScalarTy
firstRange [] = Missing
firstRange (TyRange e :: _) = Found e
firstRange (_ :: ts) = firstRange ts

firstSearch : List ScalarTy -> Lookup SearchConfig
firstSearch [] = Missing
firstSearch (TySearch c :: _) = Found c
firstSearch (_ :: ts) = firstSearch ts

firstVector : List ScalarTy -> Lookup Bits32
firstVector [] = Missing
firstVector (TyVector d :: _) = Found d
firstVector (_ :: ts) = firstVector ts

-- The registry's function a Desc compute names, chosen by its argument types (not yet checked against them).
candidate : ComputeFn -> List ScalarTy -> Lookup ScalarFn
candidate fn args =
  let first = headLookup args in
  case fn of
    FnAdd => arith Add first
    FnSub => arith Sub first
    FnMul => arith Mul first
    FnDiv => arith Div first
    FnMod => arith Mod first
    FnNeg => arith Neg first
    FnQuot => arith Quot first
    FnAbs => arith Abs first
    FnSign => arith Sign first
    FnRound => arith Round first
    FnTrunc => arith Trunc first
    FnCeil => arith Ceil first
    FnFloor => arith Floor first
    FnGcd => arith Gcd first
    FnLcm => arith Lcm first
    FnPower => arith Power first
    FnSqrt => arith Sqrt first
    FnWidthBucket => arith WidthBucket first
    FnMinScale => arith MinScale first
    Desc.Ast.FnLeast => case first of { Found t => Found (Scalar.Registry.FnLeast t); Missing => Missing }
    Desc.Ast.FnGreatest => case first of { Found t => Found (Scalar.Registry.FnGreatest t); Missing => Missing }
    FnLower => range Lower
    FnUpper => range Upper
    FnWidth => range Width
    FnPointIn => range PointIn
    FnAllen => range Allen
    FnCharLength => Found (FnText CharLength)
    FnOctetLength => Found (FnText OctetLength)
    FnUtf16Length => Found (FnText Utf16Length)
    FnConcat => Found (FnText Concat)
    FnStartsWith => Found (FnText StartsWith)
    FnEndsWith => Found (FnText EndsWith)
    FnContains => Found (FnText Contains)
    FnMatches => Found (FnText Matches)
    FnTranslate => Found (FnText Translate)
    FnLowerAscii => Found (FnText LowerAscii)
    FnLowercase => Found (FnText Lowercase)
    FnCollapse => Found (FnText Collapse)
    FnResolveReference => Found (FnText ResolveReference)
    FnCutBefore => Found (FnText CutBefore)
    FnCutFrom => Found (FnText CutFrom)
    FnTrim => Found (FnText Trim)
    FnReplace => Found (FnText Replace)
    FnIsXsdPattern => Found (FnText IsXsdPattern)
    FnParseFloat8 => Found (FnText ParseFloat8)
    FnParseNumeric => Found (FnText ParseNumeric)
    FnUtf8Text => Found (FnText Utf8Text)
    FnFromBase64 => Found (FnText FromBase64)
    FnSha256 => case first of
      Found TyText => Found (FnText Sha256Text)
      _ => Found (FnText Sha256Bytes)
    FnTextDocument => search TextDocument
    FnWebsearchMatches => search WebsearchMatches
    FnPlainMatches => search PlainMatches
    FnWebsearchRank => search WebsearchRank
    FnPlainRank => search PlainRank
    FnWebsearchRankCd => search WebsearchRankCd
    FnPlainRankCd => search PlainRankCd
    FnUnion => set Union
    FnIntersection => set Intersection
    FnDifference => set Difference
    FnCardinality => set Cardinality
    FnSubset => set Subset
    FnDisjoint => set Disjoint
    Desc.Ast.FnSingleton => case first of
      Found (TyEnum q o) => Found (FnSingleton q o)
      _ => Missing
    FnNetWithin => net NetWithin
    FnNetStrictlyWithin => net NetStrictlyWithin
    FnNetContains => net NetContains
    FnNetStrictlyContains => net NetStrictlyContains
    FnNetOverlaps => net NetOverlaps
    FnWall => Found (FnTime Wall)
    FnEpochDay => Found (FnTime EpochDay)
    FnDateOfEpochDay => Found (FnTime DateOfEpochDay)
    Desc.Ast.FnFloatBits => Found Scalar.Registry.FnFloatBits
    Desc.Ast.FnCosineDistance => case firstVector args of
      Found d => Found (Scalar.Registry.FnCosineDistance d)
      Missing => Missing
    FnPlusMillis => Missing
    FnUtcHour => Missing
    FnFramedSha256 => Missing
    FnShard => Missing
  where
    arith : ArithOp -> Lookup ScalarTy -> Lookup ScalarFn
    arith op (Found t) = Found (FnArith op t)
    arith _ Missing = Missing

    range : RangeOp -> Lookup ScalarFn
    range op = case firstRange args of
      Found TyInt4 => Found (FnRange op EndInt4)
      Found TyInt8 => Found (FnRange op EndInt8)
      Found (TyNumeric _) => Found (FnRange op EndNumeric)
      Found TyDate => Found (FnRange op EndDate)
      Found TyTimestamp => Found (FnRange op EndTimestamp)
      _ => Missing

    search : SearchOp -> Lookup ScalarFn
    search op = case firstSearch args of
      Found c => Found (FnSearch op c)
      Missing => Missing

    -- A set function over the enumeration of its first argument.
    set : SetOp -> Lookup ScalarFn
    set op = case args of
      (TySet q :: _) => Found (FnSet op q)
      _ => Missing

    netTy : ScalarTy -> Lookup NetTy
    netTy TyInet = Found NetInet
    netTy TyCidr = Found NetCidr
    netTy _ = Missing

    net : NetOp -> Lookup ScalarFn
    net op = case args of
      [l, r] => case (netTy l, netTy r) of
        (Found a, Found b) => Found (FnNet op a b)
        _ => Missing
      _ => Missing

||| The registry's function a Desc compute applies to arguments of these types, or Missing when the registry has none
||| for them (the checker refuses it at the compute's node). The one typing of a Desc compute.
export
resolveCompute : ComputeFn -> List ScalarTy -> Lookup ScalarFn
resolveCompute fn args = case candidate fn args of
  Found f => if paramList (scalarSig f) == args then Found f else Missing
  Missing => Missing
