||| Projection: one plan entry printed twice, as its SQL statement and as its complete pg_plan_advice, from the same
||| walk of the same join plans, so the two never disagree about aliases, plan names or inner sides.
|||
||| The SQL states what the statement computes: every relation by its statement-unique alias; inner joins as JOIN ...
||| ON; semijoins and antijoins as EXISTS and NOT EXISTS (PostgreSQL pulls them up into the same join problem);
||| a materialized fence as `WITH q_k AS MATERIALIZED`, a lateral one as `LATERAL (... OFFSET 0) AS q_k`. The advice
||| states every decision of the plan (PG 19 contrib/pg_plan_advice, pgpa_parser.y): JOIN_ORDER per join problem of two
||| or more relations, outer-deep with each bushy inner side parenthesized; a join method item per inner side; a scan
||| item per table scan; SEMIJOIN_UNIQUE or SEMIJOIN_NON_UNIQUE per semijoin, naming its made-unique (nullable) side;
||| NO_GATHER per relation. Targets carry `@q_k` inside fence k and nothing at the outermost problem.
module Grizzle.Plan.Project

import Data.List
import Data.List.Elem
import Data.List1
import Data.Fin
import Data.Vect
import Decidable.Equality
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
import Grizzle.Desc.Ast
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Sql.Scope
import Grizzle.Refusal
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Logical.Sql
import Grizzle.Scalar.Sql
import Grizzle.Analysis.Bounds
import Grizzle.Analysis.Index
import Grizzle.Check.Schema
import Grizzle.Schema.Env
import Grizzle.Plan.Node
import Grizzle.Desc.Separator

%default total

