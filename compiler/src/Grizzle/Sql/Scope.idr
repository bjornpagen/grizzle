||| Where a statement's aliases are in scope, and what each reference names there. PostgreSQL resolves `a.col` in the
||| scopes enclosing the reference only, innermost first (parse_relation.c refnameNamespaceItem, walking
||| ParseState.parentParseState), and refuses any other at parse time, 42P01 "missing FROM-clause entry for table":
||| - a SELECT's select list, WHERE, GROUP BY, HAVING, ORDER BY and LIMIT read its own FROM, then the scopes around it
|||   (a sublink, EXISTS or ARRAY(...), reads its outer rows);
||| - a FROM item reads none of its sibling items, except a LATERAL subquery and a function call, which read the items
|||   to their left; a JOIN's ON reads its own two sides alone;
||| - a WITH entry's body reads the scopes around its statement, never that statement's FROM;
||| - an INSERT's source reads nothing of its target; an UPDATE's or DELETE's SET, WHERE and RETURNING read the target
|||   and its FROM or USING items.
||| Plan.Project types the planner's column references by the printed FROM scope, so a planned statement names none
||| outside it; strayAliases is the backstop it is checked by (an internal compiler error, never SQL PostgreSQL
||| refuses).
|||
||| The same scopes say what a SELECT reads (usesOfSelect): each `a.col` with the table, WITH entry or computed rows
||| `a` stands for where it is read, each `*` with the aliases it stands over, and each output label read bare.
|||
||| Two passes: a statement is first reduced to what its scoping keeps (Reads: each reference and where each part
||| reads), each function of the reduction taking one argument as Sql.Ast's own walk does, then that tree is read with
||| the scopes it states. The scopes are no argument of the walk over the statement's many types.
module Grizzle.Sql.Scope

import Data.List
import Data.List1
import Data.Vect
import Grizzle.Base.Prelude
import Grizzle.Name
import Grizzle.Sql.Ast

%default total

||| What an alias stands for where a FROM binds it.
public export
data Bound : Type where
  ||| A table or view, by its name.
  Stored : ObjRef -> Bound
  ||| A WITH entry, by the entry's name.
  Entry : SqlIdent -> Bound
  ||| Rows computed where they are read: a subquery's, a function's.
  Computed : Bound

||| One use a statement makes of what it names.
public export
data Use : Type where
  ||| `alias.column` read, the alias standing for `bound` where it is read.
  ReadColumn : (alias : SqlIdent) -> (bound : Bound) -> (column : SqlIdent) -> Use
  ||| `*` over an alias: every column of it read.
  ReadWhole : (alias : SqlIdent) -> (bound : Bound) -> Use
  ||| An output column read by its bare label.
  ReadLabel : (label : SqlIdent) -> Use

||| An alias with what it stands for.
Binding : Type
Binding = (SqlIdent, Bound)

