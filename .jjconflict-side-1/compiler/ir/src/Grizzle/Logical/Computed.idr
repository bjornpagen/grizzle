||| The totality of a scalar term: every precondition of its registry functions proved from its arguments' integer
||| intervals (Scalar.Interval), and every installed helper its SQL calls defined (Scalar.Helpers). A computed
||| attribute's term (Check.Catalogue's ComputedTerm) carries the proof `unprovedOf term = []`, so no write of its row
||| ever raises computing it. Below Check: the catalogue imports this module, never the reverse.
module Grizzle.Logical.Computed

import Data.List
import Data.Vect
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.Schema.Names
import Grizzle.TypeSpelling
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.Schema.Names
import Grizzle.TypeSpelling
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Schema.Names
import Grizzle.TypeSpelling
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Schema.Names
import Grizzle.TypeSpelling
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Desc.Ast
import Grizzle.Refusal
import Grizzle.Scalar.Registry
import Grizzle.Scalar.Interval
import Grizzle.Scalar.Helpers
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Logical.Expr
import Grizzle.Logical.Sql
import Grizzle.Logical.Tuple

%default total

------------------------------------------------------------------------------------------------------------------------
-- Totality: every precondition proved from intervals
------------------------------------------------------------------------------------------------------------------------

||| A function's precondition no interval proved, with the function's registry key.
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
record Unproved where
  constructor MkUnproved
  unprovedFn : String
  unprovedPre : Precondition
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
record Unproved (0 r : Roster) where
  constructor MkUnproved
  unprovedFn : ScalarFn r
  unprovedPre : (Precondition r)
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

||| An argument as a precondition reads it: its interval, and whether it is a literal.
record ArgFact where
  constructor MkArgFact
  argInterval : Interval
  argLiteral : Bool

argFactAt : List ArgFact -> Nat -> Lookup ArgFact
argFactAt [] _ = Missing
argFactAt (x :: _) Z = Found x
argFactAt (_ :: xs) (S n) = argFactAt xs n

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
-- Whether a cast is total by its types alone: to itself, an integral to a wider exact or float type, or to text.
castTotalByType : ScalarTy -> ScalarTy -> Bool
castTotalByType from to =
  from == to || (integral from && (to == TyNumeric NumericAny || to == TyFloat8 || to == TyText))

-- Whether a precondition holds of the arguments' facts and the result's unbounded interval.
proved : List ArgFact -> Interval -> Precondition -> Bool
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- Whether a cast is total by its types alone: to itself, a widening (Scalar.Registry.Widens), or an integer to text.
castTotalByType : (ScalarTy r) -> (ScalarTy r) -> Bool
castTotalByType from to = from == to || isFound (widens from to) || (integral from && to == TyText)

-- Whether a precondition holds of the arguments' facts and the result's unbounded interval.
proved : List ArgFact -> Interval -> (Precondition r) -> Bool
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
proved _ result (NoOverflow t) = integral t && within result (tyInterval t)
proved args _ (CastTotal from to) = castTotalByType from to || (integral from && integral to && case argFactAt args 0 of
  Found a => within (argInterval a) (tyInterval to)
  Missing => False)
proved args _ (NonZeroDivisor i) = case argFactAt args i of
  Found a => excludesZero (argInterval a)
  Missing => False
proved args _ (NonNegativeArg i) = case argFactAt args i of
  Found a => within (argInterval a) nonNegative
  Missing => False
proved args _ (IntLiteralArg i) = case argFactAt args i of
  Found a => argLiteral a
  Missing => False
proved _ _ _ = False

