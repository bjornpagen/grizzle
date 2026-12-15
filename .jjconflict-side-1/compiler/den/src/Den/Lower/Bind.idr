||| A den task's read of an app snapshot, bound to the task's call over the description den writes: each of the
||| snapshot's rules reading the task's input atoms first and its parameters read as the terms the read binds them to
||| (boundRule), so every body reads one snapshot of the task's call. Den writes the description the check then types at
||| its own nodes; no check rewrites a description.
module Den.Lower.Bind

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Desc.Ast
import Grizzle.Refusal

%default total

||| How a term of one rule is read in another: its atom leaves, its parameters and its relation parameters.
public export
record Renaming where
  constructor MkRenaming
  atom : Nat -> Name -> Outcome ExprDesc
  param : Name -> Outcome ExprDesc
  ||| Each relation parameter as the source reading its rows.
  rows : Name -> SourceDesc

||| The attribute leaf of atom `i`, its index one the description writes.
export
attributeAt : Nat -> Name -> Outcome ExprDesc
attributeAt i a = case mkSafeNat i of
  IsSafeNat k => Done (ExprAttribute k a)
  TooLarge => Internal (MkIce InDenLower (Unadmitted (AdmittedRange WholeInstallation)))

lift2 : (a -> b -> c) -> Outcome a -> Outcome b -> Outcome c
lift2 f x y = mapOutcome (\(p, q) => f p q) (both x y)

lift3 : (a -> b -> c -> d) -> Outcome a -> Outcome b -> Outcome c -> Outcome d
lift3 f x y z = mapOutcome (\(p, (q, r)) => f p q r) (both x (both y z))