||| What can be missing when a plan is printed: each an internal compiler error, the region builder having handed the
||| planner a region whose ordinals and fences are its own, except a term Logical.Sql refuses to spell
||| (`TermRefused`, the author's), reported where it is spelled, after partitioning. `ShapeOverArms`: a shape stated over a
||| statement's select items (SelectShape) asked of a union of arms, whose items are no one SELECT's. `ShapeOverGroups`: one
||| row per repeated item tuple asked of a grouped statement, whose GROUP BY is its own. `GroupItemPast`: a grouped
||| item naming a column past its inner problem's select list. `AggregateOfNoGroup`: a mean, min or max with no group
||| key, which over no input has no value (Check.Program refuses it). `ParentRowsBelowTop`: a nested read child's
||| statement whose top region reads no parent rows (they sit under a union or a fence, which expose no
||| ordinal), or a grouping of no key under parent rows: a form the planner does not plan yet. `StatementFenceLateral`:
||| a lateral read of a statement fence of no correlation row, which is laid only as a materialized CTE. `ShapeOverMarks`: a shape
||| that reads the select items' terms (GROUP BY or ORDER BY them) asked of a select list printing a mark, whose EXISTS
<<<<<<< 5a6e69918702f5ada0580180517f6afe895b0225:compiler/src/Grizzle/Plan/Project.idr
||| stands in the select list alone (Sql.Ast's ItemExpr). `ColumnOutOfScope`: a key of the
||| wanted order on a relation the top FROM does not hold (one only an EXISTS reads). `AliasOutOfScope`: a printed
||| statement naming an alias no FROM scope enclosing the reference binds (Sql.Scope's walk, the backstop of the scope
||| typing), which PostgreSQL would refuse as 42P01.
=======
||| stands in the select list alone (Sql.Ast's ItemExpr).
>>>>>>> ccb3a15d760e7a3702d4a6829cab18e452a57f68:compiler/plan/src/Grizzle/Plan/Project.idr
public export
data ProjectionFault
  = ColumnNotExposed OccId
  | WrittenKeyPast Nat
  | NoOutputColumns
  | TermRefused (NonEmpty Refusal)
  | TermInternal Ice
  | ShapeOverArms
  | ShapeOverGroups
  | GroupItemPast Nat
  | AggregateOfNoGroup
  | ParentRowsBelowTop
  | StatementFenceLateral
  | ShapeOverMarks
<<<<<<< 5a6e69918702f5ada0580180517f6afe895b0225:compiler/src/Grizzle/Plan/Project.idr
  | ColumnOutOfScope OccId
  | AliasOutOfScope (List1 SqlIdent)
=======
>>>>>>> ccb3a15d760e7a3702d4a6829cab18e452a57f68:compiler/plan/src/Grizzle/Plan/Project.idr

||| What a statement's SELECT answers of its select items beyond the plan's rows: the rows as planned; one row per item
||| tuple more than one row holds (`GROUP BY` every item `HAVING count(*) > 1`: a replace probe's keys submitted twice);
||| or the rows ordered, after the plan's own wanted order, by terms built from the items' terms, given in the select
||| list's order (an INSERT's SELECT put in its key's order, a key column the database computes spelled over them).
public export
data SelectShape : (ar : Nat) -> Type where
  AsPlanned : SelectShape ar
  DuplicateItems : SelectShape ar
  OrderedByItems : (List1 (SqlExpr ar NotNull) -> Either ProjectionFault (List1 (SqlExpr ar NotNull))) -> SelectShape ar
  ||| A nested read child's statement: its rows led by the ordinal of the parent row each belongs to (its top region's
  ||| parent-rows occurrence's `nestOrdinal`) and ordered by it first, then as planned.
  UnderParents : SelectShape ar

||| What a grouped statement's groups are over: its inner rows, or a nested child's parent rows, each parent row's
||| groups its own (grouped by its parent-row number, the term given).
data GroupedOver : (ar : Nat) -> Type where
  OverRows : GroupedOver ar
  OverParents : SqlExpr ar NotNull -> GroupedOver ar

public export
data Projection : {0 r : Roster} -> (ar : Nat) -> Type where
  Projected : SelectStmt ar -> Advice -> Projection {r} ar
  ProjectionFailed : ProjectionFault -> Projection {r} ar

-- ---------------------------------------------------------------------------------------------------------------
-- A small result monad over faults.

public export
Out : Type -> Type
Out a = Either ProjectionFault a

traverseOut : (a -> Out b) -> List a -> Out (List b)
traverseOut _ [] = Right []
traverseOut f (x :: xs) = case f x of
  Left why => Left why
  Right y => case traverseOut f xs of
    Left why => Left why
    Right ys => Right (y :: ys)

andThen : Out a -> (a -> Out b) -> Out b
andThen (Left why) _ = Left why
andThen (Right x) f = f x

-- A spelling's outcome as a projection's: a term Logical.Sql refuses is the author's, any other fault the compiler's.
fromOutcome : Outcome a -> Out a
fromOutcome (Done x) = Right x
fromOutcome (Refused rs) = Left (TermRefused rs)
fromOutcome (Internal ice) = Left (TermInternal ice)

snoc1 : List1 a -> a -> List1 a
snoc1 (x ::: xs) y = x ::: (xs ++ [y])

append1 : List1 a -> List1 a -> List1 a
append1 (x ::: xs) (y ::: ys) = x ::: (xs ++ (y :: ys))

-- ---------------------------------------------------------------------------------------------------------------
-- Names.

export
fenceIdent : PlanName -> SqlIdent
fenceIdent n = spell (SubplanName n.planNumber)

export
aliasIdent : OccId -> SqlIdent
aliasIdent o = spell (Alias o.occNumber)

||| A nested read child's parent-row number: the column `unnest(...) WITH ORDINALITY` adds after a parent-rows
||| occurrence's columns, the 1-based position (int8) of the parent row in the order the parent rows are sent. A child
||| statement leads with it and is ordered by it first; the runtime groups the child's rows by it and strips it.
export
nestOrdinal : SqlIdent
nestOrdinal = spell (Fixed NestOrdinal)

||| Rows read as arrays as a FROM item under `alias`: a relation parameter's one array of its heading's row type
||| (RowArray, ROW-ABI) as `unnest($k) AS <alias>(columns)`, its row type's columns already at their types (a sum's
||| column its sum, judged by record_in); else its arrays one per attribute of `h` in order (filled columns, or a
||| values list's constants, valuesArrays):
||| `unnest(arrays) AS <alias>(columns)`, a child's parent rows (`OfRows RowsOfParent`) numbered:
||| `unnest(arrays) WITH ORDINALITY AS <alias>(columns, __ordinal)`. PostgreSQL's unnest expands an array of a
||| composite into the composite's attributes, so a sum's array (of its cell, Logical.SumCell) is unnested as its
||| cells' texts and each cell read back at its sum's domain, which judges it again:
||| `(SELECT <alias>.c::<sum> AS c, <alias>.d AS d, … FROM unnest($k::text[], …) AS <alias>(c, d, …) OFFSET 0) AS <alias>`,
||| fenced: pulled up, its unnest would be the second relation of its statement level named <alias> (`<alias>#2`), and no
||| advice item naming <alias> would name it.
||| Rows of no column are the planner's error (a heading has an attribute per array).
export
arraysItem : {0 ar : Nat} -> CatalogRender r -> RowsOrigin -> (Heading r) -> RowsBound ar -> SqlIdent
             -> List SqlIdent -> Outcome (FromItem ar)
arraysItem cat src h _ alias [] = Internal (MkIce InPlanRel (WasEmpty (EmptyOf MColumn) WholeInstallation))
arraysItem {r} cat src h (RowArray rows) alias cols@(c :: cs) = Done (FromUnnest (rows ::: []) alias (FnCols (c :: cs)))
arraysItem {r} cat src h (ColumnArrays arrays) alias cols@(c :: cs) =
  let tys = map attributeTy (attributes h) in
  Done (if any isSum tys
    then let unnested = FromUnnest (zipWith1 throughText arrays tys) alias columns
             items = zipWith readBack cols tys ++ numberItem src in
         case items of
           [] => unnested
           (i :: is) => FromSubquery NonLateral
                          (MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (i ::: is) [unnested] NoWhere [] NoHaving)) [] NoLimit OffsetFence)
                          alias
    else FromUnnest arrays alias columns)
  where
    columns : FnColumns
    columns = case src of
      OfRows RowsOfParent => FnColsOrdinal (c ::: cs) nestOrdinal
      OfRows (RowsOfParam _) => FnCols (c :: cs)
      OfRows (RowsAdded _) => FnCols (c :: cs)
      OfConstants => FnCols (c :: cs)
    numberItem : RowsOrigin -> List (SelectItem ar)
    numberItem (OfRows RowsOfParent) = [SelectExpr (ECol alias nestOrdinal) (Labelled nestOrdinal)]
    numberItem (OfRows (RowsOfParam _)) = []
    numberItem (OfRows (RowsAdded _)) = []
    numberItem OfConstants = []
    isSum : (ScalarTy r) -> Bool
    isSum (TySum _) = True
    isSum _ = False
    throughText : SqlExpr ar NotNull -> (ScalarTy r) -> SqlExpr ar NotNull
    throughText e (TySum _) = ECast e (TyArray (TyBuiltin TText))
    throughText e _ = e
    zipWith1 : (SqlExpr ar NotNull -> (ScalarTy r) -> SqlExpr ar NotNull) -> List1 (SqlExpr ar NotNull) -> List (ScalarTy r) -> List1 (SqlExpr ar NotNull)
    zipWith1 f (x ::: xs) (t :: ts) = f x t ::: zipWith f xs ts
    zipWith1 _ xs [] = xs
    readBack : SqlIdent -> (ScalarTy r) -> SelectItem ar
    readBack c t@(TySum _) = SelectExpr (ECast (ECol alias c) (sqlTypeOf cat.catSpell cat.sqlNames t)) (Labelled c)
    readBack c _ = SelectExpr (ECol alias c) (Labelled c)

||| A values list's rows as column arrays, one per attribute of `h` in its order, each `ARRAY[lit, …]` of its column's
||| literals at the attribute's type (an empty list's `'{}'::t[]`): constants the statement states, bound by no
||| parameter, which arraysItem unnests as a relation parameter's arrays are. A heading of no attribute is the
||| planner's error, as arraysItem's.
export
valuesArrays : {0 ar : Nat} -> CatalogRender r -> (h : Heading r) -> List (LitRow {r} (attributes h)) -> Outcome (RowsBound ar)
valuesArrays cat h rows = andThen (gatherAll column (columnsOf (attributes h) rows)) (\arrays => case arrays of
    [] => Internal (MkIce InPlanRel (WasEmpty (EmptyOf MColumn) WholeInstallation))
    (x :: xs) => Done (ColumnArrays (x ::: xs)))
  where
    columnsOf : (fs : List (Attribute r)) -> List (LitRow {r} fs) -> List (ScalarTy r, List Literal)
    columnsOf [] _ = []
    columnsOf (f :: fs) rs = (attributeTy f, map (\(LitCons l _) => l) rs) :: columnsOf fs (map (\(LitCons _ rest) => rest) rs)
    column : (ScalarTy r, List Literal) -> Outcome (SqlExpr ar NotNull)
    column (t, ls) = mapOutcome (EArray (sqlTypeOf cat.catSpell cat.sqlNames t)) (gatherAll (sqlLit cat.catSpell cat.sqlNames t) ls)


-- ---------------------------------------------------------------------------------------------------------------
-- A builtin's FROM item.

builtinFn : {0 ar : Nat} -> CatalogFn -> List (SqlExpr ar NotNull) -> SqlExpr ar NotNull
builtinFn f as = EFnCall (Catalog f) as

builtinInt : {0 ar : Nat} -> Integer -> SqlExpr ar NotNull
builtinInt n = ELit (LitInt n)

builtinText : {0 ar : Nat} -> PgText -> SqlExpr ar NotNull
builtinText t = ELit (LitText t)

-- A builtin column's name, its heading attribute's.
builtinCol : IdentName -> SqlIdent
builtinCol u = spell (attrColumn (Authored u))

-- A one-element text array where `c` holds, the empty one where it does not.
oneIf : {0 ar : Nat} -> SqlExpr ar NotNull -> SqlExpr ar NotNull -> SqlExpr ar NotNull
oneIf c x = ECase ((c, EArray (TyBuiltin TText) [x]) ::: []) (ELit (LitEmptyArray (TyBuiltin TText)))

-- A separator as a text literal (one character but U+0000, so no NUL).
separatorLit : {0 ar : Nat} -> Separator -> SqlExpr ar NotNull
separatorLit s = ELit (LitText (MkPgText s.text (separatorNoNul s)))

-- An array's elements, each beside its place from 0: `generate_series(0, cardinality(A) - 1)` as `at`, `unnest(A)` as
-- `name`, read side by side.
placed : {0 ar : Nat} -> IdentName -> SqlExpr ar NotNull -> SqlIdent -> FromItem ar
placed name arr a =
  FromRowsFrom ((SrfSeries, builtinCol atName) ::: [(SrfUnnest, builtinCol name)])
    [ECast (builtinInt 0) (TyBuiltin TInt8), EBinOp OpSub (ECast (builtinFn FnCardinality [arr]) (TyBuiltin TInt8)) (builtinInt 1), arr] a

||| A builtin's FROM item, `ROWS FROM (...) AS g_<o>(columns)`, its arguments spelled (`arg`) where it is printed, each
||| column one set-returning call's in its heading's order, so every column is the function's own and the item reads
||| no subquery:
|||
||| - rest: `unnest(CASE WHEN starts_with(t, p) THEN ARRAY[substr(t, char_length(p) + 1)] ELSE '{}'::text[] END)`, one
|||   row where the text starts with the prefix (code points under C.UTF-8), none where it does not;
||| - splitLast: i = strpos(reverse(t), s), the separator's place from the end; after = substr(t, char_length(t) - i + 2)
|||   and before = substr(t, 1, char_length(t) - i), each unnested from a one-element array where i > 0 and an empty one
|||   where the text holds no separator (one character, so its reversal is itself);
||| - split: A = CASE WHEN t = '' THEN ARRAY[''] ELSE string_to_array(t, s) END (string_to_array keeps empty pieces and
|||   yields none of the empty text, which JavaScript's split reads as one empty piece), placed;
||| - tokens: A = string_to_array(btrim(regexp_replace(t, '[\t\n\r ]+', ' ', 'g'), ' '), ' '), the XML whitespace
|||   collapse split at its spaces (the collapse of whitespace alone is the empty text, whose array is empty), placed;
||| - series: generate_series(low, high) of int8s, none where low lies above high.
builtinItem : {0 ar : Nat} -> ((Spell r) -> Out (SqlExpr ar NotNull)) -> SqlIdent -> (BuiltinCall r) -> Out (FromItem ar)
builtinItem arg a (CallRest t p) = [| rest (arg t) (arg p) |]
  where
    rest : SqlExpr ar NotNull -> SqlExpr ar NotNull -> FromItem ar
    rest x s =
      FromRowsFrom ((SrfUnnest, builtinCol restName) ::: [])
        [oneIf (builtinFn FnStartsWith [x, s]) (builtinFn FnSubstr [x, EBinOp OpAdd (builtinFn FnCharLength [s]) (builtinInt 1)])] a
builtinItem arg a (CallSplitLast t sep) = map lastOf (arg t)
  where
    lastOf : SqlExpr ar NotNull -> FromItem ar
    lastOf x =
      let i = builtinFn FnStrpos [builtinFn FnReverse [x], separatorLit sep]
          len = builtinFn FnCharLength [x]
          found = EBinOp OpGt i (builtinInt 0)
       in FromRowsFrom ((SrfUnnest, builtinCol afterName) ::: [(SrfUnnest, builtinCol beforeName)])
            [ oneIf found (builtinFn FnSubstr [x, EBinOp OpAdd (EBinOp OpSub len i) (builtinInt 2)])
            , oneIf found (builtinFn FnSubstr [x, builtinInt 1, EBinOp OpSub len i]) ] a
builtinItem arg a (CallSplit t sep) = map pieces (arg t)
  where
    pieces : SqlExpr ar NotNull -> FromItem ar
    pieces x =
      placed pieceName (ECase ((EBinOp OpEq x (builtinText (pgText "")), EArray (TyBuiltin TText) [builtinText (pgText "")]) ::: [])
                              (builtinFn FnStringToArray [x, separatorLit sep])) a
builtinItem arg a (CallTokens t) = map tokens (arg t)
  where
    tokens : SqlExpr ar NotNull -> FromItem ar
    tokens x =
      let collapsed = builtinFn FnBtrim [builtinFn FnRegexpReplace [x, builtinText (pgText "[\\t\\n\\r ]+"), builtinText (pgText " "), builtinText (pgText "g")], builtinText (pgText " ")]
       in placed tokenName (builtinFn FnStringToArray [collapsed, builtinText (pgText " ")]) a
builtinItem arg a (CallSeries l h) = [| series (arg l) (arg h) |]
  where
    series : SqlExpr ar NotNull -> SqlExpr ar NotNull -> FromItem ar
    series x y = FromRowsFrom ((SrfSeries, builtinCol atName) ::: []) [x, y] a
-- A sum's arm: its cell's array of the arm unnested, the arm composite's attributes renamed to its fields' columns in
-- declared order (one row in the arm, none outside it); a fieldless arm, one row of `true` where the tag is its code.
builtinItem arg a (CallSumArm c arm) = andThen (fromOutcome arm) (\u => map (item u) (arg c))
  where
    andThen : Out x -> (x -> Out y) -> Out y
    andThen (Left e) _ = Left e
    andThen (Right v) f = f v
    field : Grizzle.Desc.Ast.Name -> SqlIdent
    field n = case identName n.text of
      IsIdentName u => spell (UserColumn u)
      NotIdentName _ => spell (FenceColumn 0)
    item : ArmUnnest -> SqlExpr ar NotNull -> FromItem ar
    item (ArmArray slot fs) x = FromUnnest (EFieldAccess x slot ::: []) a (FnCols (map field (neToList fs)))
    item (ArmTagOnly code tags) x =
      FromUnnest (ECase ((EBinOp OpEq (EFieldAccess x (spell (FenceColumn 0))) (ECast (ELit (LitInt code)) (TyNamed tags)), EArray (TyBuiltin TBool) [ELit (LitBool True)]) ::: [])
                        (EArray (TyBuiltin TBool) []) ::: []) a (FnCols [spell (FenceColumn 0)])
||| The plan name a constant probe read as occurrence `o` is planned under: `q_<o>`, its EXISTS subquery's alias.
||| Occurrences and fence plan names are numbered apart (fences from past the last occurrence), so it is
||| statement-unique.
viewPlanName : OccId -> SqlIdent
viewPlanName o = spell (SubplanName o.occNumber)

||| The relations of a region a FROM printed from plan `p` holds outside every EXISTS: the rows the select list, WHERE,
||| ORDER BY and LIMIT printed beside that FROM may name, by the same split fromOf prints each join by. An inner join
||| holds both sides; a semijoin or antijoin its outer side, its inner side printed inside its [NOT] EXISTS, a scope of its
||| own; a semijoin made unique on its outer side its inner side, its outer side inside the EXISTS.
public export
scopeOf : {0 rg : JoinRegion {r} ip fv n} -> JoinPlan {r} rg -> List (Fin n)
scopeOf (Scan k _) = [k]
scopeOf (Join _ ShapeInner _ o i) = scopeOf o ++ scopeOf i
scopeOf (Join _ ShapeAnti _ o _) = scopeOf o
scopeOf (Join _ ShapeSemi _ o _) = scopeOf o
scopeOf (Join _ ShapeSemiUniqueInner _ o _) = scopeOf o
scopeOf (Join _ ShapeSemiUniqueOuter _ _ i) = scopeOf i

||| One FROM scope a printed term reads: a region, and the relations of it the FROM printed there holds (scopeOf of the
||| plan printed, never the whole region). A term is spelled in a stack of them, innermost first: an EXISTS body's own,
||| then the FROM around it, then the regions enclosing a lateral fence, each of its own width. No other list of
||| relations is a Scope's: the printer cannot name a relation PostgreSQL has not bound where it prints the name.
public export
record Scope {0 r : Roster} {0 s : CheckedSchema} (0 ip : IndexPlan s) where
  constructor MkScope
  {0 fv : Nat}
  {width : Nat}
  region : JoinRegion {r} ip fv width
  inScope : List (Fin width)

||| The scope of region `rg` where the FROM printed from its plan `p` stands.
public export
scopeAt : {n : Nat} -> (rg : JoinRegion {r} ip fv n) -> JoinPlan {r} rg -> Scope {r} ip
scopeAt rg p = MkScope rg (scopeOf p)

||| An element of `xs`, with the (erased) proof that `xs` holds it.
public export
record Member {0 a : Type} (0 xs : List a) where
  constructor MkMember
  it : a
  0 held : Elem it xs

||| The first element of `xs` answering `p`, with its proof of membership.
findMember : (a -> Bool) -> (xs : List a) -> Lookup (Member xs)
findMember _ [] = Missing
findMember p (x :: xs) = if p x then Found (MkMember x Here) else mapLookup (\m => MkMember m.it (There m.held)) (findMember p xs)

||| A relation of a scope, decided: the scope holds it, or the reference names a relation PostgreSQL has not bound there.
memberOf : (xs : List (Fin w)) -> (k : Fin w) -> Lookup (Member xs)
memberOf xs k = case isElem k xs of
  Yes held => Found (MkMember k held)
  No _ => Missing

||| The alias a region relation is read under: its occurrence's, or its fence's plan name.
relAlias : RegionRel {r} ip fv n -> Out SqlIdent
relAlias rr = case rr.source of
  TableRel o _ _ => Right (aliasIdent o)
  ArrayRows o _ => Right (aliasIdent o)
  BuiltinRows o _ => Right (aliasIdent o)
  FencedRel sig _ => Right (fenceIdent sig.name)
  ImportView o _ _ _ => Right (aliasIdent o)

positionOf : (OccId, SqlIdent) -> List (OccId, SqlIdent) -> Lookup Nat
positionOf c = go 0
  where
    go : Nat -> List (OccId, SqlIdent) -> Lookup Nat
    go _ [] = Missing
    go k (x :: xs) = if andB (fst x == fst c) (snd x == snd c) then Found k else go (S k) xs

||| Column `col` of occurrence `occ` as a scope reads it, through a relation the scope holds (its membership proved,
||| erased): `g_o.col` on its own occurrence, `q_k.c_n` through the fence exposing it, n its position in the fence's own
||| exposes list (the one list its select list is printed from). Only a relation of the printed FROM can be named.
export
colExpr : {0 ar : Nat} -> (sc : Scope {r} ip) -> Member sc.inScope -> OccId -> SqlIdent -> Out (SqlExpr ar NotNull)
colExpr {r} (MkScope {fv} {width} rg _) m occ col =
  let rr = index m.it rg.rels in
    case rr.source of
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c:compiler/src/Grizzle/Plan/Project.idr
      FencedRel sig _ => case positionOf (occ, col) sig.exposes of
        Missing => Left (ColumnNotExposed occ)
        Found n => Right (ECol (fenceIdent sig.name) (case sig.labels of
                                                         ByOrdinal => spell (FenceColumn (fromInteger (natToInteger n)))
                                                         ByOwnLabel => col))
<<<<<<< 97c1cc98eb16682757d86a73bf84a384f3058096:compiler/src/Grizzle/Plan/Project.idr
=======
      FencedRel sig _ => case positionOf (c.occurrence, c.col) sig.exposes of
        Missing => Left (ColumnNotExposed c.occurrence)
        Found n => Right (ECol (fenceIdent sig.name) (case sig.labels of
                                                         ByOrdinal => spell (FenceColumn (fromInteger (natToInteger n)))
                                                         ByOwnLabel => c.col))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9:compiler/plan/src/Grizzle/Plan/Project.idr
=======
>>>>>>> 728203d002823c24b6bbb084f5882c4401755bd4:compiler/plan/src/Grizzle/Plan/Project.idr
      TableRel o _ _ => own o rr
      ArrayRows o _ => own o rr
      ImportView o _ _ _ => own o rr
      BuiltinRows o _ => own o rr
  where
    own : OccId -> RegionRel {r} ip fv width -> Out (SqlExpr ar NotNull)
    own o rr = if andB (o == occ) (isFound (positionOf (occ, col) rr.columns))
                 then Right (ECol (aliasIdent o) col)
                 else Left (ColumnNotExposed occ)

||| What a key of order sorts by as the statement spells it: a column as the scope reads it (colExpr, the region's key
||| relation decided a member of the printed FROM), or an output column by its label, which ORDER BY reads off the
||| select list.
sortExpr : {0 ar : Nat} -> {n : Nat} -> (rg : JoinRegion {r} ip fv n) -> (held : List (Fin n)) -> SortTerm n -> Out (SqlExpr ar NotNull)
sortExpr rg held (SortColumn c) = case memberOf held c.rel of
  Found m => colExpr (MkScope rg held) m c.occurrence c.col
  Missing => Left (ColumnOutOfScope c.occurrence)
sortExpr _ _ (SortOutput l) = Right (EUnqualCol l)

-- ---------------------------------------------------------------------------------------------------------------
-- Binding occurrences to the regions that read them.

||| Column `c` of occurrence `o` as the innermost of `scopes` holding `o` reaches it: its own relation's `g_o.col`, or
||| `q_k.c_n` through the fence exposing it (by name: colExpr). Each scope is searched over the relations its FROM
||| holds alone, so an occurrence an EXISTS reads is found only inside it; a lateral fence's provider is found in the
||| scope of the FROM the fence stands in (a later one of `scopes`), which the LATERAL subquery reads by its own alias.
occurrenceColumn : {0 ar : Nat} -> List (Scope {r} ip) -> OccId -> SqlIdent -> Out (SqlExpr ar NotNull)
occurrenceColumn [] o _ = Left (ColumnNotExposed o)
occurrenceColumn {r} (MkScope {fv} {width} rg held :: outer) o c =
  case findMember (\k => any (\x => fst x == o) (exposedBy (index k rg.rels))) held of
    Found m => colExpr (MkScope rg held) m o c
    Missing => occurrenceColumn outer o c
  where
    exposedBy : RegionRel {r} ip fv width -> List (OccId, SqlIdent)
    exposedBy rr = case rr.source of
      FencedRel sig _ => sig.exposes
      _ => rr.columns

-- The one binding of a spelling's occurrences (spellIn, itemSpellIn).
spellAt : {0 ar : Nat} -> List (Scope {r} ip) -> List (OccId, List SqlIdent) -> ((OccId -> Nat -> Outcome (SqlExpr ar NotNull)) -> Outcome t) -> Out t
spellAt regions reads spelled =
  case traverseOut (\oc => map (\cs => (fst oc, cs)) (traverseOut (occurrenceColumn regions (fst oc)) (snd oc))) reads of
    Left why => Left why
    Right bound => case spelled (cols bound) of
      Done e => Right e
      Refused rs => Left (TermRefused rs)
      Internal ice => Left (TermInternal ice)
  where
    -- `reads` names every occurrence the term reads with all its columns, so any other is a compiler bug.
    cols : List (OccId, List (SqlExpr ar NotNull)) -> OccId -> Nat -> Outcome (SqlExpr ar NotNull)
    cols bound o p = case findFirst (\b => fst b == o) bound of
      Found (_, cs) => case indexList p cs of
        Found e => Done e
        Missing => Internal (MkIce InPlanRel (PastItsEnd MColumn WholeInstallation))
      Missing => Internal (MkIce InPlanRel (Missed (LookupMember MAtom WholeInstallation)))

||| A (Spell r) bound in `regions` (the region applying it first, then those enclosing it): every named column of every
||| occurrence it reads bound by name first, a column no region exposes refused (ColumnNotExposed), so its column
||| function answers each read occurrence at each of its heading's positions. It answers nothing else: `reads` is every
||| occurrence its term reads with all its columns (Plan.Rel.termSpell, by exprMask), so the term asks for no other.
spellIn : {0 ar : Nat} -> (StatementSpelling r) ar -> List (Scope {r} ip) -> (Spell r) -> Out (SqlExpr ar NotNull)
spellIn st regions sp = spellAt regions sp.reads (sp.spelling st)


-- ---------------------------------------------------------------------------------------------------------------
-- SQL.

trueExpr : {0 ar : Nat} -> SqlExpr ar NotNull
trueExpr = ELit (LitBool True)

export
conj : {0 ar : Nat} -> List (SqlExpr ar NotNull) -> SqlExpr ar NotNull
conj [] = trueExpr
conj (e :: es) = foldl (\acc, x => EBinOp OpAnd acc x) e es

whereOf : {0 ar : Nat} -> List (Conjunct ar) -> WhereClause ar
whereOf [] = NoWhere
whereOf (c :: cs) = WhereExpr (c ::: cs)

||| A predicate as a term, spelled in `regions` (the region applying it first): a join edge's, a semi or anti join's,
||| a probe's. A positioned anchor is a WHERE conjunct alone (predConjunct), never a term: the planner places it on its
||| one scan, so one reaching a term is the planner's error.
predExpr : {0 ar : Nat} -> (StatementSpelling r) ar -> List (Scope {r} ip) -> (PredRef r) -> Out (SqlExpr ar NotNull)
predExpr st regions k = case k.spell of
  Condition sp => spellIn st regions sp
  RowAtOrPast _ _ _ => Left (TermInternal (MkIce InPlanRel (Rejected PlanNotProjecting WholeInstallation)))

||| A predicate as its WHERE conjunct, spelled in `regions`: a condition holds; a positioned anchor is its AtOrPast.
predConjunct : {0 ar : Nat} -> (StatementSpelling r) ar -> List (Scope {r} ip) -> (PredRef r) -> Out (Conjunct ar)
predConjunct st regions k = case k.spell of
  Condition sp => map Holds (spellIn st regions sp)
  RowAtOrPast side reads spelling => map (\(cs, q) => AtOrPast side cs q) (spellAt regions reads (spelling st))

||| The predicates a region applies at the scan of its relation `rel` (its local predicates, unspelled: each spelled
||| only where a statement prints it), for the planned facts of that occurrence (Plan.Statement).
export
scanPredicates : {n : Nat} -> JoinRegion {r} ip fv n -> Fin n -> List (PredSpell r)
scanPredicates region rel = map (\l => l.pred.spell) (filter (\l => l.rel == rel) region.locals)

||| `SELECT 1 FROM <item> WHERE <conjuncts>`: the body of an EXISTS.
export
existsBody : {0 ar : Nat} -> FromItem ar -> List (Conjunct ar) -> SelectStmt ar
existsBody item ws =
  MkSelectStmt []
    (BodySingle (MkSelectCore SelectAll (SelectExpr (ELit (LitInt 1)) DerivedLabel ::: []) [item] (whereOf ws) [] NoHaving))
    [] NoLimit NoOffset

||| An EXISTS (or NOT EXISTS) as a WHERE conjunct.
probedBody : {0 ar : Nat} -> Probed -> SelectStmt ar -> Conjunct ar
probedBody ProbeHolds body = ExistsIn body
probedBody ProbeAbsent body = NotExistsIn body

<<<<<<< 5a6e69918702f5ada0580180517f6afe895b0225:compiler/src/Grizzle/Plan/Project.idr
-- A seek probe's predicate as a condition: a probe's predicate is its seek's equalities, never a positioned anchor.
conditionSpelling : PredSpell r -> {0 a : Nat} -> (StatementSpelling r) a -> (OccId -> Nat -> Outcome (SqlExpr a NotNull)) -> Outcome (SqlExpr a NotNull)
conditionSpelling (Condition sp) st cols = sp.spelling st cols
conditionSpelling (RowAtOrPast _ _ _) _ _ = Internal (MkIce InPlanRel (Rejected PlanNotProjecting WholeInstallation))

=======
>>>>>>> ccb3a15d760e7a3702d4a6829cab18e452a57f68:compiler/plan/src/Grizzle/Plan/Project.idr
||| The EXISTS body of a probe of the shared test whose CTE is q_<name>: `SELECT 1 FROM q_<name>`, its one row or none.
sharedBody : {0 ar : Nat} -> PlanName -> SelectStmt ar
sharedBody name = existsBody (FromCte (fenceIdent name) (fenceIdent name)) []

||| A select item's term (an ItemSpell) bound in `regions` as spellIn binds a term, each mark of a shared test it prints
||| `EXISTS (SELECT 1 FROM q_<its CTE>)`, as a probe of it is.
<<<<<<< 5a6e69918702f5ada0580180517f6afe895b0225:compiler/src/Grizzle/Plan/Project.idr
itemSpellIn : {0 ar : Nat} -> (StatementSpelling r) ar -> List (Scope {r} ip) -> ItemSpell r -> Out (ItemExpr ar)
=======
itemSpellIn : {0 ar : Nat} -> (StatementSpelling r) ar -> List (Enclosing {r} ip) -> ItemSpell r -> Out (ItemExpr ar)
>>>>>>> ccb3a15d760e7a3702d4a6829cab18e452a57f68:compiler/plan/src/Grizzle/Plan/Project.idr
itemSpellIn st regions sp = spellAt regions sp.reads (\cols => sp.spelling st cols (\name => Done (sharedBody name)))

||| A constant probe: over one relation `[NOT] EXISTS (SELECT 1 FROM (SELECT 1 FROM t AS g_o WHERE pred OFFSET 0) AS q_o)`,
||| its relation planned under q_<its occurrence> (SeekProbe); of a shared test `[NOT] EXISTS (SELECT 1 FROM q_<its CTE>)`.
probeExpr : {0 ar : Nat} -> (StatementSpelling r) ar -> ConstProbe {r} ip -> Out (Conjunct ar)
probeExpr _ (ByShared k name) = Right (probedBody k (sharedBody name))
<<<<<<< 5a6e69918702f5ada0580180517f6afe895b0225:compiler/src/Grizzle/Plan/Project.idr
probeExpr st (BySeek p) = case conditionSpelling p.pred.spell st (\_, _ => Internal (MkIce InPlanRel (Missed (LookupMember MAtom WholeInstallation)))) of
=======
probeExpr st (BySeek p) = case p.pred.spell.spelling st (\_, _ => Internal (MkIce InPlanRel (Missed (LookupMember MAtom WholeInstallation)))) of
>>>>>>> ccb3a15d760e7a3702d4a6829cab18e452a57f68:compiler/plan/src/Grizzle/Plan/Project.idr
  Done w =>
    let seek = MkSelectStmt []
                 (BodySingle (MkSelectCore SelectAll (SelectExpr (ELit (LitInt 1)) DerivedLabel ::: [])
                                [FromTable (Named p.table) (aliasIdent p.occurrence)] (whereOf [Holds w]) [] NoHaving))
                 [] NoLimit OffsetFence
        body = existsBody (FromSubquery NonLateral seek (viewPlanName p.occurrence)) []
     in Right (probedBody p.probed body)
  Refused rs => Left (TermRefused rs)
  Internal ice => Left (TermInternal ice)

||| A constant predicate as its WHERE conjunct: a condition, spelled in `regions`, or an existence test, its sub-select
||| spelled under the statement.
constConjunct : {0 ar : Nat} -> (StatementSpelling r) ar -> List (Scope {r} ip) -> (ConstPred r) -> Out (Conjunct ar)
constConjunct st regions (Holding p) = predConjunct st regions p
constConjunct st _ (Testing t) = case t.body st of
  Done q => Right (probedBody t.probed q)
  Refused rs => Left (TermRefused rs)
  Internal ice => Left (TermInternal ice)

||| Constant predicates, spelled in `regions`, then constant probes: a region's (the region first in `regions`) or a row's
||| (no region).
<<<<<<< 5a6e69918702f5ada0580180517f6afe895b0225:compiler/src/Grizzle/Plan/Project.idr
constantConjuncts : {0 ar : Nat} -> (StatementSpelling r) ar -> List (Scope {r} ip) -> List (ConstPred r)
=======
constantConjuncts : {0 ar : Nat} -> (StatementSpelling r) ar -> List (Enclosing {r} ip) -> List (ConstPred r)
>>>>>>> ccb3a15d760e7a3702d4a6829cab18e452a57f68:compiler/plan/src/Grizzle/Plan/Project.idr
                 -> List (ConstProbe {r} ip) -> Out (List (Conjunct ar))
constantConjuncts st regions constants probes = case (traverseOut (constConjunct st regions) constants, traverseOut (probeExpr st) probes) of
  (Right cs, Right ps) => Right (cs ++ ps)
  (Left why, _) => Left why
  (_, Left why) => Left why

||| A region's constant predicates, spelled in `regions` (the region first), then its constant probes.
<<<<<<< 5a6e69918702f5ada0580180517f6afe895b0225:compiler/src/Grizzle/Plan/Project.idr
constantsIn : {0 ar : Nat} -> (StatementSpelling r) ar -> List (Scope {r} ip) -> JoinRegion {r} ip fv n -> Out (List (Conjunct ar))
constantsIn st regions rg = constantConjuncts st regions rg.constants rg.probes

<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c:compiler/src/Grizzle/Plan/Project.idr
||| A join's two sides as printed and its predicates as spelled, or the first fault.
sides : {0 ar : Nat} -> Out (FromItem ar, List (Conjunct ar)) -> Out (FromItem ar, List (Conjunct ar)) -> Out (List (SqlExpr ar NotNull))
     -> Out (FromItem ar, List (Conjunct ar), FromItem ar, List (Conjunct ar), List (SqlExpr ar NotNull))
sides (Right (fo, wo)) (Right (fi, wi)) (Right pe) = Right (fo, wo, fi, wi, pe)
sides (Left why) _ _ = Left why
sides _ (Left why) _ = Left why
sides _ _ (Left why) = Left why
=======
constantsIn : {0 ar : Nat} -> (StatementSpelling r) ar -> List (Enclosing {r} ip) -> JoinRegion {r} ip fv n -> Out (List (Conjunct ar))
constantsIn st regions rg = constantConjuncts st regions rg.constants rg.probes

mutual
  ||| A fence's sub-select: its exposed columns as c_0, c_1, ..., its relations, its conjuncts (spelled in the fence,
  ||| then in `outer`, the regions enclosing a lateral fence; none for a materialized one), and OFFSET 0 when it is
  ||| lateral.
  fenceSelect : {lv, w : Nat} -> (StatementSpelling r) ar -> Tele (FencePlan {r} ip) lv -> (RegionSql r) -> List (Enclosing {r} ip)
                -> FenceKind -> List (OccId, SqlIdent) -> RegionPlan {r} ip lv w -> Out (SelectStmt ar)
  fenceSelect st env sql outer kind exposes rp =
    let rg = rp.region
     in case andThen (constantsIn st (MkEnclosing rg :: outer) rg) (\cs =>
               map (\iw => (fst iw, snd iw ++ cs)) (fromOf st env sql outer rp.region rp.plan)) of
          Left why => Left why
          Right (item, ws) =>
            case traverseOut (exposedItem rg) (zip (natsBelow (length exposes)) exposes) of
              Left why => Left why
              Right [] => Left NoOutputColumns
              Right (i :: is) =>
                Right (MkSelectStmt []
                         (BodySingle (MkSelectCore SelectAll (i ::: is) [item] (whereOf ws) [] NoHaving))
                         [] NoLimit (if isLateral kind then OffsetFence else NoOffset))
    where
      exposedItem : {w : Nat} -> JoinRegion {r} ip fv w -> (Nat, (OccId, SqlIdent)) -> Out (SelectItem ar)
      exposedItem rg (n, (o, c)) =
        case findFirst (\k => isFound (positionOf (o, c) (index k rg.rels).columns)) (everyRel w) of
          Missing => Left (ColumnNotExposed o)
          Found k => map (\e => SelectExpr e (Labelled (spell (FenceColumn (fromInteger (natToInteger n))))))
                         (colExpr rg (MkColRef k o c))

  ||| The FROM item of a relation.
  relItem : {n, fv : Nat} -> (StatementSpelling r) ar -> Tele (FencePlan {r} ip) fv -> (RegionSql r) -> List (Enclosing {r} ip) -> JoinRegion {r} ip fv n -> Fin n -> Out (FromItem ar)
  relItem st env sql outer rg k =
    let rr = index k rg.rels in
      case rr.source of
        TableRel o _ q => Right (FromTable (Named q) (aliasIdent o))
        -- read as itself, never under OFFSET 0: PostgreSQL pushes the read's predicates into the barrier view (Plan.Node)
        ImportView o _ v _ => Right (FromTable (Named v) (aliasIdent o))
        ArrayRows o rows => fromOutcome (rows.item st (aliasIdent o) (map snd rr.columns))
        BuiltinRows o call => builtinItem (spellIn st (MkEnclosing rg :: outer)) (aliasIdent o) call
        FencedRel sig f => case sig.kind of
          MaterializedCte => Right (FromCte (fenceIdent sig.name) (fenceIdent sig.name))
          LateralOffsetZero => map (\q => FromSubquery Lateral q (fenceIdent sig.name)) (fenceItem st env sql (MkEnclosing rg :: outer) f)
          TestedOffsetZero => map (\q => FromSubquery Lateral q (fenceIdent sig.name)) (fenceItem st env sql (MkEnclosing rg :: outer) f)

  ||| A lateral fence's sub-select, the fence found by walking the fences before the region reading it, each move into a
  ||| shorter telescope.
  fenceItem : {fv : Nat} -> (StatementSpelling r) ar -> Tele (FencePlan {r} ip) fv -> (RegionSql r) -> List (Enclosing {r} ip) -> Fin fv
              -> Out (SelectStmt ar)
  fenceItem {fv = Z} _ Lin _ _ f = absurd f
  fenceItem {fv = S j} st (t :< fp) sql outer f = case peel f of
    LastOne => case fp of
      MkFencePlan (MkFence kind _ (RegionBody _ _) exposes) (ChosenRegion rp) => fenceSelect st t sql outer kind exposes rp
      MkFencePlan (MkFence _ _ (StatementBody _) _) _ => Left StatementFenceLateral
    Earlier e => fenceItem st t sql outer e

  ||| The FROM item of a join plan of region `r` (inside `outer`) and the conjuncts its WHERE takes: each scanned
  ||| relation's own predicates and each semijoin's EXISTS and antijoin's NOT EXISTS, each spelled in `r`.
  fromOf : {n, fv : Nat} -> (StatementSpelling r) ar -> Tele (FencePlan {r} ip) fv -> (RegionSql r) -> List (Enclosing {r} ip) -> (rg : JoinRegion {r} ip fv n) -> JoinPlan {r} rg ->
           Out ((FromItem ar), List (Conjunct ar))
  fromOf st env sql outer rg (Scan k _) =
    case relItem st env sql outer rg k of
      Left why => Left why
      Right item => map (\ws => (item, map Holds ws))
                      (traverseOut (predExpr st (MkEnclosing rg :: outer)) (map (.pred) (filter (\l => l.rel == k) rg.locals)))
  fromOf st env sql outer rg (Join _ sh ps o i) =
    case (fromOf st env sql outer rg o, fromOf st env sql outer rg i, traverseOut (predExpr st (MkEnclosing rg :: outer)) ps) of
      (Right (fo, wo), Right (fi, wi), Right pe) =>
        Right (case sh of
                 ShapeInner => (FromJoin (InnerJoin (conj pe)) fo fi, wo ++ wi)
                 ShapeAnti => (fo, wo ++ [NotExistsIn (existsBody fi (wi ++ map Holds pe))])
                 ShapeSemi => (fo, wo ++ [ExistsIn (existsBody fi (wi ++ map Holds pe))])
                 ShapeSemiUniqueInner => (fo, wo ++ [ExistsIn (existsBody fi (wi ++ map Holds pe))])
                 ShapeSemiUniqueOuter => (fi, wi ++ [ExistsIn (existsBody fo (wo ++ map Holds pe))]))
      (Left why, _, _) => Left why
      (_, Left why, _) => Left why
      (_, _, Left why) => Left why
>>>>>>> ccb3a15d760e7a3702d4a6829cab18e452a57f68:compiler/plan/src/Grizzle/Plan/Project.idr

<<<<<<< 97c1cc98eb16682757d86a73bf84a384f3058096:compiler/src/Grizzle/Plan/Project.idr
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9:compiler/plan/src/Grizzle/Plan/Project.idr
=======
>>>>>>> 728203d002823c24b6bbb084f5882c4401755bd4:compiler/plan/src/Grizzle/Plan/Project.idr
-- A select item's term as an expression where it prints no mark: a shape reading the items' terms reads it again.
plainItem : {0 ar : Nat} -> ItemExpr ar -> Out (SqlExpr ar NotNull)
plainItem (ItemPlain e) = Right e
plainItem _ = Left ShapeOverMarks

-- The grouping, its condition and the order the caller's shape states over a statement's items' terms.
shapedOver : {0 ar : Nat} -> SelectShape ar -> List1 (SqlExpr ar NotNull) -> List (OrderItem ar)
          -> Out (List (SqlExpr ar NotNull), HavingClause ar, List (OrderItem ar))
shapedOver AsPlanned _ order = Right ([], NoHaving, order)
shapedOver DuplicateItems items order = Right (forget items, HavingExpr (EBinOp OpGt EAggCountStar (ELit (LitInt 1))), order)
shapedOver (OrderedByItems by) items order = map (\es => ([], NoHaving, order ++ map (\e => MkOrderItem e SortAsc) (forget es))) (by items)
shapedOver UnderParents _ _ = Left ParentRowsBelowTop

-- A select item: a term printing no mark as an expression (SelectExpr, the form every reader of a statement's items
-- reads), one printing a mark as its ItemExpr (SelectTerm).
selectItemOf : {0 ar : Nat} -> ItemExpr ar -> ItemLabel -> SelectItem ar
selectItemOf (ItemPlain e) l = SelectExpr e l
selectItemOf i l = SelectTerm i l

-- The grouping, its condition and the order the caller's shape states over a statement's items (read again only
-- where the shape reads them).
itemsShaped : {0 ar : Nat} -> SelectShape ar -> List1 (ItemExpr ar) -> List (OrderItem ar)
           -> Out (List (SqlExpr ar NotNull), HavingClause ar, List (OrderItem ar))
itemsShaped AsPlanned _ order = Right ([], NoHaving, order)
itemsShaped shape (i ::: is) order = case (plainItem i, traverseOut plainItem is) of
  (Right e, Right es) => shapedOver shape (e ::: es) order
  (Left why, _) => Left why
  (_, Left why) => Left why

||| A statement reading no relation (ConstRow): its select list over no FROM, its constant conjuncts and probes as its
||| WHERE, its limit, and the shape its caller states over its items.
oneRowStatement : {0 s : CheckedSchema} -> {0 ip : IndexPlan s} -> {0 ar : Nat} -> (StatementSpelling r) ar -> SelectShape ar -> ConstRow {r} ip
               -> OffsetClause
               -> Out (SelectStmt ar)
oneRowStatement {r} st shape row offset =
  case ( constantConjuncts {ip = ip} st [] row.rowConstants row.rowProbes
       , traverseOut (\lc => map (\e => (e, fst lc)) (itemSpellIn {ip = ip} st [] (snd lc))) row.rowSql.select
       , limitOf row.rowLimit ) of
    (Right ws, Right (t :: ts), Right limit) =>
      map (\(gb, hv, order) => MkSelectStmt []
            (BodySingle (MkSelectCore SelectAll (map (\(e, l) => selectItemOf e (Labelled l)) (t ::: ts)) [] (whereOf ws) gb hv))
            order limit offset)
        (itemsShaped shape (map fst (t ::: ts)) [])
    (Right _, Right [], _) => Left NoOutputColumns
    (Left why, _, _) => Left why
    (_, Left why, _) => Left why
    (_, _, Left why) => Left why
  where
    limitOf : (RowLimit r) -> Out (LimitClause ar)
    limitOf AllRows = Right NoLimit
    limitOf (FirstRows sp) = map LimitExpr (spellIn {ip = ip} st [] sp)

||| The occurrence of a nested read child's parent rows among a region's relations, if the region reads them.
parentOccurrence : List (RegionRel ip fv n) -> Lookup OccId
parentOccurrence [] = Missing
parentOccurrence (rr :: rs) = case rr.source of
  ArrayRows o rows => case rows.origin of
    OfRows RowsOfParent => Found o
    OfRows (RowsOfParam _) => parentOccurrence rs
    OfRows (RowsAdded _) => parentOccurrence rs
    OfConstants => parentOccurrence rs
  _ => parentOccurrence rs

||| The SQL aggregate of a grouped item's function over a group GROUP BY formed: count(*), or sum, avg, min or max of
||| the inner term, never NULL there (EAggOfGroup).
groupAggregate : AggFn -> SqlExpr ar NotNull -> SqlExpr ar NotNull
groupAggregate Grizzle.Logical.Rel.AggCount _ = EAggCountStar
groupAggregate Grizzle.Logical.Rel.AggSum x = EAggOfGroup (AggUnary Grizzle.Sql.Ast.AggSum AggAll x [])
groupAggregate Grizzle.Logical.Rel.AggMean x = EAggOfGroup (AggUnary AggAvg AggAll x [])
groupAggregate Grizzle.Logical.Rel.AggMin x = EAggOfGroup (AggUnary Grizzle.Sql.Ast.AggMin AggAll x [])
groupAggregate Grizzle.Logical.Rel.AggMax x = EAggOfGroup (AggUnary Grizzle.Sql.Ast.AggMax AggAll x [])

||| The SQL aggregate of a grouped item's function over its argument's type with no group key, one row also over no input:
||| count(*), or a sum COALESCEd to zero at its result type (PostgreSQL's sum of int2 and int4 is int8, of int8, natural
||| and numeric numeric, of float4, float8 and money itself); a mean, min or max has no value over no input.
scalarAggregate : AggFn -> (ScalarTy r) -> SqlExpr ar NotNull -> Out (SqlExpr ar NotNull)
scalarAggregate Grizzle.Logical.Rel.AggCount _ _ = Right EAggCountStar
scalarAggregate {r} Grizzle.Logical.Rel.AggSum rg x = map (\t => ECoalesce (EAggNullable (AggUnary Grizzle.Sql.Ast.AggSum AggAll x [])) (ECast (ELit (LitInt 0)) (TyBuiltin t))) (zeroType rg)
  where
    zeroType : (ScalarTy r) -> Out BuiltinType
    zeroType TyInt2 = Right TInt8
    zeroType TyInt4 = Right TInt8
    zeroType TyInt8 = Right TNumeric
    zeroType TyNatural = Right TNumeric
    zeroType (TyNumeric _) = Right TNumeric
    zeroType TyFloat4 = Right TFloat4
    zeroType TyFloat8 = Right TFloat8
    zeroType TyMoney = Right TMoney
    zeroType _ = Left AggregateOfNoGroup
scalarAggregate _ _ _ = Left AggregateOfNoGroup


||| A lateral statement fence's spelling: its correlation row 0's columns the reader region's terms `cols` (spelled
||| where the fence is read, in its row's heading order), every row past it the reader's statement's.
rowRead : {0 ar : Nat} -> List (SqlExpr ar NotNull) -> (StatementSpelling r) ar -> (StatementSpelling r) ar
rowRead cols st = { stmtColumn := col } st
  where
    col : Nat -> Nat -> Outcome (SqlExpr ar NotNull)
    col Z p = case indexList p cols of
      Found e => Done e
      Missing => Internal (MkIce InPlanRel (PastItsEnd MColumn WholeInstallation))
    col (S j) p = st.stmtColumn j p

mutual
<<<<<<< 97c1cc98eb16682757d86a73bf84a384f3058096:compiler/src/Grizzle/Plan/Project.idr
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c:compiler/src/Grizzle/Plan/Project.idr
=======
>>>>>>> 728203d002823c24b6bbb084f5882c4401755bd4:compiler/plan/src/Grizzle/Plan/Project.idr
  ||| A fence's sub-select: its exposed columns as c_0, c_1, ..., its relations, its conjuncts (spelled in the fence's own
  ||| scope, then in `outer`, the scopes of the FROM a lateral fence stands in; none for a materialized one), and OFFSET 0
  ||| when it is lateral. Each exposed column is found among the relations the fence's FROM holds (its scope), never one
  ||| its EXISTS alone reads, which the fence's select list cannot name.
  fenceSelect : {lv, w : Nat} -> (StatementSpelling r) ar -> Tele (FencePlan {r} ip) lv -> (RegionSql r) -> List (Scope {r} ip)
                -> FenceKind -> List (OccId, SqlIdent) -> RegionPlan {r} ip lv w -> Out (SelectStmt ar)
  fenceSelect st env sql outer kind exposes rp =
    case andThen (constantsIn st (scopeAt rp.region rp.plan :: outer) rp.region) (\cs =>
           map (\iw => (fst iw, snd iw ++ cs)) (fromOf st env sql (scopeAt rp.region rp.plan :: outer) rp.region rp.plan)) of
      Left why => Left why
      Right (item, ws) =>
        case traverseOut (exposedItem (scopeAt rp.region rp.plan)) (zip (natsBelow (length exposes)) exposes) of
          Left why => Left why
          Right [] => Left NoOutputColumns
          Right (i :: is) =>
            Right (MkSelectStmt []
                     (BodySingle (MkSelectCore SelectAll (i ::: is) [item] (whereOf ws) [] NoHaving))
                     [] NoLimit (if isLateral kind then OffsetFence else NoOffset))
    where
      exposedItem : Scope {r} ip -> (Nat, (OccId, SqlIdent)) -> Out (SelectItem ar)
      exposedItem (MkScope rg held) (n, (o, c)) =
        case findMember (\k => isFound (positionOf (o, c) (index k rg.rels).columns)) held of
          Missing => Left (ColumnNotExposed o)
          Found m => map (\e => SelectExpr e (Labelled (spell (FenceColumn (fromInteger (natToInteger n))))))
                         (colExpr (MkScope rg held) m o c)

  ||| The FROM item of a relation, its terms spelled in `here` (the scope of the FROM it stands in first): a builtin's
  ||| arguments, and a lateral or tested fence's correlation with its providers.
  relItem : {n, fv : Nat} -> (StatementSpelling r) ar -> Tele (FencePlan {r} ip) fv -> (RegionSql r) -> List (Scope {r} ip) -> JoinRegion {r} ip fv n -> Fin n -> Out (FromItem ar)
  relItem st env sql here rg k =
