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
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Name
import Grizzle.Desc.Ast
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Sql.Scope
import Grizzle.Sql.Narrow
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
||| statement that reads no parent rows in any FROM scope or non-tested fence (or a grouping of no key and no
||| row-requiring aggregate under parent rows, which would need one row per empty parent): a form the planner does not
||| plan yet. `StatementFenceLateral`:
||| a lateral read of a statement fence of no correlation row, which is laid only as a materialized CTE. `ShapeOverMarks`: a shape
||| that reads the select items' terms (GROUP BY or ORDER BY them) asked of a select list printing a mark, whose EXISTS
||| stands in the select list alone (Sql.Ast's ItemExpr). `ColumnOutOfScope`: a key of the
||| wanted order on a relation the top FROM does not hold (one only an EXISTS reads). `AliasOutOfScope`: a printed
||| statement naming an alias no FROM scope enclosing the reference binds (Sql.Scope's walk, the backstop of the scope
||| typing), which PostgreSQL would refuse as 42P01.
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
  | ColumnOutOfScope OccId
  | AliasOutOfScope (List1 SqlIdent)

||| What a statement's SELECT answers of its select items beyond the plan's rows: the rows as planned; one row per item
||| tuple more than one row holds (`GROUP BY` every item `HAVING count(*) > 1`: a replace probe's keys submitted twice);
||| or the rows ordered, after the plan's own wanted order, by terms built from the items' terms, given in the select
||| list's order (an INSERT's SELECT put in its key's order, a key column the database computes spelled over them).
public export
data SelectShape : (ar : Nat) -> Type where
  AsPlanned : SelectShape ar
  DuplicateItems : SelectShape ar
  OrderedByItems : (List1 (SqlExpr ar NotNull) -> Either ProjectionFault (List1 (SqlExpr ar NotNull))) -> SelectShape ar
  ||| A nested read child's statement: its rows led by the ordinal of the parent row each belongs to (`nestOrdinal`,
  ||| read directly from its parent-rows occurrence or propagated through fences and union arms) and ordered by it
  ||| first, then as planned.
  UnderParents : SelectShape ar

||| Internal projection mode: `SelectShape` plus `ModeCarryParents` for intermediate sub-statements (union arms and
||| statement fences below `UnderParents`) that propagate `nestOrdinal` (and group by it when grouped) without forcing
||| an extra inner `ORDER BY nestOrdinal`.
data ShapeMode : (ar : Nat) -> Type where
  ModeAsPlanned : ShapeMode ar
  ModeDuplicateItems : ShapeMode ar
  ModeOrderedByItems : (List1 (SqlExpr ar NotNull) -> Either ProjectionFault (List1 (SqlExpr ar NotNull))) -> ShapeMode ar
  ModeUnderParents : ShapeMode ar
  ModeCarryParents : ShapeMode ar

modeOfShape : SelectShape ar -> ShapeMode ar
modeOfShape AsPlanned = ModeAsPlanned
modeOfShape DuplicateItems = ModeDuplicateItems
modeOfShape (OrderedByItems by) = ModeOrderedByItems by
modeOfShape UnderParents = ModeUnderParents

||| How a problem or grouped statement carries its nested parent-row ordinal: not a nested child (`OverRows`), an
||| outermost nested child (led by the ordinal, grouped by it if grouped, and ordered by it first), or an intermediate
||| child under a union or statement fence (led by the ordinal and grouped by it if grouped, leaving ordering to the
||| enclosing statement).
data ParentLead : (ar : Nat) -> Type where
  OverRows : ParentLead ar
  OverParentsOrdered : SqlExpr ar NotNull -> ParentLead ar
  OverParentsCarried : SqlExpr ar NotNull -> ParentLead ar

isOverParents : ParentLead ar -> Bool
isOverParents OverRows = False
isOverParents (OverParentsOrdered _) = True
isOverParents (OverParentsCarried _) = True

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
  Done (if any needsTextReadBack tys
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
    needsTextReadBack : (ScalarTy r) -> Bool
    needsTextReadBack (TySum _) = True
    needsTextReadBack (TySet _) = True
    needsTextReadBack _ = False
    throughText : SqlExpr ar NotNull -> (ScalarTy r) -> SqlExpr ar NotNull
    throughText e (TySum _) = ECast e (TyArray (TyBuiltin TText))
    throughText e _ = e
    zipWith1 : (SqlExpr ar NotNull -> (ScalarTy r) -> SqlExpr ar NotNull) -> List1 (SqlExpr ar NotNull) -> List (ScalarTy r) -> List1 (SqlExpr ar NotNull)
    zipWith1 f (x ::: xs) (t :: ts) = f x t ::: zipWith f xs ts
    zipWith1 _ xs [] = xs
    readBack : SqlIdent -> (ScalarTy r) -> SelectItem ar
    readBack c t@(TySum _) = SelectExpr (ECast (ECol alias c) (sqlTypeOf cat.catSpell cat.sqlNames t)) (Labelled c)
    readBack c t@(TySet _) = SelectExpr (ECast (ECol alias c) (sqlTypeOf cat.catSpell cat.sqlNames t)) (Labelled c)
    readBack c _ = SelectExpr (ECol alias c) (Labelled c)

||| A values list's rows as column arrays, one per attribute of `h` in its order, each `ARRAY[lit, …]` of its column's
||| literals at the attribute's type (an empty list's `'{}'::t[]`; set columns as `text[]` of each canonical set's text
||| because PostgreSQL holds no ragged 2D array of arrays, cast back by `arraysItem`): constants the statement states,
||| bound by no parameter, which arraysItem unnests as a relation parameter's arrays are. A heading of no attribute is
||| the planner's error, as arraysItem's.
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
    column (t@(TySet _), ls) =
      mapOutcome (\es => EArray (TyBuiltin TText) (map (\e => ECast e (TyBuiltin TText)) es))
        (gatherAll (sqlLit cat.catSpell cat.sqlNames t) ls)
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
    item (ArmArray slot Nothing fs) x = FromUnnest (EFieldAccess x slot ::: []) a (FnCols (map field (neToList fs)))
    item (ArmArray slot (Just (code, tags, comp)) fs) x =
      FromUnnest (ECase ((EBinOp OpEq (EFieldAccess x (spell (FenceColumn 0))) (ECast (ELit (LitInt code)) (TyNamed tags)), EFieldAccess x slot) ::: [])
                        (EArray (TyNamed comp) []) ::: []) a (FnCols (map field (neToList fs)))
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

||| Indexed lookup entry for one occurrence exposed by a `Scope`: either its own FROM relation or a fence exposing it
||| (with its per-column ordinal map built once per scope).
public export
data OccBinding : Type where
  OwnBinding : OccId -> SqlIdent -> List (OccId, SqlIdent) -> OccBinding
  FenceBinding : FenceSig -> SqlIdent -> TotalMap SqlIdent Nat -> OccBinding

-- Build the occurrence lookup map for `held` in `rg` in one pass, preserving first-in-`held` precedence.
buildScopeIndex : JoinRegion {r} ip fv width -> List (Fin width) -> TotalMap Bits32 OccBinding
buildScopeIndex rg held = foldl addRel emptyMap (reverse held)
  where
    addFenceExposes : FenceSig -> TotalMap Bits32 OccBinding -> TotalMap Bits32 OccBinding
    addFenceExposes sig m =
      let byOcc = go 0 sig.exposes emptyMap
          fnAl = fenceIdent sig.name
       in reduceMap (\acc, occNum, colMap => insertMap occNum (FenceBinding sig fnAl colMap) acc) m byOcc
      where
        go : Nat -> List (OccId, SqlIdent) -> TotalMap Bits32 (TotalMap SqlIdent Nat) -> TotalMap Bits32 (TotalMap SqlIdent Nat)
        go _ [] acc = acc
        go k ((ox, cx) :: rest) acc =
          let prev = lookupOr emptyMap (lookupMap ox.occNumber acc)
              next = insertWithMap (\_, old => old) cx k prev
           in go (S k) rest (insertMap ox.occNumber next acc)

    addOwn : OccId -> List (OccId, SqlIdent) -> TotalMap Bits32 OccBinding -> TotalMap Bits32 OccBinding
    addOwn o cols m = insertMap o.occNumber (OwnBinding o (aliasIdent o) cols) m

    addRel : TotalMap Bits32 OccBinding -> Fin width -> TotalMap Bits32 OccBinding
    addRel m k =
      let rr = index k rg.rels in
      case rr.source of
        FencedRel sig _ => addFenceExposes sig m
        TableRel o _ _ => addOwn o rr.columns m
        ArrayRows o _ => addOwn o rr.columns m
        ImportView o _ _ _ _ => addOwn o rr.columns m
        BuiltinRows o _ => addOwn o rr.columns m
        CteRel o _ _ => addOwn o rr.columns m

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
  occIndex : TotalMap Bits32 OccBinding

||| The scope of region `rg` where the FROM printed from its plan `p` stands.
public export
scopeAt : {n : Nat} -> (rg : JoinRegion {r} ip fv n) -> JoinPlan {r} rg -> Scope {r} ip
scopeAt rg p = let held = scopeOf p in MkScope rg held (buildScopeIndex rg held)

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
  ImportView o _ _ _ _ => Right (aliasIdent o)
  CteRel o _ _ => Right (aliasIdent o)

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
colExpr {r} (MkScope {fv} {width} rg _ _) m occ col =
  let rr = index m.it rg.rels in
    case rr.source of
      FencedRel sig _ => case positionOf (occ, col) sig.exposes of
        Missing => Left (ColumnNotExposed occ)
        Found n => Right (ECol (fenceIdent sig.name) (case sig.labels of
                                                         ByOrdinal => spell (FenceColumn (fromInteger (natToInteger n)))
                                                         ByOwnLabel => col))
      TableRel o _ _ => own o rr
      ArrayRows o _ => own o rr
      ImportView o _ _ _ _ => own o rr
      BuiltinRows o _ => own o rr
      CteRel o _ _ => own o rr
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
  Found m => colExpr (MkScope rg held emptyMap) m c.occurrence c.col
  Missing => Left (ColumnOutOfScope c.occurrence)
sortExpr rg held (SortColumnAs c l) = case rg.rowsKind of
  DedupedRows => Right (EUnqualCol l)
  _ => case memberOf held c.rel of
    Found m => colExpr (MkScope rg held emptyMap) m c.occurrence c.col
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
occurrenceColumn {r} (MkScope {fv} {width} rg held idx :: outer) o c =
  case findMember (\k => any (\x => fst x == o) (exposedBy (index k rg.rels))) held of
    Found m => colExpr (MkScope rg held idx) m o c
    Missing => occurrenceColumn outer o c
  where
    exposedBy : RegionRel {r} ip fv width -> List (OccId, SqlIdent)
    exposedBy rr = case rr.source of
      FencedRel sig _ => sig.exposes
      _ => rr.columns

-- Resolve all requested columns of occurrence `o` in one O(log W) lookup via the scope's precomputed `occIndex`.
occurrenceColumns : {0 ar : Nat} -> List (Scope {r} ip) -> OccId -> List SqlIdent -> Out (List (SqlExpr ar NotNull))
occurrenceColumns [] o _ = Left (ColumnNotExposed o)
occurrenceColumns (sc :: outer) o cols =
  case lookupMap o.occNumber sc.occIndex of
    Found binding => resolveBinding binding
    Missing => occurrenceColumns outer o cols
  where
    exactColsMatch : List (OccId, SqlIdent) -> List SqlIdent -> Bool
    exactColsMatch [] [] = True
    exactColsMatch ((o', c') :: xs) (c :: cs) = o' == o && c' == c && exactColsMatch xs cs
    exactColsMatch _ _ = False

    resolveBinding : OccBinding -> Out (List (SqlExpr ar NotNull))
    resolveBinding (OwnBinding _ al rrCols) =
      if exactColsMatch rrCols cols
        then Right (map (ECol al) cols)
        else traverseOut (\c => if any (\(ox, cx) => ox == o && cx == c) rrCols then Right (ECol al c) else Left (ColumnNotExposed o)) cols
    resolveBinding (FenceBinding sig fnAl expMap) =
      traverseOut (\c => case lookupMap c expMap of
        Missing => Left (ColumnNotExposed o)
        Found n => Right (ECol fnAl (case sig.labels of
                                       ByOrdinal => spell (FenceColumn (fromInteger (natToInteger n)))
                                       ByOwnLabel => c))) cols

-- The one binding of a spelling's occurrences (spellIn, itemSpellIn).
spellAt : {0 ar : Nat} -> List (Scope {r} ip) -> List (OccId, List SqlIdent) -> ((OccId -> Nat -> Outcome (SqlExpr ar NotNull)) -> Outcome t) -> Out t
spellAt regions reads spelled =
  case traverseOut (\oc => map (\cs => (fst oc, cs)) (occurrenceColumns regions (fst oc) (snd oc))) reads of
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

-- A seek probe's predicate as a condition: a probe's predicate is its seek's equalities, never a positioned anchor.
conditionSpelling : PredSpell r -> {0 a : Nat} -> (StatementSpelling r) a -> (OccId -> Nat -> Outcome (SqlExpr a NotNull)) -> Outcome (SqlExpr a NotNull)
conditionSpelling (Condition sp) st cols = sp.spelling st cols
conditionSpelling (RowAtOrPast _ _ _) _ _ = Internal (MkIce InPlanRel (Rejected PlanNotProjecting WholeInstallation))

||| The EXISTS body of a probe of the shared test whose CTE is q_<name>: `SELECT 1 FROM q_<name>`, its one row or none.
sharedBody : {0 ar : Nat} -> PlanName -> SelectStmt ar
sharedBody name = existsBody (FromCte (fenceIdent name) (fenceIdent name)) []

||| A select item's term (an ItemSpell) bound in `regions` as spellIn binds a term, each mark of a shared test it prints
||| `EXISTS (SELECT 1 FROM q_<its CTE>)`, as a probe of it is.
itemSpellIn : {0 ar : Nat} -> (StatementSpelling r) ar -> List (Scope {r} ip) -> ItemSpell r -> Out (ItemExpr ar)
itemSpellIn st regions sp = spellAt regions sp.reads (\cols => sp.spelling st cols (\name => Done (sharedBody name)))

-- One single-relation constant probe (`BySeek` or `ByImport`) spelled as `[NOT] EXISTS (SELECT 1 FROM (SELECT 1 FROM
-- <target> AS g_o WHERE pred OFFSET 0) AS q_o)`.
probeRelation : {0 ar : Nat} -> (StatementSpelling r) ar -> Probed -> OccId -> QualIdent -> PredRef r -> Out (Conjunct ar)
probeRelation st0 k occ target pred = case conditionSpelling pred.spell st0 (\_, _ => Internal (MkIce InPlanRel (Missed (LookupMember MAtom WholeInstallation)))) of
  Done w =>
    let seek = MkSelectStmt []
                 (BodySingle (MkSelectCore SelectAll (SelectExpr (ELit (LitInt 1)) DerivedLabel ::: [])
                                [FromTable (Named target) (aliasIdent occ)] (whereOf [Holds w]) [] NoHaving))
                 [] NoLimit OffsetFence
        body = existsBody (FromSubquery NonLateral seek (viewPlanName occ)) []
     in Right (probedBody k body)
  Refused rs => Left (TermRefused rs)
  Internal ice => Left (TermInternal ice)

||| A constant probe: over one local or imported relation `[NOT] EXISTS (SELECT 1 FROM (SELECT 1 FROM <rel> AS g_o WHERE
||| pred OFFSET 0) AS q_o)`, its relation planned under q_<its occurrence> (SeekProbe / ImportProbe); of a shared test
||| `[NOT] EXISTS (SELECT 1 FROM q_<its CTE>)`.
probeExpr : {0 ar : Nat} -> (StatementSpelling r) ar -> ConstProbe {r} ip -> Out (Conjunct ar)
probeExpr _ (ByShared k name) = Right (probedBody k (sharedBody name))
probeExpr st (BySeek p) = probeRelation st p.probed p.occurrence p.table p.pred
probeExpr st (ByImport p) = probeRelation st p.probed p.occurrence p.view p.pred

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
constantConjuncts : {0 ar : Nat} -> (StatementSpelling r) ar -> List (Scope {r} ip) -> List (ConstPred r)
                 -> List (ConstProbe {r} ip) -> Out (List (Conjunct ar))
constantConjuncts st regions constants probes = case (traverseOut (constConjunct st regions) constants, traverseOut (probeExpr st) probes) of
  (Right cs, Right ps) => Right (cs ++ ps)
  (Left why, _) => Left why
  (_, Left why) => Left why

||| A region's constant predicates, spelled in `regions` (the region first), then its constant probes.
constantsIn : {0 ar : Nat} -> (StatementSpelling r) ar -> List (Scope {r} ip) -> JoinRegion {r} ip fv n -> Out (List (Conjunct ar))
constantsIn st regions rg = constantConjuncts st regions rg.constants rg.probes

||| A join's two sides as printed and its predicates as spelled, or the first fault.
sides : {0 ar : Nat} -> Out (FromItem ar, List (Conjunct ar)) -> Out (FromItem ar, List (Conjunct ar)) -> Out (List (SqlExpr ar NotNull))
     -> Out (FromItem ar, List (Conjunct ar), FromItem ar, List (Conjunct ar), List (SqlExpr ar NotNull))
sides (Right (fo, wo)) (Right (fi, wi)) (Right pe) = Right (fo, wo, fi, wi, pe)
sides (Left why) _ _ = Left why
sides _ (Left why) _ = Left why
sides _ _ (Left why) = Left why

-- A select item's term as an expression where it prints no mark: a shape reading the items' terms reads it again.
plainItem : {0 ar : Nat} -> ItemExpr ar -> Out (SqlExpr ar NotNull)
plainItem (ItemPlain e) = Right e
plainItem _ = Left ShapeOverMarks

-- The grouping, its condition and the order the caller's shape states over a statement's items' terms.
shapedOver : {0 ar : Nat} -> ShapeMode ar -> List1 (SqlExpr ar NotNull) -> List (OrderItem ar)
          -> Out (List (SqlExpr ar NotNull), HavingClause ar, List (OrderItem ar))
shapedOver ModeAsPlanned _ order = Right ([], NoHaving, order)
shapedOver ModeDuplicateItems items order = Right (forget items, HavingExpr (EBinOp OpGt EAggCountStar (ELit (LitInt 1))), order)
shapedOver (ModeOrderedByItems by) items order = map (\es => ([], NoHaving, order ++ map (\e => MkOrderItem e SortAsc) (forget es))) (by items)
shapedOver ModeUnderParents _ _ = Left ParentRowsBelowTop
shapedOver ModeCarryParents _ _ = Left ParentRowsBelowTop

-- A select item: a term printing no mark as an expression (SelectExpr, the form every reader of a statement's items
-- reads), one printing a mark as its ItemExpr (SelectTerm).
selectItemOf : {0 ar : Nat} -> ItemExpr ar -> ItemLabel -> SelectItem ar
selectItemOf (ItemPlain e) l = SelectExpr e l
selectItemOf i l = SelectTerm i l

-- The grouping, its condition and the order the caller's shape states over a statement's items (read again only
-- where the shape reads them).
itemsShaped : {0 ar : Nat} -> ShapeMode ar -> List1 (ItemExpr ar) -> List (OrderItem ar)
           -> Out (List (SqlExpr ar NotNull), HavingClause ar, List (OrderItem ar))
itemsShaped ModeAsPlanned _ order = Right ([], NoHaving, order)
itemsShaped mode (i ::: is) order = case (plainItem i, traverseOut plainItem is) of
  (Right e, Right es) => shapedOver mode (e ::: es) order
  (Left why, _) => Left why
  (_, Left why) => Left why

||| A statement reading no relation (ConstRow): its select list over no FROM, its constant conjuncts and probes as its
||| WHERE, its limit, and the shape its caller states over its items.
oneRowStatement : {0 s : CheckedSchema} -> {0 ip : IndexPlan s} -> {0 ar : Nat} -> (StatementSpelling r) ar -> ShapeMode ar -> ConstRow {r} ip
               -> OffsetClause
               -> Out (SelectStmt ar)
oneRowStatement {r} st mode row offset =
  case ( constantConjuncts {ip = ip} st [] row.rowConstants row.rowProbes
       , traverseOut (\lc => map (\e => (e, fst lc)) (itemSpellIn {ip = ip} st [] (snd lc))) row.rowSql.select
       , limitOf row.rowLimit ) of
    (Right ws, Right (t :: ts), Right limit) =>
      map (\(gb, hv, order) => MkSelectStmt []
            (BodySingle (MkSelectCore SelectAll (map (\(e, l) => selectItemOf e (Labelled l)) (t ::: ts)) [] (whereOf ws) gb hv))
            order limit offset)
        (itemsShaped mode (map fst (t ::: ts)) [])
    -- A 0-column truth row (e.g. a hoisted closed guard like noClauseOf / noAlternativeOf inside a SharedTest CTE)
    -- holds one row (`SELECT 1 AS "c__0" WHERE ...`) where its constant predicates and probes hold, none otherwise.
    (Right ws, Right [], Right limit) => case mode of
      ModeAsPlanned => Right (MkSelectStmt []
        (BodySingle (MkSelectCore SelectAll (SelectExpr (ELit (LitInt 1)) (Labelled (spell (FenceColumn 0))) ::: []) [] (whereOf ws) [] NoHaving))
        [] limit offset)
      ModeUnderParents => Left ParentRowsBelowTop
      ModeCarryParents => Left ParentRowsBelowTop
      _ => Left NoOutputColumns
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

||| Whether a grouped statement's items hold an aggregate (`mean`, `min`, `max`) that has a value only over some input
||| row: over no input it yields no row, so grouping by parent ordinal over an inner join is exact even with no group key.
groupNeedsRows : GroupItems {r} inner gs -> Bool
groupNeedsRows NoGroupItems = False
groupNeedsRows (GroupKeyItem _ _ rest) = groupNeedsRows rest
groupNeedsRows (GroupCountItem _ _ rest) = groupNeedsRows rest
groupNeedsRows (GroupAggItem _ fn _ _ rest) = case fn of
  Grizzle.Logical.Rel.AggCount => groupNeedsRows rest
  Grizzle.Logical.Rel.AggSum => groupNeedsRows rest
  _ => True

||| Whether a grouped statement admits `GROUP BY __ordinal, <keys>` over an inner join with parent rows: any keyed
||| grouping, or an unkeyed grouping holding a row-requiring aggregate (`mean`, `min`, `max`). An unkeyed grouping of
||| only `count`/`sum` would need one row per empty parent, which an inner join does not produce.
groupAdmitsParents : GroupItems {r} inner gs -> Bool
groupAdmitsParents items = not (isNil (groupKeyColumns items)) || groupNeedsRows items

-- The members of a `RelSet (S j)` below `last`, narrowed to `RelSet j`.
dropLast : {j : Nat} -> RelSet (S j) -> RelSet j
dropLast s = fromMembers (filter (\i => member (weaken i) s) (everyRel j))

mutual
  ||| Whether a planned entry reads parent rows (directly, across every union arm, or through a non-tested fence) in a
  ||| form that can carry `nestOrdinal`.
  export
  entryHasParent : PlanEntry {r} ip h -> Bool
  entryHasParent (MkPlanEntry node _) = nodeHasParent node

  nodeHasParent : PlanNode {r} ip h -> Bool
  nodeHasParent (OneProblem pp) = problemHasParent pp
  nodeHasParent (Grouped pp items _ _) = groupAdmitsParents items && problemHasParent pp
  nodeHasParent (UnionArms _ (a0 ::: as) _ _) = armHasParent a0 && armsHasParent as
  nodeHasParent (OneRow _) = False

  armHasParent : ArmPlan {r} ip h rk -> Bool
  armHasParent (ProblemArm _ pp _) = problemHasParent pp
  armHasParent (GroupedArm _ pp items _ _ _) = groupAdmitsParents items && problemHasParent pp
  armHasParent (RowArm _ _ _) = False

  armsHasParent : List (ArmPlan {r} ip h rk) -> Bool
  armsHasParent [] = True
  armsHasParent (a :: as) = armHasParent a && armsHasParent as

  problemHasParent : ProblemPlan {r} ip h -> Bool
  problemHasParent (MkProblemPlan top _ _ _ fences _) = isFound (regionParent {ar = 0} fences top)

  ||| The parent-row ordinal expression in `rp` (either `g_o.__ordinal` directly from `RowsOfParent` in `scopeOf
  ||| rp.plan`, or `q_k.__ordinal` through the first non-tested fence in `scopeOf rp.plan` carrying it), paired with the
  ||| set of fences in `env` that must expose `nestOrdinal`.
  regionParent : {0 ar : Nat} -> {fv, n : Nat} -> Tele (FencePlan {r} ip) fv -> RegionPlan {r} ip fv n
              -> Lookup (SqlExpr ar NotNull, RelSet fv)
  regionParent env rp =
    let held = scopeOf rp.plan in
    case parentOccurrence (map (\k => index k rp.region.rels) held) of
      Found o => Found (ECol (aliasIdent o) nestOrdinal, noRels)
      Missing => findFenced env rp.region held

  findFenced : {0 ar : Nat} -> {fv, n : Nat} -> Tele (FencePlan {r} ip) fv -> JoinRegion {r} ip fv n -> List (Fin n)
            -> Lookup (SqlExpr ar NotNull, RelSet fv)
  findFenced _ _ [] = Missing
  findFenced env rg (k :: ks) = case (index k rg.rels).source of
    CteRel o _ True => Found (ECol (aliasIdent o) nestOrdinal, noRels)
    FencedRel sig f =>
      if sig.kind == TestedOffsetZero
        then findFenced env rg ks
        else case fenceCarry env f of
          Found carry => Found (ECol (fenceIdent sig.name) nestOrdinal, carry)
          Missing => findFenced env rg ks
    _ => findFenced env rg ks

  ||| If fence `f` in `env` carries parent rows (directly, via an earlier region fence, or inside a statement fence that
  ||| can expose `nestOrdinal`), return the set of fences in `env` (including `f` and transitive region-fence
  ||| dependencies) that must expose `nestOrdinal`.
  fenceCarry : {fv : Nat} -> Tele (FencePlan {r} ip) fv -> Fin fv -> Lookup (RelSet fv)
  fenceCarry {fv = Z} Lin f = absurd f
  fenceCarry {fv = S j} (t :< fp) f = case peel f of
    LastOne => case fp of
      MkFencePlan (MkFence kind _ (RegionBody _ _) _) (ChosenRegion rp) =>
        if kind == TestedOffsetZero
          then Missing
          else case regionParent {ar = 0} t rp of
            Found (_, sub) => Found (union (single last) (mapSet weaken sub))
            Missing => Missing
      MkFencePlan (MkFence kind _ (StatementBody row entry) ex) ChosenStatement =>
        if kind == TestedOffsetZero
          then Missing
          else case row of
            NoRow => if not (isNil ex) && entryHasParent entry then Found (single last) else Missing
            RowAt _ _ => if entryHasParent entry then Found (single last) else Missing
    Earlier e => mapLookup (mapSet weaken) (fenceCarry t e)

||| A planned problem's CTEs, top FROM scope, FROM item, WHERE conjuncts and spelled select items: shared by
||| `problemStatement` (which requires at least one select item) and `groupedStatement` (whose inner problem's select
||| list is empty for bare `COUNT(*)`).
record ProblemParts {0 r : Roster} {0 s : CheckedSchema} (0 ip : IndexPlan s) (0 ar : Nat) where
  constructor MkProblemParts
  partCtes : List (Cte ar)
  partScope : Scope {r} ip
  partFrom : FromItem ar
  partWhere : List (Conjunct ar)
  partSelect : List (ItemExpr ar, SqlIdent)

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
||| and integral numeric numeric with scale 0, of other numeric numeric, of float4, float8 and money itself); a mean, min
||| or max has no value over no input. Taking the erased `AggTyping` witness makes an invalid `AggSum` type unrepresentable.
scalarAggregate : (fn : AggFn) -> {a : ScalarTy r} -> {0 ret : ScalarTy r} -> (0 typing : AggTyping {r} fn a ret) -> SqlExpr ar NotNull -> Out (SqlExpr ar NotNull)
scalarAggregate Grizzle.Logical.Rel.AggCount _ _ = Right EAggCountStar
scalarAggregate {a} Grizzle.Logical.Rel.AggSum typing x =
  Right (ECoalesce (EAggNullable (AggUnary Grizzle.Sql.Ast.AggSum AggAll x [])) (ECast (ELit (LitInt 0)) (TyBuiltin (zeroType a typing))))
  where
    zeroType : (ty : ScalarTy r) -> {0 res : ScalarTy r} -> (0 t : AggTyping {r} AggSum ty res) -> BuiltinType
    zeroType TyInt2 _ = TInt8
    zeroType TyInt4 _ = TInt8
    zeroType TyInt8 _ = TNumeric
    zeroType TyNatural _ = TNumeric
    zeroType (TyNumeric _) _ = TNumeric
    zeroType TyFloat4 _ = TFloat4
    zeroType TyFloat8 _ = TFloat8
    zeroType TyMoney _ = TMoney
    zeroType TyBool _ impossible
    zeroType (TyText _) _ impossible
    zeroType TyDate _ impossible
    zeroType TyTimestamp _ impossible
    zeroType TyUuid _ impossible
    zeroType TySha256 _ impossible
    zeroType TyInet _ impossible
    zeroType TyCidr _ impossible
    zeroType TyBytea _ impossible
    zeroType TySearch _ impossible
    zeroType (TyRange _) _ impossible
    zeroType (TyVector _) _ impossible
    zeroType (TyRefinement _) _ impossible
    zeroType (TySum _) _ impossible
    zeroType (TyEnum _) _ impossible
    zeroType (TySet _) _ impossible
    zeroType TyPattern _ impossible