mutual
  ||| A term read under a renaming: every leaf it names, mapped; every other node, itself.
  export
  renameExpr : Renaming -> ExprDesc -> Outcome ExprDesc
  renameExpr r (ExprAttribute i a) = r.atom i.value a
  renameExpr r (ExprParam n) = r.param n
  renameExpr r (ExprCompute fn args) = mapOutcome (ExprCompute fn) (renameExprs r args)
  renameExpr r (ExprCompare op x y) = lift2 (ExprCompare op) (renameExpr r x) (renameExpr r y)
  renameExpr r (ExprAnd (MkNonEmpty x xs)) = lift2 (\a, as => ExprAnd (MkNonEmpty a as)) (renameExpr r x) (renameExprs r xs)
  renameExpr r (ExprOr (MkNonEmpty x xs)) = lift2 (\a, as => ExprOr (MkNonEmpty a as)) (renameExpr r x) (renameExprs r xs)
  renameExpr r (ExprNot x) = mapOutcome ExprNot (renameExpr r x)
  renameExpr r (ExprCond p t f) = lift3 ExprCond (renameExpr r p) (renameExpr r t) (renameExpr r f)
  renameExpr r (ExprBetween x lo hi) = lift3 ExprBetween (renameExpr r x) (renameExpr r lo) (renameExpr r hi)
  renameExpr r (ExprIn x vs) = mapOutcome (\a => ExprIn a vs) (renameExpr r x)
  renameExpr r (ExprCast t x) = mapOutcome (ExprCast t) (renameExpr r x)
  renameExpr r (ExprSemijoin s bs) = lift2 ExprSemijoin (renameSource r s) (renameBindings r bs)
  renameExpr r (ExprAntijoin s bs) = lift2 ExprAntijoin (renameSource r s) (renameBindings r bs)
  renameExpr r (ExprCall f args) = mapOutcome (ExprCall f) (renameArguments r args)
  renameExpr r (ExprConstantAt rel a (MkNonEmpty k ks)) =
    lift2 (\x, xs => ExprConstantAt rel a (MkNonEmpty x xs)) (renameExpr r k) (renameExprs r ks)
  renameExpr r (ExprConstantHas rel (MkNonEmpty k ks)) =
    lift2 (\x, xs => ExprConstantHas rel (MkNonEmpty x xs)) (renameExpr r k) (renameExprs r ks)
  renameExpr r (ExprSumTag x) = mapOutcome ExprSumTag (renameExpr r x)
  renameExpr r (ExprSumAttribute x t a) = mapOutcome (\y => ExprSumAttribute y t a) (renameExpr r x)
  renameExpr r (ExprSumMake s t args) = mapOutcome (ExprSumMake s t) (renameArguments r args)
  renameExpr r (ExprCases x (MkNonEmpty (MkCaseArm t v) as)) =
    lift3 (\y, w, ws => ExprCases y (MkNonEmpty (MkCaseArm t w) ws)) (renameExpr r x) (renameExpr r v) (renameArms r as)
  -- every other leaf names what neither rule binds (a parent's attribute, a claim, a literal, a row's field, ...)
  renameExpr _ e = Done e

  renameExprs : Renaming -> List ExprDesc -> Outcome (List ExprDesc)
  renameExprs _ [] = Done []
  renameExprs r (x :: xs) = lift2 (::) (renameExpr r x) (renameExprs r xs)

  renameArms : Renaming -> List CaseArmDesc -> Outcome (List CaseArmDesc)
  renameArms _ [] = Done []
  renameArms r (MkCaseArm t v :: rest) = lift2 (\w, ws => MkCaseArm t w :: ws) (renameExpr r v) (renameArms r rest)

  renameArguments : Renaming -> List ArgumentDesc -> Outcome (List ArgumentDesc)
  renameArguments _ [] = Done []
  renameArguments r (MkArgument n v :: rest) = lift2 (\w, ws => MkArgument n w :: ws) (renameExpr r v) (renameArguments r rest)

  export
  renameBindings : Renaming -> List BindingDesc -> Outcome (List BindingDesc)
  renameBindings _ [] = Done []
  renameBindings r (MkBinding a v :: rest) = lift2 (\w, ws => MkBinding a w :: ws) (renameExpr r v) (renameBindings r rest)

  ||| A source read under a renaming: a relation parameter's name mapped, a bound query's arguments and relation
  ||| parameters mapped, a function's arguments mapped.
  export
  renameSource : Renaming -> SourceDesc -> Outcome SourceDesc
  renameSource r (SourceRelationParam n) = Done (r.rows n)
  renameSource r (SourceQuery n bs rs) =
    lift2 (SourceQuery n) (renameArguments r bs) (renameRowsArguments r rs)
  renameSource r (SourceCall f args) = mapOutcome (SourceCall f) (renameArguments r args)
  renameSource r (SourceBuiltin b) = mapOutcome SourceBuiltin (renameBuiltin r b)
  renameSource r (SourceSumArm c t) = mapOutcome (\c' => SourceSumArm c' t) (renameExpr r c)
  renameSource _ (SourceRequest r) = Done (SourceRequest r)
  renameSource _ (SourceRequestSequence r f) = Done (SourceRequestSequence r f)
  renameSource _ (SourceRelation n) = Done (SourceRelation n)
  renameSource _ (SourceLet n) = Done (SourceLet n)
  renameSource _ (SourceAdded n) = Done (SourceAdded n)
  renameSource _ SourceSelf = Done SourceSelf
  renameSource _ (SourceLet n) = Done (SourceLet n)
  renameSource _ (SourceAdded n) = Done (SourceAdded n)

  ||| A bound query's relation arguments read under a renaming: each value stands in the scope `r` maps, so its own atoms
  ||| stand where they are and its parameters and relation parameters are mapped.
  renameRowsArguments : Renaming -> List RowsArgumentDesc -> Outcome (List RowsArgumentDesc)
  renameRowsArguments _ [] = Done []
  renameRowsArguments r (MkRowsArgument n v :: rest) =
    lift2 (\w, ws => MkRowsArgument n w :: ws) (renameRows r v) (renameRowsArguments r rest)

  ||| A relation argument's value read under a renaming: a union of rules, each rule's own atoms where they stand; any
  ||| other expression stands as it is.
  renameRows : Renaming -> RelationExprDesc -> Outcome RelationExprDesc
  renameRows r (RelRules (MkNonEmpty a as)) = lift2 (\x, xs => RelRules (MkNonEmpty x xs)) (renameOwnRule r a) (renameOwnRules r as)
  renameRows _ v = Done v

  renameOwnRules : Renaming -> List RuleDesc -> Outcome (List RuleDesc)
  renameOwnRules _ [] = Done []
  renameOwnRules r (x :: xs) = lift2 (::) (renameOwnRule r x) (renameOwnRules r xs)

  ||| A rule of the scope `r` maps: its own atoms stand, its parameters and relation parameters as `r` maps them.
  renameOwnRule : Renaming -> RuleDesc -> Outcome RuleDesc
  renameOwnRule r (MkRule atoms sel proj) =
    let own = MkRenaming (\i, a => attributeAt i a) r.param r.rows in
    lift3 MkRule (renameAtoms own atoms) (renameExprs own sel) (renameProjection own proj)

  ||| An atom read under a renaming.
  export
  renameAtom : Renaming -> AtomDesc -> Outcome AtomDesc
  renameAtom r (MkAtom s bs) = lift2 MkAtom (renameSource r s) (renameBindings r bs)

  renameAtoms : Renaming -> List AtomDesc -> Outcome (List AtomDesc)
  renameAtoms _ [] = Done []
  renameAtoms r (a :: as) = lift2 (::) (renameAtom r a) (renameAtoms r as)

  ||| A projected attribute read under a renaming.
  export
  renameProjected : Renaming -> ProjectedDesc -> Outcome ProjectedDesc
  renameProjected r (MkProjected n (HeadTerm v)) = mapOutcome (\w => MkProjected n (HeadTerm w)) (renameExpr r v)
  renameProjected r (MkProjected n (HeadAggregate f v)) = mapOutcome (\w => MkProjected n (HeadAggregate f w)) (renameExpr r v)
  renameProjected _ p@(MkProjected _ HeadCount) = Done p

  renameProjection : Renaming -> NonEmpty ProjectedDesc -> Outcome (NonEmpty ProjectedDesc)
  renameProjection r (MkNonEmpty p ps) = lift2 MkNonEmpty (renameProjected r p) (go ps)
    where
      go : List ProjectedDesc -> Outcome (List ProjectedDesc)
      go [] = Done []
      go (x :: xs) = lift2 (::) (renameProjected r x) (go xs)

  ||| A set-returning builtin read under a renaming: each of its terms renamed.
  renameBuiltin : Renaming -> BuiltinDesc -> Outcome BuiltinDesc
  renameBuiltin r (BuiltinRest t p) = lift2 BuiltinRest (renameExpr r t) (renameExpr r p)
  renameBuiltin r (BuiltinSplit t sep) = mapOutcome (\t' => BuiltinSplit t' sep) (renameExpr r t)
  renameBuiltin r (BuiltinSplitLast t sep) = mapOutcome (\t' => BuiltinSplitLast t' sep) (renameExpr r t)
  renameBuiltin r (BuiltinTokens t) = mapOutcome BuiltinTokens (renameExpr r t)
  renameBuiltin r (BuiltinSeries l h) = lift2 BuiltinSeries (renameExpr r l) (renameExpr r h)