||| What the scoping of a statement keeps of it.
data Reads : Type where
  ||| Nothing read.
  None : Reads
  ||| `a.col`: the alias a column reference names, and the column.
  Ref : SqlIdent -> SqlIdent -> Reads
  ||| A column named bare: an output label.
  Bare : SqlIdent -> Reads
  ||| `*`: every column of every alias of the innermost scope.
  Star : Reads
  ||| Two parts read in the same scopes.
  Both : Reads -> Reads -> Reads
  ||| A part reading a new innermost scope, the aliases given (a FROM's), and nothing to its left.
  Binds : List Binding -> Reads -> Reads
  ||| A part reading the FROM items to its left as its innermost scope: a LATERAL subquery, a function call in FROM.
  LeftOf : Reads -> Reads
  ||| A FROM list from its first item, nothing to the left of it.
  Fresh : Reads -> Reads
  ||| A FROM item (its aliases, what it reads) and the items after it, which have it to their left.
  Item : List Binding -> Reads -> Reads -> Reads
  ||| `l JOIN r ON on`: its left side (aliases, reads), its right side, which has the left side to its left, and its ON,
  ||| which reads its two sides alone.
  Joined : List Binding -> Reads -> List Binding -> Reads -> Reads -> Reads
  ||| A DML target's clauses (`SET`, `WHERE`, `ON CONFLICT`, `RETURNING`), where unqualified column references name
  ||| columns of `target` under alias `alias`.
  InTarget : SqlIdent -> ObjRef -> Reads -> Reads
  ||| A `SELECT` query, resetting any enclosing DML target so unqualified `ORDER BY`/`GROUP BY` references stay labels.
  InSelect : Reads -> Reads

||| Lists of bindings joined (one type, so no `++` of Data.Vect is tried).
cat : List a -> List a -> List a
cat xs ys = xs ++ ys

||| The aliases a FROM item binds, each with what it stands for: its own, or both sides' of a join.
export
aliasesOf : FromItem p -> List Binding
aliasesOf (FromTable t a) = (a, Stored t) :: Nil
aliasesOf (FromCte c a) = (a, Entry c) :: Nil
aliasesOf (FromSubquery _ _ a) = (a, Computed) :: Nil
aliasesOf (FromUnnest _ a _) = (a, Computed) :: Nil
aliasesOf (FromSnapshotXip _ a _) = (a, Computed) :: Nil
aliasesOf (FromOwnedOutside _ a _) = (a, Computed) :: Nil
aliasesOf (FromLargeObjects a _ _) = (a, Computed) :: Nil
aliasesOf (FromInstallerRole a _ _) = (a, Computed) :: Nil
aliasesOf (FromUnadministered _ a _) = (a, Computed) :: Nil
aliasesOf (FromExtensionsAbsent _ a _ _) = (a, Computed) :: Nil
aliasesOf (FromInstalled _ _ a _) = (a, Computed) :: Nil
aliasesOf (FromRowsFrom _ _ a) = (a, Computed) :: Nil
aliasesOf (FromJoin _ l r) = cat (aliasesOf l) (aliasesOf r)

export
aliasesOfAll : List (FromItem p) -> List Binding
aliasesOfAll [] = Nil
aliasesOfAll (f :: fs) = cat (aliasesOf f) (aliasesOfAll fs)

aliasesOfCore : SelectCore p -> List Binding
aliasesOfCore (MkSelectCore _ _ fr _ _ _) = aliasesOfAll fr

mutual
  rExpr : SqlExpr p n -> Reads
  rExpr (ELit _) = None
  rExpr (EParam _) = None
  rExpr (ECol a c) = Ref a c
  rExpr (EUnqualCol c) = Bare c
  rExpr (EVar _) = None
  rExpr EDomainValue = None
  rExpr ESessionUser = None
  rExpr (EExcluded _) = None
  rExpr (EFieldAccess e _) = rExpr e
  rExpr (ESumArm e _) = rExpr e
  rExpr (EArrayFirst e) = rExpr e
  rExpr (EUnOp _ e) = rExpr e
  rExpr (EBinOp _ a b) = Both (rExpr a) (rExpr b)
  rExpr (ECast e _) = rExpr e
  rExpr (EFnCall _ as) = rExprs as
  rExpr (ESetConfig _ _ v) = rExpr v
  rExpr (ECurrentSetting _) = None
  rExpr (ECurrentSettingMissingOk _) = None
  rExpr (EArrayLower e) = rExpr e
  rExpr (EArrayNdims e) = rExpr e
  rExpr (EArrayNoNulls _ e) = rExpr e
  rExpr EAggCountStar = None
  rExpr (EAggNullable c) = rAgg c
  rExpr (EAggOfGroup c) = rAgg c
  rExpr (ECoalesce a b) = Both (rExpr a) (rExpr b)
  rExpr (ECase ((c, v) ::: ws) e) = Both (Both (rExpr c) (rExpr v)) (Both (rPairs ws) (rExpr e))
  rExpr (ECaseSimple x ((c, v) ::: ws) e) = Both (rExpr x) (Both (Both (rExpr c) (rExpr v)) (Both (rPairs ws) (rExpr e)))
  rExpr (EArray _ es) = rExprs es
  rExpr (ERow (f ::: fs)) = Both (rExpr f) (rExprs fs)
  rExpr (EArraySubquery q) = rSelect q
  rExpr (EInitPlan e) = rExpr e
  rExpr (EEqAny a b) = Both (rExpr a) (rExpr b)
  rExpr (EInList a (b ::: bs)) = Both (rExpr a) (Both (rExpr b) (rExprs bs))
  rExpr (EBetween a b c) = Both (rExpr a) (Both (rExpr b) (rExpr c))
  rExpr (ELike a b c) = Both (rExpr a) (Both (rExpr b) (rExpr c))
  rExpr (EIsNfc e) = rExpr e
  rExpr (ERunning a ps (MkOrderItem e _ ::: os)) = Both (rRunning a) (Both (rExprs ps) (Both (rExpr e) (rOrder os)))
  rExpr (ERunningBefore a ps (MkOrderItem e _ ::: os)) = Both (rRunning a) (Both (rExprs ps) (Both (rExpr e) (rOrder os)))
  rExpr (EWindow a ps) = Both (rPartition a) (rExprs ps)

  rRunning : RunningAgg p -> Reads
  rRunning RunCount = None
  rRunning (RunSum e) = rExpr e
  rRunning (RunMin e) = rExpr e
  rRunning (RunMax e) = rExpr e
  rRunning (RunMaxWhere e c) = Both (rExpr e) (rExpr c)
  rRunning (RunRangeAgg e) = rExpr e
  rRunning (RunFirst e) = rExpr e

  rPartition : PartitionAgg p -> Reads
  rPartition PartCount = None
  rPartition (PartSum e) = rExpr e
  rPartition (PartMin e) = rExpr e
  rPartition (PartMax e) = rExpr e
  rPartition (PartBoolOr e) = rExpr e

  rExprs : List (SqlExpr p NotNull) -> Reads
  rExprs [] = None
  rExprs (e :: es) = Both (rExpr e) (rExprs es)

  rExprsV : Vect k (SqlExpr p NotNull) -> Reads
  rExprsV [] = None
  rExprsV (e :: es) = Both (rExpr e) (rExprsV es)

  rPairs : List (SqlExpr p NotNull, SqlExpr p NotNull) -> Reads
  rPairs [] = None
  rPairs ((a, b) :: rest) = Both (Both (rExpr a) (rExpr b)) (rPairs rest)

  rOrder : List (OrderItem p) -> Reads
  rOrder [] = None
  rOrder (MkOrderItem e _ :: rest) = Both (rExpr e) (rOrder rest)

  rAgg : AggCall p -> Reads
  rAgg (AggUnary _ _ a os) = Both (rExpr a) (rOrder os)
  rAgg (AggStringAgg a sep os) = Both (Both (rExpr a) (rExpr sep)) (rOrder os)

  rConj : Conjunct p -> Reads
  rConj (Holds e) = rExpr e
  rConj (ExistsIn q) = rSelect q
  rConj (NotExistsIn q) = rSelect q
  rConj (AtOrPast _ (c ::: cs) q) = Both (rExpr c) (Both (rExprs cs) (rSelect q))

  rConjs : List (Conjunct p) -> Reads
  rConjs [] = None
  rConjs (c :: cs) = Both (rConj c) (rConjs cs)

  rWhere : WhereClause p -> Reads
  rWhere NoWhere = None
  rWhere (WhereExpr (c ::: cs)) = Both (rConj c) (rConjs cs)

  rDml : DmlWhere p -> Reads
  rDml DmlNoWhere = None
  rDml (DmlWhereExpr (c ::: cs)) = Both (rConj c) (rConjs cs)

  rItemExpr : ItemExpr p -> Reads
  rItemExpr (ItemPlain e) = rExpr e
  rItemExpr (ItemMark q) = rSelect q
  rItemExpr (ItemNot x) = rItemExpr x
  rItemExpr (ItemAnd a b) = Both (rItemExpr a) (rItemExpr b)
  rItemExpr (ItemOr a b) = Both (rItemExpr a) (rItemExpr b)
  rItemExpr (ItemCase ((c, v) ::: ws) e) = Both (Both (rItemExpr c) (rItemExpr v)) (Both (rItemWhens ws) (rItemExpr e))

  rItemWhens : List (ItemExpr p, ItemExpr p) -> Reads
  rItemWhens [] = None
  rItemWhens ((c, v) :: rest) = Both (Both (rItemExpr c) (rItemExpr v)) (rItemWhens rest)

  rItem : SelectItem p -> Reads
  rItem (SelectExpr e _) = rExpr e
  rItem (SelectTerm i _) = rItemExpr i
  rItem SelectStar = Star

  rItems : List (SelectItem p) -> Reads
  rItems [] = None
  rItems (i :: is) = Both (rItem i) (rItems is)

  rFrom : FromItem p -> Reads
  rFrom (FromTable _ _) = None
  rFrom (FromCte _ _) = None
  rFrom (FromSubquery NonLateral q _) = rSelect q
  rFrom (FromSubquery Lateral q _) = LeftOf (rSelect q)
  rFrom (FromUnnest (a ::: as) _ _) = LeftOf (Both (rExpr a) (rExprs as))
  rFrom (FromSnapshotXip s _ _) = LeftOf (rExpr s)
  rFrom (FromOwnedOutside _ _ _) = None
  rFrom (FromLargeObjects _ _ _) = None
  rFrom (FromInstallerRole _ _ _) = None
  rFrom (FromUnadministered n _ _) = LeftOf (rExpr n)
  rFrom (FromExtensionsAbsent _ _ _ _) = None
  rFrom (FromInstalled _ as _ _) = LeftOf (rExprs as)
  rFrom (FromRowsFrom _ as _) = LeftOf (rExprsV as)
  rFrom (FromJoin (InnerJoin on) l r) = Joined (aliasesOf l) (rFrom l) (aliasesOf r) (rFrom r) (rExpr on)
  rFrom (FromJoin CrossJoin l r) = Joined (aliasesOf l) (rFrom l) (aliasesOf r) (rFrom r) None

  rFroms : List (FromItem p) -> Reads
  rFroms [] = None
  rFroms (f :: fs) = Item (aliasesOf f) (rFrom f) (rFroms fs)

  ||| A SELECT block: its FROM list, then its terms in the scope its FROM binds.
  rCore : SelectCore p -> Reads
  rCore (MkSelectCore _ (i ::: is) fr wh gb hv) =
    Both (Fresh (rFroms fr))
         (Binds (aliasesOfAll fr) (Both (rItem i) (Both (rItems is) (Both (rWhere wh) (Both (rExprs gb) (rHaving hv))))))

  rHaving : HavingClause p -> Reads
  rHaving NoHaving = None
  rHaving (HavingExpr e) = rExpr e

  rCores : List (SelectCore p) -> Reads
  rCores [] = None
  rCores (c :: cs) = Both (rCore c) (rCores cs)

  rLimit : LimitClause p -> Reads
  rLimit NoLimit = None
  rLimit (LimitExpr e) = rExpr e

  ||| WITH entries: each body in the scopes around its statement, never that statement's FROM.
  rCtes : List (Cte p) -> Reads
  rCtes [] = None
  rCtes (MkCte _ _ _ b :: cs) = Both (rBody b) (rCtes cs)
  rCtes (MkRecursiveCte _ _ b s :: cs) = Both (Both (rCore b) (rCore s)) (rCtes cs)
  rCtes (MkLockCte _ (i ::: is) fr wh (MkOrderItem oe _ ::: os) _ _ :: cs) =
    Both (Both (Fresh (rFroms fr))
               (Binds (aliasesOfAll fr) (Both (rItem i) (Both (rItems is) (Both (rWhere wh) (Both (rExpr oe) (rOrder os)))))))
         (rCtes cs)

  rBody : SqlBody p -> Reads
  rBody (BodySelect q) = rSelect q
  rBody (BodyInsert q) = rInsert q
  rBody (BodyUpdate q) = rUpdate q
  rBody (BodyDelete q) = rDelete q

  ||| A SELECT: a single block's ORDER BY and LIMIT read its FROM; a union's read only its output labels.
  rSelect : SelectStmt p -> Reads
  rSelect (MkSelectStmt cs (BodySingle c) os l _) =
    InSelect (Both (rCtes cs) (Both (rCore c) (Binds (aliasesOfCore c) (Both (rOrder os) (rLimit l)))))
  rSelect (MkSelectStmt cs (BodyUnion _ c (d ::: ds)) os l _) =
    InSelect (Both (rCtes cs) (Both (rCore c) (Both (rCore d) (Both (rCores ds) (Both (rOrder os) (rLimit l))))))

  rSets : List (SetAssign p) -> Reads
  rSets [] = None
  rSets (MkSetAssign _ e :: rest) = Both (rExpr e) (rSets rest)

  rReturning : ObjRef -> ReturningClause p -> Reads
  rReturning _ NoReturning = None
  rReturning _ (ReturningItems DefaultReturningAliases (i ::: is)) = Both (rItem i) (rItems is)
  rReturning t (ReturningItems (CustomReturningAliases o n) (i ::: is)) =
    Binds ((o, Stored t) :: (n, Stored t) :: Nil) (Both (rItem i) (rItems is))

  rRowsReturning : RowsReturning p -> Reads
  rRowsReturning NoRowsReturned = None
  rRowsReturning (ReturningRows (i ::: is)) = Both (rItem i) (rItems is)

  rRow : List1 (SqlExpr p NotNull) -> Reads
  rRow (e ::: es) = Both (rExpr e) (rExprs es)

  rRows : List (List1 (SqlExpr p NotNull)) -> Reads
  rRows [] = None
  rRows (r :: rs) = Both (rRow r) (rRows rs)

  rConflict : OnConflict p -> Reads
  rConflict NoConflict = None
  rConflict (ConflictNothing _) = None
  rConflict ConflictSkip = None
  rConflict (ConflictDoSelect _ _) = None
  rConflict (ConflictUpdate _ (MkSetAssign _ e ::: ss) wh) = Both (rExpr e) (Both (rSets ss) (rWhere wh))

  rSource : InsertSource p -> Reads
  rSource (InsertValues (r ::: rs)) = Both (rRow r) (rRows rs)
  rSource (InsertSelect q) = rSelect q

  ||| An INSERT: its source reads nothing of its target; ON CONFLICT and RETURNING read the target.
  rInsert : InsertStmt p -> Reads
  rInsert (MkInsertStmt cs t a _ src oc ret) =
    Both (rCtes cs) (Both (rSource src) (Binds ((a, Stored t) :: Nil) (InTarget a t (Both (rConflict oc) (rRowsReturning ret)))))

  rUpdate : UpdateStmt p -> Reads
  rUpdate (MkUpdateStmt cs t a (MkSetAssign _ e ::: ss) fr wh ret) =
    Both (rCtes cs) (Both (Fresh (rFroms fr))
      (Binds ((a, Stored t) :: aliasesOfAll fr) (InTarget a t (Both (rExpr e) (Both (rSets ss) (Both (rDml wh) (rReturning t ret)))))))

  rDelete : DeleteStmt p -> Reads
  rDelete (MkDeleteStmt cs t a us wh ret) =
    Both (rCtes cs) (Both (Fresh (rFroms us))
      (Binds ((a, Stored t) :: aliasesOfAll us) (InTarget a t (Both (rDml wh) (rRowsReturning ret)))))

||| What `a` stands for in the scopes of `env`, innermost first.
boundIn : List (List Binding) -> SqlIdent -> Lookup Bound
boundIn [] _ = Missing
boundIn (sc :: env) a = case lookupAssoc a sc of
  Found b => Found b
  Missing => boundIn env a

||| The aliases `r` names that no scope of `env` (innermost first) binds, `left` the FROM items to the left of where it
||| stands.
strays : List (List Binding) -> List Binding -> Reads -> List SqlIdent
strays _ _ None = Nil
strays env _ (Ref a _) = case boundIn env a of
  Found _ => Nil
  Missing => a :: Nil
strays _ _ (Bare _) = Nil
strays _ _ Star = Nil
strays env left (Both a b) = cat (strays env left a) (strays env left b)
strays env _ (Binds as r) = strays (as :: env) Nil r
strays env left (LeftOf r) = strays (left :: env) Nil r
strays env _ (Fresh r) = strays env Nil r
strays env left (Item as r rest) = cat (strays env left r) (strays env (cat left as) rest)
strays env left (Joined al l ar r on) =
  cat (strays env left l) (cat (strays env (cat left al) r) (strays (cat al ar :: env) Nil on))
strays env left (InTarget _ _ r) = strays env left r
strays env left (InSelect r) = strays env left r

||| Every alias a column reference of the statement names where no FROM scope enclosing it binds it, in tree order:
||| none for a statement PostgreSQL parses. A statement standing alone (a planned query, a CTE's body, a subquery) is
||| closed: it reads no scope around it.
export
strayAliases : SelectStmt p -> List SqlIdent
strayAliases q = strays Nil Nil (rSelect q)

||| The same of a statement body of any kind.
export
strayAliasesOf : SqlBody p -> List SqlIdent
strayAliasesOf b = strays Nil Nil (rBody b)

wholeOf : List Binding -> List Use -> List Use
wholeOf [] acc = acc
wholeOf ((a, b) :: rest) acc = ReadWhole a b :: wholeOf rest acc

||| The uses `r` makes, before `acc`: each reference with what its alias stands for in the scopes of `env` (innermost
||| first), `left` the FROM items to the left of where it stands, and `tgt` the enclosing DML target (if any, outside a
||| nested `SELECT`). A reference no scope binds is no use (strays reports it).
uses : Maybe (SqlIdent, ObjRef) -> List (List Binding) -> List Binding -> Reads -> List Use -> List Use
uses _ _ _ None acc = acc
uses _ env _ (Ref a c) acc = case boundIn env a of
  Found b => ReadColumn a b c :: acc
  Missing => acc
uses (Just (a, t)) _ _ (Bare c) acc = ReadColumn a (Stored t) c :: acc
uses Nothing _ _ (Bare l) acc = ReadLabel l :: acc
uses _ [] _ Star acc = acc
uses _ (sc :: _) _ Star acc = wholeOf sc acc
uses tgt env left (Both a b) acc = uses tgt env left a (uses tgt env left b acc)
uses tgt env _ (Binds as r) acc = uses tgt (as :: env) Nil r acc
uses tgt env left (LeftOf r) acc = uses tgt (left :: env) Nil r acc
uses tgt env _ (Fresh r) acc = uses tgt env Nil r acc
uses tgt env left (Item as r rest) acc = uses tgt env left r (uses tgt env (cat left as) rest acc)
uses tgt env left (Joined al l ar r on) acc =
  uses tgt env left l (uses tgt env (cat left al) r (uses tgt (cat al ar :: env) Nil on acc))
uses _ env left (InTarget a t r) acc = uses (Just (a, t)) env left r acc
uses _ env left (InSelect r) acc = uses Nothing env left r acc

||| Every use a SELECT makes of what it names, in tree order: each column reference with what its alias stands for
||| where it is read, each `*`, each bare label.
export
usesOfSelect : SelectStmt p -> List Use
usesOfSelect q = uses Nothing Nil Nil (rSelect q) Nil

||| Every use a statement body (`SELECT`, `INSERT`, `UPDATE`, `DELETE`) makes of what it names, in tree order.
export
usesOfBody : SqlBody p -> List Use
usesOfBody b = uses Nothing Nil Nil (rBody b) Nil

||| Every use a standalone expression (such as a gate or PL/pgSQL call argument, including any nested subqueries) makes
||| of what it names, in tree order.
export
usesOfExpr : SqlExpr p n -> List Use
usesOfExpr e = uses Nothing Nil Nil (rExpr e) Nil
