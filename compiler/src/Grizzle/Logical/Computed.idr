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
import Grizzle.Schema.Names
import Grizzle.TypeSpelling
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
record Unproved (0 r : Roster) where
  constructor MkUnproved
  unprovedFn : ScalarFn r
  unprovedPre : (Precondition r)

||| An argument as a precondition reads it: its interval, and whether it is a literal.
record ArgFact where
  constructor MkArgFact
  argInterval : Interval
  argLiteral : Bool

argFactAt : List ArgFact -> Nat -> Lookup ArgFact
argFactAt [] _ = Missing
argFactAt (x :: _) Z = Found x
argFactAt (_ :: xs) (S n) = argFactAt xs n

-- Whether a cast is total by its types alone: to itself, a widening (Scalar.Registry.Widens), or an integer to text.
castTotalByType : (ScalarTy r) -> (ScalarTy r) -> Bool
castTotalByType from to = from == to || isFound (widens from to) || (integral from && to == TyText)

-- Whether a precondition holds of the arguments' facts and the result's unbounded interval.
proved : List ArgFact -> Interval -> (Precondition r) -> Bool
proved _ result (NoOverflow (TyNumeric NumericIntegral)) = within result numericSafeInterval
proved _ result (NoOverflow t) = integral t && within result (tyInterval t)
proved args _ (CastTotal from to) =
  castTotalByType from to ||
  (exactInteger from && case argFactAt args 0 of
    Found a => case to of
      TyNumeric (NumericFixed p s _) => within (argInterval a) (fixedIntegerInterval p s)
      _ => integral to && within (argInterval a) (tyInterval to)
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

||| The bounds the conditions guarding a term state, each of the term it bounds by its key (Logical.Expr's exprKey): a
||| column of the row context (KCol), or a computed operand (a sum a guard compares, read where the guard holds).
public export
Guards : (0 r : Roster) -> Type
Guards r = List (ExprKey r, Bound)

-- Tightest lower bound of two lower bounds (larger wins).
tighterLo : Lookup Integer -> Integer -> Lookup Integer
tighterLo Missing k = Found k
tighterLo (Found a) k = Found (if k > a then k else a)

-- Tightest upper bound of two upper bounds (smaller wins).
tighterHi : Lookup Integer -> Integer -> Lookup Integer
tighterHi Missing k = Found k
tighterHi (Found b) k = Found (if k < b then k else b)

||| A term's interval within every bound its guards state of it, the term by its key: combines lower and upper
||| half-bounds even over an `Unbounded` starting interval (such as `TyNumeric NumericIntegral` under `between`).
export
guarded : Guards r -> ExprKey r -> Interval -> Interval
guarded gs at i =
  let (lo0, hi0) = case bounds i of
        Found (a, b) => (Found a, Found b)
        Missing => (Missing, Missing)
      (lo, hi, ex) = collect gs lo0 hi0 [] in
  case (lo, hi) of
    (Found a, Found b) => if a <= b then foldl (\acc, k => narrowExcept k acc) (between a b) ex else i
    _ => i
  where
    collect : Guards r -> Lookup Integer -> Lookup Integer -> List Integer -> (Lookup Integer, Lookup Integer, List Integer)
    collect [] lo hi ex = (lo, hi, ex)
    collect ((k, b) :: rest) lo hi ex =
      if k /= at then collect rest lo hi ex
      else case b of
        AtLeast x => collect rest (tighterLo lo x) hi ex
        AtMost x => collect rest lo (tighterHi hi x) ex
        Exactly x => collect rest (tighterLo lo x) (tighterHi hi x) ex
        Except x => collect rest lo hi (x :: ex)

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

-- An integer literal's value, or none: a literal of an integral type, or a numeric's whose text is an integer.
data LitValue = IsInt Integer | NotInt

-- Whether a type's literals of integer text are integers: an integral type's, a numeric's of any typmod, or a
-- refinement's (guardedExact applies extracted bounds only where the unwrapped base is exactInteger).
integerValued : (ScalarTy r) -> Bool
integerValued (TyRefinement _) = True
integerValued (TyNumeric _) = True
integerValued t = integral t

litValue : Expr {r} ctx t -> LitValue
litValue (ELit t (LitInteger n)) = if integerValued t then IsInt n else NotInt
litValue (ELit t (LitTyped s)) = if integerValued t && isIntegerText s then IsInt (cast s) else NotInt
litValue _ = NotInt

-- The key a guard bounds: the compared term's own, under any value-preserving conversion (a relabel cast such as
-- numeric typmod -> numeric or natural -> int8, or a refinement read at its base / wrapped as its refinement), which
-- changes no value.
guardKey : Expr {r} ctx t -> ExprKey r
guardKey (EApply (FnCast a b) (ArgCons x ArgNil)) = if relabels a b then guardKey x else exprKey (EApply (FnCast a b) (ArgCons x ArgNil))
guardKey (EApply (FnAtBase _ _ _) (ArgCons x ArgNil)) = guardKey x
guardKey (EApply (FnAsRefinement _ _) (ArgCons x ArgNil)) = guardKey x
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
  failsAll [] = []
  failsAll (x :: xs) = snd (guardsOf x) ++ failsAll xs

------------------------------------------------------------------------------------------------------------------------
-- Order: what a condition states of which term lies below which
------------------------------------------------------------------------------------------------------------------------

-- Whether a cast keeps a value, so two terms cast alike compare as the terms do: an integer, or a refinement whose base
-- (`baseOf`) is one, to an integer type.
keepsValue : (ScalarTy r -> ScalarTy r) -> ScalarTy r -> ScalarTy r -> Bool
keepsValue baseOf from to = integral (baseOf from) && integral to

||| A term's key as order reads it: seen through every cast that keeps a value and every refinement read at its base
||| (`baseOf` a refinement's base type, any other type itself).
export
orderKeyOf : (ScalarTy r -> ScalarTy r) -> ExprKey r -> ExprKey r
orderKeyOf baseOf k@(KApply (FnCast a b) [x]) = if keepsValue baseOf a b then orderKeyOf baseOf x else k
orderKeyOf baseOf (KApply (FnAtBase _ _ _) [x]) = orderKeyOf baseOf x
orderKeyOf baseOf (KApply (FnAsRefinement _ _) [x]) = orderKeyOf baseOf x
orderKeyOf _ k = k

mutual
  ||| What a condition states of order where it holds: each `lt(a, b)` (or `gt(b, a)`) conjunct, its sides' order keys.
  export
  belowFacts : (ScalarTy r -> ScalarTy r) -> Expr {r} ctx TyBool -> List (ExprKey r, ExprKey r)
  belowFacts baseOf (EApply (FnCompare op t) (ArgCons a (ArgCons b ArgNil))) =
    let ka = orderKeyOf baseOf (exprKey a)
        kb = orderKeyOf baseOf (exprKey b) in
    case op of
      CmpLt => [(ka, kb)]
      CmpGt => [(kb, ka)]
      _ => []
  belowFacts baseOf (EAnd x y ys) = belowFacts baseOf x ++ belowFacts baseOf y ++ belowFactsAll baseOf ys
  belowFacts _ _ = []

  ||| What conjuncts state of order where they all hold.
  export
  belowFactsAll : (ScalarTy r -> ScalarTy r) -> List (Expr {r} ctx TyBool) -> List (ExprKey r, ExprKey r)
  belowFactsAll _ [] = []
  belowFactsAll baseOf (x :: xs) = belowFacts baseOf x ++ belowFactsAll baseOf xs

-- Applies integer guards only to exact-integer-typed terms (`exactInteger`), never to fractional numerics (whose
-- strict inequalities `x > k` do not imply `x >= k + 1`).
guardedExact : Guards r -> ScalarTy r -> ExprKey r -> Interval -> Interval
guardedExact env t key i = if exactInteger t then guarded env key i else i

mutual
  -- A term's interval and every precondition of its functions no interval proves, in reading order: every
  -- constructor read, every subterm walked; each column read within what the conditions guarding it state of it
  -- (`env`, Guards' bounds: an arm of `cond(c, a, b)` is read where c holds, or fails).
  factOf : Guards r -> Expr {r} ctx t -> (ArgFact, List (Unproved r))
  factOf env (ECol r c) = (MkArgFact (guardedExact env (colTy c) (KCol (rowPos r) (colPos c)) (tyInterval (colTy c))) False, [])
  factOf env e@(EParam _ t) = (MkArgFact (guardedExact env t (exprKey e) (tyInterval t)) False, [])
  factOf env e@(EClaim c) = (MkArgFact (guardedExact env (claimType c) (exprKey e) (tyInterval (claimType c))) False, [])
  factOf _ (ELit t (LitTyped s)) = (MkArgFact (if exactInteger t && isIntegerText s then point (cast s) else tyInterval t) True, [])
  factOf _ (ELit t (LitInteger n)) = (MkArgFact (if exactInteger t then point n else tyInterval t) True, [])
  factOf _ (ELit t _) = (MkArgFact (tyInterval t) True, [])
  factOf env ETransactionTime = (MkArgFact unbounded False, [])
  factOf env (EStamp _ t as) = (MkArgFact (tyInterval t) False, snd (argsFacts env as))
  -- a computed operand's interval within what its guards state of it (`cond(between(x, lo, hi), cast(t, x), …)`),
  -- looked up by `guardKey` so guards stated on a refinement apply when unwrapped via `FnAtBase`
  factOf env e@(EApply f as) =
    let (facts, inner) = argsFacts env as
        result = applyInterval f (map argInterval facts)
        rt = sigReturn (scalarSig f)
        unproved = map (MkUnproved f) (filter (not . proved facts result) (fnPreconditions f)) in
    (MkArgFact (guardedExact env rt (guardKey e) (clampTo rt result)) False, inner ++ unproved)
  factOf env (ECall _ t as) = (MkArgFact (tyInterval t) False, namedUnproved env as)
  factOf env (EAnd x y ys) = (MkArgFact unbounded False, snd (factOf env x) ++ snd (factOf env y) ++ listUnproved env ys)
  factOf env (EOr x y ys) = (MkArgFact unbounded False, snd (factOf env x) ++ snd (factOf env y) ++ listUnproved env ys)
  factOf env (ENot x) = (MkArgFact unbounded False, snd (factOf env x))
  factOf env e@(ECond c a b) =
    let (_, uc) = factOf env c
        (holds, fails) = guardsOf c
        (fa, ua) = factOf (holds ++ env) a
        (fb, ub) = factOf (fails ++ env) b in
    (MkArgFact (guardedExact env (exprTy a) (exprKey e) (hull (argInterval fa) (argInterval fb))) False, uc ++ ua ++ ub)
  factOf env (EIn x _ _) = (MkArgFact unbounded False, snd (factOf env x))
  factOf env (ESumTag t x) = (MkArgFact (tyInterval t) False, snd (factOf env x))
  factOf env (ESumField x _ _ t) = (MkArgFact (tyInterval t) False, snd (factOf env x))
  factOf env (ESumMake t _ as) = (MkArgFact (tyInterval t) False, namedUnproved env as)
  factOf env (ECases x a as) =
    let (fa, ua) = armFact env a
        (i, us) = armsFacts env (argInterval fa) as in
    (MkArgFact i False, snd (factOf env x) ++ ua ++ us)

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
  armsFacts env i [] = (i, [])
  armsFacts env i (a :: as) = let (fa, ua) = armFact env a; (j, us) = armsFacts env (hull i (argInterval fa)) as in (j, ua ++ us)

||| A term's interval where its guards hold.
export
intervalUnder : Guards r -> Expr {r} ctx t -> Interval
intervalUnder env e = (fst (factOf env e)).argInterval

mutual
  ||| Every registry function a term applies, at every depth.
  export
  fnsOf : Expr {r} ctx t -> List (ScalarFn r)
  fnsOf (EApply f as) = f :: argsFns as
  fnsOf (ECall _ _ as) = namedFns as
  fnsOf (EAnd x y ys) = fnsOf x ++ fnsOf y ++ listFns ys
  fnsOf (EOr x y ys) = fnsOf x ++ fnsOf y ++ listFns ys
  fnsOf (ENot x) = fnsOf x
  fnsOf (ECond c a b) = fnsOf c ++ fnsOf a ++ fnsOf b
  fnsOf (EIn x _ _) = fnsOf x
  fnsOf (ESumTag _ x) = fnsOf x
  fnsOf (ESumField x _ _ _) = fnsOf x
  fnsOf (ESumMake _ _ as) = namedFns as
  fnsOf (ECases x (MkCaseArm _ a) as) = fnsOf x ++ fnsOf a ++ armsFns as
  fnsOf _ = []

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

||| Every precondition of a term's functions that no interval proves under the given guards (empty: no row satisfying
||| the guards makes any tracked precondition raise).
export
unprovedUnder : Guards r -> Expr {r} ctx t -> List (Unproved r)
unprovedUnder env e = snd (factOf env e)

||| Whether every precondition of `f` itself (applied to `as` under `env`) is proved from its arguments' intervals.
export
fnProvedUnder : Guards r -> (f : ScalarFn r) -> Args {r} ctx (paramList (scalarSig f)) -> Bool
fnProvedUnder env f as =
  let (facts, _) = argsFacts env as
      result = applyInterval f (map argInterval facts) in
  all (proved facts result) (fnPreconditions f)

||| Every precondition of a term's functions that no interval proves (empty: no row's value makes the term raise).
export
unprovedOf : Expr {r} ctx t -> List (Unproved r)
unprovedOf = unprovedUnder []

------------------------------------------------------------------------------------------------------------------------
-- Refusals
------------------------------------------------------------------------------------------------------------------------

-- An unproved precondition as the refusal names it: what the operand must be, where a refusal states it.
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

||| An unproved precondition as the refusal at a term's node: what the operand must be, or NotImplemented where no
||| refusal names it.
export
unprovedRefusal : RosterSpell r -> JsonPath -> Unproved r -> Refusal
unprovedRefusal sp at (MkUnproved fn pre) = MkRefusal (InDescription at) (case partialOf sp pre of
  Found p => PartialOperation (fnKey sp fn) p
  Missing => NotImplemented (ComputedUnprovedPrecondition (fnKey sp fn)))

