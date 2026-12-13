||| Every statement kind a migration may run, in PostgreSQL's words, each with a distinct number, enumerated once
||| (`allDdlOpKinds`, proved complete), so the lock and rewrite table (Migrate.Axioms) and its probes
||| (Migrate.Probes) are total over one closed list.
module Grizzle.Migrate.Kinds

import Grizzle.Base.Prelude

%default total

-- The statements

||| How an added column gets its value in the rows the table already holds.
public export
data AddColumnKind : Type where
  ||| `ADD COLUMN c t NOT NULL DEFAULT <constant>`, `t` a base type or a domain without constraints: the constant is
  ||| the attribute's missing value; no row is touched and NOT NULL needs no verification.
  MissingValueDefault : AddColumnKind
  ||| `GENERATED ALWAYS AS (...) VIRTUAL` without NOT NULL: no value stored and no row read; its NOT NULL is added
  ||| apart (`AddNotNull NotValid`, then `ValidateNotNull`).
  VirtualGenerated : AddColumnKind
  ||| `GENERATED ALWAYS AS (...) STORED`: the heap is rewritten.
  StoredGenerated : AddColumnKind

||| How a column's type changes.
public export
data ColumnTypeChange : Type where
  ||| A binary-coercible change that needs no rewrite (`varchar(n)` to `varchar(m)`, m >= n, or to `text`; a
  ||| wider `numeric` precision at the same scale).
  BinaryCoercible : ColumnTypeChange
  ||| Any other change: the heap is rewritten and every index on the column rebuilt.
  Rewritten : ColumnTypeChange

||| How a generated column's expression changes.
public export
data ExpressionChange : Type where
  ||| A virtual column: nothing stored, but NOT NULL (every grizzle column) is verified over every row.
  VirtualExpression : ExpressionChange
  ||| A stored column: the heap is rewritten.
  StoredExpression : ExpressionChange

||| Whether a constraint is added NOT VALID (checked for new rows only) or validated at once over every row.
public export
data Validation = NotValid | Validated

||| Every statement kind a migration may run, in PostgreSQL's words. A statement outside this list cannot be emitted:
||| there is no constructor for it.
public export
data DdlOpKind
  = CreateTable
  | DropTable
  | RenameTable
  | SetSchema
  | AddColumn AddColumnKind
  | DropColumn
  | RenameColumn
  | AlterColumnType ColumnTypeChange
  | SetDefault
  | DropDefault
  | SetExpression ExpressionChange
  | AddCheck Validation
  | AddForeignKey Validation
  | ValidateCheck
  | ValidateForeignKey
  | AddNotNull Validation
  | ValidateNotNull
  | AddUniqueUsingIndex
  | AddPrimaryKeyUsingIndex
  | AddKeyBuildingIndex
  | DropConstraint
  | DropForeignKey
  | RenameConstraint
  | CreateIndex
  | CreateIndexConcurrently
  | DropIndex
  | DropIndexConcurrently
  | RenameIndex
  | CreateTrigger
  | DropTrigger
  | EnableRowSecurity
  | DisableRowSecurity
  | ForceRowSecurity
  | CreatePolicy
  | AlterPolicy
  | DropPolicy
  | GrantOnTable
  | RevokeOnTable
  | GrantOnSchema
  | RevokeOnSchema
  | CreateView
  | ReplaceView
  | DropView
  | CreateDomain
  | DropDomain
  | AddDomainCheck Validation
  | ValidateDomainCheck
  | DropDomainCheck
  | CreateCompositeType
  | DropCompositeType
  | CreateFunction
  | ReplaceFunction
  | DropFunction
  | GrantOnFunction
  | RevokeOnFunction
  | CreateSchema
  | DropSchema
  | CreateRole
  | AlterRole
  | DropRole
  | GrantMembership
  | RevokeMembership
  | CreatePublication
  | AlterPublication
  | DropPublication
  | UpdateRows
  | InsertSelect