<<<<<<< 97c1cc98eb16682757d86a73bf84a384f3058096:compiler/src/Grizzle/Plan/Project.idr
=======
  ||| A fence's sub-select: its exposed columns as c_0, c_1, ..., its relations, its conjuncts (spelled in the fence,
  ||| then in `outer`, the regions enclosing a lateral fence; none for a materialized one), and OFFSET 0 when it is
  ||| lateral.
  fenceSelect : {lv, w : Nat} -> (StatementSpelling r) ar -> Tele (FencePlan {r} ip) lv -> (RegionSql r) -> List (Enclosing {r} ip)
                -> FenceKind -> List (OccId, SqlIdent) -> RegionPlan {r} ip lv w -> Out (SelectStmt ar)
  fenceSelect st env sql outer kind exposes rp =
    let rg = rp.region
     in case andThen (constantsIn st (MkEnclosing rg :: outer) (\_ => Left SublinkFenceMisread) rg) (\cs =>
               map (\iw => (fst iw, snd iw ++ cs)) (fromOf st env sql outer rp.region rp.plan)) of
          Left why => Left why
          Right (item, ws) =>
            case traverseOut (exposedItem rg) (zip (natsBelow (length exposes)) exposes) of
              Left why => Left why
              Right [] => Left NoOutputColumns
              Right (i :: is) =>
                Right (MkSelectStmt []
                         (BodySingle (MkSelectCore SelectAll (i ::: is) [item] (whereOf ws) [] NoHaving))
                         [] NoLimit (if isLateral kind then OffsetFence else NoOffset))
    where
      exposedItem : {w : Nat} -> JoinRegion {r} ip fv w -> (Nat, (OccId, SqlIdent)) -> Out (SelectItem ar)
      exposedItem rg (n, (o, c)) =
        case findFirst (\k => isFound (positionOf (o, c) (index k rg.rels).columns)) (everyRel w) of
          Missing => Left (ColumnNotExposed o)
          Found k => map (\e => SelectExpr e (Labelled (spell (FenceColumn (fromInteger (natToInteger n))))))
                         (colExpr rg (MkColRef k o c))

  ||| The FROM item of a relation.
  relItem : {n, fv : Nat} -> (StatementSpelling r) ar -> Tele (FencePlan {r} ip) fv -> (RegionSql r) -> List (Enclosing {r} ip) -> JoinRegion {r} ip fv n -> Fin n -> Out (FromItem ar)
  relItem st env sql outer rg k =
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9:compiler/plan/src/Grizzle/Plan/Project.idr
=======
>>>>>>> 728203d002823c24b6bbb084f5882c4401755bd4:compiler/plan/src/Grizzle/Plan/Project.idr
    let rr = index k rg.rels in
      case rr.source of
        TableRel o _ q => Right (FromTable (Named q) (aliasIdent o))
        -- read as itself, never under OFFSET 0: PostgreSQL pushes the read's predicates into the barrier view (Plan.Node)
        ImportView o _ v _ => Right (FromTable (Named v) (aliasIdent o))
        ArrayRows o rows => fromOutcome (rows.item st (aliasIdent o) (map snd rr.columns))
