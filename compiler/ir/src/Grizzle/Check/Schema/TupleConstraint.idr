||| Tuple constraints and the row-local predicate. Owner N-CONSTR.
|||
||| A row-local predicate reads one row of one relation, literals and built-in functions of them, so PostgreSQL decides
||| it from that row alone. A tuple constraint's predicate over a base relation is one (its table CHECK, which
||| Check.Schema admits itself); so is each conjunct of a constraint side's selection (Check.Schema.Side), the rows of
||| its relation the side names. `rowLocalRefusals` decides it at the description: every term it reads is an attribute
||| of the row, a literal, or a built-in function of those (Logical.Build refuses a stable one once the terms are
||| typed); each other term is refused at its node, naming what it reads, and an attribute the row does not hold is
||| refused as unknown. `rowPredicate` mints a RowPredicate only from a term it admits.
|||
||| Contract with Check.Schema: `checkDerivedTuple` is called for every tuple constraint whose relation is derived,
||| `at` the rule's `relation` node (`rule` is the rule's own node); an Accepted DerivedTuple is stored in the checked
||| schema (Check.Schema.derivedTuples, by the constraint's path).
module Grizzle.Check.Schema.TupleConstraint

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Check.Schema.Verdict
import Grizzle.Check.Schema.DerivedKey

%default total

-- An attribute the predicate reads: one its row holds.
rowAttribute : QualName -> List String -> JsonPath -> Name -> List Refusal
rowAttribute rel hd p a = if elem a.text hd then [] else [refuseAt (p ++ [AtKey "attribute"]) (UnknownAttribute rel a.text NoNearest)]

-- The relation a source reads, by name (`self` is the constraint's own relation).
sourceName : QualName -> SourceDesc -> String
sourceName _ (SourceRelation n) = n.text
sourceName _ (SourceQuery n _) = n.text
sourceName _ (SourceRelationParam n) = n.text
sourceName rel SourceSelf = rel.name
sourceName _ (SourceCall n _) = n.text

mutual
  ||| The refusals of a predicate that is not row-local over `rel`'s row of attributes `heading`, each at its node and
  ||| naming the constraint `c` it belongs to; none when it is row-local.
  export
  rowLocalRefusals : (c : QualName) -> (rel : QualName) -> (heading : List String) -> JsonPath -> ExprDesc
                  -> List Refusal
  rowLocalRefusals c rel hd p (ExprField a) = rowAttribute rel hd p a
  rowLocalRefusals c rel hd p (ExprRow a) = rowAttribute rel hd p a
  rowLocalRefusals c rel hd p (ExprLiteral _) = []
  rowLocalRefusals c rel hd p (ExprParam _) = [refuseAt p (TupleNotRowLocal c ReadsParameter)]
  rowLocalRefusals c rel hd p (ExprClaim _ _) = [refuseAt p (TupleNotRowLocal c ReadsClaim)]
  rowLocalRefusals c rel hd p ExprTransactionTime = [refuseAt p (TupleNotRowLocal c ReadsTransactionTime)]
  rowLocalRefusals c rel hd p (ExprAttribute _ _) = [refuseAt p (TupleNotRowLocal c ReadsRuleTerm)]
  rowLocalRefusals c rel hd p (ExprOuter _) = [refuseAt p (TupleNotRowLocal c ReadsRuleTerm)]
  rowLocalRefusals c rel hd p ExprValue = [refuseAt p (TupleNotRowLocal c ReadsForeignContext)]
  rowLocalRefusals c rel hd p (ExprInput _) = [refuseAt p (TupleNotRowLocal c ReadsForeignContext)]
  rowLocalRefusals c rel hd p (ExprOutput _) = [refuseAt p (TupleNotRowLocal c ReadsForeignContext)]
  rowLocalRefusals c rel hd p ExprElement = [refuseAt p (TupleNotRowLocal c ReadsForeignContext)]
  rowLocalRefusals c rel hd p (ExprElementAttribute _) = [refuseAt p (TupleNotRowLocal c ReadsForeignContext)]
  rowLocalRefusals c rel hd p (ExprCall f _) = [refuseAt p (TupleNotRowLocal c (CallsFunction f.text))]
  rowLocalRefusals c rel hd p (ExprSemijoin src _) = [refuseAt p (TupleNotRowLocal c (ReadsRelation (sourceName rel src)))]
  rowLocalRefusals c rel hd p (ExprAntijoin src _) = [refuseAt p (TupleNotRowLocal c (ReadsRelation (sourceName rel src)))]
  rowLocalRefusals c rel hd p (ExprCompute _ args) = rowLocalList c rel hd (p ++ [AtKey "args"]) 0 args
  rowLocalRefusals c rel hd p (ExprCompare _ l r) =
    rowLocalRefusals c rel hd (p ++ [AtKey "left"]) l ++ rowLocalRefusals c rel hd (p ++ [AtKey "right"]) r
  rowLocalRefusals c rel hd p (ExprAnd (MkNonEmpty x xs)) =
    rowLocalRefusals c rel hd (p ++ [AtKey "args", AtIndex 0]) x ++ rowLocalList c rel hd (p ++ [AtKey "args"]) 1 xs
  rowLocalRefusals c rel hd p (ExprOr (MkNonEmpty x xs)) =
    rowLocalRefusals c rel hd (p ++ [AtKey "args", AtIndex 0]) x ++ rowLocalList c rel hd (p ++ [AtKey "args"]) 1 xs
  rowLocalRefusals c rel hd p (ExprNot x) = rowLocalRefusals c rel hd (p ++ [AtKey "arg"]) x
  rowLocalRefusals c rel hd p (ExprCond x a b) =
    rowLocalRefusals c rel hd (p ++ [AtKey "pred"]) x ++ rowLocalRefusals c rel hd (p ++ [AtKey "whenTrue"]) a
      ++ rowLocalRefusals c rel hd (p ++ [AtKey "whenFalse"]) b
  rowLocalRefusals c rel hd p (ExprBetween x lo hi) =
    rowLocalRefusals c rel hd (p ++ [AtKey "arg"]) x ++ rowLocalRefusals c rel hd (p ++ [AtKey "low"]) lo
      ++ rowLocalRefusals c rel hd (p ++ [AtKey "high"]) hi
  rowLocalRefusals c rel hd p (ExprIn x _) = rowLocalRefusals c rel hd (p ++ [AtKey "arg"]) x
  rowLocalRefusals c rel hd p (ExprCast _ x) = rowLocalRefusals c rel hd (p ++ [AtKey "arg"]) x
  rowLocalRefusals c rel hd p (ExprConstantAt _ _ (MkNonEmpty x xs)) =
    rowLocalRefusals c rel hd (p ++ [AtKey "key", AtIndex 0]) x ++ rowLocalList c rel hd (p ++ [AtKey "key"]) 1 xs
  rowLocalRefusals c rel hd p (ExprConstantHas _ (MkNonEmpty x xs)) =
    rowLocalRefusals c rel hd (p ++ [AtKey "key", AtIndex 0]) x ++ rowLocalList c rel hd (p ++ [AtKey "key"]) 1 xs
  rowLocalRefusals c rel hd p (ExprSumTag x) = rowLocalRefusals c rel hd (p ++ [AtKey "arg"]) x
  rowLocalRefusals c rel hd p (ExprSumAttribute x _ _) = rowLocalRefusals c rel hd (p ++ [AtKey "arg"]) x
  rowLocalRefusals c rel hd p (ExprSumMake _ _ args) = rowLocalArgs c rel hd (p ++ [AtKey "attributes"]) 0 args
  rowLocalRefusals c rel hd p (ExprCases x (MkNonEmpty a as)) =
    rowLocalRefusals c rel hd (p ++ [AtKey "subject"]) x ++ rowLocalArm c rel hd (p ++ [AtKey "arms"]) 0 a
      ++ rowLocalArms c rel hd (p ++ [AtKey "arms"]) 1 as

  rowLocalList : QualName -> QualName -> List String -> JsonPath -> Nat -> List ExprDesc -> List Refusal
  rowLocalList _ _ _ _ _ [] = []
  rowLocalList c rel hd p i (x :: xs) = rowLocalRefusals c rel hd (p ++ [AtIndex i]) x ++ rowLocalList c rel hd p (S i) xs

  rowLocalArgs : QualName -> QualName -> List String -> JsonPath -> Nat -> List ArgumentDesc -> List Refusal
  rowLocalArgs _ _ _ _ _ [] = []
  rowLocalArgs c rel hd p i (MkArgument _ v :: xs) =
    rowLocalRefusals c rel hd (p ++ [AtIndex i, AtKey "value"]) v ++ rowLocalArgs c rel hd p (S i) xs

  rowLocalArms : QualName -> QualName -> List String -> JsonPath -> Nat -> List CaseArmDesc -> List Refusal
  rowLocalArms _ _ _ _ _ [] = []
  rowLocalArms c rel hd p i (x :: xs) = rowLocalArm c rel hd p i x ++ rowLocalArms c rel hd p (S i) xs

  rowLocalArm : QualName -> QualName -> List String -> JsonPath -> Nat -> CaseArmDesc -> List Refusal
  rowLocalArm c rel hd p i (MkCaseArm _ v) = rowLocalRefusals c rel hd (p ++ [AtIndex i, AtKey "value"]) v

mutual
  -- Every attribute of the row a term reads, in read order, repeats kept.
  readsOf : ExprDesc -> List String
  readsOf (ExprField a) = [a.text]
  readsOf (ExprRow a) = [a.text]
  readsOf (ExprCompute _ args) = readsList args
  readsOf (ExprCompare _ l r) = readsOf l ++ readsOf r
  readsOf (ExprAnd (MkNonEmpty x xs)) = readsOf x ++ readsList xs
  readsOf (ExprOr (MkNonEmpty x xs)) = readsOf x ++ readsList xs
  readsOf (ExprNot x) = readsOf x
  readsOf (ExprCond x a b) = readsOf x ++ readsOf a ++ readsOf b
  readsOf (ExprBetween x lo hi) = readsOf x ++ readsOf lo ++ readsOf hi
  readsOf (ExprIn x _) = readsOf x
  readsOf (ExprCast _ x) = readsOf x
  readsOf (ExprConstantAt _ _ (MkNonEmpty x xs)) = readsOf x ++ readsList xs
  readsOf (ExprConstantHas _ (MkNonEmpty x xs)) = readsOf x ++ readsList xs
  readsOf (ExprSumTag x) = readsOf x
  readsOf (ExprSumAttribute x _ _) = readsOf x
  readsOf (ExprSumMake _ _ args) = readsArgs args
  readsOf (ExprCases x (MkNonEmpty a as)) = readsOf x ++ readsArm a ++ readsArms as
  readsOf (ExprLiteral _) = []
  -- the terms below are no row's attribute (rowLocalRefusals refuses each but ExprCall's arguments)
  readsOf (ExprAttribute _ _) = []
  readsOf (ExprOuter _) = []
  readsOf (ExprParam _) = []
  readsOf (ExprClaim _ _) = []
  readsOf ExprValue = []
  readsOf (ExprInput _) = []
  readsOf (ExprOutput _) = []
  readsOf ExprElement = []
  readsOf (ExprElementAttribute _) = []
  readsOf ExprTransactionTime = []
  readsOf (ExprSemijoin _ _) = []
  readsOf (ExprAntijoin _ _) = []
  readsOf (ExprCall _ _) = []

  readsList : List ExprDesc -> List String
  readsList [] = []
  readsList (x :: xs) = readsOf x ++ readsList xs

  readsArgs : List ArgumentDesc -> List String
  readsArgs [] = []
  readsArgs (MkArgument _ v :: xs) = readsOf v ++ readsArgs xs

  readsArm : CaseArmDesc -> List String
  readsArm (MkCaseArm _ v) = readsOf v

  readsArms : List CaseArmDesc -> List String
  readsArms [] = []
  readsArms (x :: xs) = readsArm x ++ readsArms xs

||| A row-local predicate over one relation's row: its term, and the attributes of the row it reads, each once, in
||| first-read order. Built only by `rowPredicate`, so its term is row-local (rowLocalRefusals admitted it).
export
record RowPredicate where
  constructor MkRowPredicate
  term : ExprDesc
  reads : List String

||| The predicate's term, as the description states it.
export
rowTerm : RowPredicate -> ExprDesc
rowTerm = (.term)

||| The attributes of its row the predicate reads.
export
rowReads : RowPredicate -> List String
rowReads = (.reads)

public export
data RowPredicateCheck = IsRowPredicate RowPredicate | NotRowLocal (NonEmpty Refusal)

||| The term as a row-local predicate of constraint `c` over `rel`'s row of attributes `heading`, or its refusals.
export
rowPredicate : (c : QualName) -> (rel : QualName) -> (heading : List String) -> JsonPath -> ExprDesc -> RowPredicateCheck
rowPredicate c rel hd p e = case rowLocalRefusals c rel hd p e of
  [] => IsRowPredicate (MkRowPredicate e (nub (readsOf e)))
  (r :: rs) => NotRowLocal (MkNonEmpty r rs)

------------------------------------------------------------------------------------------------------------------------
-- Tuple constraints over derived relations, proved over their bodies
------------------------------------------------------------------------------------------------------------------------

-- A literal's value where its spelling decides it: a text, an integer, a boolean.
data Val = VText String | VInteger Integer | VBoolean Bool

-- A term's value, or Unknown where the description alone does not decide it.
data Ev = Is Val | Unknown

valOf : ValueDesc -> Ev
valOf (ValueText t) = Is (VText t)
valOf (ValueInteger i) = Is (VInteger (cast i.text))
valOf (ValueBoolean b) = Is (VBoolean b)
valOf _ = Unknown

-- Two values compared: integers by their order, texts and booleans by equality alone (a text's order is its type's:
-- an enumeration orders by its declaration, so only equality is decided).
compareVals : CompareOp -> Val -> Val -> Ev
compareVals op (VInteger a) (VInteger b) = Is (VBoolean (case op of
  CompareEq => a == b
  CompareNe => a /= b
  CompareLt => a < b
  CompareLe => a <= b
  CompareGt => a > b
  CompareGe => a >= b))
compareVals CompareEq (VText a) (VText b) = Is (VBoolean (a == b))
compareVals CompareNe (VText a) (VText b) = Is (VBoolean (a /= b))
compareVals CompareEq (VBoolean a) (VBoolean b) = Is (VBoolean (a == b))
compareVals CompareNe (VBoolean a) (VBoolean b) = Is (VBoolean (a /= b))
compareVals _ _ _ = Unknown

-- Where a term reads: a row of a relation (by attribute), or an arm's atoms (by atom and attribute).
record Env where
  constructor MkEnv
  field : String -> Ev
  attribute : Var -> Ev
  -- the two terms read one attribute (decides an equality or an order without its value)
  same : ExprDesc -> ExprDesc -> Bool

mutual
  -- A term's value under `env`: literals, attributes, comparisons, the connectives, integer sums and differences.
  evalAt : Env -> ExprDesc -> Ev
  evalAt env (ExprField a) = env.field a.text
  evalAt env (ExprRow a) = env.field a.text
  evalAt env (ExprAttribute i a) = env.attribute (i.value, a.text)
  evalAt _ (ExprLiteral v) = valOf v
  evalAt env (ExprCompare op l r) =
    if env.same l r
      then Is (VBoolean (case op of { CompareEq => True; CompareLe => True; CompareGe => True; _ => False }))
      else case (evalAt env l, evalAt env r) of
        (Is a, Is b) => compareVals op a b
        _ => Unknown
  evalAt env (ExprAnd (MkNonEmpty x xs)) = conj (evalAt env x :: evalsAt env xs)
  evalAt env (ExprOr (MkNonEmpty x xs)) = disj (evalAt env x :: evalsAt env xs)
  evalAt env (ExprNot x) = case evalAt env x of
    Is (VBoolean b) => Is (VBoolean (not b))
    _ => Unknown
  evalAt env (ExprIn x vs) = case evalAt env x of
    Is a => disj (map (\v => case valOf v of { Is b => compareVals CompareEq a b; Unknown => Unknown }) (neToList vs))
    Unknown => Unknown
  evalAt env (ExprCompute FnAdd [l, r]) = case (evalAt env l, evalAt env r) of
    (Is (VInteger a), Is (VInteger b)) => Is (VInteger (a + b))
    _ => Unknown
  evalAt env (ExprCompute FnSub [l, r]) = case (evalAt env l, evalAt env r) of
    (Is (VInteger a), Is (VInteger b)) => Is (VInteger (a - b))
    _ => Unknown
  evalAt _ _ = Unknown

  evalsAt : Env -> List ExprDesc -> List Ev
  evalsAt _ [] = []
  evalsAt env (x :: xs) = evalAt env x :: evalsAt env xs

  -- True where every one is, False where one is, else Unknown.
  conj : List Ev -> Ev
  conj es = if any isFalse es then Is (VBoolean False) else if all isTrue es then Is (VBoolean True) else Unknown

  disj : List Ev -> Ev
  disj es = if any isTrue es then Is (VBoolean True) else if all isFalse es then Is (VBoolean False) else Unknown

  isTrue : Ev -> Bool
  isTrue (Is (VBoolean True)) = True
  isTrue _ = False

  isFalse : Ev -> Bool
  isFalse (Is (VBoolean False)) = True
  isFalse _ = False

-- A relation of value tuples: its heading's names and its tuples.
record Tuples where
  constructor MkTuples
  heading : List String
  tuples : List (List ValueDesc)

||| The relations a body reads, by name: a relation of value tuples is enumerated at check time.
public export
Relations : Type
Relations = String -> Lookup RelationDesc

tuplesOf : Relations -> Lookup String -> Lookup Tuples
tuplesOf rels (Found n) = case rels n of
  Found r => case r.definition of
    DefinitionDerived _ _ b@(RelValues hd _) => Found (MkTuples (map (\a => a.name.text) (neToList hd)) (valueRows b))
    _ => Missing
  Missing => Missing
tuplesOf _ Missing = Missing

valueIn : List String -> List ValueDesc -> String -> Ev
valueIn hs t a = case filter (\(h, _) => h == a) (zip hs t) of
  ((_, v) :: _) => valOf v
  [] => Unknown

-- A row of the relation the constraint is over, by its heading's names.
rowEnv : List String -> List ValueDesc -> Env
rowEnv hs t = MkEnv (valueIn hs t) (const Unknown) (\_, _ => False)

-- The predicate holds of every value tuple.
tuplesProve : ExprDesc -> List String -> List (List ValueDesc) -> Bool
tuplesProve p hs ts = all (\t => isTrue (evalAt (rowEnv hs t) p)) ts

-- An arm's rows where every atom reads value tuples: the product of its atoms' tuples, each combination an
-- assignment of the atoms' attributes, kept where the atoms' bindings and the selection hold (a combination either
-- decides false and is dropped, or must decide true: an undecided one fails the proof).
armRows : Relations -> RuleDesc -> Lookup (List (Var -> Ev))
armRows rels r = case everyTuples (map (\a => tuplesOf rels (sourceName' a.source)) r.atoms) of
  Missing => Missing
  Found tss => keep (combos (zip [0 .. length tss] tss))
  where
    sourceName' : SourceDesc -> Lookup String
    sourceName' (SourceRelation n) = Found n.text
    sourceName' _ = Missing

    everyTuples : List (Lookup Tuples) -> Lookup (List Tuples)
    everyTuples [] = Found []
    everyTuples (Found t :: ts) = mapLookup (t ::) (everyTuples ts)
    everyTuples (Missing :: _) = Missing

    -- every choice of one tuple per atom, as an assignment of the atoms' attributes
    combos : List (Nat, Tuples) -> List (Var -> Ev)
    combos [] = [const Unknown]
    combos ((j, t) :: rest) =
      concatMap (\row => map (\f => \(i, a) => if i == j then valueIn t.heading row a else f (i, a)) (combos rest)) t.tuples

    env : (Var -> Ev) -> Env
    env f = MkEnv (const Unknown) f (\_, _ => False)

    -- an atom's attribute bound to a value: equal where both are decided
    bound : Ev -> Ev -> Ev
    bound (Is x) (Is y) = compareVals CompareEq x y
    bound _ _ = Unknown

    holds : (Var -> Ev) -> Ev
    holds f = conj (concatMap (\(j, a) => map (\(MkBinding b v) => bound (f (j, b.text)) (evalAt (env f) v)) a.bindings)
                       (zip [0 .. length r.atoms] r.atoms)
                    ++ evalsAt (env f) r.selection)

    keep : List (Var -> Ev) -> Lookup (List (Var -> Ev))
    keep [] = Found []
    keep (f :: fs) = case holds f of
      Is (VBoolean True) => mapLookup (f ::) (keep fs)
      Is (VBoolean False) => keep fs
      _ => Missing

-- The predicate over the derived heading, its attributes read through the arm's heads.
underHeads : RuleDesc -> Env -> Env
underHeads r env = MkEnv (\a => case headOf a of
                             Found e => evalAt env e
                             Missing => Unknown)
                         env.attribute
                         (\l, r' => case (headTerm l, headTerm r') of
                             (Found (ExprAttribute i a), Found (ExprAttribute j b)) => env.same (ExprAttribute i a) (ExprAttribute j b)
                             _ => False)
  where
    headOf : String -> Lookup ExprDesc
    headOf a = case filter (\p => p.name.text == a) (neToList r.projection) of
      (p :: _) => case p.head of
        HeadTerm e => Found e
        _ => Missing
      [] => Missing
    headTerm : ExprDesc -> Lookup ExprDesc
    headTerm (ExprField a) = headOf a.text
    headTerm (ExprRow a) = headOf a.text
    headTerm _ = Missing

-- The predicate holds of every row one arm derives: enumerated where it reads only value tuples, else decided by what
-- the arm pins and equates alone.
armProves : Relations -> ExprDesc -> RuleDesc -> Bool
armProves rels p r = case armRows rels r of
  Found rows => all (\f => isTrue (evalAt (underHeads r (MkEnv (const Unknown) f (\_, _ => False))) p)) rows
  Missing =>
    let arm = armOf r
        pinned = \v => case filter (\(w, _) => sameVar arm v w) arm.pinned of
                         ((_, lit) :: _) => valOf lit
                         [] => Unknown
        same = \l, r' => case (l, r') of
                 (ExprAttribute i a, ExprAttribute j b) => sameVar arm (i.value, a.text) (j.value, b.text)
                 _ => False
    in isTrue (evalAt (underHeads r (MkEnv (const Unknown) pinned same)) p)

-- The predicate holds of every tuple the body derives.
bodyProves : Relations -> ExprDesc -> RelationExprDesc -> Bool
bodyProves _ p b@(RelValues hd _) = tuplesProve p (map (\a => a.name.text) (neToList hd)) (valueRows b)
bodyProves rels p (RelRules arms) = all (armProves rels p) (neToList arms)
bodyProves _ _ _ = False

||| A tuple constraint over a derived relation its body proves: every tuple the body derives holds the predicate, in
||| every state of the relations it reads. Nothing checks it (a check provable at compile time emits nothing).
public export
record DerivedTuple where
  constructor MkDerivedTuple
  relation : QualName
  predicate : ExprDesc

||| The construct a tuple constraint over a derived relation names where its body does not prove it: a check of the
||| rows the derived relation gains at commit, not yet planned.
export
derivedTupleConstruct : String
derivedTupleConstruct = "a tuple constraint over a derived relation"

||| A tuple constraint `constraint` over the derived relation `relation` (its description `r`), at the rule's node
||| `rule` and its relation node `at`: admitted where its predicate is row-local over the derived heading and the body
||| proves it of every tuple (value tuples enumerated, an arm over value tuples enumerated, any other arm decided by what
||| it pins and equates); a predicate not row-local is refused at its terms, and an unproved one as not implemented.
export
checkDerivedTuple : Relations -> (constraint : DeclPath) -> (relation : QualName) -> RelationDesc -> (rule : JsonPath)
                 -> (at : JsonPath) -> ExprDesc -> Verdict DerivedTuple
checkDerivedTuple rels c rel r rule at p = case r.definition of
  DefinitionDerived _ hd body =>
    case rowLocalRefusals c.declName rel (map (\a => a.name.text) (neToList hd)) (rule ++ [AtKey "predicate"]) p of
      (x :: xs) => Declined (MkNonEmpty x xs)
      [] => if bodyProves rels p body then Accepted (MkDerivedTuple rel p)
              else declinedAt at (NotImplemented derivedTupleConstruct)
  _ => declinedAt at (NotImplemented derivedTupleConstruct)
