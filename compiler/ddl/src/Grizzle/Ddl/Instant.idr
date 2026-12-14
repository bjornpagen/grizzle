module Grizzle.Ddl.Instant

-- Stamped instants' DDL. A lock group that stamps an instant (Desc WritingInstant) has two objects in the
-- installation's internals schema:
--
-- - its head, `h_<group>`: one row per key of the group, holding the last instant stamped at that key (`__instant`)
--   and the transaction that stamped it (`__xact`);
-- - its stamp function, `i_<group>(keys...)`, one array per attribute of the group's key. It answers, for each
--   distinct key the arrays hold, the call's instant there. That is the head's own instant when this transaction
--   already stamped the key. Otherwise it is greatest(the transaction's reading, the head's instant + 1), or the
--   reading alone at a key never stamped, and the head is advanced to it. The reading is transaction_timestamp() in
--   microseconds since the Unix epoch.
--
-- The head is advanced in the statement that stamps (INSERT ... ON CONFLICT DO UPDATE, in ascending key order), so its
-- row stays locked until the transaction ends. Two transactions stamping one key take turns, the later stamping
-- after the earlier's commit. A rolled-back transaction leaves the head as it was, and transactions stamping
-- different keys wait on nothing of each other's. Every stamp a transaction takes at one key is that one instant,
-- whatever relation or statement asks for it, so the rows of one call at one key share it. Instants at one key are
-- unique and rise in commit order, whatever the clock reads. The head is written only by the stamp function,
-- SECURITY DEFINER owned by the internals role, so no writer can state an instant: none emits a check of one.

import Data.List
import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Check.Schema
import Grizzle.Ddl.Role
import Grizzle.Ddl.Function
import Grizzle.Ddl.Object
import Grizzle.Ddl.Objects
import Grizzle.Ddl.Outcomes

%default total

||| A lock group's instant objects: its head table, the internals role's grants on it (which the stamp function, its
||| definer, writes through) and its stamp function.
public export
record InstantObjects where
  constructor MkInstantObjects
  head   : TableObj
  grants : List (GrantObj InternalsRole)
  stamp  : FunctionObj

-- Names ---------------------------------------------------------------------------------------------------------------

refuseAt : JsonPath -> RefusalKind -> Outcome a
refuseAt p k = Refused (neSingleton (MkRefusal (InDescription p) k))

-- A name the checker admitted as an author's: reaching DDL unspellable is an internal error.
user : String -> Outcome UserName
user s = case userName s of
  IsUserName u    => Done u
  NotUserName _ _ => Internal (MkIce ("a name refused at its declaration reached DDL: " ++ s))

alias : Bits32 -> SqlIdent
alias = spell . Alias

col : Bits32 -> SqlIdent -> SqlExpr NotNull
col a c = ECol (alias a) c

instantCol : SqlIdent
instantCol = spell (Fixed InstantColumn)

xactCol : SqlIdent
xactCol = spell (Fixed XactColumn)

-- Expressions ---------------------------------------------------------------------------------------------------------

-- The transaction's reading of the database clock, in microseconds since the Unix epoch: extract's numeric is exact
-- to the microsecond, so the product is whole and the cast to int8 drops nothing.
reading : SqlExpr NotNull
reading =
  ECast (EBinOp OpMul (EFnCall (Catalog FnExtract) [ELit (LitText "epoch" Refl), EFnCall (Catalog FnTransactionTimestamp) []])
                      (ELit (LitInt 1000000)))
        (TyBuiltin TInt8)

thisXact : SqlExpr NotNull
thisXact = EFnCall (Catalog FnPgCurrentXactId) []

conj : SqlExpr NotNull -> List (SqlExpr NotNull) -> SqlExpr NotNull
conj e [] = e
conj e (x :: xs) = EBinOp OpAnd e (conj x xs)

items : SqlIdent -> List1 SqlIdent -> List1 SelectItem
items a cs = map (\c => SelectExpr (ECol a c) DerivedLabel) cs

core : SelectDistinct -> List1 SelectItem -> List FromItem -> WhereClause -> SelectCore
core d is fs w = MkSelectCore d is fs w [] NoHaving

stmt : List Cte -> SelectBody -> List OrderItem -> SelectStmt
stmt cs b os = MkSelectStmt False cs b os NoLimit NoOffset NoRowLock

