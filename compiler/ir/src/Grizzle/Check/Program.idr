||| The program checker: each query and update program of a checked schema admitted, every refusal gathered at its
||| node's path under `description`.
|||
||| This is the first slice (the generate spine's). A query is a union of Datalog rules over base and derived
||| relations, its selection's conjuncts comparisons of attributes and parameters of one type, its projection terms;
||| an update program is a call whose changes insert a relation parameter's tuples, one change a relation. Everything
||| else is refused NotImplemented at its node (an ordering, a nested relation, a recursive rule, a literal's typing,
||| an aggregation, `one` cardinality, guards, read-backs, loads), so an admission claims only what it decided.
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
-- Expressions of a rule: typed, or refused
--------------------------------------------------------------------------------

-- A type whose `=` is its btree equality: a scalar, a numeric, a text, a refinement type or an enumerated type.
plainEquality : TypeDesc -> Bool
plainEquality (TypeScalar _) = True
plainEquality (TypeNumeric _) = True
plainEquality (TypeText _ _) = True
plainEquality (TypeRefinement _) = True
plainEquality (TypeEnum _ _) = True
plainEquality _ = False

repeatedNames : List String -> List Nat
repeatedNames xs = map fst (filter (\(j, x) => elem x (take j xs)) (indexed xs))

||| What an expression of the slice is: a term of a type, a predicate, or refused (its refusals).
data Typed : Type where
  Term : TypeDesc -> Typed
  Predicate : Typed
  Untyped : List Refusal -> Typed

refusalsOf : Typed -> List Refusal
refusalsOf (Untyped rs) = rs
refusalsOf _ = []

||| What a rule's expressions may name: its atoms' headings, in order, and the program's parameters.
record RuleEnv where
  constructor MkRuleEnv
  atoms : List (QualName, List (String, TypeDesc))
  params : List ParamDesc

mutual
  typeOf : RuleEnv -> JsonPath -> ExprDesc -> Typed
  typeOf sc p (ExprAttribute i a) = case indexList i sc.atoms of
    Missing => Untyped (notYet p "an attribute of an atom the rule does not hold")
    Found (rel, heading) => case lookupAssoc a.text heading of
      Found t => Term t
      Missing => Untyped [refuseAt p (UnknownAttribute rel a.text NoNearest)]
  typeOf sc p (ExprParam n) = case findFirst (\q => q.name == n) sc.params of
    Found q => case q.type of
      ParamScalar t => Term t
      _ => Untyped (notYet p "a relation or pattern parameter as a term")
    Missing => Untyped [refuseAt p (UnknownDeclaration DeclQuery n.text NoNearest)]
  typeOf sc p (ExprCompare op l r) = case (typeOf sc (p ++ [AtKey "left"]) l, typeOf sc (p ++ [AtKey "right"]) r) of
    (Term a, Term b) =>
      if not (typeEq a b) then Untyped (notYet p "a comparison of two types")
      else case op of
        CompareEq => if plainEquality a then Predicate else Untyped (notYet p "an equality of this type")
        CompareNe => if plainEquality a then Predicate else Untyped (notYet p "an equality of this type")
        _ => Untyped (notYet p "an ordering comparison")
    (x, y) => Untyped (refusalsOf x ++ refusalsOf y ++ (case (x, y) of
                (Untyped _, _) => []
                (_, Untyped _) => []
                _ => notYet p "a comparison of predicates"))
  typeOf sc p (ExprAnd (MkNonEmpty a as)) = conjunction sc (p ++ [AtKey "args"]) 0 a as
  typeOf sc p (ExprOr (MkNonEmpty a as)) = conjunction sc (p ++ [AtKey "args"]) 0 a as
  typeOf sc p (ExprNot a) = case typeOf sc (p ++ [AtKey "arg"]) a of
    Predicate => Predicate
    Untyped rs => Untyped rs
    Term _ => Untyped (notYet p "a negation of a term")
  typeOf _ p _ = Untyped (notYet p "this expression")

  conjunction : RuleEnv -> JsonPath -> Nat -> ExprDesc -> List ExprDesc -> Typed
  conjunction sc p j e [] = conjunct (typeOf sc (p ++ [AtIndex j]) e) (p ++ [AtIndex j]) Predicate
  conjunction sc p j e (x :: xs) = conjunct (typeOf sc (p ++ [AtIndex j]) e) (p ++ [AtIndex j]) (conjunction sc p (S j) x xs)

  conjunct : Typed -> JsonPath -> Typed -> Typed
  conjunct Predicate _ Predicate = Predicate
  conjunct (Term _) at r = Untyped (notYet at "a term as a conjunct" ++ refusalsOf r)
  conjunct x _ r = Untyped (refusalsOf x ++ refusalsOf r)

asPredicate : Typed -> JsonPath -> List Refusal
asPredicate Predicate _ = []
asPredicate (Term _) p = notYet p "a term as a predicate"
asPredicate (Untyped rs) _ = rs

--------------------------------------------------------------------------------
-- Rules and queries
--------------------------------------------------------------------------------

atomEnv : CheckedSchema -> JsonPath -> List (Nat, AtomDesc) -> (List (QualName, List (String, TypeDesc)), List Refusal)
atomEnv _ _ [] = ([], [])
atomEnv c p ((j, a) :: rest) =
  let (more, rs) = atomEnv c p rest
      at = p ++ [AtIndex j, AtKey "source"]
  in case a.source of
       SourceRelation n => case relationNamed c n.text of
         Found (q, r) => ((q, headingOf r) :: more, rs)
         Missing => (more, refuseAt at (UnknownDeclaration DeclRelation n.text NoNearest) :: rs)
       _ => (more, notYet at "an atom over a query, a parameter, the rule itself or a function" ++ rs)

bindingRefusals : RuleEnv -> JsonPath -> Nat -> List BindingDesc -> List Refusal
bindingRefusals sc p i bs = concatMap check (indexed bs)
  where
    check : (Nat, BindingDesc) -> List Refusal
    check (k, MkBinding a v) =
      let at = p ++ [AtIndex k] in
      case typeOf sc (at ++ [AtKey "value"]) v of
        Term t => case typeOf sc at (ExprAttribute i a) of
          Term u => if typeEq t u then [] else notYet at "a binding of two types"
          x => refusalsOf x
        x => refusalsOf x ++ notYet at "a binding to a predicate"

ruleRefusals : CheckedSchema -> List ParamDesc -> JsonPath -> RuleDesc -> List Refusal
ruleRefusals c params p r =
  let (envAtoms, atomRefusals) = atomEnv c (p ++ [AtKey "atoms"]) (indexed r.atoms)
      sc = MkRuleEnv envAtoms params
  in if not (null atomRefusals) then atomRefusals
     else concatMap (\(i, a) => bindingRefusals sc (p ++ [AtKey "atoms", AtIndex i, AtKey "bindings"]) i a.bindings)
                    (indexed r.atoms)
          ++ concatMap (\(j, e) => let at = p ++ [AtKey "selection", AtIndex j] in asPredicate (typeOf sc at e) at)
                       (indexed r.selection)
          ++ map (\j => refuseAt (p ++ [AtKey "projection", AtIndex j]) (NotImplemented "a projection naming an attribute twice"))
                 (repeatedNames (map (.name.text) (neToList r.projection)))
          ++ concatMap (\(j, h) => let at = p ++ [AtKey "projection", AtIndex j, AtKey "head"] in case h.head of
                          HeadTerm e => case typeOf sc (at ++ [AtKey "value"]) e of
                            Term _ => []
                            x => refusalsOf x ++ (case x of { Predicate => notYet at "a predicate as a term"; _ => [] })
                          _ => notYet at "an aggregation")
                       (indexed (neToList r.projection))

bodyRefusals : CheckedSchema -> List ParamDesc -> JsonPath -> RelationExprDesc -> List Refusal
bodyRefusals c params p (RelRules (MkNonEmpty r [])) = ruleRefusals c params (p ++ [AtKey "arms", AtIndex 0]) r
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

public export
record AdmittedQuery where
  constructor MkAdmittedQuery
  path : DeclPath
  desc : QueryDesc
  0 admitted : Admitted desc

public export
record AdmittedWrite where
  constructor MkAdmittedWrite
  path : DeclPath
  desc : UpdateProgramDesc
  0 admitted : AdmittedUpdate desc

queryRefusals : CheckedSchema -> JsonPath -> QueryDesc -> List Refusal
queryRefusals c p q =
  (case q.cardinality of
     One => notYet (p ++ [AtKey "cardinality"]) "a query of exactly one tuple"
     Many => [])
  ++ concatMap (\(j, x) => case x.type of
                  ParamScalar t => typeRefusalsIn c (p ++ [AtKey "params", AtIndex j, AtKey "type", AtKey "type"]) t
                  _ => notYet (p ++ [AtKey "params", AtIndex j]) "a relation or pattern parameter of a query")
               (indexed q.params)
  ++ map (\j => refuseAt (p ++ [AtKey "params", AtIndex j]) (NotImplemented "two parameters of one name"))
         (repeatedNames (map (.name.text) q.params))
  ++ bodyRefusals c q.params (p ++ [AtKey "body"]) q.body

--------------------------------------------------------------------------------
-- Update programs
--------------------------------------------------------------------------------

changeRefusals : CheckedSchema -> List ParamDesc -> JsonPath -> ChangeDesc -> List Refusal
changeRefusals c params p ch =
  case relationNamed c ch.relation.text of
    Missing => [refuseAt (p ++ [AtKey "relation"]) (UnknownDeclaration DeclRelation ch.relation.text NoNearest)]
    Found (rel, r) => case r.definition of
      DefinitionDerived _ _ => [refuseAt (p ++ [AtKey "relation"]) (RelationNotMutable rel)]
      DefinitionBase _ attrs =>
        (if null ch.guards then [] else notYet (p ++ [AtKey "guards"]) "a change's guards")
        ++ (case ch.op of
              ChangeInsert => insertRefusals rel (neToList attrs)
              _ => notYet (p ++ [AtKey "op"]) "a change other than an insert")
  where
    insertRefusals : QualName -> List BaseAttributeDesc -> List Refusal
    insertRefusals rel attrs = case ch.tuples of
      TuplesExpr _ => notYet (p ++ [AtKey "tuples"]) "an insert of a relation expression"
      TuplesParam n => case findFirst (\q => q.name == n) params of
        Missing => [refuseAt (p ++ [AtKey "tuples"]) (UnknownDeclaration DeclUpdateProgram n.text NoNearest)]
        Found q => case q.type of
          ParamRelation heading =>
            let given = map (\a => (a.name.text, a.type)) (neToList heading)
                written = filter (\a => case a.writing of { WritingCaller => True; _ => False }) attrs
            in concatMap (\(name, t) => case findFirst (\a => a.name.text == name) written of
                            Found a => if typeEq a.type t then [] else notYet (p ++ [AtKey "tuples"]) "an insert of another type"
                            Missing => [refuseAt (p ++ [AtKey "tuples"]) (AttributeNotCallerWritten rel name)]) given
               ++ concatMap (\a => case lookupAssoc a.name.text given of
                               Found _ => []
                               Missing => [refuseAt (p ++ [AtKey "tuples"]) (UnknownAttribute rel a.name.text NoNearest)])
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
                    map (\k => refuseAt (at ++ [AtKey "type", AtKey "heading", AtIndex k]) (NotImplemented "a heading naming an attribute twice"))
                        (repeatedNames (map (.name.text) (neToList heading)))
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
          then case relationNamed c ch.relation.text of
                 Found (rel, _) => [refuseAt (p ++ [AtKey "changes", AtIndex j]) (TwoMembersOneKey rel)]
                 Missing => []
          else []) ++ twice rest

