||| The gate a migration plan passes before it prints: every statement checked as the change it is, and every transaction
||| checked over every lock it keeps until COMMIT.
|||
||| One representation, derived, never passed beside it: a change's statement kind (`opKindOf`, its row of Migrate.Axioms'
||| lock and rewrite table, which gives its locks, costs and transaction mode), the tables its locks fall on
||| (`subjectsOf`, read off the change: its table, a foreign key's referenced table, the relations a view, policy or
||| SQL body reads, the tables a publication drops; and `stateSubjects`, read off the plan so far: a dropped table's
||| foreign keys' referenced tables), the relations new in its transaction (those its transaction created before it),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| and the preconditions its row relies on, each established by the change or the plan before it (`established`, over
||| the forward pass `Prefix`): a constant missing-value default by the added column's type, a key's index by the
||| CREATE UNIQUE INDEX CONCURRENTLY the plan ran with no NOT NULL of the table left unvalidated, a dropped column by
||| the live foreign keys (the previous snapshot's, then the plan's adds and drops); a table the plan renamed, moved,
||| renamed a column of or dropped a constraint of has no established fact (fail closed).
|||
||| A plan passes when no statement takes a traffic-stopping lock on an existing table while touching its rows, no
||| precondition is missing, a statement that must run outside a transaction block runs `Alone` and only it does, no
||| transaction keeps a traffic-stopping lock while any of its statements touches rows (so an ADD CHECK NOT VALID and
||| its VALIDATE never share one), and every constraint added NOT VALID is validated in a later transaction of the plan
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| and the preconditions its row relies on, each established by the change or the plan before it (`holds`, over
||| the forward pass `Prefix`): a constant missing-value default by the added column's type, a dropped column by the live
||| foreign keys (the previous snapshot's, then the plan's adds and drops); a table the plan renamed, moved,
||| renamed a column of or dropped a constraint of has no established fact (fail closed).
|||
||| A plan passes when no statement takes a traffic-stopping lock on an existing table while touching its rows, no
||| precondition is missing (every change runs in a transaction block: inTransaction), no transaction keeps a
||| traffic-stopping lock while any of its statements touches rows (so an ADD CHECK NOT VALID and its VALIDATE never
||| share one), and every constraint added NOT VALID is validated in a later transaction of the plan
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
||| (new writes enforced from the ADD's commit, old rows verified at the VALIDATE's). A lock on the tables holding a
||| domain is not checked: the plan does not know them, so it fails closed. `PlanSafe` is made only by `decidePlan`.
module Grizzle.Migrate.Gate

import Data.List
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import public Data.List.Quantifiers
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import public Data.List.Quantifiers
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import public Data.List.Quantifiers
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import public Data.List.Quantifiers
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.PgAxiom
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Name
import Grizzle.Ddl.Key
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.Ddl.Role
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.Ddl.Role
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Ddl.Role
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Ddl.Role
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Ddl.Object
import Grizzle.Ddl.Function
import Grizzle.Ddl.Graph
import Grizzle.Ddl.Codec
import Grizzle.Ddl.Alter
import Grizzle.Migrate.Locks
import Grizzle.Migrate.Kinds
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Grizzle.Migrate.Axioms
=======
import public Grizzle.Migrate.Axioms
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import public Grizzle.Migrate.Axioms
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import public Grizzle.Migrate.Axioms
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import public Grizzle.Migrate.Axioms
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

%default total

-- What a change is

public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
isSchema : ObjKey -> Bool
isSchema k = case k.objClass of
  KeySchema => True
  _         => False

public export
isRelation : ObjKey -> Bool
isRelation k = case k.objClass of
  KeyTypeRel => True
  _          => False

public export
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
addKind : NotValidAdd -> DdlOpKind
addKind (CheckAdd _ _ _)   = AddCheck NotValid
addKind (ForeignKeyAdd _)  = AddForeignKey NotValid
addKind (NotNullAdd _ _ _) = AddNotNull NotValid

public export
validateKind : NotValidAdd -> DdlOpKind
validateKind (CheckAdd _ _ _)   = ValidateCheck
validateKind (ForeignKeyAdd _)  = ValidateForeignKey
validateKind (NotNullAdd _ _ _) = ValidateNotNull

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A change's row of the lock and rewrite table.
public export
opKindOf : DdlChange lockEv -> DdlOpKind
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Undoing a grant: revoking it, or granting back what a revoke from PUBLIC took.
public export
undoGrantKind : GrantKey -> DdlOpKind
undoGrantKind (ConnectKey _)        = RevokeOnDatabase
undoGrantKind (UsageKey _ _)        = RevokeOnSchema
undoGrantKind (DeleteKey _ _)       = RevokeOnTable
undoGrantKind (LockShareKey _ _)    = RevokeOnTable
undoGrantKind (ColumnKey _ _ _ _)   = RevokeOnTable
undoGrantKind (PublicRevokeKey _)   = GrantOnFunction

||| A grant's row: USAGE on a schema, CONNECT on the database, any other privilege on a table (its grantee kind erased, so
||| the row is decided by the grant alone).
public export
grantKind : {0 k : RoleKind} -> GrantObj k -> DdlOpKind
grantKind (GrantUsage _ _) = GrantOnSchema
grantKind (GrantConnect _) = GrantOnDatabase
grantKind (GrantSelect _ _ _) = GrantOnTable
grantKind (GrantStagingTableInsert _ _ _) = GrantOnTable
grantKind (GrantInsert _ _ _ _) = GrantOnTable
grantKind (GrantUpdate _ _ _ _) = GrantOnTable
grantKind (GrantDelete _ _ _) = GrantOnTable
grantKind (GrantLockShare _ _) = GrantOnTable