<<<<<<< 97c1cc98eb16682757d86a73bf84a384f3058096:compiler/src/Grizzle/Plan/Project.idr
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c:compiler/src/Grizzle/Plan/Project.idr
=======
>>>>>>> 728203d002823c24b6bbb084f5882c4401755bd4:compiler/plan/src/Grizzle/Plan/Project.idr
        BuiltinRows o call => builtinItem (spellIn st here) (aliasIdent o) call
        FencedRel sig f => case sig.kind of
          MaterializedCte => Right (FromCte (fenceIdent sig.name) (fenceIdent sig.name))
          LateralOffsetZero => map (\q => FromSubquery Lateral q (fenceIdent sig.name)) (fenceItem st env sql here f)
          TestedOffsetZero => map (\q => FromSubquery Lateral q (fenceIdent sig.name)) (fenceItem st env sql here f)
<<<<<<< 93bbcf52e38d819ce891c80018b9fb07510e78dc:compiler/src/Grizzle/Plan/Project.idr
<<<<<<< 97c1cc98eb16682757d86a73bf84a384f3058096:compiler/src/Grizzle/Plan/Project.idr
=======
        BuiltinRows o call => builtinItem (spellIn st (MkEnclosing rg :: outer)) (aliasIdent o) call
        FencedRel sig f => case sig.kind of
          MaterializedCte => Right (FromCte (fenceIdent sig.name) (fenceIdent sig.name))
          LateralOffsetZero => map (\q => FromSubquery Lateral q (fenceIdent sig.name)) (fenceItem st env sql (MkEnclosing rg :: outer) f)
          TestedOffsetZero => map (\q => FromSubquery Lateral q (fenceIdent sig.name)) (fenceItem st env sql (MkEnclosing rg :: outer) f)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9:compiler/plan/src/Grizzle/Plan/Project.idr