scalarAggregate _ _ _ = Left AggregateOfNoGroup


||| A lateral or tested statement fence's spelling: binds correlation row `depth` (0 for direct correlated sets and
||| `sideUnder` tests, 1 for `armBelow` tests under a 0-column chain row) by its sparse column map `cols`, shifting
||| correlation rows past `depth` down to the reader's statement spelling.
rowReadAt : {0 ar : Nat} -> Nat -> List (Nat, SqlExpr ar NotNull) -> (StatementSpelling r) ar -> (StatementSpelling r) ar
rowReadAt depth cols st = { stmtColumn := col } st
  where
    col : Nat -> Nat -> Outcome (SqlExpr ar NotNull)
    col row p = case compare row depth of
      EQ => case lookupAssoc p cols of
        Found e => Done e
        Missing => Internal (MkIce InPlanRel (PastItsEnd MColumn WholeInstallation))
      GT => st.stmtColumn (minus row (S depth)) p
      LT => Internal (MkIce InPlanRel (PastItsEnd MAtom WholeInstallation))

-- Maximum plan/probe-view name number used anywhere inside a PlanEntry, so an outer wrapper subquery (such as
-- DuplicateItems over UnionArms or Grouped) picks a globally fresh alias `maxPlanNum + 1`.
maxNameB32 : Bits32 -> Bits32 -> Bits32
maxNameB32 a b = if a >= b then a else b

