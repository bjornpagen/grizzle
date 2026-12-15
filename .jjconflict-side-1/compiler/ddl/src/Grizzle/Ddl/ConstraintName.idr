module Grizzle.Ddl.ConstraintName

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
-- Every constraint's name, spelled once. Ddl.Objects names each constraint it builds by these, and a write's refusal
-- table reads PostgreSQL's CONSTRAINT_NAME through constraintIdent, so the name a statement raises and the name the
-- refusal classifies are one spelling. What each raises: a primary or unique key 23505, a foreign key 23503, a NOT
-- NULL 23502, a column's or a domain's CHECK (its type's byte bound, NFC) and a tuple CHECK 23514.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- Every constraint's name, spelled once (Name's `spell`, which joins a derived name's parts with `__`). Ddl.Objects
-- names each constraint it builds by these, and a write's refusal table reads PostgreSQL's CONSTRAINT_NAME through
-- constraintIdent, so the name a statement raises and the name the refusal classifies are one spelling. What each
-- raises: a primary or unique key 23505, a foreign key 23503, a NOT NULL 23502, a column's or a domain's CHECK (its
-- type's byte bound, NFC) and a tuple CHECK 23514. A key's index lives in its schema's namespace, so its name holds
-- its table's; a name past NAMEDATALEN is refused at its declaration (Name's catalogue check), never truncated.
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

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Check.Schema
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c

%default total

||| A table's primary key: `<T>_pkey`.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Analysis.Catalogue
import Grizzle.Schema.Env

%default total

||| A table's primary key: `<T>__pkey`.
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
primaryKeyIdent : UserName -> SqlIdent
primaryKeyIdent t = spell (Derived PrimaryKeyName (OnUser t []))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A table's key beyond its primary key, by its columns: `<T>_<cols>_key`.
export
uniqueIdent : UserName -> List UserName -> SqlIdent
uniqueIdent t cols = spell (Derived UniqueName (OnUser t cols))

||| A child table's foreign key, by its inclusion dependency's name: `<T>_<inclusion>_fkey`.
export
foreignKeyIdent : UserName -> UserName -> SqlIdent
foreignKeyIdent t k = spell (Derived ForeignKeyName (OnUser t [k]))

||| A table's CHECK of a tuple constraint, by the constraint's name: `<T>_<constraint>_check`.
export
tupleCheckIdent : UserName -> UserName -> SqlIdent
tupleCheckIdent t k = spell (Derived CheckName (OnUser t [k]))

||| A column's CHECK of its type, by the column and the check's tag: `<T>_<column>_<tag>_check`.
export
columnCheckIdent : UserName -> UserName -> UserName -> SqlIdent
columnCheckIdent t c tag = spell (Derived CheckName (OnUser t [c, tag]))

||| A domain's CHECK of its base type, by the check's tag: `<D>_<tag>_check`.
export
domainCheckIdent : UserName -> UserName -> SqlIdent
domainCheckIdent d tag = spell (Derived CheckName (OnUser d [tag]))

||| A column's NOT NULL: `<T>_<column>_not_null`.
export
notNullIdent : UserName -> UserName -> SqlIdent
notNullIdent t c = spell (Derived NotNullName (OnUser t [c]))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A table's UNIQUE constraint beside its primary key, by the declaration it first stands for (a declared key, else the
||| inclusion dependency referencing it): `<T>__<decl>__key`.
export
uniqueIdent : UserName -> UserName -> SqlIdent
uniqueIdent t decl = spell (Derived UniqueName (OnUser t [decl]))

||| A child table's foreign key, by its inclusion dependency's name alone, in the table's own constraint namespace.
export
foreignKeyIdent : UserName -> UserName -> SqlIdent
foreignKeyIdent t k = spell (TableConstraint t (DeclaredConstraint k))

||| A table's CHECK of a tuple constraint, by the constraint's name alone, in the table's own constraint namespace.
export
tupleCheckIdent : UserName -> UserName -> SqlIdent
tupleCheckIdent t k = spell (TableConstraint t (DeclaredConstraint k))

||| A column's CHECK of its type, by the column and the check's tag: `<column>__<tag>__check` in the table's namespace.
export
columnCheckIdent : UserName -> UserName -> UserName -> SqlIdent
columnCheckIdent t c tag = spell (TableConstraint t (ColumnCheck c tag))

||| A domain's CHECK of its base type, by the check's tag: `<tag>__check` in the domain's namespace.
export
domainCheckIdent : UserName -> UserName -> SqlIdent
domainCheckIdent d tag = spell (TableConstraint d (DomainCheck tag))

||| A column's NOT NULL: `<column>__not_null` in the table's namespace.
export
notNullIdent : UserName -> UserName -> SqlIdent
notNullIdent t c = spell (TableConstraint t (NotNullOf c))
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

user : String -> Outcome UserName
user s = case userName s of
  IsUserName u    => Done u
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  NotUserName _ _ => Internal (MkIce ("a name refused at its declaration reached DDL: " ++ s))