--------------------------------------------------------------------------------
-- Admission
--------------------------------------------------------------------------------

||| Every query and update program of a checked schema, admitted.
export
record AdmittedPrograms where
  constructor MkAdmittedPrograms
  queries : List AdmittedQuery
  writes : List AdmittedWrite

export
admittedQueries : AdmittedPrograms -> List AdmittedQuery
admittedQueries = (.queries)

export
admittedWrites : AdmittedPrograms -> List AdmittedWrite
admittedWrites = (.writes)

||| Every program refusal of the schema, or its admitted programs.
export
admitPrograms : CheckedSchema -> Outcome AdmittedPrograms
admitPrograms c =
  let layers = indexed (neToList (checkedDesc c).schemas)
      qs : List (SchemaName, JsonPath, QueryDesc)
      qs = concatMap (\(i, s) => map (\(j, q) => (MkSchemaName s.name.text, [AtKey "schemas", AtIndex i, AtKey "queries", AtIndex j], q))
                                     (indexed s.queries)) layers
      ws : List (SchemaName, JsonPath, UpdateProgramDesc)
      ws = concatMap (\(i, s) => map (\(j, w) => (MkSchemaName s.name.text, [AtKey "schemas", AtIndex i, AtKey "updatePrograms", AtIndex j], w))
                                     (indexed s.updatePrograms)) layers
      found : List Refusal
      found = concatMap (\(_, p, q) => queryRefusals c p q) qs ++ concatMap (\(_, p, w) => writeRefusals c p w) ws
  in case found of
       (x :: xs) => Refused (MkNonEmpty x xs)
       [] => Done (MkAdmittedPrograms
               (map (\(l, _, q) => MkAdmittedQuery (MkDeclPath DeclQuery (MkQualName l q.name.text)) q MkAdmitted) qs)
               (map (\(l, _, w) => MkAdmittedWrite (MkDeclPath DeclUpdateProgram (MkQualName l w.name.text)) w MkAdmittedUpdate) ws))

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
