||| resolve_reference(base, reference): the target of a URI reference resolved against a base URI, RFC 3986's strict
||| resolution (§5.2.2) and its recomposition (§5.3), every `..` segment that climbs past its path's root dropped, as one
||| SELECT over `$1` (the base) and `$2` (the reference), the body of an IMMUTABLE SQL function: no recursion, no regular
||| expression, no setting read, every function a pg_catalog one that answers NOT NULL on NOT NULL arguments.
|||
||| Each text is split as Appendix B splits a reference, each component with the delimiter that states it (`scheme:`,
||| `//authority`, the path, `?query`, `#fragment`), so a component the text does not state is the empty text, one it
||| states empty its delimiter alone, and the target is their concatenation. Each step is one LATERAL row reading the
||| steps before it, so no part is computed twice. The target's path is the base's where the reference states no
||| scheme, authority or path; otherwise remove_dot_segments (§5.2.4) of the reference's path where it states a scheme
||| or an authority or begins with `/`, or of its merge with the base's (§5.2.3).
|||
||| remove_dot_segments is a walk of the path's segments (`unnest(string_to_array(path, '/')) WITH ORDINALITY`), read as
||| a stack of the units the RFC's loop moves to its output: while every segment before it is `.` or `..` (`lead`) a
||| segment pushes itself, slashless, unless it is a dot segment; after it, `.` pushes `/` where it is the last segment
||| and nothing otherwise, `..` pops and pushes `/` where it is the last, and any other segment pushes `/` and itself.
||| With `n` the running count of pushes less pops, a push survives where every later segment's count before its own
||| push is at least its `n`: the minimum over later rows, written as the running maximum of the negation in descending
||| order, rows before. The path is the surviving units in order.
module Grizzle.Scalar.Helpers.Uri

import Data.List1
import Data.Fin
import Grizzle.Base.Prelude
import Grizzle.Name
import Grizzle.Sql.Ast

%default total

||| An expression of the helper's body, over its two parameters.
E : Type
E = SqlExpr 2 NotNull

txt : (s : String) -> {auto 0 ok : hasNul s = False} -> E
txt s = ELit (LitText (pgText s))

num : Integer -> E
num n = ELit (LitInt n)

fn : CatalogFn -> List E -> E
fn f = EFnCall (Catalog f)

lenE : E -> E
lenE x = fn FnCharLength [x]

private infixl 7 ++.

(++.) : E -> E -> E
(++.) = EBinOp OpConcat

eqE : E -> E -> E
eqE = EBinOp OpEq

gtE : E -> E -> E
gtE = EBinOp OpGt

andE : E -> E -> E
andE = EBinOp OpAnd

orE : E -> E -> E
orE = EBinOp OpOr

notE : E -> E
notE = EUnOp OpNot

ifE : E -> E -> E -> E
ifE c t e = ECase ((c, t) ::: []) e

||| Whether a part holds any character: the component it stands for is stated, its delimiter at least.
statedE : E -> E
statedE x = gtE (lenE x) (num 0)

unstatedE : E -> E
unstatedE x = eqE (lenE x) (num 0)

||| `x` from its character `at` (from 1) to its end, none past its end.
fromAt : E -> E -> E
fromAt x at = fn FnSubstr [x, at]

||| The position of `x`'s first `d`, or one past its end where it holds none.
firstOf : E -> E -> E
firstOf x d = fn FnStrpos [x ++. d, d]

||| The text before `x`'s first `d`, all of it where it holds none.
before : E -> E -> E
before x d = fn FnSubstr [x, num 1, EBinOp OpSub (firstOf x d) (num 1)]

||| `x` from its first `d` on, the delimiter included, none where it holds none.
fromFirst : E -> E -> E
fromFirst x d = fromAt x (firstOf x d)

------------------------------------------------------------------------------------------------------------------------
-- Names: each step's alias and its columns, every one a local name of the body

aliasOf : Bits32 -> SqlIdent
aliasOf n = spell (Alias n)

columnOf : Bits32 -> SqlIdent
columnOf n = spell (FenceColumn n)

colOf : Bits32 -> Bits32 -> E
colOf a c = ECol (aliasOf a) (columnOf c)

||| A one-column-per-entry SELECT over `froms`, each entry labelled by its column.
selectOf : List1 (Bits32, E) -> List (FromItem 2) -> SelectStmt 2
selectOf items froms =
  MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (map (\(c, e) => SelectExpr e (Labelled (columnOf c))) items) froms NoWhere [] NoHaving))
    [] NoLimit NoOffset