maxProbeOcc : List (ConstProbe {r} ip) -> Bits32
maxProbeOcc [] = 0
maxProbeOcc (BySeek p :: ps) = maxNameB32 p.occurrence.occNumber (maxProbeOcc ps)
maxProbeOcc (ByImport p :: ps) = maxNameB32 p.occurrence.occNumber (maxProbeOcc ps)
maxProbeOcc (ByShared _ _ :: ps) = maxProbeOcc ps

mutual
  maxPlanShared : List (SharedTest {r} ip) -> Bits32
  maxPlanShared [] = 0
  maxPlanShared (MkShared nm bnm (MkPlanEntry node sh) _ :: rest) =
    maxNameB32 (maxNameB32 nm.planNumber bnm.planNumber)
      (maxNameB32 (maxNameB32 (maxPlanNode node) (maxPlanShared sh)) (maxPlanShared rest))
  maxPlanShared (MkSharedLet nm (MkPlanEntry node sh) :: rest) =
    maxNameB32 nm.planNumber
      (maxNameB32 (maxNameB32 (maxPlanNode node) (maxPlanShared sh)) (maxPlanShared rest))

  maxPlanFences : Tele (FencePlan {r} ip) fv -> Bits32
  maxPlanFences Lin = 0
  maxPlanFences (fs :< MkFencePlan (MkFence _ nm (StatementBody _ (MkPlanEntry node sh)) _) _) =
    maxNameB32 (maxNameB32 nm.planNumber (maxNameB32 (maxPlanNode node) (maxPlanShared sh))) (maxPlanFences fs)
  maxPlanFences (fs :< MkFencePlan (MkFence _ nm (RegionBody _ _) _) (ChosenRegion rp)) =
    maxNameB32 (maxNameB32 nm.planNumber (maxProbeOcc rp.region.probes)) (maxPlanFences fs)

  maxPlanArm : ArmPlan {r} ip h rk -> Bits32
  maxPlanArm (ProblemArm nm (MkProblemPlan top _ _ _ fences _) _) =
    maxNameB32 nm.planNumber (maxNameB32 (maxProbeOcc top.region.probes) (maxPlanFences fences))
  maxPlanArm (RowArm nm row _) = maxNameB32 nm.planNumber (maxProbeOcc row.rowProbes)
  maxPlanArm (GroupedArm nm (MkProblemPlan top _ _ _ fences _) _ _ _ _) =
    maxNameB32 nm.planNumber (maxNameB32 (maxProbeOcc top.region.probes) (maxPlanFences fences))

  maxPlanArms : List (ArmPlan {r} ip h rk) -> Bits32
  maxPlanArms [] = 0
  maxPlanArms (a :: as) = maxNameB32 (maxPlanArm a) (maxPlanArms as)

  maxPlanNode : PlanNode {r} ip h -> Bits32
  maxPlanNode (OneProblem (MkProblemPlan top _ _ _ fences _)) = maxNameB32 (maxProbeOcc top.region.probes) (maxPlanFences fences)
  maxPlanNode (OneRow row) = maxProbeOcc row.rowProbes
  maxPlanNode (Grouped (MkProblemPlan top _ _ _ fences _) _ _ _) = maxNameB32 (maxProbeOcc top.region.probes) (maxPlanFences fences)
  maxPlanNode (UnionArms _ (a0 ::: as) _ _) = maxNameB32 (maxPlanArm a0) (maxPlanArms as)

wrapNameOf : PlanEntry {r} ip h -> PlanName
wrapNameOf (MkPlanEntry node shared) = MkPlanName (maxNameB32 (maxPlanNode node) (maxPlanShared shared) + 1)

armPlanLabels : ArmPlan {r} ip h rk -> List SqlIdent
armPlanLabels (ProblemArm _ pp _) = map fst pp.sql.select
armPlanLabels (RowArm _ row _) = case map fst row.rowSql.select of
  [] => [spell (FenceColumn 0)]
  ls => ls
armPlanLabels (GroupedArm _ _ items _ _ _) = groupItemLabels items

nodeOutputLabels : PlanNode {r} ip h -> List SqlIdent
nodeOutputLabels (UnionArms _ (a0 ::: _) _ _) = armPlanLabels a0
nodeOutputLabels (Grouped _ items _ _) = groupItemLabels items
nodeOutputLabels (OneProblem pp) = map fst pp.sql.select
nodeOutputLabels (OneRow row) = map fst row.rowSql.select

isDeduped : RowsKind -> Bool
isDeduped DedupedRows = True
isDeduped _ = False

isLimited : RowLimit r -> Bool
isLimited (FirstRows _) = True
isLimited AllRows = False

isUnqualCol : SqlExpr ar NotNull -> Bool
isUnqualCol (EUnqualCol _) = True
isUnqualCol _ = False

plainUnionOrder : (List1 (SqlExpr ar NotNull) -> Out (List1 (SqlExpr ar NotNull))) -> ArmPlan {r} ip h rk -> Bool
plainUnionOrder by a0 = case armPlanLabels a0 of
  [] => False
  (l0 :: ls) => case by (map EUnqualCol (l0 ::: ls)) of
    Right extra => all isUnqualCol (forget extra)
    Left _ => False

||| Whether a `SelectShape` must wrap `node` in a fenced subquery `(... OFFSET 0) AS q_w` so `GROUP BY ... HAVING` or
||| `ORDER BY` evaluates over the node's output columns rather than inside `SELECT DISTINCT` (PG 42P10 when ordering by
||| computed key expressions absent from the select list), a `UNION`, a `GROUP BY`, a `LIMIT`, or a marked select list.
data ShapeWrap : (ar : Nat) -> Type where
  NoWrap : ShapeWrap ar
  WrapDuplicates : ShapeWrap ar
  WrapOrdered : (List1 (SqlExpr ar NotNull) -> Out (List1 (SqlExpr ar NotNull))) -> ShapeWrap ar

shapeWrap : SelectShape ar -> PlanNode {r} ip h -> ShapeWrap ar
shapeWrap DuplicateItems (UnionArms _ _ _ _) = WrapDuplicates
shapeWrap DuplicateItems (Grouped _ _ _ _) = WrapDuplicates
shapeWrap DuplicateItems (OneProblem pp) =
  if not (isNil pp.sql.marks) || isLimited pp.top.region.limit then WrapDuplicates else NoWrap
shapeWrap DuplicateItems (OneRow row) =
  if not (isNil row.rowSql.marks) then WrapDuplicates else NoWrap
shapeWrap (OrderedByItems by) (OneProblem pp) =
  if isDeduped pp.top.region.rowsKind || not (isNil pp.sql.marks) || isLimited pp.top.region.limit
    then WrapOrdered by
    else NoWrap
shapeWrap (OrderedByItems by) (OneRow row) =
  if not (isNil row.rowSql.marks) then WrapOrdered by else NoWrap
shapeWrap (OrderedByItems by) (Grouped _ _ _ lim) =
  if isLimited lim then WrapOrdered by else NoWrap
shapeWrap (OrderedByItems by) (UnionArms _ (a0 ::: _) _ lim) =
  if isLimited lim || not (plainUnionOrder by a0) then WrapOrdered by else NoWrap
shapeWrap _ _ = NoWrap

