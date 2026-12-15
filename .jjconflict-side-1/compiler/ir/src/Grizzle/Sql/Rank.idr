module Grizzle.Sql.Rank

-- A rank index: grizzle's order-statistic access structure over one table's rows in one order within each scope (the
-- columns a positioned page binds by equality), so the row at any position is found in O(log n) and kept in O(log n)
-- per changed row (Plan.Catalogue's positioned page; Ddl.Rank's objects; Sql.Print's rank bodies).
--
-- Its node table holds, for each scope, levels of nodes. A node covers the keys from its fence (`lo`, its order
-- columns) up to the next fence of its level, and counts the table's rows there. Every fence of a level is a fence of
-- the level below (fences nest), so a node's children are the nodes one level down whose fences fall in its range, and
-- its count is theirs summed; the leftmost node of every level has one fence, at or below every key. No pointer is
-- stored: a node is its range, so a split is one new fence and a merge one deleted node.
--
-- Its bound, by construction: a leaf holds at most `leaf` rows and a node at most `fan` children (both one B-tree page
-- of their entries), and the top level at most `fan` nodes, so the row at a position is found reading at most
-- `fan + 1` nodes a level and `leaf` entries of the table's order index, and each changed row updates one node a level
-- (a split reads at most a node's `leaf` rows or `fan` children once).

import Data.List
import Data.List1
import Data.Nat
import Grizzle.Base.Prelude
import Grizzle.PgAxiom
import Grizzle.Name
import Grizzle.Sql.Ast

%default total

||| The most bytes a column's datum takes and its alignment, as a B-tree entry or a heap row holds it.
public export
data DatumAlign = DatumAlign1 | DatumAlign2 | DatumAlign4 | DatumAlign8

||| The most padding a datum of the alignment takes before it.
export
alignPadding : DatumAlign -> Nat
alignPadding DatumAlign1 = 0
alignPadding DatumAlign2 = 1
alignPadding DatumAlign4 = 3
alignPadding DatumAlign8 = 7

||| One column of a rank index: the table's column, its type, and its widest datum (a text or bytes column its byte
||| bound with its varlena header, so an entry of the column is sized by the schema, never by its data).
public export
record RankColumn where
  constructor MkRankColumn
  name : SqlIdent
  type : SqlType
  bytes : Nat
  align : DatumAlign

||| How many rows a leaf holds and how many children a node holds before it splits: each the entries one B-tree page
||| of 8 KiB holds (the table's order index entry for a leaf, the node table's key entry for a node), at least three by
||| BTMaxItemSize's own design (three of its largest entries fit a page), so a split leaves two nodes of at least one.
public export
record RankCaps where
  constructor MkRankCaps
  leaf : Nat
  fan : Nat

||| A rank index: the table it ranks, its node table, its scope's columns (none: the whole table is one scope), the
||| order's columns ascending (a key of the table among them, so the order is total and a position names one row), and
||| its caps.
public export
record RankShape where
  constructor MkRankShape
  table : QualIdent
  nodes : QualIdent
  scope : List RankColumn
  order : List1 RankColumn
  caps : RankCaps

||| A rank index's functions: keeping it as a row is added and removed (Insert, Delete: one node a level, top down,
||| each locked, then the splits a passed cap asks), the row at a position in an order's direction (Select), and a
||| write's whole upkeep (Apply, calling Insert and Delete by name: its removed and added rows, each the scope's then the order's
||| columns as arrays, merged in key order so every writer locks nodes in one order).
public export
data RankFn : Type where
  RankInsert : RankFn
  RankDelete : RankFn
  RankSelect : SortDir -> RankFn
  RankApply : (insert : QualIdent) -> (delete : QualIdent) -> RankFn

export
rankFnTag : RankFn -> Nat
rankFnTag RankInsert = 0
rankFnTag RankDelete = 1
rankFnTag (RankSelect SortAsc) = 2
rankFnTag (RankSelect SortDesc) = 3
rankFnTag (RankApply _ _) = 4

