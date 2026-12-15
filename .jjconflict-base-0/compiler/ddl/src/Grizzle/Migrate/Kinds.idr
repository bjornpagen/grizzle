||| Every statement kind a migration may run, in PostgreSQL's words, each with a distinct number, enumerated once
||| (`allDdlOpKinds`, proved complete), so the lock and rewrite table (Migrate.Axioms) and its probes
||| (Migrate.Probes) are total over one closed list.
module Grizzle.Migrate.Kinds

import Data.List.Elem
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
data Retyping : Type where
  ||| A binary-coercible change that needs no rewrite (`varchar(n)` to `varchar(m)`, m >= n, or to `text`; a
  ||| wider `numeric` precision at the same scale).
  BinaryCoercible : Retyping
  ||| Any other change: the heap is rewritten and every index on the column rebuilt.
  Rewritten : Retyping

||| How a generated column's expression changes.
public export
data GeneratedExpression : Type where
  ||| A virtual column: nothing stored, but NOT NULL (every grizzle column) is verified over every row.
  VirtualExpression : GeneratedExpression
  ||| A stored column: the heap is rewritten.
  StoredExpression : GeneratedExpression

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
  | AlterColumnType Retyping
  | SetDefault
  | DropDefault
  | SetExpression GeneratedExpression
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
  | UpdateRows
  | InsertSelect
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  | GrantOnDatabase
  | RevokeOnDatabase
  -- `CREATE SCHEMA IF NOT EXISTS` the database's extensions schema and `CREATE EXTENSION IF NOT EXISTS` each extension
  -- in it (Ddl.Alter InstallExtensions): database-wide, the first installation's, a no-op for every later one.
  | CreateExtension
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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
ddlOpNumber UpdateRows                        = 70
ddlOpNumber InsertSelect                      = 71
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
ddlOpNumber GrantOnDatabase                   = 72
ddlOpNumber RevokeOnDatabase                  = 73
ddlOpNumber CreateExtension                   = 74
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
ddlOpNumber GrantOnDatabase                   = 72
ddlOpNumber RevokeOnDatabase                  = 73
ddlOpNumber CreateExtension                   = 74
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
ddlOpNumber GrantOnDatabase                   = 72
ddlOpNumber RevokeOnDatabase                  = 73
ddlOpNumber CreateExtension                   = 74
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
ddlOpNumber GrantOnDatabase                   = 72
ddlOpNumber RevokeOnDatabase                  = 73
ddlOpNumber CreateExtension                   = 74
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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
fromOpNumber 70 = Found UpdateRows
fromOpNumber 71 = Found InsertSelect
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
fromOpNumber 72 = Found GrantOnDatabase
fromOpNumber 73 = Found RevokeOnDatabase
fromOpNumber 74 = Found CreateExtension
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
fromOpNumber 72 = Found GrantOnDatabase
fromOpNumber 73 = Found RevokeOnDatabase
fromOpNumber 74 = Found CreateExtension
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
fromOpNumber 72 = Found GrantOnDatabase
fromOpNumber 73 = Found RevokeOnDatabase
fromOpNumber 74 = Found CreateExtension
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
fromOpNumber 72 = Found GrantOnDatabase
fromOpNumber 73 = Found RevokeOnDatabase
fromOpNumber 74 = Found CreateExtension
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
fromOpNumberLeftInverse UpdateRows                        = Refl
fromOpNumberLeftInverse InsertSelect                      = Refl
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
fromOpNumberLeftInverse GrantOnDatabase                   = Refl
fromOpNumberLeftInverse RevokeOnDatabase                  = Refl
fromOpNumberLeftInverse CreateExtension                   = Refl
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
fromOpNumberLeftInverse GrantOnDatabase                   = Refl
fromOpNumberLeftInverse RevokeOnDatabase                  = Refl
fromOpNumberLeftInverse CreateExtension                   = Refl
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
fromOpNumberLeftInverse GrantOnDatabase                   = Refl
fromOpNumberLeftInverse RevokeOnDatabase                  = Refl
fromOpNumberLeftInverse CreateExtension                   = Refl
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
fromOpNumberLeftInverse GrantOnDatabase                   = Refl
fromOpNumberLeftInverse RevokeOnDatabase                  = Refl
fromOpNumberLeftInverse CreateExtension                   = Refl
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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
  , UpdateRows
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  , InsertSelect ]

