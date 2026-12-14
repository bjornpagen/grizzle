||| STUB (never land; the approved contract of a2c4c26122bdfd949): the parts of N-SCHEMA's frozen Check.Catalogue signature (evidence/N-SCHEMA/cut/Catalogue.sig.idr)
||| that N-COMPUTED's cut reads, with holes for bodies, so the cut type-checks against the exact shapes.
module Grizzle.Check.Catalogue

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Logical.Expr
import Grizzle.Logical.Tuple
import Grizzle.Logical.Computed
import Grizzle.Check.Schema.Computed

%default total

export
data CheckedSchema : Type where

export
data Decl : (s : CheckedSchema) -> DeclKind -> Type where

export declName : Decl s k -> QualName
declName = ?stub_declName

public export
data ByteBound = NoByteBound | AtMostBytes Nat

export data Column : (s : CheckedSchema) -> Decl s DeclRelation -> Type where

export columnName : Column s r -> String
columnName = ?stub_columnName
export columnType : Column s r -> ScalarTy
columnType = ?stub_columnType
export columns : (r : Decl s DeclRelation) -> NonEmpty (Column s r)
columns = ?stub_columns
export column : (r : Decl s DeclRelation) -> String -> Lookup (Column s r)
column = ?stub_column
export heading : Decl s DeclRelation -> Heading
heading = ?stub_heading

export storedHeading : (s : CheckedSchema) -> Decl s DeclRelation -> Heading
storedHeading = ?stub_storedHeading

public export
ComputedTerm : (s : CheckedSchema) -> Decl s DeclRelation -> ScalarTy -> Type
ComputedTerm s r t = RowTerm (storedHeading s r) t

public export
data PositionOrder : (s : CheckedSchema) -> Decl s DeclRelation -> Type where
  Unordered : PositionOrder s r
  OrderedBy : Column s r -> PositionOrder s r

public export
record PositionSpec (s : CheckedSchema) (r : Decl s DeclRelation) where
  constructor MkPositionSpec
  group : NonEmpty (Column s r)
  order : PositionOrder s r

public export
data ColumnRole : (s : CheckedSchema) -> (r : Decl s DeclRelation) -> ScalarTy -> Type where
  ByCaller : ColumnRole s r t
  AtTransactionTime : ColumnRole s r TyTimestamp
  Computed : ComputedTerm s r t -> ColumnRole s r t
  Position : PositionSpec s r -> ColumnRole s r TyNatural

export columnRole : (c : Column s r) -> ColumnRole s r (columnType c)
columnRole = ?stub_columnRole

export data KeyEntry : (s : CheckedSchema) -> Decl s DeclRelation -> Type where
export keyColumns : KeyEntry s r -> NonEmpty (Column s r)
keyColumns = ?stub_keyColumns
export keys : (r : Decl s DeclRelation) -> NonEmpty (KeyEntry s r)
keys = ?stub_keys