||| Whether `projectUnder` wraps `node` in an inner fenced subquery for `shape` (so callers taking names from a supply
||| allocate the wrapper's `PlanName` only when needed).
export
needsShapeWrap : SelectShape ar -> PlanNode {r} ip h -> Bool
needsShapeWrap shape node = case shapeWrap shape node of
  NoWrap => False
  WrapDuplicates => True
  WrapOrdered _ => True

mutual
  ||| A fence's sub-select: its exposed columns as c_0, c_1, ..., plus `nestOrdinal` when `carryThis` holds, its
  ||| relations, its conjuncts (spelled in the fence's own scope, then in `outer`, the scopes of the FROM a lateral
  ||| fence stands in; none for a materialized one), and OFFSET 0 when it is lateral. Each exposed column is found among
  ||| the relations the fence's FROM holds (its scope), never one its EXISTS alone reads, which the fence's select list
  ||| cannot name.
  fenceSelect : {lv, w : Nat} -> (StatementSpelling r) ar -> Tele (FencePlan {r} ip) lv -> List (Scope {r} ip)
                -> FenceKind -> List (OccId, SqlIdent) -> Bool -> RelSet lv -> RegionPlan {r} ip lv w -> Out (SelectStmt ar)
  fenceSelect st env outer kind exposes carryThis subCarry rp =
    let sc = scopeAt rp.region rp.plan in
    case ( andThen (constantsIn st (sc :: outer) rp.region) (\cs =>
             map (withConstants cs) (fromOf st env (sc :: outer) subCarry rp.region rp.plan))
         , traverseOut (exposedItem sc) (zip (natsBelow (length exposes)) exposes)
         , ordItem ) of
      (Right (item, ws), Right es, Right ord) => case es ++ ord of
        [] => Left NoOutputColumns
        (i :: is) =>
          Right (MkSelectStmt []
                   (BodySingle (MkSelectCore SelectAll (i ::: is) [item] (whereOf ws) [] NoHaving))
                   [] NoLimit (if isLateral kind then OffsetFence else NoOffset))
      (Left why, _, _) => Left why
      (_, Left why, _) => Left why
      (_, _, Left why) => Left why
    where
      withConstants : List (Conjunct ar) -> (FromItem ar, List (Conjunct ar)) -> (FromItem ar, List (Conjunct ar))
      withConstants cs (item, ws) = (item, ws ++ cs)

      ordItem : Out (List (SelectItem ar))
      ordItem = if not carryThis then Right []
                else case regionParent env rp of
                  Found (e, _) => Right [SelectExpr e (Labelled nestOrdinal)]
                  Missing => Left ParentRowsBelowTop

      exposedItem : Scope {r} ip -> (Nat, (OccId, SqlIdent)) -> Out (SelectItem ar)
      exposedItem sc (n, (o, c)) =
        case occurrenceColumns [sc] o [c] of
          Left why => Left why
          Right [e] => Right (SelectExpr e (Labelled (spell (FenceColumn (fromInteger (natToInteger n))))))
          Right _ => Left (ColumnNotExposed o)

  ||| The FROM item of a relation, its terms spelled in `here` (the scope of the FROM it stands in first): a builtin's
  ||| arguments, and a lateral or tested fence's correlation with its providers.
  relItem : {n, fv : Nat} -> (StatementSpelling r) ar -> Tele (FencePlan {r} ip) fv -> List (Scope {r} ip) -> RelSet fv -> JoinRegion {r} ip fv n -> Fin n -> Out (FromItem ar)
  relItem st env here carry rg k =
    let rr = index k rg.rels in
      case rr.source of
        TableRel o _ q => Right (FromTable (Named q) (aliasIdent o))
        -- read as itself, never under OFFSET 0: PostgreSQL pushes predicates into a barrier view or pulls up a barrierless one (Plan.Node)
        ImportView o _ v _ _ => Right (FromTable (Named v) (aliasIdent o))
        ArrayRows o rows => fromOutcome (rows.item st (aliasIdent o) (map snd rr.columns))
        BuiltinRows o call => builtinItem (spellIn st here) (aliasIdent o) call
        CteRel o cte _ => Right (FromCte (fenceIdent cte) (aliasIdent o))
        FencedRel sig f => case sig.kind of
          MaterializedCte => Right (FromCte (fenceIdent sig.name) (fenceIdent sig.name))
          LateralOffsetZero => map (\q => FromSubquery Lateral q (fenceIdent sig.name)) (fenceItem st env here carry f)
          TestedOffsetZero => map (\q => FromSubquery Lateral q (fenceIdent sig.name)) (fenceItem st env here noRels f)

  ||| A lateral fence's sub-select, the fence found by walking the fences before the region reading it, each move into a
  ||| shorter telescope.
  fenceItem : {fv : Nat} -> (StatementSpelling r) ar -> Tele (FencePlan {r} ip) fv -> List (Scope {r} ip) -> RelSet fv -> Fin fv
              -> Out (SelectStmt ar)
  fenceItem {fv = Z} _ Lin _ _ f = absurd f
  fenceItem {fv = S j} st (t :< fp) outer carry f = case peel f of
    LastOne =>
      let carryThis = member last carry
          subCarry = dropLast carry in
      case fp of
        MkFencePlan (MkFence kind _ (RegionBody _ _) exposes) (ChosenRegion rp) =>
          fenceSelect st t outer kind exposes carryThis subCarry rp
        MkFencePlan (MkFence _ _ (StatementBody (RowAt depth row) (MkPlanEntry node shared)) _) _ =>
          andThen (traverseOut (\(p, sp) => map (\e => (p, e)) (spellIn st outer sp)) row)
                  (\cols => planStatement (rowReadAt depth cols st) (if carryThis then ModeCarryParents else ModeAsPlanned) OffsetFence node shared)
        MkFencePlan (MkFence _ _ (StatementBody NoRow _) _) _ => Left StatementFenceLateral
    Earlier e => fenceItem st t outer (dropLast carry) e

  ||| The FROM item of a join plan of region `rg` and the conjuncts its WHERE takes: each scanned relation's own
  ||| predicates and each semijoin's EXISTS and antijoin's NOT EXISTS. Its terms are spelled in `here`, the scope of the
  ||| FROM it is printed into first; an EXISTS body's in its own scope (scopeOf the side it prints) pushed onto `here`, so
  ||| a relation only the EXISTS reads is named nowhere outside it.
  fromOf : {n, fv : Nat} -> (StatementSpelling r) ar -> Tele (FencePlan {r} ip) fv -> List (Scope {r} ip) -> RelSet fv -> (rg : JoinRegion {r} ip fv n) -> JoinPlan {r} rg ->
           Out ((FromItem ar), List (Conjunct ar))
  fromOf st env here carry rg (Scan k _) =
    case relItem st env here carry rg k of
      Left why => Left why
      Right item => map (\ws => (item, ws))
                      (traverseOut (predConjunct st here) (map (.pred) (filter (\l => l.rel == k) rg.locals)))
  fromOf st env here carry rg (Join _ ShapeInner ps o i) =
    map (\(fo, wo, fi, wi, pe) => (FromJoin (InnerJoin (conj pe)) fo fi, wo ++ wi))
        (sides (fromOf st env here carry rg o) (fromOf st env here carry rg i) (traverseOut (predExpr st here) ps))
  fromOf st env here carry rg (Join _ ShapeAnti ps o i) =
    map (\(fo, wo, fi, wi, pe) => (fo, wo ++ [NotExistsIn (existsBody fi (wi ++ map Holds pe))]))
        (sides (fromOf st env here carry rg o) (fromOf st env (scopeAt rg i :: here) noRels rg i)
               (traverseOut (predExpr st (scopeAt rg i :: here)) ps))
  fromOf st env here carry rg (Join _ ShapeSemi ps o i) =
    map (\(fo, wo, fi, wi, pe) => (fo, wo ++ [ExistsIn (existsBody fi (wi ++ map Holds pe))]))
        (sides (fromOf st env here carry rg o) (fromOf st env (scopeAt rg i :: here) noRels rg i)
               (traverseOut (predExpr st (scopeAt rg i :: here)) ps))
  fromOf st env here carry rg (Join _ ShapeSemiUniqueInner ps o i) =
    map (\(fo, wo, fi, wi, pe) => (fo, wo ++ [ExistsIn (existsBody fi (wi ++ map Holds pe))]))
        (sides (fromOf st env here carry rg o) (fromOf st env (scopeAt rg i :: here) noRels rg i)
               (traverseOut (predExpr st (scopeAt rg i :: here)) ps))
  fromOf st env here carry rg (Join _ ShapeSemiUniqueOuter ps o i) =
    map (\(fo, wo, fi, wi, pe) => (fi, wi ++ [ExistsIn (existsBody fo (wo ++ map Holds pe))]))
        (sides (fromOf st env (scopeAt rg o :: here) noRels rg o) (fromOf st env here carry rg i)
               (traverseOut (predExpr st (scopeAt rg o :: here)) ps))

  ||| A planned problem's CTEs, top scope, FROM item, WHERE conjuncts and spelled select items, exposing `nestOrdinal`
  ||| through every fence in `carry`.
  problemPartsOver : {0 ar : Nat} -> {fv, n : Nat} -> (StatementSpelling r) ar -> RegionPlan {r} ip fv n -> RegionSql {r} ip
                  -> Tele (FencePlan {r} ip) fv -> RelSet fv -> Out (ProblemParts {r} ip ar)
  problemPartsOver st top sql fences carry =
    let sc = scopeAt top.region top.plan in
    case ( fenceCtes st carry fences
         , andThen (constantsIn st [sc] top.region) (\cs =>
             map (withConstants cs) (fromOf st fences [sc] carry top.region top.plan))
         , traverseOut (\lc => map (\e => (e, fst lc)) (itemSpellIn st [sc] (snd lc))) sql.select ) of
      (Right ctes, Right (item, ws), Right items) => Right (MkProblemParts ctes sc item ws items)
      (Left why, _, _) => Left why
      (_, Left why, _) => Left why
      (_, _, Left why) => Left why
    where
      withConstants : List (Conjunct ar) -> ((FromItem ar), List (Conjunct ar)) -> ((FromItem ar), List (Conjunct ar))
      withConstants cs (item, ws) = (item, ws ++ cs)

  ||| A planned problem's CTEs, top scope, FROM item, WHERE conjuncts and spelled select items: the parts shared by a
  ||| standalone problem statement and a grouped statement over its inner problem.
  problemParts : {0 ar : Nat} -> (StatementSpelling r) ar -> ProblemPlan {r} ip h -> Out (ProblemParts {r} ip ar)
  problemParts st (MkProblemPlan top _ _ sql fences _) = problemPartsOver st top sql fences noRels

  ||| A nested child's planned problem parts alongside its parent-row ordinal expression (`g_o.__ordinal` directly or
  ||| `q_k.__ordinal` through a fence carrying it), or `ParentRowsBelowTop` when no FROM scope or non-tested fence holds
  ||| parent rows.
  problemPartsUnderParents : {0 ar : Nat} -> (StatementSpelling r) ar -> ProblemPlan {r} ip h
                          -> Out (ProblemParts {r} ip ar, SqlExpr ar NotNull)
  problemPartsUnderParents st (MkProblemPlan top _ _ sql fences _) = case regionParent fences top of
    Missing => Left ParentRowsBelowTop
    Found (ord, carry) => map (\parts => (parts, ord)) (problemPartsOver st top sql fences carry)

  ||| One problem's statement: its materialized fences as CTEs, its top region's FROM and WHERE (with the constant
  ||| predicates), its output columns and its wanted order (always written: the order is the statement's contract, a sort
  ||| the plan avoids is still stated), the shape its caller states over its items, and OFFSET 0 when it is an arm of a
  ||| split semijoin.
  problemStatement : {0 ar : Nat} -> (StatementSpelling r) ar -> ShapeMode ar -> ProblemPlan {r} ip h -> OffsetClause -> Out (SelectStmt ar)
  problemStatement {r} st mode pp offset =
    case partsAndLead mode of
      Left why => Left why
      Right (parts, lead) => case pp of
        MkProblemPlan top _ _ _ _ _ =>
          case ( traverseOut (\k => map (\x => MkOrderItem x k.dir) (sortExpr top.region (scopeOf top.plan) k.term)) top.region.want
               , limitOf parts.partScope top.region.limit ) of
            (Left why, _) => Left why
            (_, Left why) => Left why
            (Right order, Right limit) =>
              case parts.partSelect of
                [] => Left NoOutputColumns
                (t :: ts) =>
                  let (items, order0, mode0) = numbered lead mode (t ::: ts) order in
                  map (\(gb, hv, order') => MkSelectStmt parts.partCtes
                        (BodySingle (MkSelectCore (distinctOf top.region.rowsKind) (map (\(e, l) => selectItemOf e (Labelled l)) items)
                           [parts.partFrom] (whereOf parts.partWhere) gb hv))
                        order' limit offset)
                      (itemsShaped mode0 (map fst items) order0)
    where
      partsAndLead : ShapeMode ar -> Out (ProblemParts {r} ip ar, ParentLead ar)
      partsAndLead ModeUnderParents = map (\(p, n) => (p, OverParentsOrdered n)) (problemPartsUnderParents st pp)
      partsAndLead ModeCarryParents = map (\(p, n) => (p, OverParentsCarried n)) (problemPartsUnderParents st pp)
      partsAndLead _ = map (\p => (p, OverRows)) (problemParts st pp)

      -- A child statement's items led by its parent-row number (and ordered by it first at the outermost query, left in its own
      -- order inside a union arm or statement fence), then shaped as planned; any other shape's items as they are.
      numbered : ParentLead ar -> ShapeMode ar -> List1 (ItemExpr ar, SqlIdent) -> List (OrderItem ar)
              -> (List1 (ItemExpr ar, SqlIdent), List (OrderItem ar), ShapeMode ar)
      numbered (OverParentsOrdered n) _ items order =
        ((ItemPlain n, nestOrdinal) ::: forget items, MkOrderItem n SortAsc :: order, ModeAsPlanned)
      numbered (OverParentsCarried n) _ items order =
        ((ItemPlain n, nestOrdinal) ::: forget items, order, ModeAsPlanned)
      numbered OverRows sh items order = (items, order, sh)

      -- A set head whose region's rows may repeat removes duplicates in its own SELECT, before its LIMIT.
      distinctOf : RowsKind -> SelectDistinct
      distinctOf DedupedRows = SelectDistinctAll
      distinctOf SetRows = SelectAll
      distinctOf BagRows = SelectAll

      limitOf : Scope {r} ip -> (RowLimit r) -> Out (LimitClause ar)
      limitOf _ AllRows = Right NoLimit
      limitOf sc (FirstRows sp) = map LimitExpr (spellIn st [sc] sp)

  ||| A grouped statement over its inner problem's rows (its CTEs, FROM and WHERE as planned; a set its read binds is one
  ||| of the problem's fences), with the grouped items as its
  ||| select list (each key the inner term at its column, each aggregate over the inner term at its column), GROUP BY the
  ||| keys' inner terms, ordered by the output labels `order` (then by the terms the caller's shape builds over the
  ||| items), limited by `limit`. With no key it is one row, also over no input, but where it holds a mean, min or max,
  ||| which has a value only over some row: then it is that row where the input holds one (HAVING count(*) > 0), none
  ||| where it holds none, as an absent value is an absent row.
  groupedStatement : {0 ar : Nat} -> (StatementSpelling r) ar -> ShapeMode ar -> {inner : Heading r} -> ProblemPlan {r} ip inner -> GroupItems {r} inner fs
                  -> List (SqlIdent, SortDir) -> (RowLimit r) -> OffsetClause -> Out (SelectStmt ar)
  groupedStatement _ ModeDuplicateItems _ _ _ _ _ = Left ShapeOverGroups
  groupedStatement {r} st mode {inner} pp items order lim offset =
    case grouping pp of
      Left why => Left why
      Right (ctes, over, terms, from, wh) =>
        let keyed = not (isNil (groupKeyColumns items))
            overParents = isOverParents over
            -- a mean, min or max of no group key has a value only over some row: its one row stands where one does;
            -- under parents, GROUP BY __ordinal forms only non-empty groups so no HAVING is needed
            nonEmpty = keyed || overParents || groupNeedsRows items
            having = if keyed || overParents || not nonEmpty then NoHaving else HavingExpr (EBinOp OpGt EAggCountStar (ELit (LitInt 0))) in
        case (traverseOut (termAt terms) (groupKeyColumns items), selectOf terms nonEmpty items, limitOf lim) of
          (Right keys, Right (t :: ts), Right limit) =>
            map (\extra => MkSelectStmt ctes
                  (BodySingle (MkSelectCore SelectAll (led over (map (\(e, l) => SelectExpr e (Labelled l)) (t ::: ts))) from wh
                     (groupedBy over keys) having))
                  (orderedBy over (map (\ld => MkOrderItem (EUnqualCol (fst ld)) (snd ld)) order ++ extra)) limit offset)
              (byShape mode (map fst (t ::: ts)))
          (Right _, Right [], _) => Left NoOutputColumns
          (Left why, _, _) => Left why
          (_, Left why, _) => Left why
          (_, _, Left why) => Left why
    where
      termAt : List (Out (SqlExpr ar NotNull)) -> Nat -> Out (SqlExpr ar NotNull)
      termAt ts k = case drop k ts of
        (t :: _) => t
        [] => Left (GroupItemPast k)

      selectOf : List (Out (SqlExpr ar NotNull)) -> Bool -> GroupItems {r} inner gs -> Out (List (SqlExpr ar NotNull, SqlIdent))
      selectOf _ _ NoGroupItems = Right []
      selectOf ts keyed (GroupKeyItem l c rest) =
        andThen (termAt ts (colPos c)) (\e => map ((e, l) ::) (selectOf ts keyed rest))
      selectOf ts keyed (GroupCountItem l _ rest) = map ((EAggCountStar, l) ::) (selectOf ts keyed rest)
      selectOf ts keyed (GroupAggItem l fn {a} c typing rest) =
        andThen (termAt ts (colPos c)) (\x =>
          andThen (if keyed then Right (groupAggregate fn x) else scalarAggregate fn typing x) (\e =>
            map ((e, l) ::) (selectOf ts keyed rest)))

      limitOf : (RowLimit r) -> Out (LimitClause ar)
      limitOf AllRows = Right NoLimit
      limitOf (FirstRows sp) = map LimitExpr (spellIn {ip = ip} st [] sp)

      byShape : ShapeMode ar -> List1 (SqlExpr ar NotNull) -> Out (List (OrderItem ar))
      byShape (ModeOrderedByItems by) es = map (\bs => map (\b => MkOrderItem b SortAsc) (forget bs)) (by es)
      byShape _ _ = Right []

      -- A nested child's groups are each parent row's own: led by the parent-row number, grouped by it, then the
      -- keys, and ordered by it first at the outermost query.
      led : ParentLead ar -> List1 (SelectItem ar) -> List1 (SelectItem ar)
      led OverRows is = is
      led (OverParentsOrdered n) is = SelectExpr n (Labelled nestOrdinal) ::: forget is
      led (OverParentsCarried n) is = SelectExpr n (Labelled nestOrdinal) ::: forget is

      groupedBy : ParentLead ar -> List (SqlExpr ar NotNull) -> List (SqlExpr ar NotNull)
      groupedBy OverRows ks = ks
      groupedBy (OverParentsOrdered n) ks = n :: ks
      groupedBy (OverParentsCarried n) ks = n :: ks

      orderedBy : ParentLead ar -> List (OrderItem ar) -> List (OrderItem ar)
      orderedBy OverRows os = os
      orderedBy (OverParentsOrdered n) os = MkOrderItem n SortAsc :: os
      orderedBy (OverParentsCarried _) os = os

      -- the rows grouped: the problem's CTEs, FROM, WHERE and inner terms (empty for bare COUNT(*), which reads no
      -- inner column); a nested child's (UnderParents / CarryParents) led by its parent-row number (direct or through a
      -- fence), which it groups by. An unkeyed grouping holding only count/sum would need one row per empty parent,
      -- which an inner join over parent rows does not give: refused ParentRowsBelowTop.
      grouping : ProblemPlan {r} ip inner
              -> Out (List (Cte ar), ParentLead ar, List (Out (SqlExpr ar NotNull)), List (FromItem ar), WhereClause ar)
      grouping p = case mode of
        ModeUnderParents => groupedParent OverParentsOrdered p
        ModeCarryParents => groupedParent OverParentsCarried p
        _ => case problemParts st p of
          Left why => Left why
          Right parts =>
            Right (parts.partCtes, OverRows, map (\x => plainItem (fst x)) parts.partSelect, [parts.partFrom], whereOf parts.partWhere)
        where
          groupedParent : (SqlExpr ar NotNull -> ParentLead ar) -> ProblemPlan {r} ip inner
                       -> Out (List (Cte ar), ParentLead ar, List (Out (SqlExpr ar NotNull)), List (FromItem ar), WhereClause ar)
          groupedParent mkLead p' =
            if not (groupAdmitsParents items) then Left ParentRowsBelowTop else
            case problemPartsUnderParents st p' of
              Left why => Left why
              Right (parts, n) =>
                Right (parts.partCtes, mkLead n, map (\x => plainItem (fst x)) parts.partSelect, [parts.partFrom], whereOf parts.partWhere)

  ||| A statement's fences as CTEs, the first laid first: each materialized region fence's sub-select, each statement
  ||| fence's own statement, its columns named the fence's (c_0, c_1, ..., led by `nestOrdinal` when in `carry`). A
  ||| lateral fence is read in its reader's FROM.
  fenceCtes : {0 ar : Nat} -> {lv : Nat} -> (StatementSpelling r) ar -> RelSet lv -> Tele (FencePlan {r} ip) lv -> Out (List (Cte ar))
  fenceCtes _ _ Lin = Right []
  fenceCtes {lv = S j} st carry (t :< MkFencePlan (MkFence kind nm (RegionBody _ _) exposes) (ChosenRegion rp)) =
    let subCarry = dropLast carry
        carryThis = member last carry in
    andThen (fenceCtes st subCarry t) (\cs =>
      if isLateral kind then Right cs
        else map (\q => cs ++ [MkCte (fenceIdent nm) [] CteMaterialized (BodySelect q)])
                 (fenceSelect st t [] kind exposes carryThis subCarry rp))
  fenceCtes {lv = S j} st carry (t :< MkFencePlan (MkFence _ _ (StatementBody (RowAt _ _) _) _) _) =
    fenceCtes st (dropLast carry) t
  fenceCtes {lv = S j} st carry (t :< MkFencePlan (MkFence _ nm (StatementBody NoRow (MkPlanEntry node shared)) ex) _) =
    let subCarry = dropLast carry
        carryThis = member last carry
        baseCols = map (\n => spell (FenceColumn (fromInteger (natToInteger n)))) (natsBelow (length ex))
        cteCols = if carryThis then nestOrdinal :: baseCols else baseCols
        innerMode = if carryThis then ModeCarryParents else ModeAsPlanned in
    andThen (fenceCtes st subCarry t) (\cs =>
      map (\q => cs ++ [MkCte (fenceIdent nm) cteCols CteMaterialized (BodySelect q)])
          (planStatement st innerMode NoOffset node shared))

  ||| A statement's shared CTEs (closed existence tests and hoisted `Let` bindings) as its first WITH entries, in
  ||| topological order. A hoisted `Let` CTE carries its output heading's unique column names (empty column list `[]`,
  ||| letting `Sql.Narrow` drop unread columns on single-block CTEs; or `(c__0)` for a 0-column heading), and carries
  ||| `nestOrdinal` under `ModeCarryParents` when its caller carries parents and its body reads parent rows.
  sharedCtes : {0 ar : Nat} -> (StatementSpelling r) ar -> Bool -> List (SharedTest {r} ip) -> Out (List (Cte ar))
  sharedCtes _ _ [] = Right []
  sharedCtes st carry (MkShared name bodyName body _ :: ts) = case (entryStatement st ModeAsPlanned OffsetFence body, sharedCtes st carry ts) of
    (Right q, Right cs) =>
      let core = MkSelectCore SelectAll (SelectExpr (ELit (LitInt 1)) DerivedLabel ::: []) [FromSubquery NonLateral q (fenceIdent bodyName)] NoWhere [] NoHaving
       in Right (MkCte (fenceIdent name) [] CteMaterialized (BodySelect (MkSelectStmt [] (BodySingle core) [] (LimitExpr (ELit (LitInt 1))) NoOffset)) :: cs)
    (Left why, _) => Left why
    (_, Left why) => Left why
  sharedCtes st carry (MkSharedLet name {bodyHeading} body :: ts) =
    let useCarry = carry && entryHasParent body
        innerMode = if useCarry then ModeCarryParents else ModeAsPlanned
        cols : List SqlIdent
        cols = case bodyHeading.attributes of
                 [] => if useCarry then [nestOrdinal, spell (FenceColumn 0)] else [spell (FenceColumn 0)]
                 (_ :: _) => [] in
    case (entryStatement st innerMode NoOffset body, sharedCtes st carry ts) of
      (Right q, Right cs) => Right (MkCte (fenceIdent name) cols CteMaterialized (BodySelect q) :: cs)
      (Left why, _) => Left why
      (_, Left why) => Left why

  ||| The statement of a plan entry: its plan's, its shared CTEs before any of its own.
  entryStatement : {0 ar : Nat} -> (StatementSpelling r) ar -> ShapeMode ar -> OffsetClause -> PlanEntry {r} ip h -> Out (SelectStmt ar)
  entryStatement st mode offset (MkPlanEntry node shared) = planStatement st mode offset node shared

  planStatement : {0 ar : Nat} -> (StatementSpelling r) ar -> ShapeMode ar -> OffsetClause -> PlanNode {r} ip h -> List (SharedTest {r} ip) -> Out (SelectStmt ar)
  planStatement st mode offset node shared =
    let carry = case mode of { ModeUnderParents => True; ModeCarryParents => True; _ => False } in
    case (sharedCtes st carry shared, nodeStatement st mode offset node) of
      (Right cs, Right (MkSelectStmt own body order limit off)) => Right (MkSelectStmt (cs ++ own) body order limit off)
      (Left why, _) => Left why
      (_, Left why) => Left why

  ||| One arm of a union: `SELECT q_k.l1 AS l1, ... FROM (arm OFFSET 0) AS q_k`, led by `q_k.__ordinal AS __ordinal`
  ||| when `carryParent` holds, so the arm is planned under its own plan name q_k (planner.c choose_plan_name keeps a
  ||| unique subquery alias).
  armCore : {0 ar : Nat} -> (StatementSpelling r) ar -> Bool -> ArmPlan {r} ip h rk -> Out (SelectCore ar)
  armCore st False (ProblemArm nm pp _) = armLabelsOver nm (map fst pp.sql.select) (problemStatement st ModeAsPlanned pp OffsetFence)
  armCore st True (ProblemArm nm pp _) = armLabelsOver nm (nestOrdinal :: map fst pp.sql.select) (problemStatement st ModeCarryParents pp OffsetFence)
  armCore st False (RowArm nm row _) =
    let lbls = case map fst row.rowSql.select of
                 [] => [spell (FenceColumn 0)]
                 ls => ls in
    armLabelsOver nm lbls (oneRowStatement {ip = ip} st ModeAsPlanned row OffsetFence)
  armCore _ True (RowArm _ _ _) = Left ParentRowsBelowTop
  armCore st False (GroupedArm nm pp items order lim _) =
    armLabelsOver nm (groupItemLabels items) (groupedStatement st ModeAsPlanned pp items order lim OffsetFence)
  armCore st True (GroupedArm nm pp items order lim _) =
    armLabelsOver nm (nestOrdinal :: groupItemLabels items) (groupedStatement st ModeCarryParents pp items order lim OffsetFence)

  ||| An arm's core over its statement `q` (fenced by OFFSET 0), read under its plan name at its output labels.
  armLabelsOver : {0 ar : Nat} -> PlanName -> List SqlIdent -> Out (SelectStmt ar) -> Out (SelectCore ar)
  armLabelsOver nm labels stmt =
    case stmt of
      Left why => Left why
      Right q => case map (\l => SelectExpr (ECol (fenceIdent nm) l) (Labelled l)) labels of
        [] => Left NoOutputColumns
        (i :: is) => Right (MkSelectCore SelectAll (i ::: is) [FromSubquery NonLateral q (fenceIdent nm)] NoWhere [] NoHaving)

  armCores : {0 ar : Nat} -> (StatementSpelling r) ar -> Bool -> List (ArmPlan {r} ip h rk) -> Out (List (SelectCore ar))
  armCores _ _ [] = Right []
  armCores st carry (a :: as) = case (armCore st carry a, armCores st carry as) of
    (Right c, Right cs) => Right (c :: cs)
    (Left why, _) => Left why
    (_, Left why) => Left why

  ||| A union of arms, optionally carrying `nestOrdinal` as column 0 of each arm and ordering the union by `nestOrdinal`
  ||| first before its own wanted labels and any `extra` order items.
  unionStatement : {0 ar : Nat} -> (StatementSpelling r) ar -> Bool -> Bool -> OffsetClause -> (rk : ArmRows)
                -> List1 (ArmPlan {r} ip h rk) -> List (SqlIdent, SortDir) -> List (OrderItem ar) -> RowLimit r
                -> Out (SelectStmt ar)
  unionStatement st carryParent orderByParent offset rk (a0 ::: as) order extra lim =
    case (armCore st carryParent a0, armCores st carryParent as, unionLimit lim) of
      (Right c0, Right cs, Right l) =>
        let baseOrd = map (\ld => MkOrderItem (EUnqualCol (fst ld)) (snd ld)) order ++ extra
            ord = if orderByParent then MkOrderItem (EUnqualCol nestOrdinal) SortAsc :: baseOrd else baseOrd in
        case cs of
          [] => Right (MkSelectStmt [] (BodySingle (singleArm (unionKind rk) c0)) ord l offset)
          (c1 :: cs') => Right (MkSelectStmt [] (BodyUnion (unionKind rk) c0 (c1 ::: cs')) ord l offset)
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

  ||| A statement by its plan: its one problem's, shaped as its caller states over its items, or the union of its arms
  ||| ordered by the wanted output labels (and led and ordered by `nestOrdinal` under `ModeUnderParents`, or carrying it
  ||| under `ModeCarryParents`).
  nodeStatement : {0 ar : Nat} -> (StatementSpelling r) ar -> ShapeMode ar -> OffsetClause -> PlanNode {r} ip h -> Out (SelectStmt ar)
  nodeStatement st mode offset (OneProblem pp) = problemStatement st mode pp offset
  nodeStatement st mode offset (OneRow row) = oneRowStatement {ip = ip} st mode row offset
  nodeStatement st mode offset (Grouped pp items order lim) = groupedStatement st mode pp items order lim offset
  nodeStatement st ModeAsPlanned offset (UnionArms rk (a0 ::: as) order lim) =
    unionStatement st False False offset rk (a0 ::: as) order [] lim
  nodeStatement st ModeCarryParents offset (UnionArms rk (a0 ::: as) order lim) =
    unionStatement st True False offset rk (a0 ::: as) order [] lim
  nodeStatement st ModeUnderParents offset (UnionArms rk (a0 ::: as) order lim) =
    unionStatement st True True offset rk (a0 ::: as) order [] lim
  nodeStatement _ ModeDuplicateItems _ (UnionArms _ _ _ _) = Left ShapeOverArms
  nodeStatement st (ModeOrderedByItems by) offset (UnionArms rk (a0 ::: as) order lim) =
    case armPlanLabels a0 of
      [] => Left NoOutputColumns
      (l0 :: ls) => case by (map EUnqualCol (l0 ::: ls)) of
        Left why => Left why
        Right extra =>
          -- PostgreSQL accepts plain output column names directly in a UNION's ORDER BY clause (zero wrapper needed,
          -- preserving exact adviceUnder (Subplan qs) for DmlInsert). Compound expressions over UNION require wrapping.
          if all isUnqualCol (forget extra)
            then unionStatement st False False offset rk (a0 ::: as) order (map (\e => MkOrderItem e SortAsc) (forget extra)) lim
            else Left ShapeOverArms