||| One row of `items`, reading the steps before it.
rowStep : LateralMode -> Bits32 -> List1 (Bits32, E) -> FromItem 2
rowStep l a items = FromSubquery l (selectOf items []) (aliasOf a)

||| The two texts a resolution splits: the base's parts, then the reference's, each step's column of a side at its own
||| offset.
data Side = Base | Ref

offset : Side -> Bits32
offset Base = 0
offset Ref = 1

||| A step's two columns, the base's and the reference's, of `f` of each side.
bothSides : Bits32 -> (Side -> E) -> List1 (Bits32, E)
bothSides c f = (c, f Base) ::: [(c + 1, f Ref)]

-- The steps and their columns: the step `a` names its columns `10a + i`.
-- 1 fragments: 10 b_before, 11 r_before, 12 r_fragment
-- 2 queries:   20 b_hier, 21 r_hier, 22 b_query, 23 r_query
-- 3 colons:    30 b_colon, 31 r_colon
-- 4 schemes:   40 b_scheme, 41 r_scheme
-- 5 afters:    50 b_after, 51 r_after
-- 6 authorities: 60 b_authority, 61 r_authority
-- 7 paths:     70 b_path, 71 r_path
-- 8 target:    80 scheme, 81 authority, 82 kept, 83 input
-- 9 walked path: 90 path

partOf : Bits32 -> Side -> E
partOf c s = colOf (div c 10) (c + offset s)

paramOf : Side -> E
paramOf Base = EParam 0
paramOf Ref = EParam 1

fragments : FromItem 2
fragments = rowStep NonLateral 1
  ((10, before (paramOf Base) (txt "#")) ::: [(11, before (paramOf Ref) (txt "#")), (12, fromFirst (paramOf Ref) (txt "#"))])

queries : FromItem 2
queries = rowStep Lateral 2
  (bothSides 20 (\s => before (partOf 10 s) (txt "?")) ++ (bothSides 22 (\s => fromFirst (partOf 10 s) (txt "?"))))

colons : FromItem 2
colons = rowStep Lateral 3 (bothSides 30 (\s => fn FnStrpos [partOf 20 s, txt ":"]))

||| The scheme and its `:`, where the text before the first `:` is no empty text and holds no `/`.
schemes : FromItem 2
schemes = rowStep Lateral 4 (bothSides 40 (\s =>
  let head = fn FnSubstr [partOf 20 s, num 1, partOf 30 s] in
  ifE (andE (gtE (partOf 30 s) (num 1)) (eqE (fn FnStrpos [head, txt "/"]) (num 0))) head (txt "")))

afters : FromItem 2
afters = rowStep Lateral 5 (bothSides 50 (\s => fromAt (partOf 20 s) (EBinOp OpAdd (lenE (partOf 40 s)) (num 1))))

||| `//` and the authority up to the next `/`, where the text after the scheme begins with `//`.
authorities : FromItem 2
authorities = rowStep Lateral 6 (bothSides 60 (\s =>
  ifE (fn FnStartsWith [partOf 50 s, txt "//"]) (txt "//" ++. before (fromAt (partOf 50 s) (num 3)) (txt "/")) (txt "")))

paths : FromItem 2
paths = rowStep Lateral 7 (bothSides 70 (\s => fromAt (partOf 50 s) (EBinOp OpAdd (lenE (partOf 60 s)) (num 1))))

||| Whether the reference states a scheme or an authority.
refNamed : E
refNamed = orE (statedE (partOf 40 Ref)) (statedE (partOf 60 Ref))

||| merge (§5.2.3): `/` and the reference's path where the base states an authority and an empty path, else the base's
||| path up to its last `/` and the reference's.
merged : E
merged =
  let b = partOf 70 Base
      tail = before (fn FnReverse [b]) (txt "/") in
  ifE (andE (statedE (partOf 60 Base)) (unstatedE b)) (txt "/" ++. partOf 70 Ref)
    (fn FnSubstr [b, num 1, EBinOp OpSub (lenE b) (lenE tail)] ++. partOf 70 Ref)

targets : FromItem 2
targets = rowStep Lateral 8
  ( (80, ifE (statedE (partOf 40 Ref)) (partOf 40 Ref) (partOf 40 Base))
  ::: [ (81, ifE refNamed (partOf 60 Ref) (partOf 60 Base))
      , (82, andE (notE refNamed) (unstatedE (partOf 70 Ref)))
      , (83, ifE (orE refNamed (fn FnStartsWith [partOf 70 Ref, txt "/"])) (partOf 70 Ref) merged) ] )