||| A stored object's drop's row of the lock and rewrite table, by its kind (a grant's by its key).
public export
dropKind : StoredObject -> DdlOpKind
dropKind (MkStoredObject _ KSchema _ _ _ _ _ _ _)        = DropSchema
dropKind (MkStoredObject _ KRole _ _ _ _ _ _ _)          = DropRole
dropKind (MkStoredObject _ KMembership _ _ _ _ _ _ _)    = RevokeMembership
dropKind (MkStoredObject _ KDomain _ _ _ _ _ _ _)        = DropDomain
dropKind (MkStoredObject _ KComposite _ _ _ _ _ _ _)     = DropCompositeType
dropKind (MkStoredObject _ KTable _ _ _ _ _ _ _)         = DropTable
dropKind (MkStoredObject _ KForeignKey _ _ _ _ _ _ _)    = DropForeignKey
dropKind (MkStoredObject _ KIndex _ _ _ _ _ _ _)         = DropIndex
dropKind (MkStoredObject _ KView _ _ _ _ _ _ _)          = DropView
dropKind (MkStoredObject _ KFunction _ _ _ _ _ _ _)      = DropFunction
dropKind (MkStoredObject _ KWriteFunction _ _ _ _ _ _ _) = DropFunction
dropKind (MkStoredObject k KGrant _ _ _ _ _ _ prf)       = undoGrantKind (grantOf k prf)
dropKind (MkStoredObject _ KRlsEnable _ _ _ _ _ _ _)     = DisableRowSecurity
dropKind (MkStoredObject _ KPolicy _ _ _ _ _ _ _)        = DropPolicy

||| A change's row of the lock and rewrite table.
public export
opKindOf : DdlChange ev -> DdlOpKind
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
opKindOf (Create (DbSchema _) _)        = CreateSchema
opKindOf (Create (DbRole _) _)          = CreateRole
opKindOf (Create (DbMembership _) _)    = GrantMembership
opKindOf (Create (DbDomain _) _)        = CreateDomain
opKindOf (Create (DbComposite _) _)     = CreateCompositeType
opKindOf (Create (DbTable _) _)         = CreateTable
opKindOf (Create (DbForeignKey _) Refl) impossible
opKindOf (Create (DbIndex _) Refl) impossible
opKindOf (Create (DbView _) _)          = CreateView
opKindOf (Create (DbFunction _) _)      = CreateFunction
opKindOf (Create (DbWriteFunction _) _) = CreateFunction
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
opKindOf (Create (DbGrant _ (GrantUsage _ _)) _) = GrantOnSchema
opKindOf (Create (DbGrant _ _) _)       = GrantOnTable
opKindOf (Create (DbRlsEnable _) _)     = EnableRowSecurity
opKindOf (Create (DbRlsPolicy _) _)     = CreatePolicy
opKindOf (DropStored s) = case s.kind of
  KSchema        => DropSchema
  KRole          => DropRole
  KMembership    => RevokeMembership
  KDomain        => DropDomain
  KComposite     => DropCompositeType
  KTable         => DropTable
  KForeignKey    => DropForeignKey
  KIndex         => DropIndexConcurrently
  KView          => DropView
  KFunction      => DropFunction
  KWriteFunction => DropFunction
  KGrant         => if any isSchema s.deps then RevokeOnSchema else RevokeOnTable
  KRlsEnable     => DisableRowSecurity
  KPolicy        => DropPolicy
opKindOf (AddNotValid a)               = addKind a
opKindOf (ValidateConstraint a)        = validateKind a
opKindOf (DropConstraint _ _)           = DropConstraint
opKindOf (CreateKeyIndex _ _ _ _)       = CreateIndexConcurrently
opKindOf (AddKeyUsingIndex _ _ k _)     = case k of
  PrimaryKeyKind => AddPrimaryKeyUsingIndex
  UniqueKeyKind  => AddUniqueUsingIndex
opKindOf (CreateIndexConcurrently _)    = CreateIndexConcurrently
opKindOf (AddColumn _ _ _ _ _)          = AddColumn MissingValueDefault
opKindOf (DropDefault _ _)              = DropDefault
opKindOf (DropColumn _ _)               = DropColumn
opKindOf (RenameTable _ _)              = RenameTable
opKindOf (RenameColumn _ _ _)           = RenameColumn
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
opKindOf (Create (DbGrant _ g) _)       = grantKind g
opKindOf (Create (DbRlsEnable _) _)     = EnableRowSecurity
opKindOf (Create (DbRlsPolicy _) _)     = CreatePolicy
opKindOf (Create (DbPublicRevoke _ _) _) = GrantOnFunction
opKindOf (DropStored s) = dropKind s
opKindOf (AddNotValid a)               = addKind a
opKindOf (ValidateConstraint a)        = validateKind a
opKindOf (DropConstraint _ _)           = DropConstraint
opKindOf (CreateIndexPlain _)           = CreateIndex
opKindOf (AddForeignKeyValid _)         = AddForeignKey Validated
opKindOf (AddColumn _ _ _ _ _ _)        = AddColumn MissingValueDefault
opKindOf (DropDefault _ _)              = DropDefault
opKindOf (DropColumn _ _ _)             = DropColumn
opKindOf (RenameTable _ _)              = RenameTable
opKindOf (RenameColumn _ _ _ _ _)         = RenameColumn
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
opKindOf (MoveToSchema _ _)             = SetSchema
opKindOf (ReplaceView _)                = ReplaceView
opKindOf (ReplaceFunction _)            = ReplaceFunction
opKindOf (RevokeExecute _ _)            = RevokeOnFunction
opKindOf (AlterPolicy _)                = AlterPolicy
opKindOf (AlterDomainAddNotValid _ _)   = AddDomainCheck NotValid
opKindOf (AlterDomainValidate _ _)      = ValidateDomainCheck
opKindOf (AlterDomainDropCheck _ _)     = DropDomainCheck
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c

||| The relations an object's definition reads (a view's query, a policy's expressions, a SQL body), its own table apart.
public export
reads : ObjKey -> DbObject lockEv -> List ObjKey
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
opKindOf (AlterLoginLimit _ _)          = AlterRole
opKindOf (InstallExtensions _)          = CreateExtension
opKindOf (CallProgram _ _ _ _ _)        = UpdateRows

||| The relations an object's definition reads (a view's query, a policy's expressions, a SQL body), its own table apart.
public export
reads : ObjKey -> DbObject ev -> List ObjKey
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
reads self o = filter (\k => isRelation k && k /= self) (objDeps o)

public export
on : QualIdent -> List (LockSubject, ObjKey)
on t = [(Target, typeRelKey t)]

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A foreign key as the plan knows it live: its constraint's key, its table and columns, the table and columns it
||| references (`AnyColumn` where a stored one does not state them: fail closed).
public export
data FkColumns = These (List String) | AnyColumn

public export
record LiveFk where
  constructor MkLiveFk
  key        : ObjKey
  own        : ObjKey
  ownCols    : FkColumns
  target     : ObjKey
  targetCols : FkColumns

||| A stored foreign key's live form. Its table is its key's own (`qualParts table ++ [name]`); its referenced table the
||| other relation it depends on, whatever order its dependencies are stored in, itself when it references its own
||| table; more than one candidate gives one live form each (fail closed).
public export
storedFk : StoredObject -> List LiveFk
storedFk s =
  let own = MkObjKey KeyTypeRel (take 2 s.key.parts)
      (cs, ts) = case s.parts of
                   ForeignKeyParts cs ts => (These cs, These ts)
                   _                     => (AnyColumn, AnyColumn)
      targets = case filter (\k => isRelation k && k /= own) s.deps of
                  [] => [own]
                  ks => ks in
  map (\t => MkLiveFk s.key own cs t ts) targets
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A foreign key as the plan knows it live: its constraint's key, its table, the table it references, and its
||| columns paired with the referenced ones (every foreign key states at least one pair, stored or added).
public export
record LiveFk where
  constructor MkLiveFk
  key    : ObjKey
  own    : ObjKey
  target : ObjKey
  pairs  : NonEmpty (CatalogName, CatalogName)

||| A stored foreign key's live form (none for an object of another kind). Its table is its key's own; its referenced table the
||| other relation it depends on, whatever order its dependencies are stored in, itself when it references its own
||| table (the reader holds a foreign key to its own table and at most one other).
public export
storedFk : StoredObject -> List LiveFk
storedFk (MkStoredObject k KForeignKey deps _ _ (ForeignKeyParts ps) _ _ prf) =
  let own = TypeRelKey (constraintTable k prf)
      targets = case filter (\d => isRelation d && d /= own) deps of
                  [] => [own]
                  ds => ds in
  map (\t => MkLiveFk k own t ps) targets
storedFk _ = []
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

public export
addedFk : ForeignKeyObj -> LiveFk
addedFk fk =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  MkLiveFk (MkObjKey KeyConstraint (qualParts fk.table ++ [identText fk.name])) (typeRelKey fk.table)
    (These (map (identText . fst) (refPairs fk.shape))) (typeRelKey fk.target)
    (These (map (identText . snd) (refPairs fk.shape)))

public export
hasColumn : String -> FkColumns -> Bool
hasColumn c (These cs) = any (== c) cs
hasColumn _ AnyColumn  = True

||| Whether a live foreign key has column `c` of table `t`, on its own side or the side it references.
public export
holdsColumn : ObjKey -> String -> LiveFk -> Bool
holdsColumn t c fk = (fk.own == t && hasColumn c fk.ownCols) || (fk.target == t && hasColumn c fk.targetCols)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  MkLiveFk (ConstraintKey (catalogQual fk.table) (catalogName fk.name)) (typeRelKey fk.table) (typeRelKey fk.target)
    (neMap (\(a, b) => (catalogName a, catalogName b)) (refPairs fk.shape))

||| Whether a live foreign key has column `c` of table `t`, on its own side or the side it references.
public export
holdsColumn : ObjKey -> CatalogName -> LiveFk -> Bool
holdsColumn t c fk =
  (fk.own == t && any (\p => fst p == c) (neToList fk.pairs)) || (fk.target == t && any (\p => snd p == c) (neToList fk.pairs))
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

||| The tables a NOT VALID constraint's ADD and VALIDATE lock: its table, and a foreign key's referenced table.
public export
constraintSubjects : NotValidAdd -> List (LockSubject, ObjKey)
constraintSubjects (ForeignKeyAdd fk) = [(Target, typeRelKey fk.table), (Referenced, typeRelKey fk.target)]
constraintSubjects (CheckAdd t _ _)   = on t
constraintSubjects (NotNullAdd t _ _) = on t

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| The tables a change's locks fall on, by subject, read off the change.
public export
subjectsOf : DdlChange lockEv -> List (LockSubject, ObjKey)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The table a grant or its revoke locks: a table's DELETE or column privilege's; none for CONNECT, USAGE on a schema
||| or a revoke from PUBLIC.
public export
grantTables : GrantKey -> List (LockSubject, ObjKey)
grantTables (DeleteKey _ t)       = [(Target, TypeRelKey t)]
grantTables (LockShareKey _ t)    = [(Target, TypeRelKey t)]
grantTables (ColumnKey _ _ t _)   = [(Target, TypeRelKey t)]
grantTables (ConnectKey _)        = []
grantTables (UsageKey _ _)        = []
grantTables (PublicRevokeKey _)   = []

||| The tables a stored object's drop locks: a table or view itself, an index's or grant's relations, a foreign key's table
||| and referenced table, a policy's or row security's table (read off its key, which its kind fixes).
public export
droppedSubjects : StoredObject -> List (LockSubject, ObjKey)
droppedSubjects (MkStoredObject k KTable _ _ _ _ _ _ _)          = [(Target, k)]
droppedSubjects (MkStoredObject k KView _ _ _ _ _ _ _)           = [(Target, k)]
droppedSubjects (MkStoredObject _ KIndex ds _ _ _ _ _ _)         = map (\d => (Target, d)) (filter isRelation ds)
droppedSubjects s@(MkStoredObject _ KForeignKey _ _ _ _ _ _ _)     =
  concatMap (\fk => [(Target, fk.own), (Referenced, fk.target)]) (storedFk s)
droppedSubjects (MkStoredObject k KPolicy _ _ _ _ _ _ prf)       = [(Target, TypeRelKey (policyTable k prf))]
droppedSubjects (MkStoredObject k KRlsEnable _ _ _ _ _ _ prf)    = [(Target, TypeRelKey (rlsTable k prf))]
droppedSubjects (MkStoredObject k KGrant _ _ _ _ _ _ prf)        = grantTables (grantOf k prf)
droppedSubjects (MkStoredObject _ KSchema _ _ _ _ _ _ _)           = []
droppedSubjects (MkStoredObject _ KRole _ _ _ _ _ _ _)             = []
droppedSubjects (MkStoredObject _ KMembership _ _ _ _ _ _ _)       = []
droppedSubjects (MkStoredObject _ KDomain _ _ _ _ _ _ _)           = []
droppedSubjects (MkStoredObject _ KComposite _ _ _ _ _ _ _)        = []
droppedSubjects (MkStoredObject _ KFunction _ _ _ _ _ _ _)         = []
droppedSubjects (MkStoredObject _ KWriteFunction _ _ _ _ _ _ _)    = []

||| The tables a change's locks fall on, by subject, read off the change.
public export
subjectsOf : DdlChange ev -> List (LockSubject, ObjKey)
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
subjectsOf (Create o@(DbTable t) _)     = on t.name
subjectsOf (Create (DbForeignKey _) Refl) impossible
subjectsOf (Create (DbIndex _) Refl) impossible
subjectsOf (Create o@(DbView v) _)      = (Target, typeRelKey v.name) :: map (\k => (Source, k)) (reads (typeRelKey v.name) o)
subjectsOf (Create o@(DbFunction _) _)  = map (\k => (Source, k)) (reads (objKey o) o)
subjectsOf (Create o@(DbWriteFunction _) _) = map (\k => (Source, k)) (reads (objKey o) o)
subjectsOf (Create o@(DbRlsEnable t) _) = on t
subjectsOf (Create o@(DbRlsPolicy (MkRlsPolicyObj _ t _ _ _ _ _)) _) =
  (Target, typeRelKey t) :: map (\k => (Source, k)) (reads (typeRelKey t) o)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
subjectsOf (Create o@(DbGrant _ _) _)   = map (\k => (Target, k)) (filter isRelation (objDeps o))
subjectsOf (Create _ _)                 = []
subjectsOf (DropStored s) = case s.kind of
  KTable      => [(Target, s.key)]
  KView       => [(Target, s.key)]
  KIndex      => map (\k => (Target, k)) (filter isRelation s.deps)
  KForeignKey => concatMap (\fk => [(Target, fk.own), (Referenced, fk.target)]) (storedFk s)
  KPolicy     => [(Target, MkObjKey KeyTypeRel (take 2 s.key.parts))]
  KRlsEnable  => [(Target, MkObjKey KeyTypeRel s.key.parts)]
  KGrant      => map (\k => (Target, k)) (filter isRelation s.deps)
  _           => []
subjectsOf (AddNotValid a)              = constraintSubjects a
subjectsOf (ValidateConstraint a)       = constraintSubjects a
subjectsOf (DropConstraint t _)         = on t
subjectsOf (CreateKeyIndex t _ _ _)     = on t
subjectsOf (AddKeyUsingIndex t _ _ _)   = on t
subjectsOf (CreateIndexConcurrently i)  = on i.table
subjectsOf (AddColumn t _ _ _ _)        = on t
subjectsOf (DropDefault t _)            = on t
subjectsOf (DropColumn t _)             = on t
subjectsOf (RenameTable t _)            = on t
subjectsOf (RenameColumn t _ _)         = on t
subjectsOf (MoveToSchema t _)           = on t
subjectsOf (ReplaceView v)              =
  (Target, typeRelKey v.name) :: map (\k => (Source, k)) (reads (typeRelKey v.name) (DbView {lockEv} v))
subjectsOf (ReplaceFunction f)          = map (\k => (Source, k)) (reads (fnKey (fnName f)) (DbFunction {lockEv} f))
subjectsOf (RevokeExecute _ _)          = []
subjectsOf (AlterPolicy p@(MkRlsPolicyObj _ t _ _ _ _ _)) =
  (Target, typeRelKey t) :: map (\k => (Source, k)) (reads (typeRelKey t) (DbRlsPolicy {lockEv} p))
subjectsOf (AlterDomainAddNotValid _ _) = []
subjectsOf (AlterDomainValidate _ _)    = []
subjectsOf (AlterDomainDropCheck _ _)   = []

||| The relations a change creates: no other session sees them before its transaction commits.
public export
creates : DdlChange lockEv -> List ObjKey
creates (Create (DbTable t) _) = [typeRelKey t.name]
creates (Create (DbView v) _)  = [typeRelKey v.name]
creates _ = []
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
subjectsOf (Create (DbGrant _ g) _)     = grantTables (grantKeyOf g)
subjectsOf (Create _ _)                 = []
subjectsOf (DropStored s) = droppedSubjects s
subjectsOf (AddNotValid a)              = constraintSubjects a
subjectsOf (ValidateConstraint a)       = constraintSubjects a
subjectsOf (DropConstraint t _)         = on t
subjectsOf (CreateIndexPlain i)         = on i.table
subjectsOf (AddForeignKeyValid fk)      = constraintSubjects (ForeignKeyAdd fk)
subjectsOf (AddColumn t _ _ _ _ _)      = on t
subjectsOf (DropDefault t _)            = on t
subjectsOf (DropColumn t _ _)           = on t
subjectsOf (RenameTable t _)            = on t
subjectsOf (RenameColumn t _ _ _ _)       = on t
subjectsOf (MoveToSchema t _)           = on t
subjectsOf (ReplaceView v)              =
  (Target, typeRelKey v.name) :: map (\k => (Source, k)) (reads (typeRelKey v.name) (DbView {ev} v))
subjectsOf (ReplaceFunction f)          = map (\k => (Source, k)) (reads (fnKey (fnName f)) (DbFunction {ev} f))
subjectsOf (RevokeExecute _ _)          = []
subjectsOf (AlterPolicy p@(MkRlsPolicyObj _ t _ _ _ _ _)) =
  (Target, typeRelKey t) :: map (\k => (Source, k)) (reads (typeRelKey t) (DbRlsPolicy {ev} p))
subjectsOf (AlterDomainAddNotValid _ _) = []
subjectsOf (AlterDomainValidate _ _)    = []
subjectsOf (AlterDomainDropCheck _ _)   = []
subjectsOf (AlterLoginLimit _ _)        = []
subjectsOf (InstallExtensions _)         = []
subjectsOf (CallProgram _ _ _ ws rs)     = map (\t => (Target, typeRelKey t)) ws ++ map (\t => (Source, typeRelKey t)) rs

||| Whether a change creates a relation: no other session sees it before its transaction commits.
public export
data CreatedRelation = CreatesRelation ObjKey | CreatesNoRelation

public export
newRelation : DdlChange ev -> CreatedRelation
newRelation (Create (DbTable t) _) = CreatesRelation (typeRelKey t.name)
newRelation (Create (DbView v) _)  = CreatesRelation (typeRelKey v.name)
newRelation _ = CreatesNoRelation

-- The relations created so far in a transaction, with this change's.
public export
withCreated : DdlChange ev -> List ObjKey -> List ObjKey
withCreated c created = case newRelation c of
  CreatesRelation k => k :: created
  CreatesNoRelation => created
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

-- The plan so far: a forward pass over its changes

||| What the plan has done before a change, and what the installation held before the plan: the live foreign keys (the
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| previous snapshot's, then the plan's adds and drops), the key indexes the plan built CONCURRENTLY, the NOT NULLs it
=======
||| previous snapshot's, then the plan's adds and drops), the NOT NULLs it
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
||| previous snapshot's, then the plan's adds and drops), the NOT NULLs it
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
||| previous snapshot's, then the plan's adds and drops), the NOT NULLs it
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| previous snapshot's, then the plan's adds and drops), the NOT NULLs it
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| added NOT VALID and has not validated, the tables it renamed, moved, renamed a column of or dropped a constraint
||| of (whose earlier facts no longer speak of them: fail closed), and the domains of the previous snapshot and the
||| target (a column type naming one has a domain constraint, so its default is no missing value).
public export
record Prefix where
  constructor MkPrefix
  liveFks       : List LiveFk
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  keyIndexes    : List (ObjKey, String)
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  notNullsOpen  : List (ObjKey, String)
  reshaped      : List ObjKey
  domains       : List ObjKey

