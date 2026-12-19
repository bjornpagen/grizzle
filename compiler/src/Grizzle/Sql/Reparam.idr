||| A statement's parameters, read and renumbered: every `$n` a SELECT binds (paramsUsed), and the same SELECT over a
||| parameter list of its own, each `$n` moved to its place there (reparamSelect). A law's judge takes exactly the
||| parameters its probe reads (ROW-ABI: a judge's arity is its own statement's, never its write's), so no judge passes
||| PostgreSQL's 100 arguments for parameters it never reads.
module Grizzle.Sql.Reparam

import Data.List
import Data.List1
import Data.Vect
import Data.Fin
import Grizzle.Sql.Ast

%default total

||| An applicative over a parameter's renumbering: each `$n` met is collected, and moved where `move` places it.
public export
record Re (q : Nat) (a : Type) where
  constructor MkRe
  used : List Nat
  value : Maybe a

Functor (Re q) where
  map f (MkRe u v) = MkRe u (map f v)

Applicative (Re q) where
  pure x = MkRe [] (Just x)
  (MkRe u f) <*> (MkRe w x) = MkRe (u ++ w) (f <*> x)

mutual
  rExpr : (Fin p -> Re q (Fin q)) -> SqlExpr p n -> Re q (SqlExpr q n)
  rExpr _ (ELit l) = pure (ELit l)
  rExpr f (EParam k) = EParam <$> f k
  rExpr _ (ECol a c) = pure (ECol a c)
  rExpr _ (EUnqualCol c) = pure (EUnqualCol c)
  rExpr _ (EVar v) = pure (EVar v)
  rExpr _ EDomainValue = pure EDomainValue
  rExpr _ ESessionUser = pure ESessionUser
  rExpr _ (EExcluded c) = pure (EExcluded c)
  rExpr f (EFieldAccess e c) = (\e' => EFieldAccess e' c) <$> rExpr f e
  rExpr f (ESumArm e a) = (\e' => ESumArm e' a) <$> rExpr f e
  rExpr f (EUnOp o e) = EUnOp o <$> rExpr f e
  rExpr f (EBinOp o a b) = EBinOp o <$> rExpr f a <*> rExpr f b
  rExpr f (ECast e t) = (\e' => ECast e' t) <$> rExpr f e
  rExpr f (EFnCall g as) = EFnCall g <$> rExprs f as
  rExpr f (ESetConfig s ok v) = ESetConfig s ok <$> rExpr f v
  rExpr _ (ECurrentSetting s) = pure (ECurrentSetting s)
  rExpr _ (ECurrentSettingMissingOk s) = pure (ECurrentSettingMissingOk s)
  rExpr _ EAggCountStar = pure EAggCountStar
  rExpr f (EAggNullable c) = EAggNullable <$> rAgg f c
  rExpr f (EAggOfGroup c) = EAggOfGroup <$> rAgg f c
  rExpr f (ECoalesce a b) = ECoalesce <$> rExpr f a <*> rExpr f b
  rExpr f (ECase ws e) = ECase <$> rPairs1 f ws <*> rExpr f e
  rExpr f (ECaseSimple x ws e) = ECaseSimple <$> rExpr f x <*> rPairs1 f ws <*> rExpr f e
  rExpr f (EArray t es) = EArray t <$> rExprs f es
  rExpr f (ERow fs) = ERow <$> rExprs1 f fs
  rExpr f (EArraySubquery s) = EArraySubquery <$> rSelect f s
  rExpr f (EEqAny a b) = EEqAny <$> rExpr f a <*> rExpr f b
  rExpr f (EInList a bs) = EInList <$> rExpr f a <*> rExprs1 f bs
  rExpr f (EBetween a b c) = EBetween <$> rExpr f a <*> rExpr f b <*> rExpr f c
  rExpr f (ELike a b c) = ELike <$> rExpr f a <*> rExpr f b <*> rExpr f c
  rExpr f (EIsNfc e) = EIsNfc <$> rExpr f e
  rExpr f (ERunning a ps os) = ERunning <$> rRunning f a <*> rExprs f ps <*> rOrders1 f os
  rExpr f (ERunningBefore a ps os) = ERunningBefore <$> rRunning f a <*> rExprs f ps <*> rOrders1 f os
  rExpr f (EWindow a ps) = EWindow <$> rPartition f a <*> rExprs f ps

  rExprs : (Fin p -> Re q (Fin q)) -> List (SqlExpr p NotNull) -> Re q (List (SqlExpr q NotNull))
  rExprs _ [] = pure []
  rExprs f (e :: es) = (::) <$> rExpr f e <*> rExprs f es

  rExprs1 : (Fin p -> Re q (Fin q)) -> List1 (SqlExpr p NotNull) -> Re q (List1 (SqlExpr q NotNull))
  rExprs1 f (e ::: es) = (:::) <$> rExpr f e <*> rExprs f es

  rExprsV : (Fin p -> Re q (Fin q)) -> Vect k (SqlExpr p NotNull) -> Re q (Vect k (SqlExpr q NotNull))
  rExprsV _ [] = pure []
  rExprsV f (e :: es) = (::) <$> rExpr f e <*> rExprsV f es

  rPairs : (Fin p -> Re q (Fin q)) -> List (SqlExpr p NotNull, SqlExpr p NotNull) -> Re q (List (SqlExpr q NotNull, SqlExpr q NotNull))
  rPairs _ [] = pure []
  rPairs f ((a, b) :: rest) = (\a', b', r => (a', b') :: r) <$> rExpr f a <*> rExpr f b <*> rPairs f rest

  rPairs1 : (Fin p -> Re q (Fin q)) -> List1 (SqlExpr p NotNull, SqlExpr p NotNull) -> Re q (List1 (SqlExpr q NotNull, SqlExpr q NotNull))
  rPairs1 f ((a, b) ::: rest) = (\a', b', r => (a', b') ::: r) <$> rExpr f a <*> rExpr f b <*> rPairs f rest

  rRunning : (Fin p -> Re q (Fin q)) -> RunningAgg p -> Re q (RunningAgg q)
  rRunning _ RunCount = pure RunCount
  rRunning f (RunSum e) = RunSum <$> rExpr f e
  rRunning f (RunMin e) = RunMin <$> rExpr f e
  rRunning f (RunMax e) = RunMax <$> rExpr f e
  rRunning f (RunFirst e) = RunFirst <$> rExpr f e

  rPartition : (Fin p -> Re q (Fin q)) -> PartitionAgg p -> Re q (PartitionAgg q)
  rPartition _ PartCount = pure PartCount
  rPartition f (PartMin e) = PartMin <$> rExpr f e
  rPartition f (PartMax e) = PartMax <$> rExpr f e
  rPartition f (PartBoolOr e) = PartBoolOr <$> rExpr f e

  rOrder : (Fin p -> Re q (Fin q)) -> OrderItem p -> Re q (OrderItem q)
  rOrder f (MkOrderItem e d) = (\e' => MkOrderItem e' d) <$> rExpr f e

  rOrders : (Fin p -> Re q (Fin q)) -> List (OrderItem p) -> Re q (List (OrderItem q))
  rOrders _ [] = pure []
  rOrders f (o :: os) = (::) <$> rOrder f o <*> rOrders f os

  rOrders1 : (Fin p -> Re q (Fin q)) -> List1 (OrderItem p) -> Re q (List1 (OrderItem q))
  rOrders1 f (o ::: os) = (:::) <$> rOrder f o <*> rOrders f os

  rAgg : (Fin p -> Re q (Fin q)) -> AggCall p -> Re q (AggCall q)
  rAgg f (AggUnary o qn a os) = (\a', os' => AggUnary o qn a' os') <$> rExpr f a <*> rOrders f os

  rConj : (Fin p -> Re q (Fin q)) -> Conjunct p -> Re q (Conjunct q)
  rConj f (Holds e) = Holds <$> rExpr f e
  rConj f (ExistsIn s) = ExistsIn <$> rSelect f s
  rConj f (NotExistsIn s) = NotExistsIn <$> rSelect f s
  rConj f (AtOrPast side cs s) = AtOrPast side <$> rExprs1 f cs <*> rSelect f s

  rConjs : (Fin p -> Re q (Fin q)) -> List (Conjunct p) -> Re q (List (Conjunct q))
  rConjs _ [] = pure []
  rConjs f (c :: cs) = (::) <$> rConj f c <*> rConjs f cs

  rConjs1 : (Fin p -> Re q (Fin q)) -> List1 (Conjunct p) -> Re q (List1 (Conjunct q))
  rConjs1 f (c ::: cs) = (:::) <$> rConj f c <*> rConjs f cs

  rWhere : (Fin p -> Re q (Fin q)) -> WhereClause p -> Re q (WhereClause q)
  rWhere _ NoWhere = pure NoWhere
  rWhere f (WhereExpr cs) = WhereExpr <$> rConjs1 f cs

  rHaving : (Fin p -> Re q (Fin q)) -> HavingClause p -> Re q (HavingClause q)
  rHaving _ NoHaving = pure NoHaving
  rHaving f (HavingExpr e) = HavingExpr <$> rExpr f e

  rLimit : (Fin p -> Re q (Fin q)) -> LimitClause p -> Re q (LimitClause q)
  rLimit _ NoLimit = pure NoLimit
  rLimit f (LimitExpr e) = LimitExpr <$> rExpr f e

  rItemExpr : (Fin p -> Re q (Fin q)) -> ItemExpr p -> Re q (ItemExpr q)
  rItemExpr f (ItemPlain e) = ItemPlain <$> rExpr f e
  rItemExpr f (ItemMark s) = ItemMark <$> rSelect f s
  rItemExpr f (ItemNot i) = ItemNot <$> rItemExpr f i
  rItemExpr f (ItemAnd a b) = ItemAnd <$> rItemExpr f a <*> rItemExpr f b
  rItemExpr f (ItemOr a b) = ItemOr <$> rItemExpr f a <*> rItemExpr f b
  rItemExpr f (ItemCase ws e) = ItemCase <$> rItemPairs1 f ws <*> rItemExpr f e

  rItemPairs : (Fin p -> Re q (Fin q)) -> List (ItemExpr p, ItemExpr p) -> Re q (List (ItemExpr q, ItemExpr q))
  rItemPairs _ [] = pure []
  rItemPairs f ((a, b) :: rest) = (\a', b', r => (a', b') :: r) <$> rItemExpr f a <*> rItemExpr f b <*> rItemPairs f rest

  rItemPairs1 : (Fin p -> Re q (Fin q)) -> List1 (ItemExpr p, ItemExpr p) -> Re q (List1 (ItemExpr q, ItemExpr q))
  rItemPairs1 f ((a, b) ::: rest) = (\a', b', r => (a', b') ::: r) <$> rItemExpr f a <*> rItemExpr f b <*> rItemPairs f rest

  rItem : (Fin p -> Re q (Fin q)) -> SelectItem p -> Re q (SelectItem q)
  rItem f (SelectExpr e l) = (\e' => SelectExpr e' l) <$> rExpr f e
  rItem f (SelectTerm i l) = (\i' => SelectTerm i' l) <$> rItemExpr f i
  rItem _ SelectStar = pure SelectStar

  rItems : (Fin p -> Re q (Fin q)) -> List (SelectItem p) -> Re q (List (SelectItem q))
  rItems _ [] = pure []
  rItems f (i :: is) = (::) <$> rItem f i <*> rItems f is

  rItems1 : (Fin p -> Re q (Fin q)) -> List1 (SelectItem p) -> Re q (List1 (SelectItem q))
  rItems1 f (i ::: is) = (:::) <$> rItem f i <*> rItems f is

  rJoin : (Fin p -> Re q (Fin q)) -> JoinKind p -> Re q (JoinKind q)
  rJoin f (InnerJoin e) = InnerJoin <$> rExpr f e
  rJoin _ CrossJoin = pure CrossJoin

  rFrom : (Fin p -> Re q (Fin q)) -> FromItem p -> Re q (FromItem q)
  rFrom _ (FromTable t a) = pure (FromTable t a)
  rFrom _ (FromCte c a) = pure (FromCte c a)
  rFrom f (FromSubquery l s a) = (\s' => FromSubquery l s' a) <$> rSelect f s
  rFrom f (FromUnnest as a cs) = (\as' => FromUnnest as' a cs) <$> rExprs1 f as
  rFrom f (FromSnapshotXip s a c) = (\s' => FromSnapshotXip s' a c) <$> rExpr f s
  rFrom _ (FromOwnedOutside o a c) = pure (FromOwnedOutside o a c)
  rFrom _ (FromLargeObjects a i o) = pure (FromLargeObjects a i o)
  rFrom _ (FromInstallerRole a s c) = pure (FromInstallerRole a s c)
  rFrom f (FromUnadministered n a r) = (\n' => FromUnadministered n' a r) <$> rExpr f n
  rFrom _ (FromExtensionsAbsent n a nm s) = pure (FromExtensionsAbsent n a nm s)
  rFrom f (FromInstalled g as a cs) = (\as' => FromInstalled g as' a cs) <$> rExprs f as
  rFrom f (FromRowsFrom cs as a) = (\as' => FromRowsFrom cs as' a) <$> rExprsV f as
  rFrom f (FromJoin k l r) = FromJoin <$> rJoin f k <*> rFrom f l <*> rFrom f r

  rFroms : (Fin p -> Re q (Fin q)) -> List (FromItem p) -> Re q (List (FromItem q))
  rFroms _ [] = pure []
  rFroms f (x :: xs) = (::) <$> rFrom f x <*> rFroms f xs

  rCore : (Fin p -> Re q (Fin q)) -> SelectCore p -> Re q (SelectCore q)
  rCore f (MkSelectCore d is fs w g h) = MkSelectCore d <$> rItems1 f is <*> rFroms f fs <*> rWhere f w <*> rExprs f g <*> rHaving f h

  rCores : (Fin p -> Re q (Fin q)) -> List (SelectCore p) -> Re q (List (SelectCore q))
  rCores _ [] = pure []
  rCores f (c :: cs) = (::) <$> rCore f c <*> rCores f cs

  rCores1 : (Fin p -> Re q (Fin q)) -> List1 (SelectCore p) -> Re q (List1 (SelectCore q))
  rCores1 f (c ::: cs) = (:::) <$> rCore f c <*> rCores f cs

  rSelectBody : (Fin p -> Re q (Fin q)) -> SelectBody p -> Re q (SelectBody q)
  rSelectBody f (BodySingle c) = BodySingle <$> rCore f c
  rSelectBody f (BodyUnion k c cs) = BodyUnion k <$> rCore f c <*> rCores1 f cs

  rSelect : (Fin p -> Re q (Fin q)) -> SelectStmt p -> Re q (SelectStmt q)
  rSelect f (MkSelectStmt cs b os l o) = (\cs', b', os', l' => MkSelectStmt cs' b' os' l' o) <$> rCtes f cs <*> rSelectBody f b <*> rOrders f os <*> rLimit f l

  rCte : (Fin p -> Re q (Fin q)) -> Cte p -> Re q (Cte q)
  rCte f (MkCte n cs m b) = MkCte n cs m <$> rBody f b
  rCte f (MkLockCte n is fs w os s l) = (\is', fs', w', os' => MkLockCte n is' fs' w' os' s l) <$> rItems1 f is <*> rFroms f fs <*> rWhere f w <*> rOrders1 f os

  rCtes : (Fin p -> Re q (Fin q)) -> List (Cte p) -> Re q (List (Cte q))
  rCtes _ [] = pure []
  rCtes f (c :: cs) = (::) <$> rCte f c <*> rCtes f cs

  rSet : (Fin p -> Re q (Fin q)) -> SetAssign p -> Re q (SetAssign q)
  rSet f (MkSetAssign c e) = MkSetAssign c <$> rExpr f e

  rSets : (Fin p -> Re q (Fin q)) -> List (SetAssign p) -> Re q (List (SetAssign q))
  rSets _ [] = pure []
  rSets f (s :: ss) = (::) <$> rSet f s <*> rSets f ss

  rSets1 : (Fin p -> Re q (Fin q)) -> List1 (SetAssign p) -> Re q (List1 (SetAssign q))
  rSets1 f (s ::: ss) = (:::) <$> rSet f s <*> rSets f ss

  rRows : (Fin p -> Re q (Fin q)) -> RowsReturning p -> Re q (RowsReturning q)
  rRows _ NoRowsReturned = pure NoRowsReturned
  rRows f (ReturningRows is) = ReturningRows <$> rItems1 f is

  rReturning : (Fin p -> Re q (Fin q)) -> ReturningClause p -> Re q (ReturningClause q)
  rReturning _ NoReturning = pure NoReturning
  rReturning f (ReturningItems a is) = ReturningItems a <$> rItems1 f is

  rConflict : (Fin p -> Re q (Fin q)) -> OnConflict p -> Re q (OnConflict q)
  rConflict _ NoConflict = pure NoConflict
  rConflict _ (ConflictNothing t) = pure (ConflictNothing t)
  rConflict _ ConflictSkip = pure ConflictSkip
  rConflict f (ConflictUpdate t ss w) = ConflictUpdate t <$> rSets1 f ss <*> rWhere f w
  rConflict _ (ConflictDoSelect t l) = pure (ConflictDoSelect t l)

  rValues : (Fin p -> Re q (Fin q)) -> List (List1 (SqlExpr p NotNull)) -> Re q (List (List1 (SqlExpr q NotNull)))
  rValues _ [] = pure []
  rValues f (r :: rs) = (::) <$> rExprs1 f r <*> rValues f rs

  rSource : (Fin p -> Re q (Fin q)) -> InsertSource p -> Re q (InsertSource q)
  rSource f (InsertValues (r ::: rs)) = (\r', rs' => InsertValues (r' ::: rs')) <$> rExprs1 f r <*> rValues f rs
  rSource f (InsertSelect s) = InsertSelect <$> rSelect f s

  rDmlWhere : (Fin p -> Re q (Fin q)) -> DmlWhere p -> Re q (DmlWhere q)
  rDmlWhere _ DmlNoWhere = pure DmlNoWhere
  rDmlWhere f (DmlWhereExpr cs) = DmlWhereExpr <$> rConjs1 f cs

  rBody : (Fin p -> Re q (Fin q)) -> SqlBody p -> Re q (SqlBody q)
  rBody f (BodySelect s) = BodySelect <$> rSelect f s
  rBody f (BodyInsert (MkInsertStmt cs t a cols src oc ret)) =
    (\cs', src', oc', ret' => BodyInsert (MkInsertStmt cs' t a cols src' oc' ret')) <$> rCtes f cs <*> rSource f src <*> rConflict f oc <*> rRows f ret
  rBody f (BodyUpdate (MkUpdateStmt cs t a ss fs w ret)) =
    (\cs', ss', fs', w', ret' => BodyUpdate (MkUpdateStmt cs' t a ss' fs' w' ret')) <$> rCtes f cs <*> rSets1 f ss <*> rFroms f fs <*> rDmlWhere f w <*> rReturning f ret
  rBody f (BodyDelete (MkDeleteStmt cs t a us w ret)) =
    (\cs', us', w', ret' => BodyDelete (MkDeleteStmt cs' t a us' w' ret')) <$> rCtes f cs <*> rFroms f us <*> rDmlWhere f w <*> rRows f ret

||| Every `$n` a SELECT binds, each once, ascending.
export
paramsUsed : {p : Nat} -> SelectStmt p -> List (Fin p)
paramsUsed {p} s = mapMaybe (\n => natToFin n p) (sort (nub (rSelect {q = p} (\k => MkRe [finToNat k] (Just k)) s).used))

||| A SELECT over `used`, the parameters it binds in that order: each `$n` moved to its place in `used`; a `$n` outside
||| `used` leaves it none.
export
reparamSelect : (used : List (Fin p)) -> SelectStmt p -> Maybe (SelectStmt (length used))
reparamSelect used s = (rSelect (\k => MkRe [] (placeOf k used)) s).value
  where
    placeOf : Fin p -> (xs : List (Fin p)) -> Maybe (Fin (length xs))
    placeOf _ [] = Nothing
    placeOf k (x :: xs) = if k == x then Just FZ else map FS (placeOf k xs)