||| A distinct number for every statement kind (with its argument): 0, 1, ... in declaration order. Injective, by its
||| left inverse `fromOpNumber` (`fromOpNumberLeftInverse`), so `Eq` and `Ord` over it are equality and an order.
public export
ddlOpNumber : DdlOpKind -> Bits32
ddlOpNumber CreateTable                       = 0
ddlOpNumber DropTable                         = 1
ddlOpNumber RenameTable                       = 2
ddlOpNumber SetSchema                         = 3
ddlOpNumber (AddColumn MissingValueDefault)   = 4
ddlOpNumber (AddColumn VirtualGenerated)      = 5
ddlOpNumber (AddColumn StoredGenerated)       = 6
ddlOpNumber DropColumn                        = 7
ddlOpNumber RenameColumn                      = 8
ddlOpNumber (AlterColumnType BinaryCoercible) = 9
ddlOpNumber (AlterColumnType Rewritten)       = 10
ddlOpNumber SetDefault                        = 11
ddlOpNumber DropDefault                       = 12
ddlOpNumber (SetExpression VirtualExpression) = 13
ddlOpNumber (SetExpression StoredExpression)  = 14
ddlOpNumber (AddCheck NotValid)               = 15
ddlOpNumber (AddCheck Validated)              = 16
ddlOpNumber (AddForeignKey NotValid)          = 17
ddlOpNumber (AddForeignKey Validated)         = 18
ddlOpNumber ValidateCheck                     = 19
ddlOpNumber ValidateForeignKey                = 20
ddlOpNumber (AddNotNull NotValid)             = 21
ddlOpNumber (AddNotNull Validated)            = 22
ddlOpNumber ValidateNotNull                   = 23
ddlOpNumber AddUniqueUsingIndex               = 24
ddlOpNumber AddPrimaryKeyUsingIndex           = 25
ddlOpNumber AddKeyBuildingIndex               = 26
ddlOpNumber DropConstraint                    = 27
ddlOpNumber DropForeignKey                    = 28
ddlOpNumber RenameConstraint                  = 29
ddlOpNumber CreateIndex                       = 30
ddlOpNumber CreateIndexConcurrently           = 31
ddlOpNumber DropIndex                         = 32
ddlOpNumber DropIndexConcurrently             = 33
ddlOpNumber RenameIndex                       = 34
ddlOpNumber CreateTrigger                     = 35
ddlOpNumber DropTrigger                       = 36
ddlOpNumber EnableRowSecurity                 = 37
ddlOpNumber DisableRowSecurity                = 38
ddlOpNumber ForceRowSecurity                  = 39
ddlOpNumber CreatePolicy                      = 40
ddlOpNumber AlterPolicy                       = 41
ddlOpNumber DropPolicy                        = 42
ddlOpNumber GrantOnTable                      = 43
ddlOpNumber RevokeOnTable                     = 44
ddlOpNumber GrantOnSchema                     = 45
ddlOpNumber RevokeOnSchema                    = 46
ddlOpNumber CreateView                        = 47
ddlOpNumber ReplaceView                       = 48
ddlOpNumber DropView                          = 49
ddlOpNumber CreateDomain                      = 50
ddlOpNumber DropDomain                        = 51
ddlOpNumber (AddDomainCheck NotValid)         = 52
ddlOpNumber (AddDomainCheck Validated)        = 53
ddlOpNumber ValidateDomainCheck               = 54
ddlOpNumber DropDomainCheck                   = 55
ddlOpNumber CreateCompositeType               = 56
ddlOpNumber DropCompositeType                 = 57
ddlOpNumber CreateFunction                    = 58
ddlOpNumber ReplaceFunction                   = 59
ddlOpNumber DropFunction                      = 60
ddlOpNumber GrantOnFunction                   = 61
ddlOpNumber RevokeOnFunction                  = 62
ddlOpNumber CreateSchema                      = 63
ddlOpNumber DropSchema                        = 64
ddlOpNumber CreateRole                        = 65
ddlOpNumber AlterRole                         = 66
ddlOpNumber DropRole                          = 67
ddlOpNumber GrantMembership                   = 68
ddlOpNumber RevokeMembership                  = 69
ddlOpNumber CreatePublication                 = 70
ddlOpNumber AlterPublication                  = 71
ddlOpNumber DropPublication                   = 72
ddlOpNumber UpdateRows                        = 73
ddlOpNumber InsertSelect                      = 74