public export
renamedKey : QualIdent -> SqlIdent -> ObjKey
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
renamedKey t to = MkObjKey KeyTypeRel [identText t.schema, identText to]

public export
movedKey : QualIdent -> SqlIdent -> ObjKey
movedKey t s = MkObjKey KeyTypeRel [identText s, identText t.name]
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
renamedKey t to = typeRelKey (MkQualIdent t.schema to)

public export
movedKey : QualIdent -> SqlIdent -> ObjKey
movedKey t s = typeRelKey (MkQualIdent s t.name)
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

public export
notNullKey : QualIdent -> SqlIdent -> (ObjKey, String)
notNullKey t n = (typeRelKey t, identText n)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| The plan after a change.
public export
advance : Prefix -> DdlChange lockEv -> Prefix
advance p (AddNotValid (ForeignKeyAdd fk))       = { liveFks $= (addedFk fk ::) } p
advance p (AddNotValid (NotNullAdd t n _))       = { notNullsOpen $= (notNullKey t n ::) } p
advance p (ValidateConstraint (NotNullAdd t n _)) = { notNullsOpen $= filter (/= notNullKey t n) } p
advance p (DropStored s)                         = { liveFks $= filter (\fk => fk.key /= s.key) } p
advance p (CreateKeyIndex t ix _ _)              = { keyIndexes $= ((typeRelKey t, identText ix) ::) } p
advance p (RenameTable t to)                     = { reshaped $= (\r => typeRelKey t :: renamedKey t to :: r) } p
advance p (MoveToSchema t s)                     = { reshaped $= (\r => typeRelKey t :: movedKey t s :: r) } p
advance p (RenameColumn t _ _)                   = { reshaped $= (typeRelKey t ::) } p
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A live foreign key after its table, or the table it references, is renamed or moved: it is the same constraint on
||| the table under its new name, so a later DROP CONSTRAINT of it under that name still names a live foreign key.
public export
relocatedFk : (from, to : QualIdent) -> LiveFk -> LiveFk
relocatedFk from to fk =
  let old = typeRelKey from
      new = typeRelKey to
      key = case fk.key of
              ConstraintKey t n => if TypeRelKey t == old then ConstraintKey (catalogQual to) n else fk.key
              k => k in
  { key := key, own := (if fk.own == old then new else fk.own), target := (if fk.target == old then new else fk.target) } fk