-- The stamp function's body over the group's key columns `ks` (its parameters p_0.. the arrays of each):
--
--   WITH q_0 (k...) AS (SELECT DISTINCT g_1.k... FROM unnest(p_0, ...) AS g_1 (k...)),
--   q_1 AS (INSERT INTO h AS g_0 (k..., __instant, __xact)
--             SELECT g_2.k..., <reading>, pg_current_xact_id() FROM q_0 AS g_2 ORDER BY g_2.k...
--           ON CONFLICT (k...) DO UPDATE SET __instant = greatest(<reading>, g_0.__instant + 1),
--             __xact = pg_current_xact_id() WHERE g_0.__xact <> pg_current_xact_id()
--           RETURNING g_0.k..., g_0.__instant)
--   SELECT g_3.k..., g_3.__instant FROM q_1 AS g_3
--   UNION ALL
--   SELECT g_4.k..., g_4.__instant FROM h AS g_4 JOIN q_0 AS g_5 ON g_4.k = g_5.k ... WHERE g_4.__xact = pg_current_xact_id()
--
-- The first branch is every key this statement stamped; the second, every key this transaction stamped before it,
-- whose head row the statement's snapshot holds at this transaction's own instant. The two are disjoint.
stampBody : QualIdent -> List1 SqlIdent -> List FnParam -> SelectStmt
stampBody h ks ps =
  let keys = spell (SubplanName 0)
      stamped = spell (SubplanName 1)
      withInstant = \a => appendl (items a ks) [SelectExpr (ECol a instantCol) DerivedLabel]
      distinctKeys = MkCte keys (forget ks) CteDefault (BodySelect (stmt []
        (BodySingle (core SelectDistinctAll (items (alias 1) ks)
          [FromFn False SrfUnnest (map (\p => EVar p.name) ps) (alias 1) (forget ks)] NoWhere)) []))
      proposed = stmt [] (BodySingle (core SelectAll
        (appendl (items (alias 2) ks) [SelectExpr reading DerivedLabel, SelectExpr thisXact DerivedLabel])
        [FromCte keys (alias 2)] NoWhere)) (map (\k => MkOrderItem (col 2 k) SortAsc) (forget ks))
      advance = MkInsertStmt [] h (alias 0) (appendl ks [instantCol, xactCol]) (InsertSelect proposed)
        (ConflictUpdate (ConflictCols ks)
          (MkSetAssign instantCol (EFnCall (Catalog FnGreatest) [reading, EBinOp OpAdd (col 0 instantCol) (ELit (LitInt 1))])
            ::: [MkSetAssign xactCol thisXact])
          (WhereExpr (EBinOp OpNeq (col 0 xactCol) thisXact)))
        (ReturningRows (withInstant (alias 0)))
      byKey = conj (keyEq (head ks)) (map keyEq (tail ks))
   in stmt [distinctKeys, MkCte stamped [] CteDefault (BodyInsert advance)]
        (BodyUnionAll (core SelectAll (withInstant (alias 3)) [FromCte stamped (alias 3)] NoWhere)
          (core SelectAll (withInstant (alias 4))
             [FromJoin (InnerJoin byKey) (FromTable h (alias 4)) (FromCte keys (alias 5))]
             (WhereExpr (EBinOp OpEq (col 4 xactCol) thisXact)) ::: []))
        []
  where
    keyEq : SqlIdent -> SqlExpr NotNull
    keyEq k = EBinOp OpEq (col 4 k) (col 5 k)

-- One lock group ------------------------------------------------------------------------------------------------------------

-- A key of at most 32 columns, as a primary key.
plainKey : JsonPath -> List1 SqlIdent -> Outcome KeyShape
plainKey at (c ::: cs) with ((neLength (MkNonEmpty c cs) <= 32)) proof p
  _ | True  = Done (PlainKey (MkNonEmpty c cs) p)
  _ | False = Refused (neSingleton (MkRefusal (InDescription at) (NotImplemented "a lock group of more than 32 key attributes stamping an instant")))

-- The stamp function's object: n arrays in, n key columns and the instant out, at most 100 together.
stampFunction : JsonPath -> QualIdent -> List FnParam -> FnResult -> RoleRef InternalsRole -> SelectStmt -> List (RoleRef WriterRole)
             -> Outcome FunctionObj