||| Every statement kind is in `allDdlOpKinds`, as itself (a membership proof), so a probe suite over the list covers
||| the whole table; with `fromOpNumberLeftInverse` (each kind has its own number) the list's 72 entries are the 72
||| kinds, each once.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  , InsertSelect
  , GrantOnDatabase
  , RevokeOnDatabase
  , CreateExtension ]

||| Whether a list holds exactly the kinds numbered `n`, `n + 1`, ... through the last number, 74, in that order.
public export
numberedFrom : Bits32 -> List DdlOpKind -> Bool
numberedFrom n [] = n == 75
numberedFrom n (k :: ks) = ddlOpNumber k == n && numberedFrom (n + 1) ks

||| `allDdlOpKinds` is the kinds numbered 0 through 73, in `ddlOpNumber` order: no entry repeated, none out of order.
export
0 allDdlOpKindsNumbered : numberedFrom 0 Kinds.allDdlOpKinds = True
allDdlOpKindsNumbered = Refl

||| Every statement kind is in `allDdlOpKinds`, as itself (a membership proof), so a probe suite over the list covers
||| the whole table; with `allDdlOpKindsNumbered` its 75 entries are the 75 kinds, each once, in number order.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export
0 allDdlOpKindsElem : (k : DdlOpKind) -> Elem k Kinds.allDdlOpKinds
allDdlOpKindsElem CreateTable                       = Here
allDdlOpKindsElem DropTable                         = There (Here)
allDdlOpKindsElem RenameTable                       = There (There (Here))
allDdlOpKindsElem SetSchema                         = There (There (There (Here)))
allDdlOpKindsElem (AddColumn MissingValueDefault)   = There (There (There (There (Here))))
allDdlOpKindsElem (AddColumn VirtualGenerated)      = There (There (There (There (There (Here)))))
allDdlOpKindsElem (AddColumn StoredGenerated)       = There (There (There (There (There (There (Here))))))
allDdlOpKindsElem DropColumn                        = There (There (There (There (There (There (There (Here)))))))
allDdlOpKindsElem RenameColumn                      = There (There (There (There (There (There (There (There (Here))))))))
allDdlOpKindsElem (AlterColumnType BinaryCoercible) = There (There (There (There (There (There (There (There (There (Here)))))))))
allDdlOpKindsElem (AlterColumnType Rewritten)       = There (There (There (There (There (There (There (There (There (There (Here))))))))))
allDdlOpKindsElem SetDefault                        = There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))
allDdlOpKindsElem DropDefault                       = There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))
allDdlOpKindsElem (SetExpression VirtualExpression) = There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))
allDdlOpKindsElem (SetExpression StoredExpression)  = There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))
allDdlOpKindsElem (AddCheck NotValid)               = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))
allDdlOpKindsElem (AddCheck Validated)              = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))
allDdlOpKindsElem (AddForeignKey NotValid)          = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))
allDdlOpKindsElem (AddForeignKey Validated)         = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))
allDdlOpKindsElem ValidateCheck                     = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))))
allDdlOpKindsElem ValidateForeignKey                = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))
allDdlOpKindsElem (AddNotNull NotValid)             = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))))))
allDdlOpKindsElem (AddNotNull Validated)            = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))))
allDdlOpKindsElem ValidateNotNull                   = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))))))))
allDdlOpKindsElem AddUniqueUsingIndex               = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))))))
allDdlOpKindsElem AddPrimaryKeyUsingIndex           = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))))))))))
allDdlOpKindsElem AddKeyBuildingIndex               = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))))))))
allDdlOpKindsElem DropConstraint                    = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))))))))))))
allDdlOpKindsElem DropForeignKey                    = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))))))))))
allDdlOpKindsElem RenameConstraint                  = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))))))))))))))
allDdlOpKindsElem CreateIndex                       = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))))))))))))
allDdlOpKindsElem CreateIndexConcurrently           = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))))))))))))))))
allDdlOpKindsElem DropIndex                         = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))))))))))))))
allDdlOpKindsElem DropIndexConcurrently             = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))))))))))))))))))
allDdlOpKindsElem RenameIndex                       = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))))))))))))))))
allDdlOpKindsElem CreateTrigger                     = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))))))))))))))))))))
allDdlOpKindsElem DropTrigger                       = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))))))))))))))))))
allDdlOpKindsElem EnableRowSecurity                 = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))))))))))))))))))))))
allDdlOpKindsElem DisableRowSecurity                = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))))))))))))))))))))
allDdlOpKindsElem ForceRowSecurity                  = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))))))))))))))))))))))))
allDdlOpKindsElem CreatePolicy                      = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))))))))))))))))))))))
allDdlOpKindsElem AlterPolicy                       = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))))))))))))))))))))))))))
allDdlOpKindsElem DropPolicy                        = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))))))))))))))))))))))))
allDdlOpKindsElem GrantOnTable                      = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))))))))))))))))))))))))))))
allDdlOpKindsElem RevokeOnTable                     = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))))))))))))))))))))))))))
allDdlOpKindsElem GrantOnSchema                     = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))))))))))))))))))))))))))))))
allDdlOpKindsElem RevokeOnSchema                    = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))))))))))))))))))))))))))))
allDdlOpKindsElem CreateView                        = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))))))))))))))))))))))))))))))))
allDdlOpKindsElem ReplaceView                       = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))))))))))))))))))))))))))))))
allDdlOpKindsElem DropView                          = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))))))))))))))))))))))))))))))))))
allDdlOpKindsElem CreateDomain                      = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))))))))))))))))))))))))))))))))
allDdlOpKindsElem DropDomain                        = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))))))))))))))))))))))))))))))))))))
allDdlOpKindsElem (AddDomainCheck NotValid)         = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))))))))))))))))))))))))))))))))))
allDdlOpKindsElem (AddDomainCheck Validated)        = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))))))))))))))))))))))))))))))))))))))
allDdlOpKindsElem ValidateDomainCheck               = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))))))))))))))))))))))))))))))))))))
allDdlOpKindsElem DropDomainCheck                   = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))))))))))))))))))))))))))))))))))))))))
allDdlOpKindsElem CreateCompositeType               = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))))))))))))))))))))))))))))))))))))))
allDdlOpKindsElem DropCompositeType                 = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))))))))))))))))))))))))))))))))))))))))))
allDdlOpKindsElem CreateFunction                    = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))))))))))))))))))))))))))))))))))))))))
allDdlOpKindsElem ReplaceFunction                   = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))))))))))))))))))))))))))))))))))))))))))))
allDdlOpKindsElem DropFunction                      = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))
allDdlOpKindsElem GrantOnFunction                   = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))
allDdlOpKindsElem RevokeOnFunction                  = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))
allDdlOpKindsElem CreateSchema                      = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))
allDdlOpKindsElem DropSchema                        = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))
allDdlOpKindsElem CreateRole                        = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))
allDdlOpKindsElem AlterRole                         = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))
allDdlOpKindsElem DropRole                          = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))
allDdlOpKindsElem GrantMembership                   = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))
allDdlOpKindsElem RevokeMembership                  = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))
allDdlOpKindsElem UpdateRows                        = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))
allDdlOpKindsElem InsertSelect                      = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
allDdlOpKindsElem GrantOnDatabase                   = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))
allDdlOpKindsElem RevokeOnDatabase                  = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))
allDdlOpKindsElem CreateExtension                   = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
allDdlOpKindsElem GrantOnDatabase                   = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))
allDdlOpKindsElem RevokeOnDatabase                  = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))
allDdlOpKindsElem CreateExtension                   = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
allDdlOpKindsElem GrantOnDatabase                   = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))
allDdlOpKindsElem RevokeOnDatabase                  = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))
allDdlOpKindsElem CreateExtension                   = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
allDdlOpKindsElem GrantOnDatabase                   = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))
allDdlOpKindsElem RevokeOnDatabase                  = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here)))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))
allDdlOpKindsElem CreateExtension                   = There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