||| The statement kind of a number, the inverse of `ddlOpNumber`.
public export
fromOpNumber : Bits32 -> Lookup DdlOpKind
fromOpNumber 0 = Found CreateTable
fromOpNumber 1 = Found DropTable
fromOpNumber 2 = Found RenameTable
fromOpNumber 3 = Found SetSchema
fromOpNumber 4 = Found (AddColumn MissingValueDefault)
fromOpNumber 5 = Found (AddColumn VirtualGenerated)
fromOpNumber 6 = Found (AddColumn StoredGenerated)
fromOpNumber 7 = Found DropColumn
fromOpNumber 8 = Found RenameColumn
fromOpNumber 9 = Found (AlterColumnType BinaryCoercible)
fromOpNumber 10 = Found (AlterColumnType Rewritten)
fromOpNumber 11 = Found SetDefault
fromOpNumber 12 = Found DropDefault
fromOpNumber 13 = Found (SetExpression VirtualExpression)
fromOpNumber 14 = Found (SetExpression StoredExpression)
fromOpNumber 15 = Found (AddCheck NotValid)
fromOpNumber 16 = Found (AddCheck Validated)
fromOpNumber 17 = Found (AddForeignKey NotValid)
fromOpNumber 18 = Found (AddForeignKey Validated)
fromOpNumber 19 = Found ValidateCheck
fromOpNumber 20 = Found ValidateForeignKey
fromOpNumber 21 = Found (AddNotNull NotValid)
fromOpNumber 22 = Found (AddNotNull Validated)
fromOpNumber 23 = Found ValidateNotNull
fromOpNumber 24 = Found AddUniqueUsingIndex
fromOpNumber 25 = Found AddPrimaryKeyUsingIndex
fromOpNumber 26 = Found AddKeyBuildingIndex
fromOpNumber 27 = Found DropConstraint
fromOpNumber 28 = Found DropForeignKey
fromOpNumber 29 = Found RenameConstraint
fromOpNumber 30 = Found CreateIndex
fromOpNumber 31 = Found CreateIndexConcurrently
fromOpNumber 32 = Found DropIndex
fromOpNumber 33 = Found DropIndexConcurrently
fromOpNumber 34 = Found RenameIndex
fromOpNumber 35 = Found CreateTrigger
fromOpNumber 36 = Found DropTrigger
fromOpNumber 37 = Found EnableRowSecurity
fromOpNumber 38 = Found DisableRowSecurity
fromOpNumber 39 = Found ForceRowSecurity
fromOpNumber 40 = Found CreatePolicy
fromOpNumber 41 = Found AlterPolicy
fromOpNumber 42 = Found DropPolicy
fromOpNumber 43 = Found GrantOnTable
fromOpNumber 44 = Found RevokeOnTable
fromOpNumber 45 = Found GrantOnSchema
fromOpNumber 46 = Found RevokeOnSchema
fromOpNumber 47 = Found CreateView
fromOpNumber 48 = Found ReplaceView
fromOpNumber 49 = Found DropView
fromOpNumber 50 = Found CreateDomain
fromOpNumber 51 = Found DropDomain
fromOpNumber 52 = Found (AddDomainCheck NotValid)
fromOpNumber 53 = Found (AddDomainCheck Validated)
fromOpNumber 54 = Found ValidateDomainCheck
fromOpNumber 55 = Found DropDomainCheck
fromOpNumber 56 = Found CreateCompositeType
fromOpNumber 57 = Found DropCompositeType
fromOpNumber 58 = Found CreateFunction
fromOpNumber 59 = Found ReplaceFunction
fromOpNumber 60 = Found DropFunction
fromOpNumber 61 = Found GrantOnFunction
fromOpNumber 62 = Found RevokeOnFunction
fromOpNumber 63 = Found CreateSchema
fromOpNumber 64 = Found DropSchema
fromOpNumber 65 = Found CreateRole
fromOpNumber 66 = Found AlterRole
fromOpNumber 67 = Found DropRole
fromOpNumber 68 = Found GrantMembership
fromOpNumber 69 = Found RevokeMembership
fromOpNumber 70 = Found CreatePublication
fromOpNumber 71 = Found AlterPublication
fromOpNumber 72 = Found DropPublication
fromOpNumber 73 = Found UpdateRows
fromOpNumber 74 = Found InsertSelect
fromOpNumber _ = Missing