stampFunction at n ps r owner q ws with ((length ps + outColumns r <= 100)) proof fits
  _ | True  = Done (mintStamp n ps r fits owner q ws)
  _ | False = Refused (neSingleton (MkRefusal (InDescription at) (NotImplemented "a lock group of more than 49 key attributes stamping an instant")))

-- A key column of an instant head: the group's attribute, its column and its base type.
record KeyColumn where
  constructor MkKeyColumn
  attribute : UserName
  column    : SqlIdent
  type      : SqlType

-- One lock group's instant objects: its key attributes' columns, its head and its stamp function.
instantObjectsOf : Refinements -> RootName -> RoleRef InternalsRole -> List (RoleRef WriterRole) -> JsonPath -> LockGroupDesc
       -> Outcome InstantObjects
instantObjectsOf rs root owner writers p g =
  andThen (user g.name.text) (\gu =>
  andThen (traverseO keyColumn (indexed (neToList g.key))) (\cols => case cols of
    [] => Internal (MkIce "a lock group of no key attributes")
    (c :: cs) =>
      let ks = map (.column) (c ::: cs)
          internals = InternalsSchema root
          h = spellIn internals (InstantHead gu)
          ps = map (\(i, k) => MkFnParam (spell (ParamName (cast i))) (TyArray k.type)) (indexed (c :: cs))
          out = ResultTable (MkNonEmpty (field c) (map field cs ++ [MkCompositeField instantCol (TyBuiltin TInt8)]))
          stored = \k => StoredColumn k.column k.type (spell (Derived NotNullName (OnInstantHead gu (HeadKey [k.attribute])))) Supplied
          columns = MkNonEmpty (stored c)
                      (map stored cs
                        ++ [ StoredColumn instantCol (TyBuiltin TInt8) (spell (Derived NotNullName (OnInstantHead gu HeadInstant))) Supplied
                           , XactColumn xactCol (spell (Derived NotNullName (OnInstantHead gu HeadXact))) ])
          every = MkNonEmpty c.column (map (.column) cs ++ [instantCol, xactCol])
          grants = [ GrantSelect h every owner, GrantInsert InternalsWrites h every owner
                   , GrantUpdate InternalsWrites h (MkNonEmpty instantCol [xactCol]) owner ]
      in andThen (plainKey (p ++ [AtKey "key"]) ks) (\pk =>
         mapOutcome (MkInstantObjects (MkTableObj h Logged columns (spell (Derived PrimaryKeyName (OnInstantHead gu (HeadKey []))), pk) []) grants)
           (stampFunction (p ++ [AtKey "key"]) (spellIn internals (InstantStamp gu)) ps out owner (stampBody h ks ps) writers))))
  where
    field : KeyColumn -> CompositeField
    field k = MkCompositeField k.column k.type
    keyColumn : (Nat, AttributeDesc) -> Outcome KeyColumn
    keyColumn (j, MkAttribute n t) =
      andThen (user n.text) (\u =>
        mapOutcome (\res => MkKeyColumn u (spell (UserColumn u)) res.base) (resolve rs (p ++ [AtKey "key", AtIndex j, AtKey "type"]) t))

-- The names of the lock groups some base relation's instant is stamped in, each once.
stampingGroups : SemanticDesc -> List String
stampingGroups d = nub (concatMap (\s => concatMap instantsOf s.relations) (neToList d.schemas))
  where
    instantsOf : RelationDesc -> List String
    instantsOf r = case r.definition of
      DefinitionBase _ attrs => concatMap (\a => case a.writing of { WritingInstant g => [g.text]; _ => [] }) (neToList attrs)
      DefinitionDerived _ _ => []

||| Every lock group that stamps an instant: its head and its stamp function, owned by the internals role and
||| callable by the writer roles, in declaration order. A group that stamps none has neither.
export
instantObjects : CheckedSchema -> RootName -> RoleRef InternalsRole -> List (RoleRef WriterRole) -> Outcome (List InstantObjects)
instantObjects cs root owner writers =
  let d = checkedDesc cs
      used = stampingGroups d
      rs = refinementsOf cs in
  gather (concatMap (\(i, s) =>
            map (\(j, g) => mapOutcome (\o => [o])
                   (instantObjectsOf rs root owner writers [AtKey "schemas", AtIndex i, AtKey "lockGroups", AtIndex j] g))
                (filter (\(_, g) => elem g.name.text used) (indexed s.lockGroups)))
         (indexed (neToList d.schemas)))
