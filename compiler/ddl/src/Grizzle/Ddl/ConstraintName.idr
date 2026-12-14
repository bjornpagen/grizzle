module Grizzle.Ddl.ConstraintName

-- Every constraint's name, spelled once (Name's `spell`, which joins a derived name's parts with `__`). Ddl.Objects
-- names each constraint it builds by these, and a write's refusal table reads PostgreSQL's CONSTRAINT_NAME through
-- constraintIdent, so the name a statement raises and the name the refusal classifies are one spelling. What each
-- raises: a primary or unique key 23505, a foreign key 23503, a NOT NULL 23502, a column's or a domain's CHECK (its
-- type's byte bound, NFC) and a tuple CHECK 23514. A key's index lives in its schema's namespace, so its name holds
-- its table's; a name past NAMEDATALEN is refused at its declaration (Name's catalogue check), never truncated.

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Check.Schema
import Grizzle.Check.Schema.SetWise

%default total

||| A table's primary key: `<T>__pkey`.
export
primaryKeyIdent : UserName -> SqlIdent
primaryKeyIdent t = spell (Derived PrimaryKeyName (OnUser t []))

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

user : String -> Outcome UserName
user s = case userName s of
  IsUserName u    => Done u
  NotUserName _ _ => Internal (MkIce ("a name refused at its declaration reached DDL: " ++ s))

||| A computed attribute's check of a value its write's input gives: `<column>__derived__check` in its table's namespace,
||| the name the write function raises 23514 under where the given value is not the computed one (Plan.Statement's
||| ComputedCheck). The table holds no such object: the column is GENERATED, so no row can store another value.
export
computedCheckIdent : QualName -> String -> Outcome SqlIdent
computedCheckIdent t c = andThen (user t.name) (\tn => andThen (user c) (\cn => mapOutcome (columnCheckIdent tn cn) (user "derived")))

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

-- A UNIQUE constraint's declaration name: its first source's.
uniqueSourceName : UniqueSet -> String
uniqueSourceName u = case u.uniqueSources.neHead of
  DeclaredUnique k => k.declName.name
  ReferencedUnique k => k.declName.name

||| A UNIQUE constraint's name.
export
uniqueSetIdent : UniqueSet -> Outcome SqlIdent
uniqueSetIdent u = andThen (user u.uniqueRelation.name) (\t => mapOutcome (uniqueIdent t) (user (uniqueSourceName u)))

-- Whether a unique set stands for the declared key.
standsFor : DeclPath -> UniqueSet -> Bool
standsFor k u = any (\src => case src of { DeclaredUnique d => d == k; ReferencedUnique _ => False }) (neToList u.uniqueSources)

-- The constraint PostgreSQL raises when a write breaks an unconditional key: its own UNIQUE where it has one, else
-- (an implied key, Check.Schema.Keys.indexedKeys) the first key of its relation inside its columns, whose index was
-- created first and so is the one a duplicate meets first.
keyIdent : CheckedSchema -> ResolvedKey -> Outcome SqlIdent
keyIdent cs k = case findFirst (standsFor k.keyPath) uniques of
    Found u => uniqueSetIdent u
    Missing => case resolvedKeys cs k.keyRelation of
      Missing => Internal (MkIce ("a key of no relation: " ++ k.keyRelation.name))
      Found ks@(MkNonEmpty pk _) =>
        let indexed = neToList (indexedKeys (neMap (.keyColumns) ks)) in
        case findFirst (\o => andB (holdsKeyOf [o.keyColumns] k.keyColumns) (any (sameColumns o.keyColumns) indexed)) (neToList ks) of
          Found o => if o.keyPath == pk.keyPath then mapOutcome primaryKeyIdent (user pk.keyRelation.name)
                     else case findFirst (standsFor o.keyPath) uniques of
                       Found u => uniqueSetIdent u
                       Missing => Internal (MkIce ("an indexed key with no UNIQUE constraint: " ++ o.keyPath.declName.name))
          Missing => Internal (MkIce ("a key no index enforces: " ++ k.keyPath.declName.name))
  where
    uniques : List UniqueSet
    uniques = uniqueConstraints cs k.keyRelation

||| The name a write's refusal carries when it breaks the constraint: a relation's path names its primary key (the
||| CONSTRAINT_NAME PostgreSQL reports); an inclusion onto a key or a superkey, its foreign key; a declared key, the
||| UNIQUE constraint that enforces it (its own, or its implying key's); an inclusion checked at commit (onto a non-key
||| target, or set-wise), its commit check: the name the write function's probe raises 23514 under, in the child
||| table's own constraint namespace as a foreign key's.
export
constraintIdent : CheckedSchema -> DeclPath -> Outcome SqlIdent
constraintIdent cs k = case k.declKind of
  DeclRelation => mapOutcome primaryKeyIdent (user k.declName.name)
  DeclConstraint => case findFirst (\i => i.path == k) (resolvedInclusions cs) of
    Found i => case i.enforcement of
      Immediate => andThen (user i.child.name) (\t => mapOutcome (foreignKeyIdent t) (user k.declName.name))
      AtCommit  => commitCheckOf i.child
    Missing => case declaredKeyAt cs k of
      Found dk => case everywhereKey dk of
        Found rk => keyIdent cs rk
        Missing => Internal (MkIce ("a key over selected rows or overlap terms reached DDL (Keys declines it): " ++ k.declName.name))
      Missing => case findFirst (\s => s.path == k) (setWiseInclusions cs) of
        Found s => commitCheckOf s.child
        Missing => Internal (MkIce ("a constraint no PostgreSQL constraint or commit check enforces: " ++ k.declName.name))
  _ => Internal (MkIce ("not a constraint: " ++ k.declName.name))
  where
    commitCheckOf : QualName -> Outcome SqlIdent
    commitCheckOf child = andThen (user child.name) (\t => mapOutcome (foreignKeyIdent t) (user k.declName.name))