||| `fromOpNumber` undoes `ddlOpNumber`, so no two kinds share a number.
export
0 fromOpNumberLeftInverse : (k : DdlOpKind) -> fromOpNumber (ddlOpNumber k) = Found k
fromOpNumberLeftInverse CreateTable                       = Refl
fromOpNumberLeftInverse DropTable                         = Refl
fromOpNumberLeftInverse RenameTable                       = Refl
fromOpNumberLeftInverse SetSchema                         = Refl
fromOpNumberLeftInverse (AddColumn MissingValueDefault)   = Refl
fromOpNumberLeftInverse (AddColumn VirtualGenerated)      = Refl
fromOpNumberLeftInverse (AddColumn StoredGenerated)       = Refl
fromOpNumberLeftInverse DropColumn                        = Refl
fromOpNumberLeftInverse RenameColumn                      = Refl
fromOpNumberLeftInverse (AlterColumnType BinaryCoercible) = Refl
fromOpNumberLeftInverse (AlterColumnType Rewritten)       = Refl
fromOpNumberLeftInverse SetDefault                        = Refl
fromOpNumberLeftInverse DropDefault                       = Refl
fromOpNumberLeftInverse (SetExpression VirtualExpression) = Refl
fromOpNumberLeftInverse (SetExpression StoredExpression)  = Refl
fromOpNumberLeftInverse (AddCheck NotValid)               = Refl
fromOpNumberLeftInverse (AddCheck Validated)              = Refl
fromOpNumberLeftInverse (AddForeignKey NotValid)          = Refl
fromOpNumberLeftInverse (AddForeignKey Validated)         = Refl
fromOpNumberLeftInverse ValidateCheck                     = Refl
fromOpNumberLeftInverse ValidateForeignKey                = Refl
fromOpNumberLeftInverse (AddNotNull NotValid)             = Refl
fromOpNumberLeftInverse (AddNotNull Validated)            = Refl
fromOpNumberLeftInverse ValidateNotNull                   = Refl
fromOpNumberLeftInverse AddUniqueUsingIndex               = Refl
fromOpNumberLeftInverse AddPrimaryKeyUsingIndex           = Refl
fromOpNumberLeftInverse AddKeyBuildingIndex               = Refl
fromOpNumberLeftInverse DropConstraint                    = Refl
fromOpNumberLeftInverse DropForeignKey                    = Refl
fromOpNumberLeftInverse RenameConstraint                  = Refl
fromOpNumberLeftInverse CreateIndex                       = Refl
fromOpNumberLeftInverse CreateIndexConcurrently           = Refl
fromOpNumberLeftInverse DropIndex                         = Refl
fromOpNumberLeftInverse DropIndexConcurrently             = Refl
fromOpNumberLeftInverse RenameIndex                       = Refl
fromOpNumberLeftInverse CreateTrigger                     = Refl
fromOpNumberLeftInverse DropTrigger                       = Refl
fromOpNumberLeftInverse EnableRowSecurity                 = Refl
fromOpNumberLeftInverse DisableRowSecurity                = Refl
fromOpNumberLeftInverse ForceRowSecurity                  = Refl
fromOpNumberLeftInverse CreatePolicy                      = Refl
fromOpNumberLeftInverse AlterPolicy                       = Refl
fromOpNumberLeftInverse DropPolicy                        = Refl
fromOpNumberLeftInverse GrantOnTable                      = Refl
fromOpNumberLeftInverse RevokeOnTable                     = Refl
fromOpNumberLeftInverse GrantOnSchema                     = Refl
fromOpNumberLeftInverse RevokeOnSchema                    = Refl
fromOpNumberLeftInverse CreateView                        = Refl
fromOpNumberLeftInverse ReplaceView                       = Refl
fromOpNumberLeftInverse DropView                          = Refl
fromOpNumberLeftInverse CreateDomain                      = Refl
fromOpNumberLeftInverse DropDomain                        = Refl
fromOpNumberLeftInverse (AddDomainCheck NotValid)         = Refl
fromOpNumberLeftInverse (AddDomainCheck Validated)        = Refl
fromOpNumberLeftInverse ValidateDomainCheck               = Refl
fromOpNumberLeftInverse DropDomainCheck                   = Refl
fromOpNumberLeftInverse CreateCompositeType               = Refl
fromOpNumberLeftInverse DropCompositeType                 = Refl
fromOpNumberLeftInverse CreateFunction                    = Refl
fromOpNumberLeftInverse ReplaceFunction                   = Refl
fromOpNumberLeftInverse DropFunction                      = Refl
fromOpNumberLeftInverse GrantOnFunction                   = Refl
fromOpNumberLeftInverse RevokeOnFunction                  = Refl
fromOpNumberLeftInverse CreateSchema                      = Refl
fromOpNumberLeftInverse DropSchema                        = Refl
fromOpNumberLeftInverse CreateRole                        = Refl
fromOpNumberLeftInverse AlterRole                         = Refl
fromOpNumberLeftInverse DropRole                          = Refl
fromOpNumberLeftInverse GrantMembership                   = Refl
fromOpNumberLeftInverse RevokeMembership                  = Refl
fromOpNumberLeftInverse CreatePublication                 = Refl
fromOpNumberLeftInverse AlterPublication                  = Refl
fromOpNumberLeftInverse DropPublication                   = Refl
fromOpNumberLeftInverse UpdateRows                        = Refl
fromOpNumberLeftInverse InsertSelect                      = Refl