indexed : List a -> List (Nat, a)
indexed = go 0
  where
    go : Nat -> List a -> List (Nat, a)
    go _ []        = []
    go i (x :: xs) = (i, x) :: go (S i) xs

||| A constraint's node in the description, where its refusal stands.
export
constraintPath : CheckedSchema -> DeclPath -> Outcome JsonPath
constraintPath cs k = case firstFound at (indexed (neToList (checkedDesc cs).schemas)) of
    Found p => Done p
    Missing => Internal (MkIce ("a checked constraint not declared: " ++ k.declName.name))
  where
    at : (Nat, SchemaDesc) -> Lookup JsonPath
    at (i, s) = case findFirst (\(_, c) => s.name.text == k.declName.schema.schemaText && c.name.text == k.declName.name) (indexed s.constraints) of
      Found (j, _) => Found ([AtKey "schemas", AtIndex i, AtKey "constraints", AtIndex j])
      Missing      => Missing

||| The name PostgreSQL reports (CONSTRAINT_NAME) when a write breaks the constraint: a relation's path names its
||| primary key; an inclusion onto a key, its foreign key. An inclusion onto a non-key target is no PostgreSQL
||| constraint (a constraint check at commit, not built), refused at its node as Ddl.Objects refuses it.
export
constraintIdent : CheckedSchema -> DeclPath -> Outcome SqlIdent
constraintIdent cs k = case k.declKind of
  DeclRelation => mapOutcome primaryKeyIdent (user k.declName.name)
  DeclConstraint => case findFirst (\i => i.path == k) (resolvedInclusions cs) of
    Found i => case i.enforcement of
      Immediate => andThen (user i.child.name) (\t => mapOutcome (foreignKeyIdent t) (user k.declName.name))
      AtCommit  => andThen (constraintPath cs k) (\p => Refused (neSingleton (MkRefusal (InDescription p)
                     (NotImplemented ("an inclusion dependency onto a non-key target, checked at commit: " ++ k.declName.name)))))
    Missing => Internal (MkIce ("a constraint no PostgreSQL constraint enforces: " ++ k.declName.name))
  _ => Internal (MkIce ("not a constraint: " ++ k.declName.name))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  NotUserName _ _ => Internal (MkIce InDdlConstraintName (Unadmitted (AdmittedName WholeInstallation)))

||| A computed attribute's check of a value its write's input gives: `<column>__derived__check` in its table's namespace,
||| the name the write function raises 23514 under where the given value is not the computed one (Plan.Statement's
||| InputCheck). The table holds no such object: the column is GENERATED, so no row can store another value.
export
computedCheckIdent : QualName -> UserName -> Outcome SqlIdent
computedCheckIdent t c = andThen (user t.name) (\tn => mapOutcome (columnCheckIdent tn c) (user "derived"))

||| A relation's primary key constraint's name.
export
primaryKeyOf : (s : CheckedSchema) -> Decl (envOf s) KRelation -> Outcome SqlIdent
primaryKeyOf s r = mapOutcome primaryKeyIdent (user (declName (envOf s) r).name)

||| A relation's UNIQUE constraint's name: its first source's declaration (Keys.uniqueName), on the relation's table.
export
uniqueOf : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> UniqueEntry (Column s r) (Decl (envOf s) KConstraint) -> Outcome SqlIdent
uniqueOf s r u = andThen (user (declName (envOf s) r).name) (\t => mapOutcome (uniqueIdent t) (user (declName (envOf s) (uniqueName u)).name))

||| A key whose last term is an overlap: its UNIQUE ... WITHOUT OVERLAPS constraint, and the GiST index PostgreSQL
||| names after it, `<table>__<columns>__excl` (Derived ExclusionName over its equality columns then its range column),
||| the name a write that overlaps a row reports under 23P01.
export
overlapKeyIdent : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> OverlapKeyEntry s r -> Outcome SqlIdent
overlapKeyIdent s r k =
  andThen (user (declName (envOf s) r).name) (\t =>
  andThen (Done (map (columnName s) (neToList k.equal ++ [k.period]))) (\cs =>
  Done (spell (Derived ExclusionName (OnUser t cs)))))

||| A declared key's own name, as its UNIQUE is named (`<T>__<decl>__key`, in its schema's relation namespace): a key over
||| selected rows' partial unique index, the name PostgreSQL reports (CONSTRAINT_NAME) when a write puts two selected rows
||| at one key; and a probed key over a derived relation, the name its commit-time probe refuses two rows at one key under.
export
declaredKeyIdent : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> Decl (envOf s) KConstraint -> Outcome SqlIdent
declaredKeyIdent s r k =
  andThen (user (declName (envOf s) r).name) (\t => mapOutcome (uniqueIdent t) (user (declName (envOf s) k).name))


-- The UNIQUE of the relation a declared key's index is: the one whose sources hold the key's declaration.
uniqueHolding : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> Decl (envOf s) KConstraint -> Lookup (UniqueEntry (Column s r) (Decl (envOf s) KConstraint))
uniqueHolding s r d = findFirst (\u => any holds (neToList u.sources)) (relationUniques s r)
  where
    holds : UniqueSource (Decl (envOf s) KConstraint) -> Bool
    holds (DeclaredUnique k) = case decEqDecl k d of { Yes _ => True; No _ => False }
    holds (ReferencedUnique _) = False

