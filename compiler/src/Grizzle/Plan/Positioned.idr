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
import Grizzle.Check.Schema.KeySize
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

-- A column's widest datum and alignment, by the one sizing a key's is (Check.Schema.KeySize.scalarTyDatum), a
-- refinement at its base, a sum as its cell: a column no key could hold is the planner's error, the order's index holding it already.
datumOf : (cs : CheckedSchema) -> ScalarTy (rosterOf (envOf cs)) -> ByteBound -> Outcome (Nat, Align)
datumOf cs ty bytes = case sized (S (sumCount cs)) ty bytes of
  Datum b al => Done (b, al)
  _ => Internal (MkIce InPlanCatalogue (Unadmitted (AdmittedWidth MColumn WholeInstallation)))
  where
    based : ScalarTy (rosterOf (envOf cs)) -> ScalarTy (rosterOf (envOf cs))
    based (TyRefinement sl) = refinementBaseTy cs (MkDecl sl)
    based t = t
    -- a sum's cell by its arms' fields, each sized the same way; `fuel` bounds the sums nested in its arms (the
    -- checker refuses a sum holding itself)
    sized : Nat -> ScalarTy (rosterOf (envOf cs)) -> ByteBound -> KeyDatum
    sized Z _ _ = Unresolved
    sized (S k) t b = scalarTyDatum (\sl => cellOf (map (map (\f => sized k f.ty f.bytes)) (sumArmTypes cs (MkDecl sl)))) (based t) b

-- One column of a relation as a rank index holds it.
rankColumn : (cs : CheckedSchema) -> CatalogRender (rosterOf (envOf cs)) -> {0 rel : Decl (envOf cs) KRelation} -> Column cs rel -> Outcome RankColumn
rankColumn cs cr c =
  mapOutcome (\(b, al) => MkRankColumn (cr.catAttribute (Authored (columnName cs c))) (sqlTypeOf cr.catSpell cr.sqlNames (columnType cs c)) b al) (datumOf cs (columnType cs c) (columnBytes cs c))

||| A demanded rank index's shape: its relation's table and columns as the catalogue spells them, named in the
||| installation's internals schema.
export
rankShapeOf : JsonPath -> (cs : CheckedSchema) -> CatalogRender (rosterOf (envOf cs)) -> RankDemand -> Outcome RankShape
rankShapeOf at cs cr d = case relationNamed cs d.relation of
  Missing => Internal (MkIce InPlanCatalogue (Missed (LookupDecl (MkDeclPath DeclRelation d.relation))))
  Found rel => case identName d.relation.schema.schemaText of
    NotIdentName _ => Internal (MkIce InPlanCatalogue (Unadmitted (AdmittedName (SubjectRelation d.relation))))
    IsIdentName logicalLayer =>
      -- only the scope's and the order's columns are sized: the rank holds no other
      let cols = neToList (columns cs rel)
          logicalQual = spellIn (UserSchema logicalLayer) (UserRelation (declIdent (envOf cs) rel)) in
      case (traverseL (\p => indexList p cols) d.scope, traverseL (\p => indexList p cols) (forget d.order)) of
           (Found scope, Found (o :: os)) =>
             andThen (gatherAll (rankColumn cs cr) scope) $ \sc =>
             andThen (gatherAll (rankColumn cs cr) (o :: os)) $ \ord =>
             case ord of
               (x :: xs) => Done (rankShape cr.sqlNames.root logicalQual (cr.catTable d.relation) sc (x ::: xs))
               [] => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectRelation d.relation)))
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