=======
>>>>>>> 728203d002823c24b6bbb084f5882c4401755bd4:compiler/plan/src/Grizzle/Plan/Project.idr
          SublinkExists => Left SublinkFenceMisread
=======
>>>>>>> 8e5572a7aa510ec6cbacca0a35f6bf21a6ded0f7:compiler/plan/src/Grizzle/Plan/Project.idr

  ||| A lateral fence's sub-select, the fence found by walking the fences before the region reading it, each move into a
  ||| shorter telescope.
<<<<<<< 97c1cc98eb16682757d86a73bf84a384f3058096:compiler/src/Grizzle/Plan/Project.idr
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c:compiler/src/Grizzle/Plan/Project.idr
  fenceItem : {fv : Nat} -> (StatementSpelling r) ar -> Tele (FencePlan {r} ip) fv -> (RegionSql r) -> List (Scope {r} ip) -> Fin fv
=======
  fenceItem : {fv : Nat} -> (StatementSpelling r) ar -> Tele (FencePlan {r} ip) fv -> (RegionSql r) -> List (Enclosing {r} ip) -> Fin fv
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9:compiler/plan/src/Grizzle/Plan/Project.idr
=======
  fenceItem : {fv : Nat} -> (StatementSpelling r) ar -> Tele (FencePlan {r} ip) fv -> (RegionSql r) -> List (Scope {r} ip) -> Fin fv
>>>>>>> 728203d002823c24b6bbb084f5882c4401755bd4:compiler/plan/src/Grizzle/Plan/Project.idr
              -> Out (SelectStmt ar)
  fenceItem {fv = Z} _ Lin _ _ f = absurd f
  fenceItem {fv = S j} st (t :< fp) sql outer f = case peel f of
    LastOne => case fp of
      MkFencePlan (MkFence kind _ (RegionBody _ _) exposes) (ChosenRegion rp) => fenceSelect st t sql outer kind exposes rp
      MkFencePlan (MkFence _ _ (StatementBody (RowOf row) (MkPlanEntry node shared)) _) _ =>
        andThen (traverseOut (spellIn st outer) row) (\cols => planStatement (rowRead cols st) AsPlanned OffsetFence node shared)
      MkFencePlan (MkFence _ _ (StatementBody NoRow _) _) _ => Left StatementFenceLateral
    Earlier e => fenceItem st t sql outer e

<<<<<<< 97c1cc98eb16682757d86a73bf84a384f3058096:compiler/src/Grizzle/Plan/Project.idr
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c:compiler/src/Grizzle/Plan/Project.idr
=======
>>>>>>> 728203d002823c24b6bbb084f5882c4401755bd4:compiler/plan/src/Grizzle/Plan/Project.idr
  ||| The FROM item of a join plan of region `rg` and the conjuncts its WHERE takes: each scanned relation's own
  ||| predicates and each semijoin's EXISTS and antijoin's NOT EXISTS. Its terms are spelled in `here`, the scope of the
  ||| FROM it is printed into first; an EXISTS body's in its own scope (scopeOf the side it prints) pushed onto `here`, so
  ||| a relation only the EXISTS reads is named nowhere outside it.
  fromOf : {n, fv : Nat} -> (StatementSpelling r) ar -> Tele (FencePlan {r} ip) fv -> (RegionSql r) -> List (Scope {r} ip) -> (rg : JoinRegion {r} ip fv n) -> JoinPlan {r} rg ->
           Out ((FromItem ar), List (Conjunct ar))
  fromOf st env sql here rg (Scan k _) =
    case relItem st env sql here rg k of
      Left why => Left why
      Right item => map (\ws => (item, ws))
                      (traverseOut (predConjunct st here) (map (.pred) (filter (\l => l.rel == k) rg.locals)))
  fromOf st env sql here rg (Join _ ShapeInner ps o i) =
    map (\(fo, wo, fi, wi, pe) => (FromJoin (InnerJoin (conj pe)) fo fi, wo ++ wi))
        (sides (fromOf st env sql here rg o) (fromOf st env sql here rg i) (traverseOut (predExpr st here) ps))
  fromOf st env sql here rg (Join _ ShapeAnti ps o i) =
    map (\(fo, wo, fi, wi, pe) => (fo, wo ++ [NotExistsIn (existsBody fi (wi ++ map Holds pe))]))
        (sides (fromOf st env sql here rg o) (fromOf st env sql (scopeAt rg i :: here) rg i)
               (traverseOut (predExpr st (scopeAt rg i :: here)) ps))
  fromOf st env sql here rg (Join _ ShapeSemi ps o i) =
    map (\(fo, wo, fi, wi, pe) => (fo, wo ++ [ExistsIn (existsBody fi (wi ++ map Holds pe))]))
        (sides (fromOf st env sql here rg o) (fromOf st env sql (scopeAt rg i :: here) rg i)
               (traverseOut (predExpr st (scopeAt rg i :: here)) ps))
  fromOf st env sql here rg (Join _ ShapeSemiUniqueInner ps o i) =
    map (\(fo, wo, fi, wi, pe) => (fo, wo ++ [ExistsIn (existsBody fi (wi ++ map Holds pe))]))
        (sides (fromOf st env sql here rg o) (fromOf st env sql (scopeAt rg i :: here) rg i)
               (traverseOut (predExpr st (scopeAt rg i :: here)) ps))
  fromOf st env sql here rg (Join _ ShapeSemiUniqueOuter ps o i) =
    map (\(fo, wo, fi, wi, pe) => (fi, wi ++ [ExistsIn (existsBody fo (wo ++ map Holds pe))]))
        (sides (fromOf st env sql (scopeAt rg o :: here) rg o) (fromOf st env sql here rg i)
               (traverseOut (predExpr st (scopeAt rg o :: here)) ps))
<<<<<<< 97c1cc98eb16682757d86a73bf84a384f3058096:compiler/src/Grizzle/Plan/Project.idr
=======
  ||| The FROM item of a join plan of region `r` (inside `outer`) and the conjuncts its WHERE takes: each scanned
  ||| relation's own predicates and each semijoin's EXISTS and antijoin's NOT EXISTS, each spelled in `r`.
  fromOf : {n, fv : Nat} -> (StatementSpelling r) ar -> Tele (FencePlan {r} ip) fv -> (RegionSql r) -> List (Enclosing {r} ip) -> (rg : JoinRegion {r} ip fv n) -> JoinPlan {r} rg ->
           Out ((FromItem ar), List (Conjunct ar))
  fromOf st env sql outer rg (Scan k _) =
    case relItem st env sql outer rg k of
      Left why => Left why
      Right item => map (\ws => (item, map Holds ws))
                      (traverseOut (predExpr st (MkEnclosing rg :: outer)) (map (.pred) (filter (\l => l.rel == k) rg.locals)))
  fromOf st env sql outer rg (Join _ sh ps o i) =
    case (fromOf st env sql outer rg o, fromOf st env sql outer rg i, traverseOut (predExpr st (MkEnclosing rg :: outer)) ps) of
      (Right (fo, wo), Right (fi, wi), Right pe) =>
        Right (case sh of
                 ShapeInner => (FromJoin (InnerJoin (conj pe)) fo fi, wo ++ wi)
                 ShapeAnti => (fo, wo ++ [NotExistsIn (existsBody fi (wi ++ map Holds pe))])
                 ShapeSemi => (fo, wo ++ [ExistsIn (existsBody fi (wi ++ map Holds pe))])
                 ShapeSemiUniqueInner => (fo, wo ++ [ExistsIn (existsBody fi (wi ++ map Holds pe))])
                 ShapeSemiUniqueOuter => (fi, wi ++ [ExistsIn (existsBody fo (wo ++ map Holds pe))]))
      (Left why, _, _) => Left why
      (_, Left why, _) => Left why
      (_, _, Left why) => Left why
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9:compiler/plan/src/Grizzle/Plan/Project.idr
=======
>>>>>>> 728203d002823c24b6bbb084f5882c4401755bd4:compiler/plan/src/Grizzle/Plan/Project.idr

  ||| One problem's statement: its materialized fences as CTEs, its top region's FROM and WHERE (with the constant
  ||| predicates), its output columns and its wanted order (always written: the order is the statement's contract, a sort
  ||| the plan avoids is still stated), the shape its caller states over its items, and OFFSET 0 when it is an arm of a
  ||| split semijoin.
  problemStatement : {0 ar : Nat} -> (StatementSpelling r) ar -> SelectShape ar -> ProblemPlan {r} ip h -> OffsetClause -> Out (SelectStmt ar)
  problemStatement {r} st shape (MkProblemPlan {fenceCount} top heads distinct sql fences) offset =
       case ( fenceCtes st sql fences
<<<<<<< 5a6e69918702f5ada0580180517f6afe895b0225:compiler/src/Grizzle/Plan/Project.idr
             , andThen (constantsIn st [scopeAt top.region top.plan] top.region) (\cs =>
                 map (withConstants cs) (fromOf st fences sql [scopeAt top.region top.plan] top.region top.plan))
             , traverseOut (\k => map (\x => MkOrderItem x k.dir) (sortExpr top.region (scopeOf top.plan) k.term)) top.region.want
             , limitOf (scopeAt top.region top.plan) top.region.limit ) of
=======
             , andThen (constantsIn st [MkEnclosing top.region] top.region) (\cs =>
                 map (withConstants cs) (fromOf st fences sql [] top.region top.plan))
             , traverseOut (\k => map (\x => MkOrderItem x k.dir) (sortExpr top.region k.term)) top.region.want
             , limitOf (MkEnclosing top.region) top.region.limit ) of