------------------------------------------------------------------------------------------------------------------------
-- remove_dot_segments of the target step's `input` (column 83)

ascBy : E -> List1 (OrderItem 2)
ascBy k = MkOrderItem k SortAsc ::: []

descBy : E -> List1 (OrderItem 2)
descBy k = MkOrderItem k SortDesc ::: []

-- 13 segments: 130 t, 131 k (its ordinal)
-- 10 counted:  100 t, 101 k, 102 dot, 103 last, 104 plain (non-dot segments through here)
-- 11 moves:    110 k, 111 unit, 112 push, 113 n
-- 12 kept:     120 k, 121 unit, 122 kept

segments : FromItem 2
segments = FromUnnest (fn FnStringToArray [colOf 8 83, txt "/"] ::: []) (aliasOf 13) (FnColsOrdinal (columnOf 130 ::: []) (columnOf 131))

dotSegment : E -> E
dotSegment t = EInList t (txt "." ::: [txt ".."])

counted : FromItem 2
counted = FromSubquery NonLateral (selectOf
  ( (100, colOf 13 130)
  ::: [ (101, colOf 13 131)
      , (102, dotSegment (colOf 13 130))
      , (103, eqE (ECoalesce (ERunningBefore RunCount [] (descBy (colOf 13 131))) (num 0)) (num 0))
      , (104, ERunning (RunSum (ifE (dotSegment (colOf 13 130)) (num 0) (num 1))) [] (ascBy (colOf 13 131))) ] )
  [segments]) (aliasOf 10)

moves : FromItem 2
moves =
  let t = colOf 10 100
      k = colOf 10 101
      dot = colOf 10 102
      lead = eqE (colOf 10 104) (ifE dot (num 0) (num 1))
      push = ECase ((notE dot, num 1) ::: [(lead, num 0), (colOf 10 103, num 1)]) (num 0)
      pop = ifE (andE (notE lead) (eqE t (txt ".."))) (num 1) (num 0) in
  FromSubquery NonLateral (selectOf
    ( (110, k)
    ::: [ (111, ECase ((lead, t) ::: [(dot, txt "/")]) (txt "/" ++. t))
        , (112, push)
        , (113, ERunning (RunSum (EBinOp OpSub push pop)) [] (ascBy k)) ] )
    [counted]) (aliasOf 11)

keptUnits : FromItem 2
keptUnits =
  let push = colOf 11 112
      neg = EUnOp OpNeg (colOf 11 113)
      laterLeast = ERunningBefore (RunMax (EUnOp OpNeg (EBinOp OpSub (colOf 11 113) push))) [] (descBy (colOf 11 110)) in
  FromSubquery NonLateral (selectOf
    ( (120, colOf 11 110)
    ::: [ (121, colOf 11 111)
        , (122, andE (eqE push (num 1)) (EBinOp OpLte (ECoalesce laterLeast neg) neg)) ] )
    [moves]) (aliasOf 12)

walkedPath : FromItem 2
walkedPath = FromSubquery Lateral (selectOf
  ((90, fn FnArrayToString
          [ ECoalesce (EAggNullable (AggUnary AggArray AggAll (ifE (colOf 12 122) (colOf 12 121) (txt "")) [MkOrderItem (colOf 12 120) SortAsc]))
              (ELit (LitEmptyArray (TyBuiltin TText)))
          , txt "" ]) ::: [])
  [keptUnits]) (aliasOf 9)

||| resolve_reference's body: the target, recomposed (§5.3), over `$1` the base and `$2` the reference.
export
resolveReferenceBody : SelectStmt 2
resolveReferenceBody =
  let kept = colOf 8 82
      query = ifE (andE kept (unstatedE (partOf 22 Ref))) (partOf 22 Base) (partOf 22 Ref)
      resolved = colOf 8 80 ++. colOf 8 81 ++. ifE kept (partOf 70 Base) (colOf 9 90) ++. query ++. colOf 1 12 in
  MkSelectStmt []
    (BodySingle (MkSelectCore SelectAll (SelectExpr resolved DerivedLabel ::: [])
      [fragments, queries, colons, schemes, afters, authorities, paths, targets, walkedPath] NoWhere [] NoHaving))
    [] NoLimit NoOffset
