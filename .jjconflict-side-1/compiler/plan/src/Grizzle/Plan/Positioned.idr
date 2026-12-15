module Grizzle.Plan.Positioned

-- A positioned page's rank index (Sql.Rank), read off its read: the one relation its one region reads, the columns
-- its scope binds by equality and its order's columns, one direction. A read that is not exactly that is refused here
-- at its page (PositionedUnbounded): its position could be found only by reading the rows before it.

import Data.List
import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.PgAxiom
import Grizzle.Name
import Grizzle.Refusal
import Grizzle.Json
import Grizzle.Sql.Ast
import Grizzle.Sql.Rank
import Grizzle.Sql.RankName
import Grizzle.Scalar.Sql
import Grizzle.Logical.Rel
import Grizzle.Logical.Sql
import Grizzle.Schema.Env
import Grizzle.Check.Catalogue
import Grizzle.Analysis.Closure

%default total

||| A positioned page's rank index as its read demands it: the relation its one region reads, the columns its scope binds
||| by equality (positions in the relation's heading, ascending) and its order's columns (positions, in order), all in
||| one direction.
public export
record RankDemand where
  constructor MkRankDemand
  relation : QualName
  scope : List Nat
  order : List1 Nat
  direction : Direction

refuse : JsonPath -> PositionedFault -> Outcome a
refuse at f = Refused (MkNonEmpty (MkRefusal (InDescription at) (PositionedUnbounded f)) [])

-- The order's keys as columns of the one atom in one direction, or none where a key is computed or the directions
-- differ.
columnKeys : List WantedKey -> Lookup (List1 Nat, Direction)
columnKeys (ColumnKey _ c _ d :: ks) = mapLookup (\cs => (cast c ::: cs, d)) (rest d ks)
  where
    same : Direction -> Direction -> Bool
    same Asc Asc = True
    same Desc Desc = True
    same _ _ = False
    rest : Direction -> List WantedKey -> Lookup (List Nat)
    rest _ [] = Found []
    rest d (ColumnKey _ c' _ e :: more) = if same d e then mapLookup (cast c' ::) (rest d more) else Missing
    rest _ _ = Missing
columnKeys _ = Missing

||| The rank index a positioned page's read demands (its root term, optimized), or its refusal at the page `at`: a read
||| of more than one region (a test, a let) or of more than one atom, of a relation no table holds, or ordered by other
||| than its relation's columns in one direction.
export
rankDemandOf : JsonPath -> Rel {r} [] [] h -> Outcome RankDemand
rankDemandOf at rg = andThen (decompose rg) (\rs => case rs.regions of
  [e] => case (e.closure, e.want) of
    (Consistent facts, Wants ks) => case atomsOf facts of
      [a] => case (atomOf a).atomSource of
        Table q => case columnKeys ks of
          Found (order, d) => Done (MkRankDemand q (sort (map cast (fixedColumns facts [] a))) order d)
          Missing => refuse at PositionedOrderOffRelation
        Derived _ => refuse at PositionedOverComputed
        _ => refuse at PositionedJoin
      _ => refuse at PositionedJoin
    (Consistent _, WantUnplanned _) => refuse at PositionedOrderOffRelation
    (EmptyRegion _, _) => refuse at PositionedResidual
  _ => refuse at PositionedResidual)

-- A column's widest datum and its alignment, as an index entry holds it: a fixed-width type's own, a byte-bounded
-- value's bound with its varlena header, and any other the widest entry a B-tree holds (BTMaxItemSize), which bounds
-- every key column.
datumOf : ScalarTy r -> ByteBound -> (Nat, DatumAlign)
datumOf TyBool _ = (1, DatumAlign1)
datumOf TyInt2 _ = (2, DatumAlign2)
datumOf TyInt4 _ = (4, DatumAlign4)
datumOf TyInt8 _ = (8, DatumAlign8)
datumOf TyNatural _ = (8, DatumAlign8)
datumOf TyFloat4 _ = (4, DatumAlign4)
datumOf TyFloat8 _ = (8, DatumAlign8)
datumOf TyMoney _ = (8, DatumAlign8)
datumOf TyDate _ = (4, DatumAlign4)
datumOf TyTimestamp _ = (8, DatumAlign8)
datumOf TyUuid _ = (16, DatumAlign1)
datumOf _ (AtMostBytes n) = (n + 4, DatumAlign4)
datumOf _ NoByteBound = (cast pgBtreeMaxItemBytes, DatumAlign4)

-- One column of a relation as a rank index holds it.
rankColumn : (cs : CheckedSchema) -> CatalogRender (rosterOf (envOf cs)) -> {0 rel : Decl (envOf cs) KRelation} -> Column cs rel -> RankColumn
rankColumn cs cr c =
  let (b, al) = datumOf (columnType cs c) (columnBytes cs c)
  in MkRankColumn (cr.catAttribute (Authored (columnName cs c))) (sqlTypeOf cr.catSpell cr.sqlNames (columnType cs c)) b al

||| A demanded rank index's shape: its relation's table and columns as the catalogue spells them, named in the
||| installation's internals schema.
export
rankShapeOf : JsonPath -> (cs : CheckedSchema) -> CatalogRender (rosterOf (envOf cs)) -> RankDemand -> Outcome RankShape
rankShapeOf at cs cr d = case relationNamed cs d.relation of
  Missing => Internal (MkIce InPlanCatalogue (Missed (LookupDecl (MkDeclPath DeclRelation d.relation))))
  Found rel =>
    let cols = map (rankColumn cs cr) (neToList (columns cs rel))
    in case (traverseL (\p => indexList p cols) d.scope, traverseL (\p => indexList p cols) (forget d.order)) of
         (Found scope, Found (o :: os)) => Done (rankShape cr.sqlNames.root (cr.catTable d.relation) scope (o ::: os))
         _ => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectRelation d.relation)))
  where
    traverseL : (a -> Lookup b) -> List a -> Lookup (List b)
    traverseL _ [] = Found []
    traverseL f (x :: xs) = case f x of
      Found y => mapLookup (y ::) (traverseL f xs)
      Missing => Missing

||| A rank index's Select of a page's direction.
export
rankDirection : Direction -> SortDir
rankDirection Asc = SortAsc
rankDirection Desc = SortDesc
