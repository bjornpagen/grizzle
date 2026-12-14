module Grizzle.Ddl.ConstraintName

-- Every constraint's name, spelled once. Ddl.Objects names each constraint it builds by these, and a write's refusal
-- table reads PostgreSQL's CONSTRAINT_NAME through constraintIdent, so the name a statement raises and the name the
-- refusal classifies are one spelling. What each raises: a primary or unique key 23505, a foreign key 23503, a NOT
-- NULL 23502, a column's or a domain's CHECK (its type's byte bound, NFC) and a tuple CHECK 23514.

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Check.Schema

%default total

||| A table's primary key: `<T>__pkey`.
export
primaryKeyIdent : UserName -> SqlIdent
primaryKeyIdent t = spell (Derived PrimaryKeyName (OnUser t []))

||| A table's key beyond its primary key, by its columns: `<T>__<cols>__key`.
export
uniqueIdent : UserName -> List UserName -> SqlIdent
uniqueIdent t cols = spell (Derived UniqueName (OnUser t cols))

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