>>>>>>> ccb3a15d760e7a3702d4a6829cab18e452a57f68:compiler/plan/src/Grizzle/Plan/Project.idr
          (Right ctes, Right (item, ws), Right order, Right limit) =>
            case traverseOut (\lc => map (\e => (e, fst lc)) (itemSpellIn st [scopeAt top.region top.plan] (snd lc))) sql.select of
              Left why => Left why
              Right [] => Left NoOutputColumns
              Right (t :: ts) => andThen (numbered shape (scopeAt top.region top.plan) (t ::: ts) order) (\(items, order0, shape0) =>
                           map (\(gb, hv, order') => MkSelectStmt ctes
                             (BodySingle (MkSelectCore (distinctOf top.region.rowsKind) (map (\(e, l) => selectItemOf e (Labelled l)) items)
                                [item] (whereOf ws) gb hv))
                             order' limit offset)
                           (itemsShaped shape0 (map fst items) order0))
          (Left why, _, _, _) => Left why
          (_, Left why, _, _) => Left why
          (_, _, Left why, _) => Left why
          (_, _, _, Left why) => Left why
    where
      -- A child statement's items led by its parent-row number and its order by it first (the parent-rows occurrence the
      -- top FROM holds; none there is a form not planned yet), then shaped as planned; any other shape's items as they are.
      numbered : SelectShape ar -> Scope {r} ip -> List1 (ItemExpr ar, SqlIdent) -> List (OrderItem ar)
              -> Out (List1 (ItemExpr ar, SqlIdent), List (OrderItem ar), SelectShape ar)
      numbered UnderParents (MkScope rg held) items order = case parentOccurrence (map (\k => index k rg.rels) held) of
        Found o => let n = ECol (aliasIdent o) nestOrdinal in
                   Right ((ItemPlain n, nestOrdinal) ::: forget items, MkOrderItem n SortAsc :: order, AsPlanned)
        Missing => Left ParentRowsBelowTop
      numbered sh _ items order = Right (items, order, sh)

      -- A set head whose region's rows may repeat removes duplicates in its own SELECT, before its LIMIT.
      distinctOf : RowsKind -> SelectDistinct
      distinctOf DedupedRows = SelectDistinctAll
      distinctOf SetRows = SelectAll
      distinctOf BagRows = SelectAll

      limitOf : Scope {r} ip -> (RowLimit r) -> Out (LimitClause ar)
      limitOf _ AllRows = Right NoLimit
      limitOf sc (FirstRows sp) = map LimitExpr (spellIn st [sc] sp)

      withConstants : List (Conjunct ar) -> ((FromItem ar), List (Conjunct ar)) -> ((FromItem ar), List (Conjunct ar))
      withConstants cs (item, ws) = (item, ws ++ cs)

  ||| A grouped statement over its inner problem's rows (its CTEs, FROM and WHERE as planned; a set its read binds is one
  ||| of the problem's fences), with the grouped items as its
  ||| select list (each key the inner term at its column, each aggregate over the inner term at its column), GROUP BY the
  ||| keys' inner terms, ordered by the output labels `order` (then by the terms the caller's shape builds over the
  ||| items), limited by `limit`. With no key it is one row, also over no input, but where it holds a mean, min or max,
  ||| which has a value only over some row: then it is that row where the input holds one (HAVING count(*) > 0), none
  ||| where it holds none, as an absent value is an absent row.
  groupedStatement : {0 ar : Nat} -> (StatementSpelling r) ar -> SelectShape ar -> {inner : Heading r} -> ProblemPlan {r} ip inner -> GroupItems {r} inner fs
                  -> List (SqlIdent, SortDir) -> (RowLimit r) -> OffsetClause -> Out (SelectStmt ar)
  groupedStatement _ DuplicateItems _ _ _ _ _ = Left ShapeOverGroups
  groupedStatement {r} st shape {inner} pp items order lim offset =
    case grouping pp of
      Left why => Left why
      Right (ctes, over, terms, from, wh) =>
        let keyed = not (isNil (groupKeyColumns items))
            -- a mean, min or max of no group key has a value only over some row: its one row stands where one does
            nonEmpty = keyed || needsRows items
            having = if keyed || not nonEmpty then NoHaving else HavingExpr (EBinOp OpGt EAggCountStar (ELit (LitInt 0))) in
        case (traverseOut (termAt terms) (groupKeyColumns items), selectOf terms nonEmpty items, limitOf lim) of
          (Right keys, Right (t :: ts), Right limit) =>
            map (\extra => MkSelectStmt ctes
                  (BodySingle (MkSelectCore SelectAll (led over (map (\(e, l) => SelectExpr e (Labelled l)) (t ::: ts))) from wh
                     (groupedBy over keys) having))
                  (orderedBy over (map (\ld => MkOrderItem (EUnqualCol (fst ld)) (snd ld)) order ++ extra)) limit offset)
              (byShape shape (map fst (t ::: ts)))
          (Right _, Right [], _) => Left NoOutputColumns
          (Left why, _, _) => Left why
          (_, Left why, _) => Left why
          (_, _, Left why) => Left why
    where
      needsRows : GroupItems {r} inner gs -> Bool
      needsRows NoGroupItems = False
      needsRows (GroupKeyItem _ _ rest) = needsRows rest
      needsRows (GroupCountItem _ _ rest) = needsRows rest
      needsRows (GroupAggItem _ fn _ _ rest) = case fn of
        Grizzle.Logical.Rel.AggCount => needsRows rest
        Grizzle.Logical.Rel.AggSum => needsRows rest
        _ => True

      itemTerm : SelectItem ar -> Out (SqlExpr ar NotNull)
      itemTerm (SelectExpr e _) = Right e
      itemTerm (SelectTerm i _) = plainItem i
      itemTerm SelectStar = Left NoOutputColumns

      termAt : List (Out (SqlExpr ar NotNull)) -> Nat -> Out (SqlExpr ar NotNull)
      termAt ts k = case drop k ts of
        (t :: _) => t
        [] => Left (GroupItemPast k)

      selectOf : List (Out (SqlExpr ar NotNull)) -> Bool -> GroupItems {r} inner gs -> Out (List (SqlExpr ar NotNull, SqlIdent))
      selectOf _ _ NoGroupItems = Right []
      selectOf ts keyed (GroupKeyItem l c rest) =
        andThen (termAt ts (colPos c)) (\e => map ((e, l) ::) (selectOf ts keyed rest))
      selectOf ts keyed (GroupCountItem l _ rest) = map ((EAggCountStar, l) ::) (selectOf ts keyed rest)
      selectOf ts keyed (GroupAggItem l fn {a} c _ rest) =
        andThen (termAt ts (colPos c)) (\x =>
          andThen (if keyed then Right (groupAggregate fn x) else scalarAggregate fn a x) (\e =>
            map ((e, l) ::) (selectOf ts keyed rest)))

      limitOf : (RowLimit r) -> Out (LimitClause ar)
      limitOf AllRows = Right NoLimit
      limitOf (FirstRows sp) = map LimitExpr (spellIn {ip = ip} st [] sp)

      byShape : SelectShape ar -> List1 (SqlExpr ar NotNull) -> Out (List (OrderItem ar))
      byShape (OrderedByItems by) es = map (\bs => map (\b => MkOrderItem b SortAsc) (forget bs)) (by es)
      byShape _ _ = Right []

      -- A nested child's groups are each parent row's own: led by the parent-row number, grouped by it, then the
      -- keys, and ordered by it first.
      led : GroupedOver ar -> List1 (SelectItem ar) -> List1 (SelectItem ar)
      led OverRows is = is
      led (OverParents n) is = SelectExpr n (Labelled nestOrdinal) ::: forget is

      groupedBy : GroupedOver ar -> List (SqlExpr ar NotNull) -> List (SqlExpr ar NotNull)
      groupedBy OverRows ks = ks
      groupedBy (OverParents n) ks = n :: ks

      orderedBy : GroupedOver ar -> List (OrderItem ar) -> List (OrderItem ar)
      orderedBy OverRows os = os
      orderedBy (OverParents n) os = MkOrderItem n SortAsc :: os

      -- the rows grouped: the problem's FROM and WHERE (its terms its select list's); a nested child's (UnderParents)
      -- led by its parent-row number, which it groups by. A grouping of no key under parents would be one row per
      -- parent also over no row of its own, which a join over the parent rows does not give: a form not planned.
      grouping : ProblemPlan {r} ip inner
              -> Out (List (Cte ar), GroupedOver ar, List (Out (SqlExpr ar NotNull)), List (FromItem ar), WhereClause ar)
      grouping p = case shape of
        UnderParents =>
          if isNil (groupKeyColumns items) then Left ParentRowsBelowTop else
          case problemStatement st UnderParents p NoOffset of
            Right (MkSelectStmt ctes (BodySingle (MkSelectCore _ (n ::: innerItems) from wh _ _)) _ _ _) =>
              map (\o => (ctes, OverParents o, map itemTerm innerItems, from, wh)) (itemTerm n)
            Right _ => Left NoOutputColumns
            Left why => Left why
        _ => case problemStatement st AsPlanned p NoOffset of
          Right (MkSelectStmt ctes (BodySingle (MkSelectCore _ innerItems from wh _ _)) _ _ _) =>
            Right (ctes, OverRows, map itemTerm (forget innerItems), from, wh)
          Right _ => Left NoOutputColumns
          Left why => Left why

  ||| A statement's fences as CTEs, the first laid first: each materialized region fence's sub-select, each statement
  ||| fence's own statement, its columns named the fence's (c_0, c_1, ...). A lateral fence is read in its reader's FROM.
  fenceCtes : {0 ar : Nat} -> {lv : Nat} -> (StatementSpelling r) ar -> (RegionSql r) -> Tele (FencePlan {r} ip) lv -> Out (List (Cte ar))
  fenceCtes _ _ Lin = Right []
  fenceCtes st sql (t :< MkFencePlan (MkFence kind nm (RegionBody _ _) exposes) (ChosenRegion rp)) =
    andThen (fenceCtes st sql t) (\cs =>
      if isLateral kind then Right cs
        else map (\q => cs ++ [MkCte (fenceIdent nm) [] CteMaterialized (BodySelect q)]) (fenceSelect st t sql [] kind exposes rp))
<<<<<<< 5a6e69918702f5ada0580180517f6afe895b0225:compiler/src/Grizzle/Plan/Project.idr
  fenceCtes st sql (t :< MkFencePlan (MkFence _ _ (StatementBody (RowOf _) _) _) _) = fenceCtes st sql t
  fenceCtes st sql (t :< MkFencePlan (MkFence _ nm (StatementBody NoRow (MkPlanEntry node shared)) ex) _) =
=======
  fenceCtes st sql (t :< MkFencePlan (MkFence _ nm (StatementBody (MkPlanEntry node shared)) ex) _) =
>>>>>>> ccb3a15d760e7a3702d4a6829cab18e452a57f68:compiler/plan/src/Grizzle/Plan/Project.idr
    andThen (fenceCtes st sql t) (\cs =>
      map (\q => cs ++ [MkCte (fenceIdent nm) (map (\n => spell (FenceColumn (fromInteger (natToInteger n)))) (natsBelow (length ex)))
                          CteMaterialized (BodySelect q)])
          (planStatement st AsPlanned NoOffset node shared))

<<<<<<< 5a6e69918702f5ada0580180517f6afe895b0225:compiler/src/Grizzle/Plan/Project.idr
<<<<<<< 93bbcf52e38d819ce891c80018b9fb07510e78dc:compiler/src/Grizzle/Plan/Project.idr
  ||| A sublink fence's FROM item inside the EXISTS testing it, `(<its statement> OFFSET 0) AS q_<fence>` (planned under
  ||| its alias, as an arm is), the fence found by walking the fences before the region testing it.
  sublinkItem : {0 ar : Nat} -> {fv : Nat} -> (StatementSpelling r) ar -> Tele (FencePlan {r} ip) fv -> Fin fv -> Out (FromItem ar)
  sublinkItem {fv = Z} _ Lin f = absurd f
  sublinkItem {fv = S j} st (t :< fp) f = case peel f of
    LastOne => case fp of
<<<<<<< 97c1cc98eb16682757d86a73bf84a384f3058096:compiler/src/Grizzle/Plan/Project.idr
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c:compiler/src/Grizzle/Plan/Project.idr
=======
>>>>>>> 728203d002823c24b6bbb084f5882c4401755bd4:compiler/plan/src/Grizzle/Plan/Project.idr
      MkFencePlan (MkFence SublinkExists nm (StatementBody _ (MkPlanEntry node)) _) _ =>
        map (\q => FromSubquery NonLateral q (fenceIdent nm)) (nodeStatement st AsPlanned OffsetFence node)
=======
      MkFencePlan (MkFence SublinkExists nm (StatementBody _ (MkPlanEntry node)) _) _ => sublinkFrom st nm node
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9:compiler/plan/src/Grizzle/Plan/Project.idr
      MkFencePlan _ _ => Left SublinkFenceMisread
    Earlier e => sublinkItem st t e

  -- a sublink fence's statement under its plan name, fenced by OFFSET 0
  sublinkFrom : {0 ar : Nat} -> (StatementSpelling r) ar -> PlanName -> PlanNode {r} ip h -> Out (FromItem ar)
  sublinkFrom st nm node = map (\q => FromSubquery NonLateral q (fenceIdent nm)) (nodeStatement st AsPlanned OffsetFence node)

  ||| A sublink fence's EXISTS body, `SELECT 1 FROM (<its statement> OFFSET 0) AS q_<fence>`: a closed test's (wrapped in
  ||| [NOT] EXISTS in a WHERE) and an uncorrelated mark's (a select item's), one printer.
  export
  sublinkSelect : {0 ar : Nat} -> {fv : Nat} -> (StatementSpelling r) ar -> Tele (FencePlan {r} ip) fv -> Fin fv -> Out (SelectStmt ar)
  sublinkSelect st fences f = map (\item => existsBody item []) (sublinkItem st fences f)