||| The statement of a plan entry with an explicit wrapper plan name (used when `shapeWrap shape node` wraps the node
||| in a fenced subquery), closed: every alias it names is bound by a FROM scope inside it (Sql.Scope), else an internal
||| error, never SQL PostgreSQL refuses (42P01). And narrowed (Sql.Narrow): a fence's select list keeps only the columns
||| the statement reads, so the statement names a table's column only where a term reads it, the columns Access grants
||| (a column named beyond them is PostgreSQL's 42501 at the call).
statementWithWrap : {0 ar : Nat} -> (StatementSpelling r) ar -> PlanName -> SelectShape ar -> OffsetClause -> PlanEntry {r} ip h -> Out (SelectStmt ar)
statementWithWrap st wrapName shape offset (MkPlanEntry node shared) =
  andThen raw (\q => case strayAliases q of
    [] => Right (narrowed q)
    (a :: as) => Left (AliasOutOfScope (a ::: as)))
  where
    raw : Out (SelectStmt ar)
    raw = case shapeWrap shape node of
      NoWrap => planStatement st (modeOfShape shape) offset node shared
      WrapDuplicates =>
        case (sharedCtes st False shared, nodeStatement st ModeAsPlanned OffsetFence node, nodeOutputLabels node) of
          (Right cs, Right inner, l0 :: ls) =>
            let wId = fenceIdent wrapName
                cols = map (\l => ECol wId l) (l0 ::: ls)
                selItems = map (\l => SelectExpr (ECol wId l) (Labelled l)) (l0 ::: ls)
                core = MkSelectCore SelectAll selItems [FromSubquery NonLateral inner wId] NoWhere (forget cols)
                         (HavingExpr (EBinOp OpGt EAggCountStar (ELit (LitInt 1))))
             in Right (MkSelectStmt cs (BodySingle core) [] NoLimit offset)
          (Right _, Right _, []) => Left NoOutputColumns
          (Left why, _, _) => Left why
          (_, Left why, _) => Left why
      WrapOrdered by =>
        case (sharedCtes st False shared, nodeStatement st ModeAsPlanned OffsetFence node, nodeOutputLabels node) of
          (Right cs, Right inner, l0 :: ls) =>
            let wId = fenceIdent wrapName
                cols = map (\l => ECol wId l) (l0 ::: ls)
                selItems = map (\l => SelectExpr (ECol wId l) (Labelled l)) (l0 ::: ls) in
            case by cols of
              Left why => Left why
              Right extra =>
                let core = MkSelectCore SelectAll selItems [FromSubquery NonLateral inner wId] NoWhere [] NoHaving
                    ord = map (\e => MkOrderItem e SortAsc) (forget extra)
                 in Right (MkSelectStmt cs (BodySingle core) ord NoLimit offset)
          (Right _, Right _, []) => Left NoOutputColumns
          (Left why, _, _) => Left why
          (_, Left why, _) => Left why

||| The statement of a plan entry (entryStatement's), closed: it stands alone (a whole query, a CTE's body, a source
||| subquery), so every alias it names is bound by a FROM scope inside it (Sql.Scope), else an internal error, never SQL
||| PostgreSQL refuses (42P01).
export
statementOf : {0 ar : Nat} -> (StatementSpelling r) ar -> SelectShape ar -> OffsetClause -> PlanEntry {r} ip h -> Out (SelectStmt ar)
statementOf st shape offset e = statementWithWrap st (wrapNameOf e) shape offset e

-- ---------------------------------------------------------------------------------------------------------------
-- Advice.

targetOf : PlanOf -> JoinRegion {r} ip fv n -> Fin n -> Out AdviceTarget
targetOf po rg k = map (\a => MkAdviceTarget a po) (relAlias (index k rg.rels))

||| The exact pg_plan_advice target for every relation in join plan `p` of region `rg` under query block `po`,
||| mirroring PostgreSQL 19's `rtable` construction (`FROM` RTEs left-to-right, then `pull_up_subqueries` on
||| `Barrierless` `ImportView`s left-to-right, then pulled-up `WHERE [NOT] EXISTS` sublinks left-to-right).
regionTargets : {0 r : Roster} -> {0 s : CheckedSchema} -> {0 ip : IndexPlan s} -> {0 fv, n : Nat}
             -> PlanOf -> (rg : JoinRegion {r} ip fv n) -> JoinPlan {r} rg -> (Fin n -> Out AdviceTarget)