public export
Eq DdlOpKind where
  a == b = ddlOpNumber a == ddlOpNumber b

public export
Ord DdlOpKind where
  compare a b = compare (ddlOpNumber a) (ddlOpNumber b)

||| Every statement kind, each once, in `ddlOpNumber` order.
public export
allDdlOpKinds : List DdlOpKind
allDdlOpKinds =
  [ CreateTable
  , DropTable
  , RenameTable
  , SetSchema
  , (AddColumn MissingValueDefault)
  , (AddColumn VirtualGenerated)
  , (AddColumn StoredGenerated)
  , DropColumn
  , RenameColumn
  , (AlterColumnType BinaryCoercible)
  , (AlterColumnType Rewritten)
  , SetDefault
  , DropDefault
  , (SetExpression VirtualExpression)
  , (SetExpression StoredExpression)
  , (AddCheck NotValid)
  , (AddCheck Validated)
  , (AddForeignKey NotValid)
  , (AddForeignKey Validated)
  , ValidateCheck
  , ValidateForeignKey
  , (AddNotNull NotValid)
  , (AddNotNull Validated)
  , ValidateNotNull
  , AddUniqueUsingIndex
  , AddPrimaryKeyUsingIndex
  , AddKeyBuildingIndex
  , DropConstraint
  , DropForeignKey
  , RenameConstraint
  , CreateIndex
  , CreateIndexConcurrently
  , DropIndex
  , DropIndexConcurrently
  , RenameIndex
  , CreateTrigger
  , DropTrigger
  , EnableRowSecurity
  , DisableRowSecurity
  , ForceRowSecurity
  , CreatePolicy
  , AlterPolicy
  , DropPolicy
  , GrantOnTable
  , RevokeOnTable
  , GrantOnSchema
  , RevokeOnSchema
  , CreateView
  , ReplaceView
  , DropView
  , CreateDomain
  , DropDomain
  , (AddDomainCheck NotValid)
  , (AddDomainCheck Validated)
  , ValidateDomainCheck
  , DropDomainCheck
  , CreateCompositeType
  , DropCompositeType
  , CreateFunction
  , ReplaceFunction
  , DropFunction
  , GrantOnFunction
  , RevokeOnFunction
  , CreateSchema
  , DropSchema
  , CreateRole
  , AlterRole
  , DropRole
  , GrantMembership
  , RevokeMembership
  , CreatePublication
  , AlterPublication
  , DropPublication
  , UpdateRows
  , InsertSelect ]

public export
memOp : DdlOpKind -> List DdlOpKind -> Bool
memOp _ []        = False
memOp k (x :: xs) = if ddlOpNumber k == ddlOpNumber x then True else memOp k xs