||| What a guarding condition states of one column of a term's row context (its row and column position): at least,
||| at most, exactly, or anything but an integer.
public export
data Bound = AtLeast Integer | AtMost Integer | Exactly Integer | Except Integer

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| The bounds the conditions guarding a term state, by (row, column) position.
public export
Guards : Type
Guards = List ((Nat, Nat), Bound)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The bounds the conditions guarding a term state, each of the term it bounds by its key (Logical.Expr's exprKey): a
||| column of the row context (KCol), or a computed operand (a sum a guard compares, read where the guard holds).
public export
Guards : (0 r : Roster) -> Type
Guards r = List (ExprKey r, Bound)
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

-- An interval within a bound.
within1 : Bound -> Interval -> Interval
within1 (AtLeast k) = narrowAtLeast k
within1 (AtMost k) = narrowAtMost k
within1 (Exactly k) = narrowExactly k
within1 (Except k) = narrowExcept k

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A column's interval within every bound its guards state of it.
export
guarded : Guards -> (Nat, Nat) -> Interval -> Interval
=======
||| A term's interval within every bound its guards state of it, the term by its key.
export
guarded : Guards r -> ExprKey r -> Interval -> Interval
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
||| A term's interval within every bound its guards state of it, the term by its key.
export
guarded : Guards r -> ExprKey r -> Interval -> Interval
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
||| A term's interval within every bound its guards state of it, the term by its key.
export
guarded : Guards r -> ExprKey r -> Interval -> Interval
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| A term's interval within every bound its guards state of it, the term by its key.
export
guarded : Guards r -> ExprKey r -> Interval -> Interval
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
guarded [] _ i = i
guarded ((k, b) :: rest) at i = guarded rest at (if k == at then within1 b i else i)

-- What `x op k` states of the column x where it holds and where it fails.
compared : CmpOp -> Integer -> (Bound, Bound)
compared CmpEq k = (Exactly k, Except k)
compared CmpNe k = (Except k, Exactly k)
compared CmpLt k = (AtMost (k - 1), AtLeast k)
compared CmpLe k = (AtMost k, AtLeast (k + 1))
compared CmpGt k = (AtLeast (k + 1), AtMost k)
compared CmpGe k = (AtLeast k, AtMost (k - 1))

-- `k op x` is `x (flipped op) k`.
flippedCmp : CmpOp -> CmpOp
flippedCmp CmpLt = CmpGt
flippedCmp CmpLe = CmpGe
flippedCmp CmpGt = CmpLt
flippedCmp CmpGe = CmpLe
flippedCmp op = op

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
-- An integer literal's value, or none.
data LitValue = IsInt Integer | NotInt

litValue : Expr ctx t -> LitValue
litValue (ELit t (LitInteger n)) = if integral t then IsInt n else NotInt
litValue (ELit t (LitTyped s)) = if integral t && isIntegerText s then IsInt (cast s) else NotInt
litValue _ = NotInt

mutual
  ||| What a condition states of its row's integer columns where it holds and where it fails: a comparison of a
  ||| column with an integer literal, its negation, and a conjunction where it holds (a disjunction where it fails).
  export
  guardsOf : Expr ctx TyBool -> (Guards, Guards)
  guardsOf (EApply (FnCompare op t) (ArgCons x (ArgCons y ArgNil))) =
    if integral t then case (x, litValue y, litValue x, y) of
      (ECol r c, IsInt k, _, _) => let (h, f) = compared op k in ([((rowPos r, colPos c), h)], [((rowPos r, colPos c), f)])
      (_, _, IsInt k, ECol r c) => let (h, f) = compared (flippedCmp op) k in ([((rowPos r, colPos c), h)], [((rowPos r, colPos c), f)])
      _ => ([], [])
    else ([], [])
  guardsOf (ENot x) = let (h, f) = guardsOf x in (f, h)
  guardsOf (EAnd x xs) = (fst (guardsOf x) ++ holdsAll xs, [])
  guardsOf (EOr x xs) = ([], snd (guardsOf x) ++ failsAll xs)
  guardsOf _ = ([], [])

  holdsAll : List (Expr ctx TyBool) -> Guards
  holdsAll [] = []
  holdsAll (x :: xs) = fst (guardsOf x) ++ holdsAll xs

  failsAll : List (Expr ctx TyBool) -> Guards
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- An integer literal's value, or none: a literal of an integral type, or a numeric's whose text is an integer.
data LitValue = IsInt Integer | NotInt

-- Whether a type's literals of integer text are integers: an integral type's, and a numeric's of any typmod.
integerValued : (ScalarTy r) -> Bool
integerValued t = integral t || (case t of { TyNumeric _ => True; _ => False })

litValue : Expr {r} ctx t -> LitValue
litValue (ELit t (LitInteger n)) = if integerValued t then IsInt n else NotInt
litValue (ELit t (LitTyped s)) = if integerValued t && isIntegerText s then IsInt (cast s) else NotInt
litValue _ = NotInt

-- The key a guard bounds: the compared term's own, under any relabel the comparison carried it by (a numeric of a
-- typmod at numeric of no typmod, a natural at int8, Typing's carriedTo), which changes no value.
guardKey : Expr {r} ctx t -> ExprKey r
guardKey (EApply (FnCast a b) (ArgCons x ArgNil)) = if relabels a b then guardKey x else exprKey (EApply (FnCast a b) (ArgCons x ArgNil))
guardKey e = exprKey e

-- Whether a term is one a guard bounds: a column or a computed operand, never a literal.
guardable : Expr {r} ctx t -> Bool
guardable (ELit _ _) = False
guardable _ = True

mutual
  ||| What a condition states of its row's integer terms where it holds and where it fails: a comparison of a column or
  ||| a computed operand with an integer literal (at an integral type, or a numeric's, whose integer-valued terms it
  ||| bounds alike), its negation, and a conjunction where it holds (a disjunction where it fails).
  export
  guardsOf : Expr {r} ctx TyBool -> (Guards r, Guards r)
  guardsOf (EApply (FnCompare op t) (ArgCons x (ArgCons y ArgNil))) =
    if integerValued t then case (litValue y, litValue x) of
      (IsInt k, _) => if guardable x then let (h, f) = compared op k in ([(guardKey x, h)], [(guardKey x, f)]) else ([], [])
      (_, IsInt k) => if guardable y then let (h, f) = compared (flippedCmp op) k in ([(guardKey y, h)], [(guardKey y, f)]) else ([], [])
      _ => ([], [])
    else ([], [])
  guardsOf (ENot x) = let (h, f) = guardsOf x in (f, h)
  guardsOf (EAnd x y ys) = (fst (guardsOf x) ++ fst (guardsOf y) ++ holdsAll ys, [])
  guardsOf (EOr x y ys) = ([], snd (guardsOf x) ++ snd (guardsOf y) ++ failsAll ys)
  guardsOf _ = ([], [])

  holdsAll : List (Expr {r} ctx TyBool) -> Guards r
  holdsAll [] = []
  holdsAll (x :: xs) = fst (guardsOf x) ++ holdsAll xs

  failsAll : List (Expr {r} ctx TyBool) -> Guards r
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
  failsAll [] = []
  failsAll (x :: xs) = snd (guardsOf x) ++ failsAll xs

mutual
  -- A term's interval and every precondition of its functions no interval proves, in reading order: every
  -- constructor read, every subterm walked; each column read within what the conditions guarding it state of it
  -- (`env`, Guards' bounds: an arm of `cond(c, a, b)` is read where c holds, or fails).
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  factOf : Guards -> Expr ctx t -> (ArgFact, List Unproved)
  factOf env (ECol r c) = (MkArgFact (guarded env (rowPos r, colPos c) (tyInterval (colTy c))) False, [])
=======
  factOf : Guards r -> Expr {r} ctx t -> (ArgFact, List (Unproved r))
  factOf env (ECol r c) = (MkArgFact (guarded env (KCol (rowPos r) (colPos c)) (tyInterval (colTy c))) False, [])
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  factOf : Guards r -> Expr {r} ctx t -> (ArgFact, List (Unproved r))
  factOf env (ECol r c) = (MkArgFact (guarded env (KCol (rowPos r) (colPos c)) (tyInterval (colTy c))) False, [])
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  factOf : Guards r -> Expr {r} ctx t -> (ArgFact, List (Unproved r))
  factOf env (ECol r c) = (MkArgFact (guarded env (KCol (rowPos r) (colPos c)) (tyInterval (colTy c))) False, [])
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  factOf : Guards r -> Expr {r} ctx t -> (ArgFact, List (Unproved r))
  factOf env (ECol r c) = (MkArgFact (guarded env (KCol (rowPos r) (colPos c)) (tyInterval (colTy c))) False, [])
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  factOf _ (EParam _ t) = (MkArgFact (tyInterval t) False, [])
  factOf _ (EClaim c) = (MkArgFact (tyInterval (claimType c)) False, [])
  factOf _ (ELit t (LitTyped s)) = (MkArgFact (if integral t && isIntegerText s then point (cast s) else tyInterval t) True, [])
  factOf _ (ELit t (LitInteger n)) = (MkArgFact (if integral t then point n else tyInterval t) True, [])
  factOf _ (ELit t _) = (MkArgFact (tyInterval t) True, [])
  factOf env ETransactionTime = (MkArgFact unbounded False, [])
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  factOf env (EApply f as) =
    let (facts, inner) = argsFacts env as
        result = applyInterval f (map argInterval facts)
        unproved = map (MkUnproved (fnKey f)) (filter (not . proved facts result) (fnPreconditions f)) in
    (MkArgFact (clampTo (sigReturn (scalarSig f)) result) False, inner ++ unproved)
  factOf env (ECall _ t as) = (MkArgFact (tyInterval t) False, namedUnproved env as)
  factOf env (EAnd x xs) = (MkArgFact unbounded False, snd (factOf env x) ++ listUnproved env xs)
  factOf env (EOr x xs) = (MkArgFact unbounded False, snd (factOf env x) ++ listUnproved env xs)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  factOf env (EStamp _ t as) = (MkArgFact (tyInterval t) False, snd (argsFacts env as))
  -- a computed operand's interval within what its guards state of it (`cond(between(x, lo, hi), cast(t, x), …)`)
  factOf env e@(EApply f as) =
    let (facts, inner) = argsFacts env as
        result = applyInterval f (map argInterval facts)
        unproved = map (MkUnproved f) (filter (not . proved facts result) (fnPreconditions f)) in
    (MkArgFact (guarded env (exprKey e) (clampTo (sigReturn (scalarSig f)) result)) False, inner ++ unproved)
  factOf env (ECall _ t as) = (MkArgFact (tyInterval t) False, namedUnproved env as)
  factOf env (EAnd x y ys) = (MkArgFact unbounded False, snd (factOf env x) ++ snd (factOf env y) ++ listUnproved env ys)
  factOf env (EOr x y ys) = (MkArgFact unbounded False, snd (factOf env x) ++ snd (factOf env y) ++ listUnproved env ys)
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
  factOf env (ENot x) = (MkArgFact unbounded False, snd (factOf env x))
  factOf env (ECond c a b) =
    let (_, uc) = factOf env c
        (holds, fails) = guardsOf c
        (fa, ua) = factOf (holds ++ env) a
        (fb, ub) = factOf (fails ++ env) b in
    (MkArgFact (hull (argInterval fa) (argInterval fb)) False, uc ++ ua ++ ub)
  factOf env (EIn x _ _) = (MkArgFact unbounded False, snd (factOf env x))
  factOf env (ESumTag t x) = (MkArgFact (tyInterval t) False, snd (factOf env x))
  factOf env (ESumField x _ _ t) = (MkArgFact (tyInterval t) False, snd (factOf env x))
  factOf env (ESumMake t _ as) = (MkArgFact (tyInterval t) False, namedUnproved env as)
  factOf env (ECases x a as) =
    let (fa, ua) = armFact env a
        (i, us) = armsFacts env (argInterval fa) as in
    (MkArgFact i False, snd (factOf env x) ++ ua ++ us)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  argsFacts : Guards -> Args ctx ts -> (List ArgFact, List Unproved)
  argsFacts env ArgNil = ([], [])
  argsFacts env (ArgCons x xs) = let (f, u) = factOf env x; (fs, us) = argsFacts env xs in (f :: fs, u ++ us)

  namedUnproved : Guards -> NamedArgs ctx -> List Unproved
  namedUnproved env NamedNil = []
  namedUnproved env (NamedCons _ _ x xs) = snd (factOf env x) ++ namedUnproved env xs

  listUnproved : Guards -> List (Expr ctx TyBool) -> List Unproved
  listUnproved env [] = []
  listUnproved env (x :: xs) = snd (factOf env x) ++ listUnproved env xs

  armFact : Guards -> CaseArm ctx t -> (ArgFact, List Unproved)
  armFact env (MkCaseArm _ x) = factOf env x

  -- The arms' hull, from the first arm's interval, and their unproved preconditions.
  armsFacts : Guards -> Interval -> List (CaseArm ctx t) -> (Interval, List Unproved)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  argsFacts : Guards r -> Args {r} ctx ts -> (List ArgFact, List (Unproved r))
  argsFacts env ArgNil = ([], [])
  argsFacts env (ArgCons x xs) = let (f, u) = factOf env x; (fs, us) = argsFacts env xs in (f :: fs, u ++ us)

  namedUnproved : Guards r -> NamedArgs {r} ctx -> List (Unproved r)
  namedUnproved env NamedNil = []
  namedUnproved env (NamedCons _ _ x xs) = snd (factOf env x) ++ namedUnproved env xs

  listUnproved : Guards r -> List (Expr {r} ctx TyBool) -> List (Unproved r)
  listUnproved env [] = []
  listUnproved env (x :: xs) = snd (factOf env x) ++ listUnproved env xs

  armFact : Guards r -> CaseArm {r} ctx t -> (ArgFact, List (Unproved r))
  armFact env (MkCaseArm _ x) = factOf env x

  -- The arms' hull, from the first arm's interval, and their unproved preconditions.
  armsFacts : Guards r -> Interval -> List (CaseArm {r} ctx t) -> (Interval, List (Unproved r))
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
  armsFacts env i [] = (i, [])
  armsFacts env i (a :: as) = let (fa, ua) = armFact env a; (j, us) = armsFacts env (hull i (argInterval fa)) as in (j, ua ++ us)

||| A term's interval where its guards hold.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
intervalUnder : Guards -> Expr ctx t -> Interval
=======
intervalUnder : Guards r -> Expr {r} ctx t -> Interval
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
intervalUnder : Guards r -> Expr {r} ctx t -> Interval
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
intervalUnder : Guards r -> Expr {r} ctx t -> Interval
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
intervalUnder : Guards r -> Expr {r} ctx t -> Interval
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
intervalUnder env e = (fst (factOf env e)).argInterval

mutual
  ||| Every registry function a term applies, at every depth.
  export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  fnsOf : Expr ctx t -> List ScalarFn
  fnsOf (EApply f as) = f :: argsFns as
  fnsOf (ECall _ _ as) = namedFns as
  fnsOf (EAnd x xs) = fnsOf x ++ listFns xs
  fnsOf (EOr x xs) = fnsOf x ++ listFns xs
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  fnsOf : Expr {r} ctx t -> List (ScalarFn r)
  fnsOf (EApply f as) = f :: argsFns as
  fnsOf (ECall _ _ as) = namedFns as
  fnsOf (EAnd x y ys) = fnsOf x ++ fnsOf y ++ listFns ys
  fnsOf (EOr x y ys) = fnsOf x ++ fnsOf y ++ listFns ys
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
  fnsOf (ENot x) = fnsOf x
  fnsOf (ECond c a b) = fnsOf c ++ fnsOf a ++ fnsOf b
  fnsOf (EIn x _ _) = fnsOf x
  fnsOf (ESumTag _ x) = fnsOf x
  fnsOf (ESumField x _ _ _) = fnsOf x
  fnsOf (ESumMake _ _ as) = namedFns as
  fnsOf (ECases x (MkCaseArm _ a) as) = fnsOf x ++ fnsOf a ++ armsFns as
  fnsOf _ = []

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  argsFns : Args ctx ts -> List ScalarFn
  argsFns ArgNil = []
  argsFns (ArgCons x xs) = fnsOf x ++ argsFns xs

  namedFns : NamedArgs ctx -> List ScalarFn
  namedFns NamedNil = []
  namedFns (NamedCons _ _ x xs) = fnsOf x ++ namedFns xs

  listFns : List (Expr ctx TyBool) -> List ScalarFn
  listFns [] = []
  listFns (x :: xs) = fnsOf x ++ listFns xs

  armsFns : List (CaseArm ctx t) -> List ScalarFn
  armsFns [] = []
  armsFns (MkCaseArm _ x :: xs) = fnsOf x ++ armsFns xs

||| The installed helpers a term's SQL would call that no definition installs (Scalar.Helpers).
export
undefinedHelpersOf : Expr ctx t -> List FixedObj
undefinedHelpersOf e = concatMap undefinedHelpers (fnsOf e)

||| Every precondition of a term's functions that no interval proves (empty: no row's value makes the term raise).
export
unprovedOf : Expr ctx t -> List Unproved
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  argsFns : Args {r} ctx ts -> List (ScalarFn r)
  argsFns ArgNil = []
  argsFns (ArgCons x xs) = fnsOf x ++ argsFns xs

  namedFns : NamedArgs {r} ctx -> List (ScalarFn r)
  namedFns NamedNil = []
  namedFns (NamedCons _ _ x xs) = fnsOf x ++ namedFns xs

  listFns : List (Expr {r} ctx TyBool) -> List (ScalarFn r)
  listFns [] = []
  listFns (x :: xs) = fnsOf x ++ listFns xs

  armsFns : List (CaseArm {r} ctx t) -> List (ScalarFn r)
  armsFns [] = []
  armsFns (MkCaseArm _ x :: xs) = fnsOf x ++ armsFns xs

||| Every precondition of a term's functions that no interval proves (empty: no row's value makes the term raise).
export
unprovedOf : Expr {r} ctx t -> List (Unproved r)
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
unprovedOf e = snd (factOf [] e)