regionTargets {r} {fv} {n} po rg p =
  let (outerTs, c1) = simOuter 0 p
      (pullTs, _) = simPulled c1 p
      assigned = outerTs ++ pullTs in
  \k => case findFirst (\(k', _) => k' == k) assigned of
    Found (_, t) => Right t
    Missing => targetOf po rg k
  where
    fromRels : JoinPlan {r} rg -> List (Fin n)
    fromRels (Scan k _) = [k]
    fromRels (Join _ ShapeInner _ o i) = fromRels o ++ fromRels i
    fromRels (Join _ ShapeAnti _ o _) = fromRels o
    fromRels (Join _ ShapeSemi _ o _) = fromRels o
    fromRels (Join _ ShapeSemiUniqueInner _ o _) = fromRels o
    fromRels (Join _ ShapeSemiUniqueOuter _ _ i) = fromRels i

    ownOcc : RelSource {r} fv -> Maybe OccId
    ownOcc (TableRel o _ _) = Just o
    ownOcc (ArrayRows o _) = Just o
    ownOcc (BuiltinRows o _) = Just o
    ownOcc (CteRel o _ _) = Just o
    ownOcc (ImportView o _ _ _ Barriered) = Just o
    ownOcc _ = Nothing

    addOuter : Bits32 -> List (Fin n) -> (List (Fin n, AdviceTarget), Bits32)
    addOuter c [] = ([], c)
    addOuter c (k :: ks) = case (index k rg.rels).source of
      FencedRel sig _ =>
        let (rest, c') = addOuter c ks in
        ((k, MkAdviceTarget (fenceIdent sig.name) po) :: rest, c')
      ImportView o _ _ _ Barrierless =>
        let c1 = if o.occNumber == 0 then c + 1 else c in
        addOuter c1 ks
      src => case ownOcc src of
        Just o =>
          if o.occNumber == 0
            then let c1 = c + 1
                     (rest, c') = addOuter c1 ks in
                 ((k, mkAdviceTargetOcc (aliasIdent o) c1 po) :: rest, c')
            else let (rest, c') = addOuter c ks in
                 ((k, MkAdviceTarget (aliasIdent o) po) :: rest, c')
        Nothing => addOuter c ks

    addPulled : Bits32 -> List (Fin n) -> (List (Fin n, AdviceTarget), Bits32)
    addPulled c [] = ([], c)
    addPulled c (k :: ks) = case (index k rg.rels).source of
      ImportView _ _ _ _ Barrierless =>
        let c1 = c + 1
            (rest, c') = addPulled c1 ks in
        ((k, mkAdviceTargetOcc (spell (Alias 0)) c1 po) :: rest, c')
      _ => addPulled c ks

    -- PostgreSQL 19 `subquery_planner` runs `pull_up_sublinks` completely before `pull_up_subqueries`:
    -- Pass 1 assigns outer RTEs across `FROM` and every pulled-up `EXISTS`/`NOT EXISTS` sublink;
    -- Pass 2 then walks `FROM` and every pulled-up sublink in the same order for pulled-up `Barrierless` imports.
    mutual
      simOuter : Bits32 -> JoinPlan {r} rg -> (List (Fin n, AdviceTarget), Bits32)
      simOuter c0 q =
        let (outerTs, c1) = addOuter c0 (fromRels q)
            (subTs, c2) = simOuterSublinks c1 q in
        (outerTs ++ subTs, c2)

      simOuterSublinks : Bits32 -> JoinPlan {r} rg -> (List (Fin n, AdviceTarget), Bits32)
      simOuterSublinks c (Scan _ _) = ([], c)
      simOuterSublinks c (Join _ ShapeInner _ o i) =
        let (to, c1) = simOuterSublinks c o
            (ti, c2) = simOuterSublinks c1 i in
        (to ++ ti, c2)
      simOuterSublinks c (Join _ ShapeAnti _ o i) =
        let (to, c1) = simOuterSublinks c o
            (ti, c2) = simOuter c1 i in
        (to ++ ti, c2)
      simOuterSublinks c (Join _ ShapeSemi _ o i) =
        let (to, c1) = simOuterSublinks c o
            (ti, c2) = simOuter c1 i in
        (to ++ ti, c2)
      simOuterSublinks c (Join _ ShapeSemiUniqueInner _ o i) =
        let (to, c1) = simOuterSublinks c o
            (ti, c2) = simOuter c1 i in
        (to ++ ti, c2)
      simOuterSublinks c (Join _ ShapeSemiUniqueOuter _ o i) =
        let (ti, c1) = simOuterSublinks c i
            (to, c2) = simOuter c1 o in
        (ti ++ to, c2)

    mutual
      simPulled : Bits32 -> JoinPlan {r} rg -> (List (Fin n, AdviceTarget), Bits32)
      simPulled c0 q =
        let (pullTs, c1) = addPulled c0 (fromRels q)
            (subTs, c2) = simPulledSublinks c1 q in
        (pullTs ++ subTs, c2)

      simPulledSublinks : Bits32 -> JoinPlan {r} rg -> (List (Fin n, AdviceTarget), Bits32)
      simPulledSublinks c (Scan _ _) = ([], c)
      simPulledSublinks c (Join _ ShapeInner _ o i) =
        let (to, c1) = simPulledSublinks c o
            (ti, c2) = simPulledSublinks c1 i in
        (to ++ ti, c2)
      simPulledSublinks c (Join _ ShapeAnti _ o i) =
        let (to, c1) = simPulledSublinks c o
            (ti, c2) = simPulled c1 i in
        (to ++ ti, c2)
      simPulledSublinks c (Join _ ShapeSemi _ o i) =
        let (to, c1) = simPulledSublinks c o
            (ti, c2) = simPulled c1 i in
        (to ++ ti, c2)
      simPulledSublinks c (Join _ ShapeSemiUniqueInner _ o i) =
        let (to, c1) = simPulledSublinks c o
            (ti, c2) = simPulled c1 i in
        (to ++ ti, c2)
      simPulledSublinks c (Join _ ShapeSemiUniqueOuter _ o i) =
        let (ti, c1) = simPulledSublinks c i
            (to, c2) = simPulled c1 o in
        (ti ++ to, c2)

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
subplanTarget t = case targetPlan t of { Outermost => False; Subplan _ => True; SubplanNth _ _ => True }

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
namesSubplan (BitmapHeapScanItem t) = subplanTarget t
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

-- An import's barrier view is the subplan named by its alias `g_<o>`, and the publisher's relation is scanned in it as
-- `g__0` under the subplan named by the barrier view's body alias (the view's own name for its first occurrence in the
-- statement, `<view>_<k>` for its `k`th duplicate in planning order), so a read of an import states its every expanded
-- relation whether read in FROM (`ImportView`), a constant probe (`ByImport`), or a select-list mark (`MarkByImport`).
importScanItems : (OccId -> SqlIdent -> PlanOf) -> OccId -> QualIdent -> ImportRead rel -> List AdviceItem
importScanItems importPlan o v read =
  let bp = importPlan o v.name
      body = MkAdviceTarget (spell (Alias 0)) bp
      view = MkAdviceTarget v.name (Subplan (aliasIdent o)) in
  case read of
    KeyedImport ix => [IndexScanItem body ix, NoGatherItem view, NoGatherItem body]
    WholeImport _ => [SeqScanItem body, NoGatherItem view, NoGatherItem body]
    -- a derived publication's source view body flattens into the barrier view's body subplan, its relations under
    -- their own aliases there: its publisher's advice, its outermost targets re-rooted into that subplan
    DerivedImport items _ => NoGatherItem view :: map (rerootItemPlan bp) items
    KeyedDerivedImport items => NoGatherItem view :: map (rerootItemPlan bp) items

-- Scan advice items for a Barrierless import whose publisher base table has been pulled up directly into target `t`
-- (`g__0#N@po`): indexed seek on `ix`, sequential scan on a declared whole read, or fallback for derived (always
-- Barriered in practice).
pullupScanItems : AdviceTarget -> ImportRead rel -> List AdviceItem
pullupScanItems t (KeyedImport ix) = [IndexScanItem t ix, NoGatherItem t]
pullupScanItems t (WholeImport _) = [SeqScanItem t, NoGatherItem t]
pullupScanItems t (DerivedImport items _) = map (rerootItemPlan (targetPlan t)) items
pullupScanItems t (KeyedDerivedImport items) = map (rerootItemPlan (targetPlan t)) items

||| The items each join and scan of a plan states: a method per inner side, the semijoin form, a scan item per table
||| scan, NO_GATHER per relation. `importPlan` gives each barriered view occurrence its body subplan name (first `v`,
||| second `v_1`, ..., as PostgreSQL's `choose_plan_name` names repeated barrier views in one statement).
nodeItems : (OccId -> SqlIdent -> PlanOf) -> (rg : JoinRegion {r} ip fv n) -> (Fin n -> Out AdviceTarget) -> JoinPlan {r} rg -> Out (List AdviceItem)
nodeItems {r} importPlan rg tgt (Scan k ak) =
  let a = accessOf rg k ak in
    map (\t => case (index k rg.rels).source of
      ImportView _ _ _ read Barrierless => pullupScanItems t read
      ImportView o _ v read Barriered => NoGatherItem t :: importScanItems importPlan o v read
      _ => scanItem t a.access.scan ++ [NoGatherItem t]) (tgt k)
  where
    scanItem : AdviceTarget -> ScanFor {r} ip source -> List AdviceItem
    scanItem t (IndexScan ts) = case ts.index.indexKind of
      GinIndexKind _ _ => [BitmapHeapScanItem t]
      _ => [seekItem ts.reads t ts.spelled]
    scanItem t (WholeScan _) = [SeqScanItem t]
    scanItem _ ValuesScan = []
    scanItem _ FunctionScan = []
    scanItem _ FencedScan = []
    scanItem _ (ViewScan _) = []
    scanItem _ (CteScan _) = []
nodeItems importPlan rg tgt (Join m sh _ o i) =
  andThen (nodeItems importPlan rg tgt o) (\io =>
  andThen (nodeItems importPlan rg tgt i) (\ii =>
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

||| The advice of a probe of the shared test whose CTE is q_<name>, its sublink the `k`th: the CTE's scan's NO_GATHER under
||| exists_<k> (the shared test's own advice, its body under q_<bodyName>, is its parts', which adviceUnder walks once): a
||| closed test's and a mark's (whose printed select list names its shared test), one path.
export
sublinkNamedAdvice : Bits32 -> PlanName -> List AdviceItem
sublinkNamedAdvice k name = [NoGatherItem (MkAdviceTarget (fenceIdent name) (sublinkPlan k))]

||| A constant probe's advice, its sublink the `k`th PostgreSQL plans in the statement (its InitPlan exists_<k>, every
||| other EXISTS of a statement being pulled up into a join): over one local relation its key seek and NO_GATHER under
||| q_<its occurrence>, and the subquery's NO_GATHER under exists_<k>; over one imported relation its barrier view's
||| expanded scan items (`importScanItems`) plus NO_GATHER of g_<o>@q_<o> and q_<o>@exists_<k>; of a shared test its CTE
||| scan's NO_GATHER under exists_<k>.
probeAdvice : (OccId -> SqlIdent -> PlanOf) -> Bits32 -> ConstProbe {r} ip -> List AdviceItem
probeAdvice _ k (BySeek p) =
  let t = MkAdviceTarget (aliasIdent p.occurrence) (Subplan (viewPlanName p.occurrence))
      scan = case p.seek.index.indexKind of
               GinIndexKind _ _ => BitmapHeapScanItem t
               _ => seekItem p.seek.reads t p.seek.spelled in
  [scan, NoGatherItem t, NoGatherItem (MkAdviceTarget (viewPlanName p.occurrence) (sublinkPlan k))]
probeAdvice ipf k (ByImport p) = case p.barrier of
  Barriered =>
    let t = MkAdviceTarget (aliasIdent p.occurrence) (Subplan (viewPlanName p.occurrence)) in
    importScanItems ipf p.occurrence p.view p.read
      ++ [NoGatherItem t, NoGatherItem (MkAdviceTarget (viewPlanName p.occurrence) (sublinkPlan k))]
  Barrierless =>
    let baseT = mkAdviceTargetOcc (spell (Alias 0)) (if p.occurrence.occNumber == 0 then 2 else 1) (Subplan (viewPlanName p.occurrence)) in
    pullupScanItems baseT p.read
      ++ [NoGatherItem (MkAdviceTarget (viewPlanName p.occurrence) (sublinkPlan k))]
probeAdvice _ k (ByShared _ name) = sublinkNamedAdvice k name

||| An existence test over a relation parameter's rows (a constant predicate), its sublink the `k`th: its unnest's
||| NO_GATHER under exists_<k>.
testAdvice : Bits32 -> ConstTest r -> List AdviceItem
testAdvice k t = [NoGatherItem (MkAdviceTarget (aliasIdent t.occurrence) (sublinkPlan k))]

||| A mark's advice, its sublink the `k`th PostgreSQL plans in the statement (its SubPlan exists_<k>, run per row, or its
||| InitPlan where it reads no outer row): its local relation's key seek and NO_GATHER under exists_<k>; its imported
||| relation's expanded barrier-view scan items and NO_GATHER under exists_<k>; a closed side's, its shared test's CTE
||| scan's (the shared test's own statement advised once, as its part).
markAdvice : (OccId -> SqlIdent -> PlanOf) -> Bits32 -> MarkSql ip -> List AdviceItem
markAdvice _ k (MarkBySeek occ _ _ seek) =
  let t = MkAdviceTarget (aliasIdent occ) (sublinkPlan k)
      scan = case seek.index.indexKind of
               GinIndexKind _ _ => BitmapHeapScanItem t
               _ => IndexScanItem t seek.spelled in
  [scan, NoGatherItem t]
markAdvice ipf k (MarkByImport occ _ view read Barriered) =
  let t = MkAdviceTarget (aliasIdent occ) (sublinkPlan k) in
  importScanItems ipf occ view read ++ [NoGatherItem t]
markAdvice _ k (MarkByImport occ _ _ read Barrierless) =
  let baseT = mkAdviceTargetOcc (spell (Alias 0)) (if occ.occNumber == 0 then 2 else 1) (sublinkPlan k) in
  pullupScanItems baseT read
markAdvice _ k (MarkOfShared name) = sublinkNamedAdvice k name

||| A select list's marks' advice, numbered on from `k` in the order it prints them, and the next number.
marksAdvice : (OccId -> SqlIdent -> PlanOf) -> Bits32 -> List (MarkSql ip) -> (List AdviceItem, Bits32)
marksAdvice _ k [] = ([], k)
marksAdvice ipf k (m :: ms) = let (rest, k') = marksAdvice ipf (k + 1) ms in (markAdvice ipf k m ++ rest, k')

||| Constant sublinks' advice, in the order a WHERE states them (constant tests, then probes: constantConjuncts),
||| numbered on from `k`, and the next number.
constSublinks : (OccId -> SqlIdent -> PlanOf) -> Bits32 -> List (ConstPred r) -> List (ConstProbe {r} ip) -> (List AdviceItem, Bits32)
constSublinks {r} ipf k constants probes = numbered k (concatMap testOf constants ++ map (\p => \j => probeAdvice ipf j p) probes)
  where
    testOf : ConstPred r -> List (Bits32 -> List AdviceItem)
    testOf (Holding _) = []
    testOf (Testing t) = [\j => testAdvice j t]
    numbered : Bits32 -> List (Bits32 -> List AdviceItem) -> (List AdviceItem, Bits32)
    numbered j [] = ([], j)
    numbered j (f :: fs) = let (rest, j') = numbered (j + 1) fs in (f j ++ rest, j')

||| A region's constant sublinks' advice (constSublinks).
sublinksAdvice : (OccId -> SqlIdent -> PlanOf) -> Bits32 -> JoinRegion {r} ip fv n -> (List AdviceItem, Bits32)
sublinksAdvice ipf k rg = constSublinks ipf k rg.constants rg.probes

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

||| One join problem's advice: the joins PostgreSQL makes (`sublinked`), so a tested fence's test is no join of it.
problemAdvice : {n : Nat} -> (OccId -> SqlIdent -> PlanOf) -> PlanOf -> RegionPlan {r} ip fv n -> Out (List AdviceItem)
problemAdvice importPlan po rp =
  let joined = fst (sublinked rp.region rp.plan)
      tgt = regionTargets po rp.region joined
   in case (spine tgt joined, nodeItems importPlan rp.region tgt joined) of
        (Right s, Right items) =>
          Right ((if isJoin joined then [JoinOrder s] else []) ++ items)
        (Left why, _) => Left why
        (_, Left why) => Left why

-- `m` numbers from `i` on.
numbersFrom : Bits32 -> Nat -> List Bits32
numbersFrom _ Z = []
numbersFrom i (S m) = i :: numbersFrom (i + 1) m

-- Every barriered view occurrence in a statement, in PostgreSQL's subquery_planner planning order:
--   1. shared test CTEs
--   2. each problem's MaterializedCte fences (SS_process_ctes)
--   3. select-list marks (SS_process_sublinks over targetList)
--   4. WHERE sublinks (SS_process_sublinks over quals: TestedOffsetZero fences, then constant ByImport probes)
--   5. FROM-clause subqueries (set_subquery_pathlist: Barriered ImportView and non-CTE/non-Tested fences in FROM order).
-- Barrierless imports are pulled up directly into their enclosing query block and allocate no `<view>_<k>` subplan.
marksImportOccs : List (MarkSql ip) -> List (OccId, SqlIdent)
marksImportOccs = concatMap (\m => case m of { MarkByImport occ _ v _ Barriered => [(occ, v.name)]; _ => [] })

probesImportOccs : List (ConstProbe {r} ip) -> List (OccId, SqlIdent)
probesImportOccs = concatMap (\p => case p of
  ByImport q => case q.barrier of
    Barriered => [(q.occurrence, q.view.name)]
    Barrierless => []
  _ => [])

mutual
  entryImportOccs : PlanEntry {r} ip h -> List (OccId, SqlIdent)
  entryImportOccs (MkPlanEntry node shared) = sharedImportOccs shared ++ nodeImportOccs node

  sharedImportOccs : List (SharedTest {r} ip) -> List (OccId, SqlIdent)
  sharedImportOccs [] = []
  sharedImportOccs (MkShared _ _ body _ :: ts) = entryImportOccs body ++ sharedImportOccs ts
  sharedImportOccs (MkSharedLet _ body :: ts) = entryImportOccs body ++ sharedImportOccs ts

  nodeImportOccs : PlanNode {r} ip h -> List (OccId, SqlIdent)
  nodeImportOccs (OneProblem pp) = problemImportOccs pp
  nodeImportOccs (Grouped pp _ _ _) = problemImportOccs pp
  nodeImportOccs (UnionArms _ (a ::: as) _ _) = armImportOccs a ++ armsImportOccs as
  nodeImportOccs (OneRow row) = marksImportOccs row.rowSql.marks ++ probesImportOccs row.rowProbes

  armImportOccs : ArmPlan {r} ip h rk -> List (OccId, SqlIdent)
  armImportOccs (ProblemArm _ pp _) = problemImportOccs pp
  armImportOccs (GroupedArm _ pp _ _ _ _) = problemImportOccs pp
  armImportOccs (RowArm _ row _) = marksImportOccs row.rowSql.marks ++ probesImportOccs row.rowProbes

  armsImportOccs : List (ArmPlan {r} ip h rk) -> List (OccId, SqlIdent)
  armsImportOccs [] = []
  armsImportOccs (a :: as) = armImportOccs a ++ armsImportOccs as

  problemImportOccs : ProblemPlan {r} ip h -> List (OccId, SqlIdent)
  problemImportOccs (MkProblemPlan top _ _ sql fences _) =
    cteImportOccs fences ++ marksImportOccs sql.marks ++ regionImportOccs fences top

  cteImportOccs : {fv : Nat} -> Tele (FencePlan {r} ip) fv -> List (OccId, SqlIdent)
  cteImportOccs Lin = []
  cteImportOccs {fv = S _} (t :< MkFencePlan (MkFence k _ (RegionBody _ _) _) (ChosenRegion rp)) =
    cteImportOccs t ++ (if k == MaterializedCte then regionImportOccs t rp else [])
  cteImportOccs {fv = S _} (t :< MkFencePlan (MkFence k _ (StatementBody _ entry) _) ChosenStatement) =
    cteImportOccs t ++ (if k == MaterializedCte then entryImportOccs entry else [])

  regionImportOccs : {fv, n : Nat} -> Tele (FencePlan {r} ip) fv -> RegionPlan {r} ip fv n -> List (OccId, SqlIdent)
  regionImportOccs fences rp =
    let (joined, tested) = sublinked rp.region rp.plan in
    testedImportOccs fences tested ++ probesImportOccs rp.region.probes ++ planFromImportOccs fences rp.region joined

  testedImportOccs : {fv : Nat} -> Tele (FencePlan {r} ip) fv -> List (FenceSig, Fin fv) -> List (OccId, SqlIdent)
  testedImportOccs _ [] = []
  testedImportOccs env ((_, f) :: ts) = fenceImportOccs env f ++ testedImportOccs env ts

  planFromImportOccs : {fv, n : Nat} -> Tele (FencePlan {r} ip) fv -> (rg : JoinRegion {r} ip fv n) -> JoinPlan {r} rg -> List (OccId, SqlIdent)
  planFromImportOccs env rg (Scan k _) = case (index k rg.rels).source of
    ImportView o _ v _ Barriered => [(o, v.name)]
    FencedRel sig f => if sig.kind == MaterializedCte || sig.kind == TestedOffsetZero then [] else fenceImportOccs env f
    _ => []
  planFromImportOccs env rg (Join _ ShapeSemiUniqueOuter _ o i) = planFromImportOccs env rg i ++ planFromImportOccs env rg o
  planFromImportOccs env rg (Join _ _ _ o i) = planFromImportOccs env rg o ++ planFromImportOccs env rg i

  fenceImportOccs : {fv : Nat} -> Tele (FencePlan {r} ip) fv -> Fin fv -> List (OccId, SqlIdent)
  fenceImportOccs {fv = Z} Lin f = absurd f
  fenceImportOccs {fv = S j} (t :< fp) f = case peel f of
    LastOne => case fp of
      MkFencePlan (MkFence _ _ (RegionBody _ _) _) (ChosenRegion rp) => regionImportOccs t rp
      MkFencePlan (MkFence _ _ (StatementBody _ entry) _) ChosenStatement => entryImportOccs entry
    Earlier e => fenceImportOccs t e

-- Assigns each barrier-view occurrence its PostgreSQL body subplan name in planning order: the first occurrence of
-- view `v` takes `Subplan v`, the `k`th duplicate (`k >= 1`) takes `SubplanNth v k` (`<v>_<k>`).
numberImportOccs : List (OccId, SqlIdent) -> List (OccId, PlanOf)
numberImportOccs = go []
  where
    seenCount : SqlIdent -> List (SqlIdent, Bits32) -> Bits32
    seenCount _ [] = 0
    seenCount v ((u, n) :: rest) = if u == v then n else seenCount v rest
    bump : SqlIdent -> List (SqlIdent, Bits32) -> List (SqlIdent, Bits32)
    bump v [] = [(v, 1)]
    bump v ((u, n) :: rest) = if u == v then (u, n + 1) :: rest else (u, n) :: bump v rest
    go : List (SqlIdent, Bits32) -> List (OccId, SqlIdent) -> List (OccId, PlanOf)
    go _ [] = []
    go counts ((o, v) :: rest) =
      let n = seenCount v counts
          p = if n == 0 then Subplan v else SubplanNth v n in
      (o, p) :: go (bump v counts) rest

-- PostgreSQL's statement-global planner counters in subquery_planner planning order: `exists_<k>` for sublinks and
-- `setop_<k>` for UNION (UnionDistinct) arm subqueries (allocated pre-order per arm in prepunion.c).
record PlanCounters where
  constructor MkPlanCounters
  nextExists : Bits32
  nextSetop : Bits32

-- A UNION ALL node's own level under `outer`: an append under PostgreSQL's unnamed_subquery (each arm's subquery
-- a relation of `outer`). UNION (UnionDistinct) arms are numbered globally via `PlanCounters.nextSetop` in `nodeAdvice`.
unionAllItemsUnder : PlanOf -> PlanNode {r} ip h -> List AdviceItem
unionAllItemsUnder outer (UnionArms rk arms _ _) = case unionKind rk of
  UnionAll => NoGatherItem (MkAdviceTarget (spell UnnamedSubquery) outer)
              :: map (\ap => NoGatherItem (MkAdviceTarget (fenceIdent (armNameOf ap)) outer)) (forget arms)
  UnionDistinct => []
unionAllItemsUnder _ _ = []

-- Every advice item of a plan entry under `outer`, threading PostgreSQL's global SubPlan (`exists_<k>`) and SetOp
-- (`setop_<k>`) counters in exact subquery_planner planning order:
--   1. shared CTEs (shared tests and hoisted `Let` CTEs, in WITH order)
--   2. each problem's MaterializedCte fences (CTE sublinks before top)
--   3. top region's select-list marks
--   4. top region's WHERE sublinks (`sublinked` tested fences first — reserving exists_<k> then immediately recursing
--      into the fence's body, RegionBody or StatementBody alike — then constant sublinks)
--   5. LateralOffsetZero fences (planned after WHERE sublinks).
-- Output ordering matches existing golden layouts (MaterializedCte/Lateral StatementBody items before RegionBody
-- fence join advice, then top join advice, then probed sublinks with TestedOffsetZero StatementBody items inline).
mutual
  entryAdvice : (OccId -> SqlIdent -> PlanOf) -> PlanOf -> PlanCounters -> PlanEntry {r} ip h -> Out (List AdviceItem, PlanCounters)
  entryAdvice ipf outer c (MkPlanEntry node shared) =
    let uItems = unionAllItemsUnder outer node in
    case sharedAdvice ipf c shared of
      Left why => Left why
      Right (sItems, c1) => case nodeAdvice ipf outer c1 node of
        Left why => Left why
        Right (nItems, c2) => Right (uItems ++ sItems ++ nItems, c2)

  sharedAdvice : (OccId -> SqlIdent -> PlanOf) -> PlanCounters -> List (SharedTest {r} ip) -> Out (List AdviceItem, PlanCounters)
  sharedAdvice _ c [] = Right ([], c)
  sharedAdvice ipf c (MkShared name bodyName body _ :: ts) =
    let cteItem = NoGatherItem (MkAdviceTarget (fenceIdent bodyName) (Subplan (fenceIdent name))) in
    case entryAdvice ipf (Subplan (fenceIdent bodyName)) c body of
      Left why => Left why
      Right (bItems, c1) => case sharedAdvice ipf c1 ts of
        Left why => Left why
        Right (more, c2) => Right (cteItem :: bItems ++ more, c2)
  sharedAdvice ipf c (MkSharedLet name body :: ts) =
    case entryAdvice ipf (Subplan (fenceIdent name)) c body of
      Left why => Left why
      Right (bItems, c1) => case sharedAdvice ipf c1 ts of
        Left why => Left why
        Right (more, c2) => Right (bItems ++ more, c2)

  nodeAdvice : (OccId -> SqlIdent -> PlanOf) -> PlanOf -> PlanCounters -> PlanNode {r} ip h -> Out (List AdviceItem, PlanCounters)
  nodeAdvice ipf outer c (OneProblem pp) = problemPlanAdvice ipf outer c pp
  nodeAdvice ipf outer c (Grouped pp _ _ _) = problemPlanAdvice ipf outer c pp
  nodeAdvice ipf _ c (UnionArms rk (a ::: as) _ _) = case unionKind rk of
    UnionAll => case armAdvice ipf c a of
      Left why => Left why
      Right (aItems, c1) => case armsAdvice ipf c1 as of
        Left why => Left why
        Right (more, c2) => Right (aItems ++ more, c2)
    UnionDistinct =>
      let setopItem = NoGatherItem (MkAdviceTarget (fenceIdent (armNameOf a)) (Subplan (spell (PlannerPlan SetopPlan c.nextSetop))))
          cArm = { nextSetop $= (+ 1) } c in
      case armAdvice ipf cArm a of
        Left why => Left why
        Right (aItems, c1) => case distinctArmsAdvice ipf c1 as of
          Left why => Left why
          Right (moreSetops, moreArms, c2) => Right ((setopItem :: moreSetops) ++ aItems ++ moreArms, c2)
  nodeAdvice ipf _ c (OneRow row) =
    let (marked, kM) = marksAdvice ipf c.nextExists row.rowSql.marks
        (probed, k') = constSublinks ipf kM row.rowConstants row.rowProbes in
    Right (marked ++ probed, { nextExists := k' } c)

  -- Each UNION arm reserves its global `setop_<i>` before recursing into its body (matching prepunion.c pre-order).
  distinctArmsAdvice : (OccId -> SqlIdent -> PlanOf) -> PlanCounters -> List (ArmPlan {r} ip h rk) -> Out (List AdviceItem, List AdviceItem, PlanCounters)
  distinctArmsAdvice _ c [] = Right ([], [], c)
  distinctArmsAdvice ipf c (a :: as) =
    let setopItem = NoGatherItem (MkAdviceTarget (fenceIdent (armNameOf a)) (Subplan (spell (PlannerPlan SetopPlan c.nextSetop))))
        cArm = { nextSetop $= (+ 1) } c in
    case armAdvice ipf cArm a of
      Left why => Left why
      Right (aItems, c1) => case distinctArmsAdvice ipf c1 as of
        Left why => Left why
        Right (moreSetops, moreArms, c2) => Right (setopItem :: moreSetops, aItems ++ moreArms, c2)

  armAdvice : (OccId -> SqlIdent -> PlanOf) -> PlanCounters -> ArmPlan {r} ip h rk -> Out (List AdviceItem, PlanCounters)
  armAdvice ipf c (ProblemArm nm pp _) = problemPlanAdvice ipf (Subplan (fenceIdent nm)) c pp
  armAdvice ipf c (GroupedArm nm pp _ _ _ _) = problemPlanAdvice ipf (Subplan (fenceIdent nm)) c pp
  armAdvice ipf c (RowArm _ row _) =
    let (marked, kM) = marksAdvice ipf c.nextExists row.rowSql.marks
        (probed, k') = constSublinks ipf kM row.rowConstants row.rowProbes in
    Right (marked ++ probed, { nextExists := k' } c)

  armsAdvice : (OccId -> SqlIdent -> PlanOf) -> PlanCounters -> List (ArmPlan {r} ip h rk) -> Out (List AdviceItem, PlanCounters)
  armsAdvice _ c [] = Right ([], c)
  armsAdvice ipf c (a :: as) = case armAdvice ipf c a of
    Left why => Left why
    Right (aItems, c1) => case armsAdvice ipf c1 as of
      Left why => Left why
      Right (more, c2) => Right (aItems ++ more, c2)

  regionFencesJoinAdvice : (OccId -> SqlIdent -> PlanOf) -> Tele (FencePlan {r} ip) fv -> Out (List AdviceItem)
  regionFencesJoinAdvice _ Lin = Right []
  regionFencesJoinAdvice ipf (t :< fp) = case regionFencesJoinAdvice ipf t of
    Left why => Left why
    Right prev => case fp of
      MkFencePlan (MkFence _ nm (RegionBody _ _) _) (ChosenRegion rp) =>
        map (prev ++) (problemAdvice ipf (Subplan (fenceIdent nm)) rp)
      MkFencePlan (MkFence _ _ (StatementBody _ _) _) ChosenStatement => Right prev

  -- MaterializedCte fences: StatementBody CTE items (returned first, as CTEs precede the query) and RegionBody sublinks.
  cteFencesAdvice : {fv : Nat} -> (OccId -> SqlIdent -> PlanOf) -> PlanCounters -> Tele (FencePlan {r} ip) fv -> Out (List AdviceItem, List AdviceItem, PlanCounters)
  cteFencesAdvice _ c Lin = Right ([], [], c)
  cteFencesAdvice {fv = S _} ipf c (t :< fp) = case cteFencesAdvice ipf c t of
    Left why => Left why
    Right (stPrev, subPrev, c0) => case fp of
      MkFencePlan (MkFence kind _ (RegionBody _ _) _) (ChosenRegion rp) =>
        if kind == MaterializedCte
          then case regionSublinksAdvice ipf c0 t rp of
                 Left why => Left why
                 Right (sub, c1) => Right (stPrev, subPrev ++ sub, c1)
          else Right (stPrev, subPrev, c0)
      MkFencePlan (MkFence kind nm (StatementBody _ entry) _) ChosenStatement =>
        if kind == MaterializedCte
          then case entryAdvice ipf (Subplan (fenceIdent nm)) c0 entry of
                 Left why => Left why
                 Right (st, c1) => Right (stPrev ++ st, subPrev, c1)
          else Right (stPrev, subPrev, c0)

  -- LateralOffsetZero fences: StatementBody items and RegionBody sublinks, numbered after WHERE sublinks.
  lateralFencesAdvice : {fv : Nat} -> (OccId -> SqlIdent -> PlanOf) -> PlanCounters -> Tele (FencePlan {r} ip) fv -> Out (List AdviceItem, List AdviceItem, PlanCounters)
  lateralFencesAdvice _ c Lin = Right ([], [], c)
  lateralFencesAdvice {fv = S _} ipf c (t :< fp) = case lateralFencesAdvice ipf c t of
    Left why => Left why
    Right (stPrev, subPrev, c0) => case fp of
      MkFencePlan (MkFence kind _ (RegionBody _ _) _) (ChosenRegion rp) =>
        if kind == LateralOffsetZero
          then case regionSublinksAdvice ipf c0 t rp of
                 Left why => Left why
                 Right (sub, c1) => Right (stPrev, subPrev ++ sub, c1)
          else Right (stPrev, subPrev, c0)
      MkFencePlan (MkFence kind nm (StatementBody _ entry) _) ChosenStatement =>
        if kind == LateralOffsetZero
          then case entryAdvice ipf (Subplan (fenceIdent nm)) c0 entry of
                 Left why => Left why
                 Right (st, c1) => Right (stPrev ++ st, subPrev, c1)
          else Right (stPrev, subPrev, c0)

  regionSublinksAdvice : {w, fv : Nat} -> (OccId -> SqlIdent -> PlanOf) -> PlanCounters -> Tele (FencePlan {r} ip) fv -> RegionPlan {r} ip fv w
                      -> Out (List AdviceItem, PlanCounters)
  regionSublinksAdvice ipf c env rp = case testsAdvice ipf c env (snd (sublinked rp.region rp.plan)) of
    Left why => Left why
    Right (tested, c1) =>
      let (constant, k2) = sublinksAdvice ipf c1.nextExists rp.region in
      Right (tested ++ constant, { nextExists := k2 } c1)

  testsAdvice : {fv : Nat} -> (OccId -> SqlIdent -> PlanOf) -> PlanCounters -> Tele (FencePlan {r} ip) fv -> List (FenceSig, Fin fv)
             -> Out (List AdviceItem, PlanCounters)
  testsAdvice _ c _ [] = Right ([], c)
  testsAdvice ipf c env ((sig, f) :: ts) =
    let k = c.nextExists in
    case fenceAtAdvice ipf ({ nextExists := k + 1 } c) env f of
      Left why => Left why
      Right (inside, c1) => case testsAdvice ipf c1 env ts of
        Left why => Left why
        Right (rest, c2) => Right (NoGatherItem (MkAdviceTarget (fenceIdent sig.name) (sublinkPlan k)) :: inside ++ rest, c2)

  fenceAtAdvice : {fv : Nat} -> (OccId -> SqlIdent -> PlanOf) -> PlanCounters -> Tele (FencePlan {r} ip) fv -> Fin fv -> Out (List AdviceItem, PlanCounters)
  fenceAtAdvice {fv = Z} _ _ Lin f = absurd f
  fenceAtAdvice {fv = S j} ipf c (t :< fp) f = case peel f of
    LastOne => case fp of
      MkFencePlan (MkFence _ _ (RegionBody _ _) _) (ChosenRegion rp) => regionSublinksAdvice ipf c t rp
      MkFencePlan (MkFence _ nm (StatementBody _ entry) _) ChosenStatement => entryAdvice ipf (Subplan (fenceIdent nm)) c entry
    Earlier e => fenceAtAdvice ipf c t e

  problemPlanAdvice : (OccId -> SqlIdent -> PlanOf) -> PlanOf -> PlanCounters -> ProblemPlan {r} ip h -> Out (List AdviceItem, PlanCounters)
  problemPlanAdvice ipf topPlanOf c (MkProblemPlan top _ _ sql fences _) =
    case cteFencesAdvice ipf c fences of
      Left why => Left why
      Right (cteStmt, beforeTop, c1) =>
        let (marked, kM) = marksAdvice ipf c1.nextExists sql.marks
            cM = { nextExists := kM } c1 in
        case ( regionFencesJoinAdvice ipf fences
             , problemAdvice ipf topPlanOf top
             , regionSublinksAdvice ipf cM fences top ) of
          (Right fs, Right t, Right (atTop, c2)) => case lateralFencesAdvice ipf c2 fences of
            Left why => Left why
            Right (latStmt, afterTop, c3) =>
              Right (cteStmt ++ latStmt ++ fs ++ t ++ beforeTop ++ marked ++ atTop ++ afterTop, c3)
          (Left why, _, _) => Left why
          (_, Left why, _) => Left why
          (_, _, Left why) => Left why

||| A plan's advice items, its outermost problem planned under `outer` (Outermost for a statement of its own, the
||| source's plan name when it is an UPDATE's or DELETE's fenced source).
export
adviceUnder : PlanOf -> PlanEntry {r} ip h -> Out (List AdviceItem)
adviceUnder {r} outer e =
  let occPlans = numberImportOccs (entryImportOccs e)
      importPlan = \o, v => case findFirst (\(o', _) => o' == o) occPlans of
                              Found (_, p) => p
                              Missing => Subplan v in
  map fst (entryAdvice importPlan outer (MkPlanCounters 1 1) e)

export
adviceOf : PlanEntry {r} ip h -> Out Advice
adviceOf e = map MkAdvice (adviceUnder Outermost e)

||| The statement and complete advice of a plan entry standing under `outer` (`Outermost` for a standalone statement,
||| `Subplan qs` when it is a DML statement's fenced source), shaped by `shape`. When `shapeWrap shape node` wraps the
||| node in a fenced subquery, the wrapper takes `wrapName` so statement and advice stay in lockstep.
export
projectUnder : {0 ar : Nat} -> (StatementSpelling r) ar -> PlanOf -> OffsetClause -> PlanName -> SelectShape ar
            -> PlanEntry {r} ip h -> Out (SelectStmt ar, List AdviceItem)
projectUnder st outer offset wrapName shape ent@(MkPlanEntry node shared) =
  case (statementWithWrap st wrapName shape offset ent, advice) of
    (Right q, Right a) => Right (q, a)
    (Left why, _) => Left why
    (_, Left why) => Left why
  where
    advice : Out (List AdviceItem)
    advice = case shapeWrap shape node of
      NoWrap => adviceUnder outer ent
      _ =>
        let wId = fenceIdent wrapName
            occPlans = numberImportOccs (entryImportOccs ent)
            importPlan = \o, v => case findFirst (\(o', _) => o' == o) occPlans of
                                    Found (_, p) => p
                                    Missing => Subplan v
         in case sharedAdvice importPlan (MkPlanCounters 1 1) shared of
              Left why => Left why
              Right (sItems, c1) => case nodeAdvice importPlan (Subplan wId) c1 node of
                Left why => Left why
                Right (nItems, _) =>
                  Right (sItems ++ [NoGatherItem (MkAdviceTarget wId outer)] ++ unionAllItemsUnder (Subplan wId) node ++ nItems)

||| The statement and its complete advice, printed from one walk of the entry's join plans.
export
projectPlan : (StatementSpelling r) ar -> SelectShape ar -> PlanEntry {r} ip h -> Projection {r} ar
projectPlan st shape e = case projectUnder st Outermost NoOffset (wrapNameOf e) shape e of
  Right (s, a) => Projected {r} s (MkAdvice a)
  Left why => ProjectionFailed why
