<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A tuple constraint over a derived relation. Owner N-CONSTR. (A tuple constraint over a base relation is a table
||| CHECK Check.Schema admits itself.)
|||
||| Contract with Check.Schema: `checkDerivedTuple` is called for every tuple constraint whose relation is derived,
||| `at` the rule's `relation` node (`rule` is the rule's own node); an Accepted DerivedTuple is stored in the checked
||| schema (Check.Schema.derivedTuples, by the constraint's path).
module Grizzle.Check.Schema.TupleConstraint

=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
||| Contract with Check.Catalogue: `checkDerivedTuple` is called for every tuple constraint whose relation is derived, at
||| the rule's node; an Accepted DerivedTuple says how it holds: proved by the body (nothing checks it) or probed at
||| commit (Logical.DerivedCheck).
module Grizzle.Check.Schema.TupleConstraint

import Data.List
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Check.Schema.Verdict
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c

%default total

||| An admitted tuple constraint over a derived relation: the relation and the predicate each of its tuples holds.
public export
record DerivedTuple where
  constructor MkDerivedTuple
  relation : QualName
  predicate : ExprDesc

export
checkDerivedTuple : (constraint : DeclPath) -> (relation : QualName) -> RelationDesc -> (rule : JsonPath)
                 -> (at : JsonPath) -> ExprDesc -> Verdict DerivedTuple
checkDerivedTuple _ _ _ _ at _ = declinedAt at (NotImplemented "a tuple constraint over a derived relation")
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Check.Schema.DerivedKey

%default total

-- An attribute the predicate reads: one its row holds.
rowAttribute : QualName -> List String -> JsonPath -> Name -> List Refusal
rowAttribute rel hd p a = if elem a.text hd then [] else [refuseAt (p ++ [AtKey "attribute"]) (UnknownAttribute rel a.text NoNearest)]

||| The declarations a term names, by kind and name, each qualified by the layer that declares it.
public export
DeclaredNames : Type
DeclaredNames = DeclKind -> Name -> Lookup QualName

-- A leaf naming a declaration of kind `k` by `n`, refused at `p` as constraint `c` reading it, or as no declaration.
namedRead : DeclaredNames -> QualName -> JsonPath -> DeclKind -> Name -> (QualName -> ForeignRead RowScope) -> Refusal
namedRead named c p k n read = case named k n of
  Found q => refuseAt p (TupleNotRowLocal c (read q))
  Missing => refuseAt p (UnknownDeclaration k n.text NoNearest)

-- What a source reads from the row of `rel` (`self` is the constraint's own relation), refused at `p`.
sourceRead : DeclaredNames -> QualName -> QualName -> JsonPath -> SourceDesc -> Refusal
sourceRead named c _ p (SourceRelation n) = namedRead named c p DeclRelation n ReadsRelation
sourceRead named c _ p (SourceQuery n _ _) = namedRead named c p DeclQuery n ReadsRelation
sourceRead _ c _ p (SourceRelationParam _) = refuseAt p (TupleNotRowLocal c ReadsParameter)
sourceRead _ c _ p (SourceLet _) = refuseAt p (TupleNotRowLocal c ReadsParameter)
sourceRead named c _ p (SourceAdded n) = namedRead named c p DeclRelation n ReadsRelation
sourceRead _ c rel p SourceSelf = refuseAt p (TupleNotRowLocal c (ReadsRelation rel))
sourceRead named c _ p (SourceCall n _) = namedRead named c p DeclFunction n CallsFunction
sourceRead _ _ _ p (SourceBuiltin _) = refuseAt p (NotImplemented ExistenceOverBuiltin)
sourceRead _ _ _ p (SourceSumArm _ _) = refuseAt p (NotImplemented SumArmRows)
sourceRead named c _ p (SourceRequest r) = namedRead named c p DeclRelation r ReadsRelation
sourceRead named c _ p (SourceRequestSequence r _) = namedRead named c p DeclRelation r ReadsRelation

mutual
  ||| The refusals of a predicate that is not row-local over `rel`'s row of attributes `heading`, each at its node and
  ||| naming the constraint `c` it belongs to; none when it is row-local.
  export
  rowLocalRefusals : DeclaredNames -> (c : QualName) -> (rel : QualName) -> (heading : List String) -> JsonPath -> ExprDesc
                  -> List Refusal
  rowLocalRefusals named c rel hd p (ExprField a) = rowAttribute rel hd p a
  rowLocalRefusals named c rel hd p (ExprRow a) = rowAttribute rel hd p a
  rowLocalRefusals named c rel hd p (ExprLiteral _) = []
  rowLocalRefusals named c rel hd p (ExprParam _) = [refuseAt p (TupleNotRowLocal c ReadsParameter)]
  rowLocalRefusals named c rel hd p (ExprClaim _ _) = [refuseAt p (TupleNotRowLocal c ReadsClaim)]
  rowLocalRefusals named c rel hd p ExprTransactionTime = [refuseAt p (TupleNotRowLocal c ReadsTransactionTime)]
  rowLocalRefusals named c rel hd p (ExprAttribute _ _) = [refuseAt p (TupleNotRowLocal c ReadsRuleTerm)]
  rowLocalRefusals named c rel hd p (ExprOuter _) = [refuseAt p (TupleNotRowLocal c ReadsRuleTerm)]
  rowLocalRefusals named c rel hd p ExprValue = [refuseAt p (TupleNotRowLocal c ReadsRefinementValue)]
  rowLocalRefusals named c rel hd p (ExprInput _) = [refuseAt p (TupleNotRowLocal c ReadsFlowTerm)]
  rowLocalRefusals named c rel hd p (ExprOutput _) = [refuseAt p (TupleNotRowLocal c ReadsFlowTerm)]
  rowLocalRefusals named c rel hd p ExprElement = [refuseAt p (TupleNotRowLocal c ReadsFlowTerm)]
  rowLocalRefusals named c rel hd p (ExprElementAttribute _) = [refuseAt p (TupleNotRowLocal c ReadsFlowTerm)]
  rowLocalRefusals named c rel hd p (ExprCall f _) = [namedRead named c p DeclFunction f CallsFunction]
  rowLocalRefusals named c rel hd p (ExprSemijoin src _) = [sourceRead named c rel p src]
  rowLocalRefusals named c rel hd p (ExprAntijoin src _) = [sourceRead named c rel p src]
  rowLocalRefusals named c rel hd p (ExprCompute _ args) = rowLocalList named c rel hd (p ++ [AtKey "args"]) 0 args
  rowLocalRefusals named c rel hd p (ExprCompare _ l r) =
    rowLocalRefusals named c rel hd (p ++ [AtKey "left"]) l ++ rowLocalRefusals named c rel hd (p ++ [AtKey "right"]) r
  rowLocalRefusals named c rel hd p (ExprAnd (MkNonEmpty x xs)) =
    rowLocalRefusals named c rel hd (p ++ [AtKey "args", AtIndex 0]) x ++ rowLocalList named c rel hd (p ++ [AtKey "args"]) 1 xs
  rowLocalRefusals named c rel hd p (ExprOr (MkNonEmpty x xs)) =
    rowLocalRefusals named c rel hd (p ++ [AtKey "args", AtIndex 0]) x ++ rowLocalList named c rel hd (p ++ [AtKey "args"]) 1 xs
  rowLocalRefusals named c rel hd p (ExprNot x) = rowLocalRefusals named c rel hd (p ++ [AtKey "arg"]) x
  rowLocalRefusals named c rel hd p (ExprCond x a b) =
    rowLocalRefusals named c rel hd (p ++ [AtKey "pred"]) x ++ rowLocalRefusals named c rel hd (p ++ [AtKey "whenTrue"]) a
      ++ rowLocalRefusals named c rel hd (p ++ [AtKey "whenFalse"]) b
  rowLocalRefusals named c rel hd p (ExprBetween x lo hi) =
    rowLocalRefusals named c rel hd (p ++ [AtKey "arg"]) x ++ rowLocalRefusals named c rel hd (p ++ [AtKey "low"]) lo
      ++ rowLocalRefusals named c rel hd (p ++ [AtKey "high"]) hi
  rowLocalRefusals named c rel hd p (ExprIn x _) = rowLocalRefusals named c rel hd (p ++ [AtKey "arg"]) x
  rowLocalRefusals named c rel hd p (ExprCast _ x) = rowLocalRefusals named c rel hd (p ++ [AtKey "arg"]) x
  rowLocalRefusals named c rel hd p (ExprConstantAt _ _ (MkNonEmpty x xs)) =
    rowLocalRefusals named c rel hd (p ++ [AtKey "key", AtIndex 0]) x ++ rowLocalList named c rel hd (p ++ [AtKey "key"]) 1 xs
  rowLocalRefusals named c rel hd p (ExprConstantHas _ (MkNonEmpty x xs)) =
    rowLocalRefusals named c rel hd (p ++ [AtKey "key", AtIndex 0]) x ++ rowLocalList named c rel hd (p ++ [AtKey "key"]) 1 xs
  rowLocalRefusals named c rel hd p (ExprSumTag x) = rowLocalRefusals named c rel hd (p ++ [AtKey "arg"]) x
  rowLocalRefusals named c rel hd p (ExprSumAttribute x _ _) = rowLocalRefusals named c rel hd (p ++ [AtKey "arg"]) x
  rowLocalRefusals named c rel hd p (ExprSumMake _ _ args) = rowLocalArgs named c rel hd (p ++ [AtKey "attributes"]) 0 args
  rowLocalRefusals named c rel hd p (ExprCases x (MkNonEmpty a as)) =
    rowLocalRefusals named c rel hd (p ++ [AtKey "subject"]) x ++ rowLocalArm named c rel hd (p ++ [AtKey "arms"]) 0 a
      ++ rowLocalArms named c rel hd (p ++ [AtKey "arms"]) 1 as

  rowLocalList : DeclaredNames -> QualName -> QualName -> List String -> JsonPath -> Nat -> List ExprDesc -> List Refusal
  rowLocalList _ _ _ _ _ _ [] = []
  rowLocalList named c rel hd p i (x :: xs) = rowLocalRefusals named c rel hd (p ++ [AtIndex i]) x ++ rowLocalList named c rel hd p (S i) xs

  rowLocalArgs : DeclaredNames -> QualName -> QualName -> List String -> JsonPath -> Nat -> List ArgumentDesc -> List Refusal
  rowLocalArgs _ _ _ _ _ _ [] = []
  rowLocalArgs named c rel hd p i (MkArgument _ v :: xs) =
    rowLocalRefusals named c rel hd (p ++ [AtIndex i, AtKey "value"]) v ++ rowLocalArgs named c rel hd p (S i) xs

  rowLocalArms : DeclaredNames -> QualName -> QualName -> List String -> JsonPath -> Nat -> List CaseArmDesc -> List Refusal
  rowLocalArms _ _ _ _ _ _ [] = []
  rowLocalArms named c rel hd p i (x :: xs) = rowLocalArm named c rel hd p i x ++ rowLocalArms named c rel hd p (S i) xs

  rowLocalArm : DeclaredNames -> QualName -> QualName -> List String -> JsonPath -> Nat -> CaseArmDesc -> List Refusal
  rowLocalArm named c rel hd p i (MkCaseArm _ v) = rowLocalRefusals named c rel hd (p ++ [AtIndex i, AtKey "value"]) v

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
rowPredicate : DeclaredNames -> (c : QualName) -> (rel : QualName) -> (heading : List String) -> JsonPath -> ExprDesc
            -> RowPredicateCheck
rowPredicate named c rel hd p e = case rowLocalRefusals named c rel hd p e of
  [] => IsRowPredicate (MkRowPredicate e (nub (readsOf e)))
  (r :: rs) => NotRowLocal (MkNonEmpty r rs)

------------------------------------------------------------------------------------------------------------------------
-- Tuple constraints over derived relations, proved over their bodies
------------------------------------------------------------------------------------------------------------------------

-- A literal's value where its spelling decides it: a text, an integer, a boolean.
data Val = VText ValueDesc | VInteger Integer | VBoolean Bool

-- A term's value, or Unknown where the description alone does not decide it.
data Ev = Is Val | Unknown

valOf : ValueDesc -> Ev
valOf v@(ValueText _) = Is (VText v)
valOf v@(ValueTyped (TypeEnum _ _) _) = Is (VText v)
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
compareVals CompareEq (VText a) (VText b) = case literalsAre a b of { SameValue => Is (VBoolean True); DistinctValues => Is (VBoolean False); Undecided => Unknown }
compareVals CompareNe (VText a) (VText b) = case literalsAre a b of { SameValue => Is (VBoolean False); DistinctValues => Is (VBoolean True); Undecided => Unknown }
compareVals CompareEq (VBoolean a) (VBoolean b) = Is (VBoolean (a == b))
compareVals CompareNe (VBoolean a) (VBoolean b) = Is (VBoolean (a /= b))
compareVals _ _ _ = Unknown

-- Where a term reads: a row of a relation (by attribute), or an arm's atoms (by atom and attribute).
record Env where
  constructor MkEnv
  field : Name -> Ev
  attribute : Var -> Ev
  -- the two terms read one attribute (decides an equality or an order without its value)
  same : ExprDesc -> ExprDesc -> Bool

mutual
  -- A term's value under `env`: literals, attributes, comparisons, the connectives, integer sums and differences.
  evalAt : Env -> ExprDesc -> Ev
  evalAt env (ExprField a) = env.field a
  evalAt env (ExprRow a) = env.field a
  evalAt env (ExprAttribute i a) = env.attribute (i.value, a)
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
  heading : List Name
  tuples : List (List ValueDesc)

||| The relations a body reads, by name: a relation of value tuples is enumerated at check time.
public export
Relations : Type
Relations = Name -> Lookup RelationDesc

tuplesOf : Relations -> Lookup Name -> Lookup Tuples
tuplesOf rels (Found n) = case rels n of
  Found r => case r.definition of
    DefinitionDerived _ _ b@(RelValues hd _ _) _ => Found (MkTuples (map (.name) (neToList hd)) (valueRows b))
    _ => Missing
  Missing => Missing
tuplesOf _ Missing = Missing

valueIn : List Name -> List ValueDesc -> Name -> Ev
valueIn hs t a = case filter (\(h, _) => h == a) (zip hs t) of
  ((_, v) :: _) => valOf v
  [] => Unknown

-- A row of the relation the constraint is over, by its heading's names.
rowEnv : List Name -> List ValueDesc -> Env
rowEnv hs t = MkEnv (valueIn hs t) (const Unknown) (\_, _ => False)

-- The predicate holds of every value tuple.
tuplesProve : ExprDesc -> List Name -> List (List ValueDesc) -> Bool
tuplesProve p hs ts = all (\t => isTrue (evalAt (rowEnv hs t) p)) ts

-- An arm's rows where every atom reads value tuples: the product of its atoms' tuples, each combination an
-- assignment of the atoms' attributes, kept where the atoms' bindings and the selection hold (a combination either
-- decides false and is dropped, or must decide true: an undecided one fails the proof).
armRows : Relations -> RuleDesc -> Lookup (List (Var -> Ev))
armRows rels r = case everyTuples (map (\a => tuplesOf rels (sourceName' a.source)) r.atoms) of
  Missing => Missing
  Found tss => keep (combos (zip [0 .. length tss] tss))
  where
    sourceName' : SourceDesc -> Lookup Name
    sourceName' (SourceRelation n) = Found n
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
    holds f = conj (concatMap (\(j, a) => map (\(MkBinding b v) => bound (f (j, b)) (evalAt (env f) v)) a.bindings)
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
    headOf : Name -> Lookup ExprDesc
    headOf a = case filter (\p => p.name == a) (neToList r.projection) of
      (p :: _) => case p.head of
        HeadTerm e => Found e
        _ => Missing
      [] => Missing
    headTerm : ExprDesc -> Lookup ExprDesc
    headTerm (ExprField a) = headOf a
    headTerm (ExprRow a) = headOf a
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
                 (ExprAttribute i a, ExprAttribute j b) => sameVar arm (i.value, a) (j.value, b)
                 _ => False
    in isTrue (evalAt (underHeads r (MkEnv (const Unknown) pinned same)) p)

-- Every row the body derives is a constant: its value tuples, or rules each of whose rows is decided over value tuples
-- alone (armRows). No write changes them.
export
constantBody : Relations -> RelationExprDesc -> Bool
constantBody _ (RelValues _ _ _) = True
constantBody rels (RelRules arms) = all (\r => case armRows rels r of { Found _ => True; Missing => False }) (neToList arms)
constantBody _ _ = False

-- The predicate holds of every tuple the body derives.
bodyProves : Relations -> ExprDesc -> RelationExprDesc -> Bool
bodyProves _ p b@(RelValues hd _ _) = tuplesProve p (map (.name) (neToList hd)) (valueRows b)
bodyProves rels p (RelRules arms) = all (armProves rels p) (neToList arms)
bodyProves _ _ _ = False

||| How an admitted tuple constraint over a derived relation holds: its body proves it (every tuple the body derives holds
||| the predicate, in every state of the relations it reads, so nothing checks it: a check provable at compile time emits
||| nothing), or a commit-time probe refuses each write whose arriving rows of the relation break it.
public export
data DerivedTuple = ProvedByBody | ProbedAtCommit

||| A tuple constraint `constraint` over the derived relation `relation` (its heading `hd` and body), at the rule's node
||| `rule` and its relation node `at`: admitted where its predicate is row-local over the derived heading, proved where the
||| body proves it of every tuple (value tuples enumerated, an arm over value tuples enumerated, any other arm decided by
||| what it pins and equates), else probed at commit; a predicate not row-local is refused at its terms, and one a body
||| of constant rows does not prove is refuted (no write changes those rows, so it never holds).
export
checkDerivedTuple : DeclaredNames -> Relations -> (constraint : DeclPath) -> (relation : QualName) -> (hd : NonEmpty AttributeDesc)
                 -> RelationExprDesc -> (rule : JsonPath) -> ExprDesc -> Verdict DerivedTuple
checkDerivedTuple named rels c rel hd body rule p =
  case rowLocalRefusals named c.declName rel (map (\a => a.name.text) (neToList hd)) (rule ++ [AtKey "predicate"]) p of
    (x :: xs) => Declined (MkNonEmpty x xs)
    [] => if bodyProves rels p body then Accepted ProvedByBody
            else if constantBody rels body then declinedAt rule (TupleRefutedByBody c.declName rel)
            else Accepted ProbedAtCommit
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