------------------------------------------------------------------------------------------------------------------------
-- Refusals
------------------------------------------------------------------------------------------------------------------------

-- An unproved precondition as the refusal names it: what the operand must be, where a refusal states it.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
partialOf : Precondition -> Lookup PartialPrecondition
partialOf (NonZeroDivisor _) = Found NonZero
partialOf (NonNegativeArg _) = Found NonNegative
partialOf (NoOverflow t) = case bounds (tyInterval t) of
  Found (lo, hi) => Found (Within (show lo) (show hi))
  Missing => Found Finite
partialOf (CastTotal _ to) = case bounds (tyInterval to) of
  Found (lo, hi) => Found (Within (show lo) (show hi))
  Missing => Found (LexicalForm to)
partialOf (ValidNumberText _ t) = Found (LexicalForm t)
partialOf (ValidBase64Text _) = Found (LexicalForm TyBytea)
partialOf (ValidNfcUtf8 _) = Found (LexicalForm TyText)
partialOf (FiniteNumeric _) = Found Finite
partialOf NonZeroVectors = Found NonZero
partialOf _ = Missing
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
partialOf : RosterSpell r -> Precondition r -> Lookup PartialPrecondition
partialOf _ (NonZeroDivisor _) = Found NonZero
partialOf _ (NonNegativeArg _) = Found NonNegative
partialOf _ (NoOverflow t) = case bounds (tyInterval t) of
  Found (lo, hi) => Found (Within (show lo) (show hi))
  Missing => Found Finite