||| The plan after a change.
public export
advance : Prefix -> DdlChange ev -> Prefix
advance p (AddNotValid (ForeignKeyAdd fk))       = { liveFks $= (addedFk fk ::) } p
advance p (AddForeignKeyValid fk)                = { liveFks $= (addedFk fk ::) } p
advance p (AddNotValid (NotNullAdd t n _))       = { notNullsOpen $= (notNullKey t n ::) } p
advance p (ValidateConstraint (NotNullAdd t n _)) = { notNullsOpen $= filter (/= notNullKey t n) } p
advance p (DropStored s)                         = { liveFks $= filter (\fk => fk.key /= s.key) } p
advance p (RenameTable t to)                     =
  { liveFks $= map (relocatedFk t (MkQualIdent t.schema to)), reshaped $= (\r => typeRelKey t :: renamedKey t to :: r) } p
advance p (MoveToSchema t s)                     =
  { liveFks $= map (relocatedFk t (MkQualIdent s t.name)), reshaped $= (\r => typeRelKey t :: movedKey t s :: r) } p
advance p (Create (DbDomain d) _)                = { domains $= (typeRelKey d.name ::) } p
advance p (RenameColumn t _ _ _ _)                 = { reshaped $= (typeRelKey t ::) } p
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
advance p (DropConstraint t _)                   = { reshaped $= (typeRelKey t ::) } p
advance p _ = p

public export
unreshaped : Prefix -> QualIdent -> Bool
unreshaped p t = not (any (== typeRelKey t) p.reshaped)