||| The name PostgreSQL reports (CONSTRAINT_NAME) when a write breaks the constraint, read off the role the catalogue
||| minted it with, never found again by path: a declared key, the constraint its enforcer names (its own UNIQUE; for
||| an implied key, the primary key or the indexed key inside it, whose index a duplicate meets first); an inclusion
||| dependency, its foreign key (23503) or its commit check (the name the write function's probe raises 23514 under), both
||| named by the declaration on the child's table; a tuple constraint, its CHECK (23514), named by the declaration on its
||| relation's table.
export
constraintIdent : (s : CheckedSchema) -> (d : Decl (envOf s) KConstraint) -> Outcome SqlIdent
constraintIdent s d = case constraintRole s d of
    KeyOf r k => case keyEnforcer k of
      PrimaryIndex => primaryKeyOf s r
      ImpliedByPrimary => primaryKeyOf s r
      OwnUnique => enforcedBy r d
      ImpliedBy o => enforcedBy r o
    OverlapKeyOf r k => overlapKeyIdent s r k
    PartialKeyOf r _ _ => declaredKeyIdent s r d
    -- a key over a derived relation probed at commit: its probe's violation is named as its UNIQUE would be
    ProbedKeyOf r _ => declaredKeyIdent s r d
    InclusionOf child _ => andThen (user (declName (envOf s) child).name) (\t => mapOutcome (foreignKeyIdent t) (user (declName (envOf s) d).name))
    TupleOf r _ => andThen (user (declName (envOf s) r).name) (\t => mapOutcome (tupleCheckIdent t) (user (declName (envOf s) d).name))
    -- a dense sequence owning a position is held by the stamp and the primary key (group, position) it ends
    DenseSequenceOf r _ => primaryKeyOf s r
    -- a tuple constraint over a derived relation its body proves is never violated; its name is a CHECK's, never emitted
    ProvedTupleOf r => andThen (user (declName (envOf s) r).name) (\t => mapOutcome (tupleCheckIdent t) (user (declName (envOf s) d).name))
    -- a tuple constraint over a derived relation probed at commit: its probe's violation is named as its CHECK would be
    ProbedTupleOf r _ => andThen (user (declName (envOf s) r).name) (\t => mapOutcome (tupleCheckIdent t) (user (declName (envOf s) d).name))
    -- a sequence's member group onto its owner's key: its foreign key, on the member's table
    SequenceOf q => andThen (user (declName (envOf s) q.member).name) (\t => mapOutcome (foreignKeyIdent t) (user (declName (envOf s) d).name))
    -- a fold is held by the program appending its members, its accumulators no caller writes: the owner's primary key
    -- names it, the row its end stands in
    FoldOf f => primaryKeyOf s f.owner
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
    -- a hierarchy is one name on its relation's table, its slots' key's (`<T>__<decl>__key`): its partial unique index
    -- (23505), its row law's CHECK (23514) and its laws' commit-time probes (23514) all raise under it
    HierarchyOf q => declaredKeyIdent s q.relation d
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    -- a hierarchy is one name on its relation's table, its slots' key's (`<T>__<decl>__key`): its partial unique index
    -- (23505), its row law's CHECK (23514) and its laws' commit-time probes (23514) all raise under it
    HierarchyOf q => declaredKeyIdent s q.relation d
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    -- a hierarchy is one name on its relation's table, its slots' key's (`<T>__<decl>__key`): its partial unique index
    -- (23505), its row law's CHECK (23514) and its laws' commit-time probes (23514) all raise under it
    HierarchyOf q => declaredKeyIdent s q.relation d
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  where
    enforcedBy : (r : Decl (envOf s) KRelation) -> Decl (envOf s) KConstraint -> Outcome SqlIdent
    enforcedBy r k = case uniqueHolding s r k of
      Found u => uniqueOf s r u
      Missing => Internal (MkIce InDdlConstraintName (Disagreed KeyIndexUnique (SubjectDecl (declPath (envOf s) k))))

||| A catalogue constraint's name as the DDL spells it, the name a refusal of its violation carries: a relation's
||| primary key's by its relation (primaryKeyOf), a declared constraint's by its declaration (constraintIdent).
export
constraintRefIdent : (s : CheckedSchema) -> ConstraintRef -> Outcome SqlIdent
constraintRefIdent s (PrimaryKeyOf q) = case relationNamed s q of
  Found r => primaryKeyOf s r
  Missing => Internal (MkIce InDdlConstraintName (Missed (LookupDecl (MkDeclPath DeclRelation q))))
constraintRefIdent s (ConstraintDecl q) = case constraintNamed s q of
  Found d => constraintIdent s d
  Missing => Internal (MkIce InDdlConstraintName (Missed (LookupDecl (MkDeclPath DeclConstraint q))))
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