partialOf sp (CastTotal _ to) = case bounds (tyInterval to) of
  Found (lo, hi) => Found (Within (show lo) (show hi))
  Missing => Found (LexicalForm (spellIn sp to))
partialOf sp (ValidNumberText _ t) = Found (LexicalForm (spellIn sp t))
partialOf _ (ValidBase64Text _) = Found (LexicalForm SpellBytea)
partialOf _ (ValidNfcUtf8 _) = Found (LexicalForm SpellText)
partialOf _ (FiniteNumeric _) = Found Finite
partialOf _ NonZeroVectors = Found NonZero
partialOf _ _ = Missing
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

||| An unproved precondition as the refusal at a term's node: what the operand must be, or NotImplemented where no
||| refusal names it.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
unprovedRefusal : JsonPath -> Unproved -> Refusal
unprovedRefusal at (MkUnproved fn pre) = MkRefusal (InDescription at) (case partialOf pre of
  Found p => PartialOperation fn p
  Missing => NotImplemented ("a computed attribute applying " ++ fn ++ " where its precondition is proved by no interval"))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
unprovedRefusal : RosterSpell r -> JsonPath -> Unproved r -> Refusal
unprovedRefusal sp at (MkUnproved fn pre) = MkRefusal (InDescription at) (case partialOf sp pre of
  Found p => PartialOperation (fnKey sp fn) p
  Missing => NotImplemented (ComputedUnprovedPrecondition (fnKey sp fn)))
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