=======
  ||| A statement's shared tests as its first CTEs, each `q_<name> AS MATERIALIZED (SELECT 1 FROM (<its body> OFFSET 0)
  ||| AS q_<bodyName> LIMIT 1)`: one row where its body holds one, none elsewhere, computed once.
  sharedCtes : {0 ar : Nat} -> (StatementSpelling r) ar -> List (SharedTest {r} ip) -> Out (List (Cte ar))
  sharedCtes _ [] = Right []
  sharedCtes st (MkShared name bodyName body _ :: ts) = case (entryStatement st AsPlanned OffsetFence body, sharedCtes st ts) of
    (Right q, Right cs) =>
      let core = MkSelectCore SelectAll (SelectExpr (ELit (LitInt 1)) DerivedLabel ::: []) [FromSubquery NonLateral q (fenceIdent bodyName)] NoWhere [] NoHaving
       in Right (MkCte (fenceIdent name) [] CteMaterialized (BodySelect (MkSelectStmt [] (BodySingle core) [] (LimitExpr (ELit (LitInt 1))) NoOffset)) :: cs)
    (Left why, _) => Left why
    (_, Left why) => Left why

=======
  ||| A statement's shared tests as its first CTEs, each `q_<name> AS MATERIALIZED (SELECT 1 FROM (<its body> OFFSET 0)
  ||| AS q_<bodyName> LIMIT 1)`: one row where its body holds one, none elsewhere, computed once.
  sharedCtes : {0 ar : Nat} -> (StatementSpelling r) ar -> List (SharedTest {r} ip) -> Out (List (Cte ar))
  sharedCtes _ [] = Right []
  sharedCtes st (MkShared name bodyName body _ :: ts) = case (entryStatement st AsPlanned OffsetFence body, sharedCtes st ts) of
    (Right q, Right cs) =>
      let core = MkSelectCore SelectAll (SelectExpr (ELit (LitInt 1)) DerivedLabel ::: []) [FromSubquery NonLateral q (fenceIdent bodyName)] NoWhere [] NoHaving
       in Right (MkCte (fenceIdent name) [] CteMaterialized (BodySelect (MkSelectStmt [] (BodySingle core) [] (LimitExpr (ELit (LitInt 1))) NoOffset)) :: cs)
    (Left why, _) => Left why
    (_, Left why) => Left why

>>>>>>> ccb3a15d760e7a3702d4a6829cab18e452a57f68:compiler/plan/src/Grizzle/Plan/Project.idr
  ||| The statement of a plan entry: its plan's, its shared tests' CTEs before any of its own.
  entryStatement : {0 ar : Nat} -> (StatementSpelling r) ar -> SelectShape ar -> OffsetClause -> PlanEntry {r} ip h -> Out (SelectStmt ar)
  entryStatement st shape offset (MkPlanEntry node shared) = planStatement st shape offset node shared

  planStatement : {0 ar : Nat} -> (StatementSpelling r) ar -> SelectShape ar -> OffsetClause -> PlanNode {r} ip h -> List (SharedTest {r} ip) -> Out (SelectStmt ar)
  planStatement st shape offset node shared = case (sharedCtes st shared, nodeStatement st shape offset node) of
    (Right cs, Right (MkSelectStmt own body order limit off)) => Right (MkSelectStmt (cs ++ own) body order limit off)
    (Left why, _) => Left why
    (_, Left why) => Left why
<<<<<<< 5a6e69918702f5ada0580180517f6afe895b0225:compiler/src/Grizzle/Plan/Project.idr
>>>>>>> 8e5572a7aa510ec6cbacca0a35f6bf21a6ded0f7:compiler/plan/src/Grizzle/Plan/Project.idr

  ||| The EXISTS body of the sublink fence `name` names among `fences` (sublinkSelect by the fence's plan name, as a
  ||| mark's printed select list, which no fence index reaches, names it); none of that name is SublinkFenceMisread.
  export
  sublinkNamed : {0 ar : Nat} -> {fv : Nat} -> (StatementSpelling r) ar -> Tele (FencePlan {r} ip) fv -> PlanName -> Out (SelectStmt ar)
  sublinkNamed {fv = Z} _ Lin _ = Left SublinkFenceMisread
  sublinkNamed {fv = S j} st (t :< fp) name = case fp of
    MkFencePlan (MkFence SublinkExists nm (StatementBody _ (MkPlanEntry node)) _) _ =>
      if nm == name then map (\item => existsBody item []) (sublinkFrom st nm node)
      else sublinkNamed st t name
    MkFencePlan _ _ => sublinkNamed st t name
=======
>>>>>>> ccb3a15d760e7a3702d4a6829cab18e452a57f68:compiler/plan/src/Grizzle/Plan/Project.idr

  ||| One arm of a union: `SELECT q_k.l1 AS l1, ... FROM (arm OFFSET 0) AS q_k`, so the arm is planned under its
  ||| own plan name q_k (planner.c choose_plan_name keeps a unique subquery alias).
  armCore : {0 ar : Nat} -> (StatementSpelling r) ar -> ArmPlan {r} ip h rk -> Out (SelectCore ar)
  armCore st (ProblemArm nm pp _) = armOver nm pp.sql (problemStatement st AsPlanned pp OffsetFence)
  armCore st (RowArm nm row _) = armOver nm row.rowSql (oneRowStatement {ip = ip} st AsPlanned row OffsetFence)

  ||| An arm's core over its statement `q` (fenced by OFFSET 0), read under its plan name.
  armOver : {0 ar : Nat} -> PlanName -> RegionSql r -> Out (SelectStmt ar) -> Out (SelectCore ar)
  armOver nm sql stmt =
    case stmt of
      Left why => Left why
      Right q => case map (\lc => SelectExpr (ECol (fenceIdent nm) (fst lc)) (Labelled (fst lc))) sql.select of
        [] => Left NoOutputColumns
        (i :: is) => Right (MkSelectCore SelectAll (i ::: is) [FromSubquery NonLateral q (fenceIdent nm)] NoWhere [] NoHaving)

  armCores : {0 ar : Nat} -> (StatementSpelling r) ar -> List (ArmPlan {r} ip h rk) -> Out (List (SelectCore ar))
  armCores _ [] = Right []
  armCores st (a :: as) = case (armCore st a, armCores st as) of
    (Right c, Right cs) => Right (c :: cs)
    (Left why, _) => Left why
    (_, Left why) => Left why

  ||| A statement by its plan: its one problem's, shaped as its caller states over its items, or the union of its arms
  ||| ordered by the wanted output labels (a union's items are no one SELECT's, so it takes no shape).
  nodeStatement : {0 ar : Nat} -> (StatementSpelling r) ar -> SelectShape ar -> OffsetClause -> PlanNode {r} ip h -> Out (SelectStmt ar)
  nodeStatement st shape offset (OneProblem pp) = problemStatement st shape pp offset
  nodeStatement st shape offset (OneRow row) = oneRowStatement {ip = ip} st shape row offset
  nodeStatement st shape offset (Grouped pp items order lim) = groupedStatement st shape pp items order lim offset
  nodeStatement st AsPlanned offset (UnionArms rk (a0 ::: as) order lim) =
    case (armCore st a0, armCores st as, unionLimit lim) of
      (Right c0, Right cs, Right l) => case cs of
        [] => Right (MkSelectStmt [] (BodySingle (singleArm (unionKind rk) c0)) (orderItems order) l offset)
        (c1 :: cs') => Right (MkSelectStmt [] (BodyUnion (unionKind rk) c0 (c1 ::: cs')) (orderItems order) l offset)
      (Left why, _, _) => Left why
      (_, Left why, _) => Left why
      (_, _, Left why) => Left why
    where
      -- a union's limit reads no relation (a literal or a parameter)
      unionLimit : RowLimit r -> Out (LimitClause ar)
      unionLimit AllRows = Right NoLimit
      unionLimit (FirstRows sp) = map LimitExpr (spellIn {ip = ip} st [] sp)

      singleArm : UnionKind -> SelectCore ar -> SelectCore ar
      singleArm UnionDistinct (MkSelectCore _ xs fr wh gb hv) = MkSelectCore SelectDistinctAll xs fr wh gb hv
      singleArm UnionAll c = c

      orderItems : List (SqlIdent, SortDir) -> List (OrderItem ar)
      orderItems = map (\ld => MkOrderItem (EUnqualCol (fst ld)) (snd ld))
  nodeStatement _ DuplicateItems _ (UnionArms _ _ _ _) = Left ShapeOverArms
  nodeStatement _ (OrderedByItems _) _ (UnionArms _ _ _ _) = Left ShapeOverArms
  nodeStatement _ UnderParents _ (UnionArms _ _ _ _) = Left ParentRowsBelowTop

<<<<<<< 5a6e69918702f5ada0580180517f6afe895b0225:compiler/src/Grizzle/Plan/Project.idr
||| The statement of a plan entry (entryStatement's), closed: it stands alone (a whole query, a CTE's body, a source
||| subquery), so every alias it names is bound by a FROM scope inside it (Sql.Scope), else an internal error, never SQL
||| PostgreSQL refuses (42P01).
export
statementOf : {0 ar : Nat} -> (StatementSpelling r) ar -> SelectShape ar -> OffsetClause -> PlanEntry {r} ip h -> Out (SelectStmt ar)
statementOf st shape offset e = andThen (entryStatement st shape offset e) (\q => case strayAliases q of
  [] => Right q
  (a :: as) => Left (AliasOutOfScope (a ::: as)))
=======
||| The statement of a plan entry (entryStatement's).
export
statementOf : {0 ar : Nat} -> (StatementSpelling r) ar -> SelectShape ar -> OffsetClause -> PlanEntry {r} ip h -> Out (SelectStmt ar)
statementOf = entryStatement
>>>>>>> ccb3a15d760e7a3702d4a6829cab18e452a57f68:compiler/plan/src/Grizzle/Plan/Project.idr

-- ---------------------------------------------------------------------------------------------------------------
-- Advice.

targetOf : PlanOf -> JoinRegion {r} ip fv n -> Fin n -> Out AdviceTarget
targetOf po rg k = map (\a => MkAdviceTarget a po) (relAlias (index k rg.rels))

methodTag : JoinMethod -> JoinMethodTag
methodTag HashJoin = HashJoinTag
methodTag NestedLoopPlain = NestedLoopPlainTag
methodTag NestedLoopMaterialize = NestedLoopMaterializeTag
methodTag NestedLoopMemoize = NestedLoopMemoizeTag
methodTag MergeJoinPlain = MergeJoinPlainTag
methodTag MergeJoinMaterialize = MergeJoinMaterializeTag

||| The targets of a plan's relations, in preorder.
targets1 : {0 rg : JoinRegion {r} ip fv n} -> (Fin n -> Out AdviceTarget) -> JoinPlan {r} rg -> Out (List1 AdviceTarget)
targets1 tgt (Scan k _) = map (\t => t ::: []) (tgt k)
targets1 tgt (Join _ _ _ o i) = case (targets1 tgt o, targets1 tgt i) of
  (Right a, Right b) => Right (append1 a b)
  (Left why, _) => Left why
  (_, Left why) => Left why

||| A join's side: one relation, or the set of a sub-join's relations.
sideOf : {0 rg : JoinRegion {r} ip fv n} -> (Fin n -> Out AdviceTarget) -> JoinPlan {r} rg -> Out InnerSide
sideOf tgt (Scan k _) = map InnerRel (tgt k)
sideOf tgt j = map InnerSet (targets1 tgt j)

||| JOIN_ORDER's outer-deep spine: the driving relation, then each inner side in join order, a sub-join
||| parenthesized.
spine : {0 rg : JoinRegion {r} ip fv n} -> (Fin n -> Out AdviceTarget) -> JoinPlan {r} rg -> Out (List1 JoinOrderItem)
spine tgt (Scan k _) = map (\t => OrderRel t ::: []) (tgt k)
spine {r} tgt (Join _ _ _ o i) =
  case (spine tgt o, innerItem i) of
    (Right s, Right it) => Right (snoc1 s it)
    (Left why, _) => Left why
    (_, Left why) => Left why
  where
    innerItem : JoinPlan {r} rg -> Out JoinOrderItem
    innerItem (Scan k _) = map OrderRel (tgt k)
    innerItem j = map OrderFixed (spine tgt j)

-- Whether an advice target is under a plan other than the outermost.
subplanTarget : AdviceTarget -> Bool
subplanTarget t = case t.planOf of { Outermost => False; Subplan _ => True }

sideSubplan : InnerSide -> Bool
sideSubplan (InnerRel t) = subplanTarget t
sideSubplan (InnerSet ts) = any subplanTarget (forget ts)

mutual
  orderSubplan : JoinOrderItem -> Bool
  orderSubplan (OrderRel t) = subplanTarget t
  orderSubplan (OrderFixed (x ::: xs)) = orderSubplan x || ordersSubplan xs
  orderSubplan (OrderFree ts) = any subplanTarget (forget ts)

  ordersSubplan : List JoinOrderItem -> Bool
  ordersSubplan [] = False
  ordersSubplan (x :: xs) = orderSubplan x || ordersSubplan xs

||| Whether an advice item names a target under a plan other than the outermost (a subplan of its own).
export
namesSubplan : AdviceItem -> Bool
namesSubplan (JoinOrder (x ::: xs)) = orderSubplan x || ordersSubplan xs
namesSubplan (JoinMethodItem _ s) = sideSubplan s
namesSubplan (IndexScanItem t _) = subplanTarget t
namesSubplan (IndexOnlyScanItem t _) = subplanTarget t
namesSubplan (SeqScanItem t) = subplanTarget t
namesSubplan (TidScanItem t) = subplanTarget t
namesSubplan (SemijoinUniqueItem s) = sideSubplan s
namesSubplan (SemijoinNonUniqueItem s) = sideSubplan s
namesSubplan (NoGatherItem t) = subplanTarget t

||| A seek's scan item: an INDEX_SCAN, or an INDEX_ONLY_SCAN where it reads the index alone (IndexEntries: an existence
||| probe returning no column, which PostgreSQL scans by no plain index path, having no condition and no order).
seekItem : SeekReads -> AdviceTarget -> QualIdent -> AdviceItem
seekItem HeapRows = IndexScanItem
seekItem IndexEntries = IndexOnlyScanItem

||| The items each join and scan of a plan states: a method per inner side, the semijoin form, a scan item per table
||| scan, NO_GATHER per relation.
nodeItems : (rg : JoinRegion {r} ip fv n) -> (Fin n -> Out AdviceTarget) -> JoinPlan {r} rg -> Out (List AdviceItem)
nodeItems {r} rg tgt (Scan k ak) =
  let a = accessOf rg k ak in
    map (\t => scanItem t a.access.scan ++ [NoGatherItem t] ++ importItems t (index k rg.rels).source) (tgt k)
  where
    -- an import's barrier view is the subplan named by its alias here, and the publisher's relation is scanned in it as
    -- g__0 under the subplan named by the barrier view's body alias, the view's own name (Ddl.Published), so a read of
    -- an import states its every expanded relation
    importItems : AdviceTarget -> RelSource {r} fv -> List AdviceItem
    importItems t (ImportView _ _ v read) =
      let body = MkAdviceTarget (spell (Alias 0)) (Subplan v.name)
          view = MkAdviceTarget v.name (Subplan t.alias) in
      case read of
        KeyedImport ix => [IndexScanItem body ix, NoGatherItem view, NoGatherItem body]
        WholeImport _ => [SeqScanItem body, NoGatherItem view, NoGatherItem body]
        -- a derived publication's source view body flattens into the barrier view's body subplan, its relations under
        -- their own aliases there: its publisher's advice, its outermost targets re-rooted into that subplan
        DerivedImport items _ => NoGatherItem view :: map (rerootItem v.name) items
        KeyedDerivedImport items => NoGatherItem view :: map (rerootItem v.name) items
    importItems _ _ = []
    scanItem : AdviceTarget -> ScanFor {r} ip source -> List AdviceItem
    scanItem t (IndexScan ts) = [seekItem ts.reads t ts.spelled]
    scanItem t (WholeScan _) = [SeqScanItem t]
    scanItem _ ValuesScan = []
    scanItem _ FunctionScan = []
    scanItem _ FencedScan = []
    scanItem _ ViewScan = []
nodeItems rg tgt (Join m sh _ o i) =
  andThen (nodeItems rg tgt o) (\io =>
  andThen (nodeItems rg tgt i) (\ii =>
  andThen (sideOf tgt i) (\si =>
  andThen (sideOf tgt o) (\so =>
    Right (io ++ ii ++ [JoinMethodItem (methodTag m) si] ++ semi si so)))))
  where
    semi : InnerSide -> InnerSide -> List AdviceItem
    semi si so = case sh of
      ShapeSemi => [SemijoinNonUniqueItem si]
      ShapeSemiUniqueInner => [SemijoinUniqueItem si]
      ShapeSemiUniqueOuter => [SemijoinUniqueItem so]
      ShapeInner => []
      ShapeAnti => []

-- PostgreSQL's plan name of the `k`th sublink it plans as a subplan.
sublinkPlan : Bits32 -> PlanOf
sublinkPlan k = Subplan (spell (PlannerPlan SublinkPlan k))

<<<<<<< 5a6e69918702f5ada0580180517f6afe895b0225:compiler/src/Grizzle/Plan/Project.idr
<<<<<<< 93bbcf52e38d819ce891c80018b9fb07510e78dc:compiler/src/Grizzle/Plan/Project.idr
||| The advice of the sublink fence `name` names, its sublink the `k`th: its subquery's NO_GATHER under exists_<k> (its
||| statement's own advice, its relations under q_<fence>, is its problems', which adviceUnder walks once): a closed
||| test's and a mark's (whose printed select list names its fence), one path.
export
sublinkNamedAdvice : Bits32 -> PlanName -> List AdviceItem
sublinkNamedAdvice k name = [NoGatherItem (MkAdviceTarget (fenceIdent name) (sublinkPlan k))]

||| A sublink fence's advice by its index among `fences` (sublinkNamedAdvice at its name).
export
sublinkAdvice : {fv : Nat} -> Bits32 -> Tele (FencePlan {r} ip) fv -> Fin fv -> List AdviceItem
sublinkAdvice k fences f = sublinkNamedAdvice k (teleAt fences f).item.fence.name
=======
||| The advice of a probe of the shared test whose CTE is q_<name>, its sublink the `k`th: the CTE's scan's NO_GATHER under
||| exists_<k> (the shared test's own advice, its body under q_<bodyName>, is its parts', which adviceUnder walks once): a
||| closed test's and a mark's (whose printed select list names its shared test), one path.
export
sublinkNamedAdvice : Bits32 -> PlanName -> List AdviceItem
sublinkNamedAdvice k name = [NoGatherItem (MkAdviceTarget (fenceIdent name) (sublinkPlan k))]
>>>>>>> 8e5572a7aa510ec6cbacca0a35f6bf21a6ded0f7:compiler/plan/src/Grizzle/Plan/Project.idr
=======
||| The advice of a probe of the shared test whose CTE is q_<name>, its sublink the `k`th: the CTE's scan's NO_GATHER under
||| exists_<k> (the shared test's own advice, its body under q_<bodyName>, is its parts', which adviceUnder walks once): a
||| closed test's and a mark's (whose printed select list names its shared test), one path.
export
sublinkNamedAdvice : Bits32 -> PlanName -> List AdviceItem
sublinkNamedAdvice k name = [NoGatherItem (MkAdviceTarget (fenceIdent name) (sublinkPlan k))]
>>>>>>> ccb3a15d760e7a3702d4a6829cab18e452a57f68:compiler/plan/src/Grizzle/Plan/Project.idr

||| A constant probe's advice, its sublink the `k`th PostgreSQL plans in the statement (its InitPlan exists_<k>, every
||| other EXISTS of a statement being pulled up into a join): over one relation its key seek and NO_GATHER under q_<its
||| occurrence>, and the subquery's NO_GATHER under exists_<k>; of a shared test its CTE scan's NO_GATHER under exists_<k>.
probeAdvice : Bits32 -> ConstProbe {r} ip -> List AdviceItem
probeAdvice k (BySeek p) =
  let t = MkAdviceTarget (aliasIdent p.occurrence) (Subplan (viewPlanName p.occurrence)) in
<<<<<<< 5a6e69918702f5ada0580180517f6afe895b0225:compiler/src/Grizzle/Plan/Project.idr
  [seekItem p.seek.reads t p.seek.spelled, NoGatherItem t, NoGatherItem (MkAdviceTarget (viewPlanName p.occurrence) (sublinkPlan k))]
=======
  [IndexScanItem t p.seek.spelled, NoGatherItem t, NoGatherItem (MkAdviceTarget (viewPlanName p.occurrence) (sublinkPlan k))]
>>>>>>> ccb3a15d760e7a3702d4a6829cab18e452a57f68:compiler/plan/src/Grizzle/Plan/Project.idr
probeAdvice k (ByShared _ name) = sublinkNamedAdvice k name

||| An existence test over a relation parameter's rows (a constant predicate), its sublink the `k`th: its unnest's
||| NO_GATHER under exists_<k>.
testAdvice : Bits32 -> ConstTest r -> List AdviceItem
testAdvice k t = [NoGatherItem (MkAdviceTarget (aliasIdent t.occurrence) (sublinkPlan k))]

||| A mark's advice, its sublink the `k`th PostgreSQL plans in the statement (its SubPlan exists_<k>, run per row, or its
||| InitPlan where it reads no outer row): its relation's key seek and NO_GATHER, under exists_<k>; a closed side's, its
||| shared test's CTE scan's (the shared test's own statement advised once, as its part).
markAdvice : Bits32 -> MarkSql -> List AdviceItem
markAdvice k (MarkBySeek occ index) =
  let t = MkAdviceTarget (aliasIdent occ) (sublinkPlan k) in
  [IndexScanItem t index, NoGatherItem t]
markAdvice k (MarkOfShared name) = sublinkNamedAdvice k name

||| A select list's marks' advice, numbered on from `k` in the order it prints them, and the next number.
marksAdvice : Bits32 -> List MarkSql -> (List AdviceItem, Bits32)
marksAdvice k [] = ([], k)
marksAdvice k (m :: ms) = let (rest, k') = marksAdvice (k + 1) ms in (markAdvice k m ++ rest, k')

||| Constant sublinks' advice, in the order a WHERE states them (constant tests, then probes: constantConjuncts),
||| numbered on from `k`, and the next number.
constSublinks : Bits32 -> List (ConstPred r) -> List (ConstProbe {r} ip) -> (List AdviceItem, Bits32)
constSublinks {r} k constants probes = numbered k (concatMap testOf constants ++ map (\p => \j => probeAdvice j p) probes)
  where
    testOf : ConstPred r -> List (Bits32 -> List AdviceItem)
    testOf (Holding _) = []
    testOf (Testing t) = [\j => testAdvice j t]
    numbered : Bits32 -> List (Bits32 -> List AdviceItem) -> (List AdviceItem, Bits32)
    numbered j [] = ([], j)
    numbered j (f :: fs) = let (rest, j') = numbered (j + 1) fs in (f j ++ rest, j')

||| A region's constant sublinks' advice (constSublinks).
sublinksAdvice : Bits32 -> JoinRegion {r} ip fv n -> (List AdviceItem, Bits32)
sublinksAdvice k rg = constSublinks k rg.constants rg.probes

||| A region's plan as PostgreSQL joins it, and its tested fences in the order its WHERE prints their tests. A semijoin
||| or antijoin whose inner side is a tested fence (Plan.Node's TestedOffsetZero) is no join PostgreSQL makes: it runs
||| the test as a SubPlan of the WHERE, so the join is left out, its outer side in its place. The tests follow fromOf's
||| conjuncts (an outer side's, an inner side's, then the join's own), the order PostgreSQL plans and numbers their
||| SubPlans; each is its fence's signature and position among the region's fences.
sublinked : (rg : JoinRegion {r} ip fv n) -> JoinPlan {r} rg -> (JoinPlan {r} rg, List (FenceSig, Fin fv))
sublinked _ p@(Scan _ _) = (p, [])
sublinked rg (Join m sh ps o i@(Scan k _)) =
  let (jo, to) = sublinked rg o in
  case (index k rg.rels).source of
    FencedRel sig f => case sig.kind of
      TestedOffsetZero => (jo, to ++ [(sig, f)])
      _ => (Join m sh ps jo i, to)
    _ => (Join m sh ps jo i, to)
sublinked rg (Join m sh ps o i) =
  let (jo, to) = sublinked rg o
      (ji, ti) = sublinked rg i in
  (Join m sh ps jo ji, to ++ ti)

||| Whether a plan joins (reads two relations or more).
isJoin : JoinPlan {r} rg -> Bool
isJoin (Scan _ _) = False
isJoin (Join _ _ _ _ _) = True

mutual
  ||| A region's sublinks' advice, numbered on from `k` as PostgreSQL plans them: each of its tested fences' tests in the
  ||| order its WHERE prints them (`sublinked`), the `k`th its SubPlan exists_<k>, the fence's subquery read there and
  ||| the sublinks inside the fence numbered right after it (PostgreSQL names a SubPlan before planning its sub-select,
  ||| subselect.c make_subplan); then its constant sublinks (sublinksAdvice).
  regionSublinks : {w, fv : Nat} -> Bits32 -> Tele (FencePlan {r} ip) fv -> RegionPlan {r} ip fv w -> (List AdviceItem, Bits32)
  regionSublinks k env rp =
    let (tested, k1) = testsAdvice k env (snd (sublinked rp.region rp.plan))
        (constant, k2) = sublinksAdvice k1 rp.region in
    (tested ++ constant, k2)

  testsAdvice : {fv : Nat} -> Bits32 -> Tele (FencePlan {r} ip) fv -> List (FenceSig, Fin fv) -> (List AdviceItem, Bits32)
  testsAdvice k _ [] = ([], k)
  testsAdvice k env ((sig, f) :: ts) =
    let (inside, k1) = fenceSublinks (k + 1) env f
        (rest, k2) = testsAdvice k1 env ts in
    (NoGatherItem (MkAdviceTarget (fenceIdent sig.name) (sublinkPlan k)) :: inside ++ rest, k2)

  ||| The sublinks inside fence `f` of `env`, numbered on from `k`: a region fence's (regionSublinks over the fences
  ||| before it); a statement fence's are its own problems'.
  fenceSublinks : {fv : Nat} -> Bits32 -> Tele (FencePlan {r} ip) fv -> Fin fv -> (List AdviceItem, Bits32)
  fenceSublinks {fv = Z} _ Lin f = absurd f
  fenceSublinks {fv = S j} k (t :< fp) f = case peel f of
    LastOne => case fp of
      MkFencePlan (MkFence _ _ (RegionBody _ _) _) (ChosenRegion rp) => regionSublinks k t rp
      MkFencePlan (MkFence _ _ (StatementBody _ _) _) _ => ([], k)
    Earlier e => fenceSublinks k t e

||| One join problem's advice: the joins PostgreSQL makes (`sublinked`), so a tested fence's test is no join of it.
problemAdvice : {n : Nat} -> PlanOf -> RegionPlan {r} ip fv n -> Out (List AdviceItem)
problemAdvice po rp =
  let tgt = targetOf po rp.region
      joined = fst (sublinked rp.region rp.plan)
   in case (spine tgt joined, nodeItems rp.region tgt joined) of
        (Right s, Right items) =>
          Right ((if isJoin joined then [JoinOrder s] else []) ++ items)
        (Left why, _) => Left why
        (_, Left why) => Left why

-- `m` numbers from `i` on.
numbersFrom : Bits32 -> Nat -> List Bits32
numbersFrom _ Z = []
numbersFrom i (S m) = i :: numbersFrom (i + 1) m

||| A plan's advice items, its outermost problem planned under `outer` (Outermost for a statement of its own, the
||| source's plan name when it is an UPDATE's or DELETE's fenced source).
export
adviceUnder : PlanOf -> PlanEntry {r} ip h -> Out (List AdviceItem)
adviceUnder {r} outer e =
  case problemsFrom 1 (entryProblems e) of
    Right items =>
      -- an import's barrier view twice in one statement: PostgreSQL names the second's body subplan `<view>_1`, which
      -- this advice does not state, so the statement is refused rather than advised incompletely
      let views = concatMap importViews (entryProblems e) in
      if length (nub views) == length views then Right (unionItems e.node ++ items)
      else Left (TermRefused (MkNonEmpty (MkRefusal (InDescription []) (NotImplemented ImportReadTwice)) []))
    Left why => Left why
  where
    viewsIn : JoinRegion {r} ip fv n -> List SqlIdent
    viewsIn rg = concatMap (\rr => case rr.source of { ImportView _ _ v _ => [v.name]; _ => [] }) (toList rg.rels)
    fenceViews : TeleAt (FencePlan {r} ip) -> List SqlIdent
    fenceViews (MkTeleAt _ (MkFencePlan (MkFence _ _ (RegionBody _ _) _) (ChosenRegion rp))) = viewsIn rp.region
    fenceViews (MkTeleAt _ (MkFencePlan (MkFence _ _ (StatementBody _ _) _) ChosenStatement)) = []
<<<<<<< 97c1cc98eb16682757d86a73bf84a384f3058096:compiler/src/Grizzle/Plan/Project.idr
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c:compiler/src/Grizzle/Plan/Project.idr
    importViews : (ArmName, PlanPart {r} ip) -> List SqlIdent
=======
=======
>>>>>>> 728203d002823c24b6bbb084f5882c4401755bd4:compiler/plan/src/Grizzle/Plan/Project.idr
    importViews : (ArmName, PlanPart {r} ip) -> List String
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9:compiler/plan/src/Grizzle/Plan/Project.idr
    importViews (_, ProblemPart pp) = viewsIn pp.top.region ++ concatMap fenceViews (teleItems pp.fences)
    importViews (_, RowPart _) = []
    importViews (_, SharedPart _ _ _) = []
    -- A region fence's join advice; a statement fence's own problems are walked by entryProblems, under its fence's name.
    fenceAdvice : TeleAt (FencePlan {r} ip) -> Out (List AdviceItem)
    fenceAdvice (MkTeleAt _ (MkFencePlan (MkFence _ nm (RegionBody _ _) _) (ChosenRegion rp))) = problemAdvice (Subplan (fenceIdent nm)) rp
    fenceAdvice (MkTeleAt _ (MkFencePlan (MkFence _ _ (StatementBody _ _) _) ChosenStatement)) = Right []
    -- Region fences' sublinks (regionSublinks), numbered on from `k` in order (a statement fence's are its own
    -- problems').
    fencesSublinks : Bits32 -> List (TeleAt (FencePlan {r} ip)) -> (List AdviceItem, Bits32)
    fencesSublinks k [] = ([], k)
    fencesSublinks k (MkTeleAt below (MkFencePlan (MkFence _ _ (RegionBody _ _) _) (ChosenRegion rp)) :: ts) =
      let (a, k1) = regionSublinks k below rp
          (b, k2) = fencesSublinks k1 ts in (a ++ b, k2)
    fencesSublinks k (MkTeleAt _ (MkFencePlan (MkFence _ _ (StatementBody _ _) _) ChosenStatement) :: ts) = fencesSublinks k ts

    -- A problem's join advice, then its sublinks', numbered on from `k` in planning order: its materialized fences'
    -- (PostgreSQL plans a CTE before the query reading it), its top region's (its tested fences' at their tests), its
    -- lateral fences'. A row's advice is its sublinks' alone (it reads no relation), numbered on from `k`: its marks'
    -- (its select list, planned first), then its constant tests' and probes'.
    problemsFrom : Bits32 -> List (ArmName, PlanPart {r} ip) -> Out (List AdviceItem)
    problemsFrom _ [] = Right []
    problemsFrom k ((_, RowPart row) :: rest) =
      let (marked, kM) = marksAdvice k row.rowSql.marks
          (probed, k') = constSublinks kM row.rowConstants row.rowProbes in
      map ((marked ++ probed) ++) (problemsFrom k' rest)
    -- a shared test's CTE query: its body's subquery read once under the CTE's plan; a body that is a union (UNION ALL)
    -- an append under PostgreSQL's unnamed_subquery in the body's plan, each arm's subquery a relation of it
    problemsFrom k ((_, SharedPart cte body arms) :: rest) =
      let under = Subplan (fenceIdent body)
          appended = case arms of
                       [] => []
                       (_ :: _) => NoGatherItem (MkAdviceTarget (spell UnnamedSubquery) under) :: map (\a => NoGatherItem (MkAdviceTarget (fenceIdent a) under)) arms
       in map (\more => NoGatherItem (MkAdviceTarget (fenceIdent body) (Subplan (fenceIdent cte))) :: appended ++ more) (problemsFrom k rest)
    problemsFrom k ((arm, ProblemPart pp) :: rest) =
      let topPlanOf = case arm of
                        NoArm => outer
                        ArmNamed nm => Subplan (fenceIdent nm)
          fences = teleItems pp.fences
          (beforeTop, k1) = fencesSublinks k (filter (\t => t.item.fence.kind == MaterializedCte) fences)
          -- PostgreSQL plans the select list before the WHERE: its marks are the top region's first sublinks
          (marked, kM) = marksAdvice k1 pp.sql.marks
          (atTop, k2) = regionSublinks kM pp.fences pp.top
          (afterTop, k') = fencesSublinks k2 (filter (\t => t.item.fence.kind == LateralOffsetZero) fences)
          probed = beforeTop ++ marked ++ atTop ++ afterTop
       in case ( traverseOut fenceAdvice fences
               , problemAdvice topPlanOf pp.top
               , problemsFrom k' rest ) of
            (Right fs, Right t, Right more) => Right (concat fs ++ t ++ probed ++ more)
            (Left why, _, _) => Left why
            (_, Left why, _) => Left why
            (_, _, Left why) => Left why

    -- A union's own level: a UNION ALL is an append under PostgreSQL's unnamed_subquery, each arm's subquery a
    -- relation of the plan it is under; a UNION plans each arm as its leaf setop_<i>.
    unionItems : PlanNode {r} ip h -> List AdviceItem
    unionItems (UnionArms rk arms _ _) = case unionKind rk of
      UnionAll => NoGatherItem (MkAdviceTarget (spell UnnamedSubquery) outer)
                  :: map (\ap => NoGatherItem (MkAdviceTarget (fenceIdent (armNameOf ap)) outer)) (forget arms)
      UnionDistinct => zipWith (\i, ap => NoGatherItem (MkAdviceTarget (fenceIdent (armNameOf ap)) (Subplan (spell (PlannerPlan SetopPlan i)))))
                               (numbersFrom 1 (length (forget arms))) (forget arms)
    unionItems _ = []

export
adviceOf : PlanEntry {r} ip h -> Out Advice
adviceOf e = map MkAdvice (adviceUnder Outermost e)

||| The statement and its complete advice, printed from one walk of the entry's join plans.
export
projectPlan : (StatementSpelling r) ar -> SelectShape ar -> PlanEntry {r} ip h -> Projection {r} ar
projectPlan st shape e = case (statementOf st shape NoOffset e, adviceOf e) of
  (Right s, Right a) => Projected {r} s a
  (Left why, _) => ProjectionFailed why
  (_, Left why) => ProjectionFailed why