export
Eq RankFn where
  a == b = rankFnTag a == rankFnTag b

||| A column's entry bytes on a page, MAXALIGNed, after an 8-byte header (an index tuple's IndexTupleData, or the
||| heap tuple header's 23 bytes rounded to 24 for a heap row): each datum after its alignment's worst padding.
entryWith : Nat -> List RankColumn -> Nat
entryWith header cols =
  let raw = header + sum (map (\c => c.bytes + alignPadding c.align) cols)
      r = the Nat (cast (mod (natToInteger raw) 8))
  in if r == 0 then raw else raw + minus 8 r

||| The bytes a B-tree page holds for entries: BLCKSZ less the page header (SizeOfPageHeaderData, 24) and the B-tree
||| special space (BTPageOpaqueData, 16).
btreeUsable : Nat
btreeUsable = minus (minus (cast pgBlockSize) 24) 16

||| How many entries of `bytes` one B-tree page holds, each with its line pointer (ItemIdData, 4 bytes).
perPage : Nat -> Nat
perPage bytes = cast (div (natToInteger btreeUsable) (natToInteger bytes + 4))

||| The level and count columns' datums in a node's key and row.
levelDatum, countDatum : (Nat, DatumAlign)
levelDatum = (2, DatumAlign2)
countDatum = (8, DatumAlign8)

||| A rank index's caps from its columns: a leaf the entries of the table's order index (its scope then its order) one
||| page holds, a node the entries of the node table's key (its scope, its level, its fence).
export
rankCaps : List RankColumn -> List1 RankColumn -> RankCaps
rankCaps scope order =
  let base = entryWith (cast pgIndexTupleHeaderBytes) (scope ++ forget order)
      node = entryWith (cast pgIndexTupleHeaderBytes) (scope ++ forget order) + fst levelDatum + alignPadding (snd levelDatum)
  in MkRankCaps (perPage base) (perPage node)

||| How many rows of a leaf, or children of a node, the fill groups: half its cap, at least two, so each level of the
||| fill holds at most half the nodes of the level below and the tree has a top.
export
fillGroup : Nat -> Nat
fillGroup c = let h = the Nat (cast (div (natToInteger c) 2)) in if h < 2 then 2 else h

||| The node table's fillfactor: room for one more version of its widest row on every page, so a count's update is a
||| heap-only tuple (its key does not change, and its page holds the new version), never a new index entry: 100 less
||| the row's share of the page, at least PostgreSQL's least (HEAP_MIN_FILLFACTOR, 10).
export
nodeFillFactor : RankShape -> Nat
nodeFillFactor sh =
  let row = entryWith 24 (sh.scope ++ forget sh.order) + fst levelDatum + alignPadding (snd levelDatum)
                + fst countDatum + alignPadding (snd countDatum) + 4
      page = cast pgBlockSize
      keep = minus 100 (the Nat (cast (div (natToInteger (row * 100 + minus page 1)) (natToInteger page))))
  in if keep < 10 then 10 else keep

||| The fill's levels, each with the rows its nodes group and the rows a scope must hold past for the level to stand:
||| level 0 always, then each level whose level below holds more than `fan` nodes, until a group passes int8 (no
||| table holds that many rows).
export
fillLevels : RankCaps -> List (Nat, Integer, Integer)
fillLevels caps = go 0 (natToInteger (fillGroup caps.leaf)) 0 64
  where
    limit : Integer
    limit = 9223372036854775807
    go : Nat -> Integer -> Integer -> Nat -> List (Nat, Integer, Integer)
    go _ _ _ Z = []
    go l g past (S fuel) =
      if g > limit || past > limit then []
        else (l, g, past) :: go (S l) (g * natToInteger (fillGroup caps.fan)) (g * natToInteger caps.fan) fuel

||| 0, 1, … n - 1: a rank function's parameters' and locals' places.
export
placesBelow : Nat -> List Nat
placesBelow n = go n []
  where
    go : Nat -> List Nat -> List Nat
    go Z acc = acc
    go (S k) acc = go k (k :: acc)