||| Every statement kind is in `allDdlOpKinds` (and, `ddlOpNumber` being injective, as itself), so a probe suite over
||| the list covers the whole table.
export
0 allDdlOpKindsComplete : (k : DdlOpKind) -> memOp k Kinds.allDdlOpKinds = True
allDdlOpKindsComplete CreateTable                       = Refl
allDdlOpKindsComplete DropTable                         = Refl
allDdlOpKindsComplete RenameTable                       = Refl
allDdlOpKindsComplete SetSchema                         = Refl
allDdlOpKindsComplete (AddColumn MissingValueDefault)   = Refl
allDdlOpKindsComplete (AddColumn VirtualGenerated)      = Refl
allDdlOpKindsComplete (AddColumn StoredGenerated)       = Refl
allDdlOpKindsComplete DropColumn                        = Refl
allDdlOpKindsComplete RenameColumn                      = Refl
allDdlOpKindsComplete (AlterColumnType BinaryCoercible) = Refl
allDdlOpKindsComplete (AlterColumnType Rewritten)       = Refl
allDdlOpKindsComplete SetDefault                        = Refl
allDdlOpKindsComplete DropDefault                       = Refl
allDdlOpKindsComplete (SetExpression VirtualExpression) = Refl
allDdlOpKindsComplete (SetExpression StoredExpression)  = Refl
allDdlOpKindsComplete (AddCheck NotValid)               = Refl
allDdlOpKindsComplete (AddCheck Validated)              = Refl
allDdlOpKindsComplete (AddForeignKey NotValid)          = Refl
allDdlOpKindsComplete (AddForeignKey Validated)         = Refl
allDdlOpKindsComplete ValidateCheck                     = Refl
allDdlOpKindsComplete ValidateForeignKey                = Refl
allDdlOpKindsComplete (AddNotNull NotValid)             = Refl
allDdlOpKindsComplete (AddNotNull Validated)            = Refl
allDdlOpKindsComplete ValidateNotNull                   = Refl
allDdlOpKindsComplete AddUniqueUsingIndex               = Refl
allDdlOpKindsComplete AddPrimaryKeyUsingIndex           = Refl
allDdlOpKindsComplete AddKeyBuildingIndex               = Refl
allDdlOpKindsComplete DropConstraint                    = Refl
allDdlOpKindsComplete DropForeignKey                    = Refl
allDdlOpKindsComplete RenameConstraint                  = Refl
allDdlOpKindsComplete CreateIndex                       = Refl
allDdlOpKindsComplete CreateIndexConcurrently           = Refl
allDdlOpKindsComplete DropIndex                         = Refl
allDdlOpKindsComplete DropIndexConcurrently             = Refl
allDdlOpKindsComplete RenameIndex                       = Refl
allDdlOpKindsComplete CreateTrigger                     = Refl
allDdlOpKindsComplete DropTrigger                       = Refl
allDdlOpKindsComplete EnableRowSecurity                 = Refl
allDdlOpKindsComplete DisableRowSecurity                = Refl
allDdlOpKindsComplete ForceRowSecurity                  = Refl
allDdlOpKindsComplete CreatePolicy                      = Refl
allDdlOpKindsComplete AlterPolicy                       = Refl
allDdlOpKindsComplete DropPolicy                        = Refl
allDdlOpKindsComplete GrantOnTable                      = Refl
allDdlOpKindsComplete RevokeOnTable                     = Refl
allDdlOpKindsComplete GrantOnSchema                     = Refl
allDdlOpKindsComplete RevokeOnSchema                    = Refl
allDdlOpKindsComplete CreateView                        = Refl
allDdlOpKindsComplete ReplaceView                       = Refl
allDdlOpKindsComplete DropView                          = Refl
allDdlOpKindsComplete CreateDomain                      = Refl
allDdlOpKindsComplete DropDomain                        = Refl
allDdlOpKindsComplete (AddDomainCheck NotValid)         = Refl
allDdlOpKindsComplete (AddDomainCheck Validated)        = Refl
allDdlOpKindsComplete ValidateDomainCheck               = Refl
allDdlOpKindsComplete DropDomainCheck                   = Refl
allDdlOpKindsComplete CreateCompositeType               = Refl
allDdlOpKindsComplete DropCompositeType                 = Refl
allDdlOpKindsComplete CreateFunction                    = Refl
allDdlOpKindsComplete ReplaceFunction                   = Refl
allDdlOpKindsComplete DropFunction                      = Refl
allDdlOpKindsComplete GrantOnFunction                   = Refl
allDdlOpKindsComplete RevokeOnFunction                  = Refl
allDdlOpKindsComplete CreateSchema                      = Refl
allDdlOpKindsComplete DropSchema                        = Refl
allDdlOpKindsComplete CreateRole                        = Refl
allDdlOpKindsComplete AlterRole                         = Refl
allDdlOpKindsComplete DropRole                          = Refl
allDdlOpKindsComplete GrantMembership                   = Refl
allDdlOpKindsComplete RevokeMembership                  = Refl
allDdlOpKindsComplete CreatePublication                 = Refl
allDdlOpKindsComplete AlterPublication                  = Refl
allDdlOpKindsComplete DropPublication                   = Refl
allDdlOpKindsComplete UpdateRows                        = Refl
allDdlOpKindsComplete InsertSelect                      = Refl

public export
ascending : List Bits32 -> Bool
ascending (a :: b :: rest) = if a < b then ascending (b :: rest) else False
ascending _ = True

||| The list holds each kind once: its numbers ascend strictly.
export
0 allDdlOpKindsDistinct : ascending (map Kinds.ddlOpNumber Kinds.allDdlOpKinds) = True
allDdlOpKindsDistinct = Refl