||| A caller's arguments, each by its parameter: its scalar arguments (terms of the caller's) and its rows bound to
||| relation parameters.
public export
record Arguments where
  constructor MkArguments
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  scalars : List (String, ExprDesc)
  rows : List (String, SourceDesc)
=======
  scalars : List (Name, ExprDesc)
  rows : List (Name, SourceDesc)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  scalars : List (Name, ExprDesc)
  rows : List (Name, SourceDesc)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  scalars : List (Name, ExprDesc)
  rows : List (Name, SourceDesc)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A rule's terms under its caller: its atom `j` at `offset + j`, its parameters the caller's arguments as `reader`
||| reads them, its relation parameters the caller's. The caller has refused a parameter the arguments lack, so none
||| survives.
armRenaming : (offset : Nat) -> Arguments -> (reader : Renaming) -> Renaming
armRenaming offset args reader =
  MkRenaming (\j, a => attributeAt (offset + j) a)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
             (\p => case lookupAssoc p.text args.scalars of
                      Found v => renameExpr reader v
                      Missing => Internal (MkIce InDenLower (Missed (LookupMember MParameter WholeInstallation))))
             (\p => case lookupAssoc p.text args.rows of
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
             (\p => case lookupAssoc p args.scalars of
                      Found v => renameExpr reader v
                      Missing => Internal (MkIce InDenLower (Missed (LookupMember MParameter WholeInstallation))))
             (\p => case lookupAssoc p args.rows of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                      Found s => s
                      Missing => SourceRelationParam p)

||| A rule read under its caller's bound inputs: the caller's `input` atoms first, the rule's atoms after them, its
||| parameters read as `args` binds them (armRenaming, the bound query's binder: each argument a term over the input
||| atoms, read as it stands) and its relation parameters as `args` binds them. A caller (a den task's read of an app
||| snapshot) binds every parameter the rule reads; one it leaves unbound is the caller's to refuse first.
export
boundRule : (input : List AtomDesc) -> Arguments -> RuleDesc -> Outcome RuleDesc
boundRule input args (MkRule atoms sel proj) =
  let armR = armRenaming (length input) args (MkRenaming (\i, a => attributeAt i a) (\p => Done (ExprParam p)) SourceRelationParam) in
  lift3 (\as, s, p => MkRule (input ++ as) s p) (renameAtoms armR atoms) (renameExprs armR sel) (renameProjection armR proj)

-- Each rule of a non-empty set mapped, every refusal gathered.
eachOf : (RuleDesc -> Outcome RuleDesc) -> NonEmpty RuleDesc -> Outcome (NonEmpty RuleDesc)
eachOf f (MkNonEmpty r rs) = lift2 MkNonEmpty (f r) (go rs)
  where
    go : List RuleDesc -> Outcome (List RuleDesc)
    go [] = Done []
    go (x :: xs) = lift2 (::) (f x) (go xs)

||| A relation expression with every rule mapped by `rule` at every depth (a union's arms, a recursion's arms, a nested
||| relation's input and child) and every count by `count`, the rest of its structure kept.
export
eachRule : (RuleDesc -> Outcome RuleDesc) -> (CountDesc -> Outcome CountDesc) -> RelationExprDesc -> Outcome RelationExprDesc
eachRule f _ (RelRules arms) = mapOutcome RelRules (eachOf f arms)
eachRule _ _ v@(RelValues _ _ _) = Done v
eachRule f _ (RelRecursive h b i) = lift2 (RelRecursive h) (eachOf f b) (eachOf f i)
eachRule f c (RelNest input n card child) = lift2 (\x, y => RelNest x n card y) (eachRule f c input) (eachRule f c child)
eachRule f c (RelOrder input by) = mapOutcome (\x => RelOrder x by) (eachRule f c input)
eachRule f c (RelTake input n) = lift2 RelTake (eachRule f c input) (c n)
eachRule f c (RelNearest input by n) = lift2 (\x, y => RelNearest x by y) (eachRule f c input) (c n)
eachRule f c (RelPage input by form) = mapOutcome (\x => RelPage x by form) (eachRule f c input)