||| Whether a type names no domain: every column holds a base type (ruling (a)), a composite or an enum.
public export
unconstrained : List ObjKey -> SqlType -> Bool
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
unconstrained domains ty = not (any (\k => any (== k) domains) (typeRefs ty []))

||| The preconditions a change's row relies on that the change or the plan before it establishes.
public export
established : Prefix -> DdlChange lockEv -> List Precondition
established p (AddColumn _ _ ty _ _) =
  if unconstrained p.domains ty then [ConstantDefaultOfUnconstrainedType] else []
established p (AddKeyUsingIndex t _ _ ix) =
  if unreshaped p t && any (== (typeRelKey t, identText ix)) p.keyIndexes
       && not (any (\nn => fst nn == typeRelKey t) p.notNullsOpen)
     then [ValidUniqueIndexOnNotNullColumns] else []
established p (DropColumn t c) =
  if unreshaped p t && not (any (holdsColumn (typeRelKey t) (identText c)) p.liveFks) then [NoForeignKeyOnColumn] else []
established _ _ = []

||| The tables a change's locks fall on that the plan's state names: a dropped table's foreign keys' referenced tables.
public export
stateSubjects : Prefix -> DdlChange lockEv -> List (LockSubject, ObjKey)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
unconstrained domains ty = not (any (\k => any (== k) domains) (objectRefs (typeRefs ty [])))

||| Whether the change, or the plan before it, establishes a precondition its row relies on.
public export
holds : Prefix -> DdlChange ev -> Precondition -> Bool
holds p c ConstantDefaultOfUnconstrainedType = case c of
  AddColumn _ _ ty _ _ _ => unconstrained p.domains ty
  _ => False
holds _ _ ValidUniqueIndexOnNotNullColumns = False
holds p c NoForeignKeyOnColumn = case c of
  DropColumn t col _ => unreshaped p t && not (any (holdsColumn (typeRelKey t) (catalogName col)) p.liveFks)
  _ => False
holds _ _ TableInNoPublication = False
holds _ _ NoValidCheckOnColumn = False
holds _ _ NoViewOnColumn = False
holds _ _ NoExpressionIndexOnColumn = False
holds _ _ AddedWithoutNotNull = False

||| The tables a change's locks fall on that the plan's state names: a dropped table's foreign keys' referenced tables.
public export
stateSubjects : Prefix -> DdlChange ev -> List (LockSubject, ObjKey)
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
stateSubjects p (DropStored s) = case s.kind of
  KTable => map (\fk => (Referenced, fk.target)) (filter (\fk => fk.own == s.key) p.liveFks)
  _      => []
stateSubjects _ _ = []

-- One statement

||| What a lock falls on.
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
data SubjectTable = NoTable | CreatedInTransaction ObjKey | ExistingTable ObjKey
=======
data SubjectTable = CreatedInTransaction ObjKey | ExistingTable ObjKey
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
data SubjectTable = CreatedInTransaction ObjKey | ExistingTable ObjKey
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
data SubjectTable = CreatedInTransaction ObjKey | ExistingTable ObjKey
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
data SubjectTable = CreatedInTransaction ObjKey | ExistingTable ObjKey
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

public export
tablesFor : LockSubject -> List (LockSubject, ObjKey) -> List ObjKey
tablesFor x ts = map snd (filter (\st => fst st == x) ts)

public export
subjectTables : List ObjKey -> List (LockSubject, ObjKey) -> LockSubject -> List SubjectTable
subjectTables created ts s =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  case tablesFor s ts of
    [] => [NoTable]
    us => map (\t => if any (== t) created then CreatedInTransaction t else ExistingTable t) us

public export
safeOn : SubjectTable -> Effect -> Bool
safeOn (ExistingTable _) e = case e.cost of
  CatalogOnly => True
  _           => online e.mode
safeOn _ _ = True
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  map (\t => if any (== t) created then CreatedInTransaction t else ExistingTable t) (tablesFor s ts)

||| A statement keeping a lock that stops traffic on an existing table: the table, the statement's kind, the effect.
public export
record StopEvidence where
  constructor MkStopEvidence
  table  : ObjKey
  op     : DdlOpKind
  effect : Effect

||| A statement touching an existing table's rows (any cost past the catalog): the table, its kind, the effect.
public export
record TouchEvidence where
  constructor MkTouchEvidence
  table  : ObjKey
  op     : DdlOpKind
  effect : Effect

||| Whether a transaction keeps a traffic-stopping lock, and its first; whether it touches rows, and its first.
public export
data TrafficStop = NoStop | FirstStop StopEvidence

public export
data RowTouch = NoTouch | FirstTouch TouchEvidence

public export
record Hazard where
  constructor MkHazard
  stop  : TrafficStop
  touch : RowTouch

public export
quiet : Hazard
quiet = MkHazard NoStop NoTouch

||| The hazards of a statement, then of the one after it: each component's first.
public export
firstHazards : Hazard -> Hazard -> Hazard
firstHazards (MkHazard s t) (MkHazard s' t') =
  MkHazard (case s of { NoStop => s'; FirstStop _ => s }) (case t of { NoTouch => t'; FirstTouch _ => t })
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

||| What makes a plan unsafe.
public export
data Unsafety : Type where
  LockStopsTraffic    : (table : ObjKey) -> DdlOpKind -> Effect -> Unsafety
  PreconditionNotHeld : DdlOpKind -> Precondition -> Unsafety
  ||| A subject the row must name a table for (the target; a foreign key's referenced table) names none.
  SubjectNotNamed     : DdlOpKind -> LockSubject -> Unsafety
  ||| The tables holding a domain are not known to the plan, so a lock on them cannot be checked (fail closed).
  DomainHoldersUnknown : DdlOpKind -> Unsafety
  ||| DROP CONSTRAINT names a live foreign key, whose drop locks the referenced table too: it drops by its stored drop.
  DropsForeignKeyAsConstraint : (table : ObjKey) -> Unsafety
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  ||| A statement that must run alone shares a transaction, or one that must run in a transaction runs alone.
  WrongTxMode          : DdlOpKind -> Unsafety
  ||| The transaction keeps a lock stopping traffic on an existing table while a statement of it touches rows.
  StopsTrafficWhileTouchingRows : Unsafety
=======
  ||| The transaction keeps a lock stopping traffic on an existing table while a statement of it touches rows.
  StopsTrafficWhileTouchingRows : StopEvidence -> TouchEvidence -> Unsafety
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  ||| The transaction keeps a lock stopping traffic on an existing table while a statement of it touches rows.
  StopsTrafficWhileTouchingRows : StopEvidence -> TouchEvidence -> Unsafety
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  ||| The transaction keeps a lock stopping traffic on an existing table while a statement of it touches rows.
  StopsTrafficWhileTouchingRows : StopEvidence -> TouchEvidence -> Unsafety
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  ||| The transaction keeps a lock stopping traffic on an existing table while a statement of it touches rows.
  StopsTrafficWhileTouchingRows : StopEvidence -> TouchEvidence -> Unsafety
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| A VALIDATE whose constraint no earlier transaction of the plan added NOT VALID.
  ValidatesUnadded    : DdlOpKind -> Unsafety
  ||| A constraint the plan adds NOT VALID and never validates: a later plan would read it as valid.
  LeftNotValid        : DdlOpKind -> Unsafety

public export
requiredSubject : DdlOpKind -> LockSubject -> Bool
requiredSubject _ Target = True
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
requiredSubject (AddForeignKey _) Referenced = True
requiredSubject ValidateForeignKey Referenced = True
requiredSubject DropForeignKey Referenced = True
requiredSubject _ _ = False

public export
effectFailures : List ObjKey -> DdlOpKind -> List (LockSubject, ObjKey) -> Effect -> List Unsafety
effectFailures created k ts e =
  case e.subject of
    TablesUsingDomain => [DomainHoldersUnknown k]
    s => (if requiredSubject k s && null (tablesFor s ts) then [SubjectNotNamed k s] else [])
         ++ concatMap (\st => case st of
                                ExistingTable t => if safeOn st e then [] else [LockStopsTraffic t k e]
                                _ => []) (subjectTables created ts s)

public export
allSubjects : Prefix -> DdlChange lockEv -> List (LockSubject, ObjKey)
allSubjects p c = subjectsOf c ++ stateSubjects p c

public export
dropsLiveFk : Prefix -> DdlChange lockEv -> List Unsafety
dropsLiveFk p (DropConstraint t n) =
  let k = MkObjKey KeyConstraint (qualParts t ++ [identText n]) in
  if any (\fk => fk.key == k) p.liveFks then [DropsForeignKeyAsConstraint (typeRelKey t)] else []
dropsLiveFk _ _ = []

public export
statementFailures : List ObjKey -> Prefix -> DdlChange lockEv -> List Unsafety
statementFailures created p c =
  let k = opKindOf c
      row = axiomOf k
      held = established p c in
  concatMap (effectFailures created k (allSubjects p c)) row.effects
  ++ map (PreconditionNotHeld k) (filter (\pc => not (any (\h => preconditionNumber h == preconditionNumber pc) held)) row.preconditions)
  ++ dropsLiveFk p c

public export
stopsTraffic : List ObjKey -> Prefix -> DdlChange lockEv -> Bool
stopsTraffic created p c =
  any (\e => any (\st => case st of
                           ExistingTable _ => not (online e.mode)
                           _ => False) (subjectTables created (allSubjects p c) e.subject)) (axiomOf (opKindOf c)).effects

public export
touchesRows : List ObjKey -> Prefix -> DdlChange lockEv -> Bool
touchesRows created p c =
  any (\e => any (\st => case (st, e.cost) of
                           (ExistingTable _, CatalogOnly) => False
                           (ExistingTable _, _) => True
                           _ => False) (subjectTables created (allSubjects p c) e.subject)) (axiomOf (opKindOf c)).effects

public export
mustRunAlone : DdlChange lockEv -> Bool
mustRunAlone c = case (axiomOf (opKindOf c)).txMode of
  OutsideTransaction => True
  InTransaction      => False

-- Transactions and the plan

||| What the runner executes as one: changes in one transaction, or one change alone outside any transaction block.
public export
data Transaction : (0 lockEv : DeclPath -> List LockKey -> Type) -> Type where
  InOne : (changes : NonEmpty (DdlChange lockEv)) -> Transaction lockEv
  Alone : (change : DdlChange lockEv) -> Transaction lockEv

public export
changesOf : Transaction lockEv -> List (DdlChange lockEv)
changesOf (InOne cs) = neToList cs
changesOf (Alone c) = [c]

||| A transaction's statements, each checked with the relations created before it in the transaction and the plan
||| before it; the result carries whether any keeps a traffic-stopping lock and whether any touches rows (PostgreSQL
||| keeps every lock to COMMIT, so the two together fail the whole transaction whatever their order).
public export
record Walk where
  constructor MkWalk
  failures : List Unsafety
  stops    : Bool
  touches  : Bool
  after    : Prefix

public export
walk : List ObjKey -> Prefix -> List (DdlChange lockEv) -> Walk
walk _ p [] = MkWalk [] False False p
walk created p (c :: rest) =
  let here = statementFailures created p c
      w = walk (creates c ++ created) (advance p c) rest in
  MkWalk (here ++ w.failures) (stopsTraffic created p c || w.stops) (touchesRows created p c || w.touches) w.after

public export
txModeFailures : Transaction lockEv -> List Unsafety
txModeFailures (Alone c) = if mustRunAlone c then [] else [WrongTxMode (opKindOf c)]
txModeFailures (InOne cs) = map (WrongTxMode . opKindOf) (filter mustRunAlone (neToList cs))

public export
planWalk : Prefix -> List (Transaction lockEv) -> List Unsafety
planWalk _ [] = []
planWalk p (t :: ts) =
  let w = walk [] p (changesOf t) in
  txModeFailures t ++ w.failures ++ (if w.stops && w.touches then [StopsTrafficWhileTouchingRows] else [])
  ++ planWalk w.after ts

||| Every lock, precondition and transaction-mode failure of a plan's transactions, in order, given the previous snapshot's
||| stored foreign keys and the domains of the previous snapshot and the target.
public export
planFailures : (previousForeignKeys : List StoredObject) -> (domains : List ObjKey) -> List (Transaction lockEv)
            -> List Unsafety
planFailures fks ds = planWalk (MkPrefix (concatMap storedFk fks) [] [] [] ds)

-- Validation state

public export
addKey : NotValidAdd -> (ObjKey, String)
addKey a = (typeRelKey (addedTable a), identText (addedName a))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- A dropped table references none when it has no foreign key; every other row locking a referenced table names one.
requiredSubject DropTable Referenced = False
requiredSubject _ Referenced = True
requiredSubject _ Source = False
requiredSubject _ TablesUsingDomain = False

||| One statement's failures and hazards.
public export
record Verdict where
  constructor MkVerdict
  failures : List Unsafety
  hazard   : Hazard

public export
alongside : Verdict -> Verdict -> Verdict
alongside (MkVerdict f h) (MkVerdict f' h') = MkVerdict (f ++ f') (firstHazards h h')

-- One effect on one table: on an existing one, a lock that is not online stops traffic, a cost past the catalog
-- touches rows, and both at once fail the statement; a table created in the transaction no other session sees.
public export
onTable : DdlOpKind -> Effect -> SubjectTable -> Verdict
onTable _ _ (CreatedInTransaction _) = MkVerdict [] quiet
onTable k e (ExistingTable t) =
  let stop = if online e.mode then NoStop else FirstStop (MkStopEvidence t k e)
      touch = case e.cost of
                CatalogOnly => NoTouch
                _ => FirstTouch (MkTouchEvidence t k e) in
  MkVerdict (case (stop, touch) of { (FirstStop _, FirstTouch _) => [LockStopsTraffic t k e]; _ => [] }) (MkHazard stop touch)

||| One effect of a statement's row over the tables it falls on.
public export
effectVerdict : List ObjKey -> DdlOpKind -> List (LockSubject, ObjKey) -> Effect -> Verdict
effectVerdict created k ts e =
  case e.subject of
    TablesUsingDomain => MkVerdict [DomainHoldersUnknown k] quiet
    s => alongside (MkVerdict (if requiredSubject k s && null (tablesFor s ts) then [SubjectNotNamed k s] else []) quiet)
                   (foldr (\st, v => alongside (onTable k e st) v) (MkVerdict [] quiet) (subjectTables created ts s))

public export
allSubjects : Prefix -> DdlChange ev -> List (LockSubject, ObjKey)
allSubjects p c = subjectsOf c ++ stateSubjects p c

public export
dropsLiveFk : Prefix -> DdlChange ev -> List Unsafety
dropsLiveFk p (DropConstraint t n) =
  let k = ConstraintKey (catalogQual t) (catalogName n) in
  if any (\fk => fk.key == k) p.liveFks then [DropsForeignKeyAsConstraint (typeRelKey t)] else []
dropsLiveFk _ _ = []

||| A statement, checked once: its row's effects over the tables they fall on, its preconditions, a live foreign key it
||| drops as a constraint.
public export
statementVerdict : List ObjKey -> Prefix -> DdlChange ev -> Verdict
statementVerdict created p c =
  let k = opKindOf c
      row = axiomOf k
      effects = foldr (\e, v => alongside (effectVerdict created k (allSubjects p c) e) v) (MkVerdict [] quiet) row.effects in
  alongside effects (MkVerdict (map (PreconditionNotHeld k) (filter (not . holds p c) row.preconditions) ++ dropsLiveFk p c) quiet)

-- Transactions and the plan

||| A change PostgreSQL runs inside a transaction block, by its row's transaction mode.
public export
RunsInTransaction : DdlChange ev -> Type
RunsInTransaction c = (axiomOf (opKindOf c)).txMode = InTransaction

0 undoGrantInTransaction : (g : GrantKey) -> (axiomOf (undoGrantKind g)).txMode = InTransaction
undoGrantInTransaction (ConnectKey _) = Refl
undoGrantInTransaction (UsageKey _ _) = Refl
undoGrantInTransaction (DeleteKey _ _) = Refl
undoGrantInTransaction (LockShareKey _ _) = Refl
undoGrantInTransaction (ColumnKey _ _ _ _) = Refl
undoGrantInTransaction (PublicRevokeKey _) = Refl

0 grantInTransaction : {0 k : RoleKind} -> (g : GrantObj k) -> (axiomOf (grantKind g)).txMode = InTransaction
grantInTransaction (GrantUsage _ _) = Refl
grantInTransaction (GrantConnect _) = Refl
grantInTransaction (GrantSelect _ _ _) = Refl
grantInTransaction (GrantStagingTableInsert _ _ _) = Refl
grantInTransaction (GrantInsert _ _ _ _) = Refl
grantInTransaction (GrantUpdate _ _ _ _) = Refl
grantInTransaction (GrantDelete _ _ _) = Refl
grantInTransaction (GrantLockShare _ _) = Refl

0 dropInTransaction : (s : StoredObject) -> (axiomOf (dropKind s)).txMode = InTransaction
dropInTransaction (MkStoredObject _ KSchema _ _ _ _ _ _ _) = Refl
dropInTransaction (MkStoredObject _ KRole _ _ _ _ _ _ _) = Refl
dropInTransaction (MkStoredObject _ KMembership _ _ _ _ _ _ _) = Refl
dropInTransaction (MkStoredObject _ KDomain _ _ _ _ _ _ _) = Refl
dropInTransaction (MkStoredObject _ KComposite _ _ _ _ _ _ _) = Refl
dropInTransaction (MkStoredObject _ KTable _ _ _ _ _ _ _) = Refl
dropInTransaction (MkStoredObject _ KForeignKey _ _ _ _ _ _ _) = Refl
dropInTransaction (MkStoredObject _ KIndex _ _ _ _ _ _ _) = Refl
dropInTransaction (MkStoredObject _ KView _ _ _ _ _ _ _) = Refl
dropInTransaction (MkStoredObject _ KFunction _ _ _ _ _ _ _) = Refl
dropInTransaction (MkStoredObject _ KWriteFunction _ _ _ _ _ _ _) = Refl
dropInTransaction (MkStoredObject k KGrant _ _ _ _ _ _ prf) = undoGrantInTransaction (grantOf k prf)
dropInTransaction (MkStoredObject _ KRlsEnable _ _ _ _ _ _ _) = Refl
dropInTransaction (MkStoredObject _ KPolicy _ _ _ _ _ _ _) = Refl

0 addInTransaction : (a : NotValidAdd) -> (axiomOf (addKind a)).txMode = InTransaction
addInTransaction (CheckAdd _ _ _) = Refl
addInTransaction (ForeignKeyAdd _) = Refl
addInTransaction (NotNullAdd _ _ _) = Refl

0 validateInTransaction : (a : NotValidAdd) -> (axiomOf (validateKind a)).txMode = InTransaction
validateInTransaction (CheckAdd _ _ _) = Refl
validateInTransaction (ForeignKeyAdd _) = Refl
validateInTransaction (NotNullAdd _ _ _) = Refl

||| Every change a folder can state runs inside its one transaction: DdlChange has no statement PostgreSQL refuses in
||| a transaction block (no CREATE or DROP INDEX CONCURRENTLY; an index is built in the transaction, on a table it
||| creates, and dropped plainly under its table's ACCESS EXCLUSIVE lock), so a folder needs no placement and none of
||| its statements can fail 25001.
export
0 inTransaction : (c : DdlChange ev) -> RunsInTransaction c
inTransaction (Create (DbSchema _) _) = Refl
inTransaction (Create (DbRole _) _) = Refl
inTransaction (Create (DbMembership _) _) = Refl
inTransaction (Create (DbDomain _) _) = Refl
inTransaction (Create (DbComposite _) _) = Refl
inTransaction (Create (DbTable _) _) = Refl
inTransaction (Create (DbForeignKey _) Refl) impossible
inTransaction (Create (DbIndex _) Refl) impossible
inTransaction (Create (DbView _) _) = Refl
inTransaction (Create (DbFunction _) _) = Refl
inTransaction (Create (DbWriteFunction _) _) = Refl
inTransaction (Create (DbGrant _ g) _) = grantInTransaction g
inTransaction (Create (DbRlsEnable _) _) = Refl
inTransaction (Create (DbRlsPolicy _) _) = Refl
inTransaction (Create (DbPublicRevoke _ _) _) = Refl
inTransaction (DropStored s) = dropInTransaction s
inTransaction (AddNotValid a) = addInTransaction a
inTransaction (ValidateConstraint a) = validateInTransaction a
inTransaction (DropConstraint _ _) = Refl
inTransaction (CreateIndexPlain _) = Refl
inTransaction (AddForeignKeyValid _) = Refl
inTransaction (AddColumn _ _ _ _ _ _) = Refl
inTransaction (DropDefault _ _) = Refl
inTransaction (DropColumn _ _ _) = Refl
inTransaction (RenameTable _ _) = Refl
inTransaction (RenameColumn _ _ _ _ _) = Refl
inTransaction (MoveToSchema _ _) = Refl
inTransaction (ReplaceView _) = Refl
inTransaction (ReplaceFunction _) = Refl
inTransaction (RevokeExecute _ _) = Refl
inTransaction (AlterPolicy _) = Refl
inTransaction (AlterDomainAddNotValid _ _) = Refl
inTransaction (AlterDomainValidate _ _) = Refl
inTransaction (AlterDomainDropCheck _ _) = Refl
inTransaction (AlterLoginLimit _ _) = Refl
inTransaction (InstallExtensions _) = Refl
inTransaction (CallProgram _ _ _ _ _) = Refl

||| Changes in a transaction block, each by inTransaction.
export
0 allInTransaction : (cs : List (DdlChange ev)) -> All RunsInTransaction cs
allInTransaction [] = []
allInTransaction (c :: cs) = inTransaction c :: allInTransaction cs

||| What the runner executes as one: changes in one transaction.
public export
data Transaction : (0 ev : Evidence) -> Type where
  InOne : (changes : NonEmpty (DdlChange ev)) -> (0 inTx : All RunsInTransaction (neToList changes)) -> Transaction ev

public export
changesOf : Transaction ev -> List (DdlChange ev)
changesOf (InOne cs _) = neToList cs

||| One change as the transaction it runs as.
public export
ownTransaction : DdlChange ev -> Transaction ev
ownTransaction c = InOne (MkNonEmpty c []) [inTransaction c]

||| Changes as one transaction (none for none).
public export
oneTransaction : (cs : List (DdlChange ev)) -> (0 inTx : All RunsInTransaction cs) -> List (Transaction ev)
oneTransaction [] _ = []
oneTransaction (c :: cs) inTx = [InOne (MkNonEmpty c cs) inTx]

||| A transaction's statements, each checked with the relations created before it in the transaction and the plan
||| before it; the result carries the transaction's first traffic-stopping lock and first row touch (PostgreSQL keeps
||| every lock to COMMIT, so the two together fail the whole transaction whatever their order).
public export
record Walk where
  constructor MkWalk
  verdict : Verdict
  after   : Prefix

public export
walk : List ObjKey -> Prefix -> List (DdlChange ev) -> Gate.Walk
walk _ p [] = MkWalk (MkVerdict [] quiet) p
walk created p (c :: rest) =
  let w = walk (withCreated c created) (advance p c) rest in
  MkWalk (alongside (statementVerdict created p c) w.verdict) w.after

public export
planWalk : Prefix -> List (Transaction ev) -> List Unsafety
planWalk _ [] = []
planWalk p (t :: ts) =
  let w = walk [] p (changesOf t) in
  w.verdict.failures
  ++ (case w.verdict.hazard of
        MkHazard (FirstStop s) (FirstTouch touch) => [StopsTrafficWhileTouchingRows s touch]
        _ => [])
  ++ planWalk w.after ts

||| Every lock and precondition failure of a plan's transactions, in order, given the previous snapshot's
||| stored foreign keys and the domains of the previous snapshot and the target.
public export
planFailures : (previousForeignKeys : List StoredObject) -> (domains : List ObjKey) -> List (Transaction ev)
            -> List Unsafety
planFailures fks ds = planWalk (MkPrefix (concatMap storedFk fks) [] [] ds)

-- Validation state

||| A constraint added NOT VALID and not yet validated: a table's, or a domain's CHECK.
public export
data Pending = PendingOnTable NotValidAdd | PendingOnDomain QualIdent SqlIdent

-- The object a pending constraint is on and its name, in that object's one constraint namespace.
public export
pendingKey : Pending -> (ObjKey, CatalogName)
pendingKey (PendingOnTable a) = (typeRelKey (addedTable a), catalogName (addedName a))
pendingKey (PendingOnDomain d n) = (typeRelKey d, catalogName n)

public export
leftKind : Pending -> DdlOpKind
leftKind (PendingOnTable a) = addKind a
leftKind (PendingOnDomain _ _) = AddDomainCheck NotValid

public export
validatedKind : Pending -> DdlOpKind
validatedKind (PendingOnTable a) = validateKind a
validatedKind (PendingOnDomain _ _) = ValidateDomainCheck

-- What a change adds NOT VALID, and what it validates.
public export
addsPending : DdlChange ev -> List Pending
addsPending (AddNotValid a) = [PendingOnTable a]
addsPending (AlterDomainAddNotValid d c) = [PendingOnDomain d c.name]
addsPending _ = []

public export
validates : DdlChange ev -> List Pending
validates (ValidateConstraint a) = [PendingOnTable a]
validates (AlterDomainValidate d n) = [PendingOnDomain d n]
validates _ = []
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

||| The constraints a plan adds NOT VALID validate in a later transaction of the same plan, and every one is validated
||| by its end, so new writes are enforced from the ADD's commit, the rows before are verified at the VALIDATE's, and
||| no plan leaves an installation holding a constraint a later plan would read as valid.
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
validationWalk : (pending : List NotValidAdd) -> List (Transaction lockEv) -> List Unsafety
validationWalk pending [] = map (LeftNotValid . addKind) pending
validationWalk pending (t :: ts) =
  let cs = changesOf t
      validated = concatMap (\c => case c of { ValidateConstraint a => [a]; _ => [] }) cs
      added = concatMap (\c => case c of { AddNotValid a => [a]; _ => [] }) cs
      unadded = filter (\v => not (any (\a => addKey a == addKey v) pending)) validated in
  map (ValidatesUnadded . validateKind) unadded
  ++ validationWalk (added ++ filter (\a => not (any (\v => addKey a == addKey v) validated)) pending) ts

public export
validationFailures : List (Transaction lockEv) -> List Unsafety
validationFailures = validationWalk []

||| The proof term that a plan passes the gate: no lock, precondition or placement failure given the previous
||| snapshot's foreign keys and the domains, and every NOT VALID constraint validated in a later transaction of it.
||| Its constructor is private: `decidePlan` is the one way to make it, under the erased DDL axiom.
export
data PlanSafe : (previousForeignKeys : List StoredObject) -> (domains : List ObjKey) -> List (Transaction lockEv)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
validationWalk : (pending : List Pending) -> List (Transaction ev) -> List Unsafety
validationWalk pending [] = map (LeftNotValid . leftKind) pending
validationWalk pending (t :: ts) =
  let cs = changesOf t
      validated = concatMap validates cs
      added = concatMap addsPending cs
      unadded = filter (\v => not (any (\a => pendingKey a == pendingKey v) pending)) validated in
  map (ValidatesUnadded . validatedKind) unadded
  ++ validationWalk (added ++ filter (\a => not (any (\v => pendingKey a == pendingKey v) validated)) pending) ts

public export
validationFailures : List (Transaction ev) -> List Unsafety
validationFailures = validationWalk []

||| The proof term that a plan passes the gate: no lock or precondition failure given the previous
||| snapshot's foreign keys and the domains, and every NOT VALID constraint validated in a later transaction of it.
||| Its constructor is private: `decidePlan` is the one way to make it, under the erased DDL axiom.
export
data PlanSafe : (previousForeignKeys : List StoredObject) -> (domains : List ObjKey) -> List (Transaction ev)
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
             -> Type where
  MkPlanSafe : (0 table : Holds AxDdlLockTable) -> (0 safe : planFailures fks ds txs ++ validationFailures txs = [])
            -> PlanSafe fks ds txs

public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
data PlanDecision : (previousForeignKeys : List StoredObject) -> (domains : List ObjKey) -> List (Transaction lockEv)
=======
data PlanDecision : (previousForeignKeys : List StoredObject) -> (domains : List ObjKey) -> List (Transaction ev)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
data PlanDecision : (previousForeignKeys : List StoredObject) -> (domains : List ObjKey) -> List (Transaction ev)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
data PlanDecision : (previousForeignKeys : List StoredObject) -> (domains : List ObjKey) -> List (Transaction ev)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
data PlanDecision : (previousForeignKeys : List StoredObject) -> (domains : List ObjKey) -> List (Transaction ev)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                 -> Type where
  PlanPasses : (0 ev : PlanSafe fks ds txs) -> PlanDecision fks ds txs
  PlanFails  : (because : NonEmpty Unsafety) -> PlanDecision fks ds txs

||| Decide the gate for a whole plan. O(changes x (effects x tables + live foreign keys + transactions' adds)).
export
decidePlan : (0 table : Holds AxDdlLockTable) -> (fks : List StoredObject) -> (ds : List ObjKey)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
          -> (txs : List (Transaction lockEv)) -> PlanDecision fks ds txs
=======
          -> (txs : List (Transaction ev)) -> PlanDecision fks ds txs
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
          -> (txs : List (Transaction ev)) -> PlanDecision fks ds txs
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
          -> (txs : List (Transaction ev)) -> PlanDecision fks ds txs
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
          -> (txs : List (Transaction ev)) -> PlanDecision fks ds txs
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
decidePlan table fks ds txs with (planFailures fks ds txs ++ validationFailures txs) proof p
  _ | []        = PlanPasses (MkPlanSafe table p)
  _ | (f :: fs) = PlanFails (MkNonEmpty f fs)
