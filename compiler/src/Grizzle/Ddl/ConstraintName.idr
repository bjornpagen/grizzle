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
import Grizzle.Analysis.Catalogue
import Grizzle.Schema.Env

%default total

||| A table's primary key: `<T>__pkey`.
export
primaryKeyIdent : IdentName -> SqlIdent
primaryKeyIdent t = spell (Derived PrimaryKeyName (OnUser t []))

||| A table's UNIQUE constraint beside its primary key, by the declaration it first stands for (a declared key, else the
||| inclusion dependency referencing it): `<T>__<decl>__key`.
export
uniqueIdent : IdentName -> IdentName -> SqlIdent
uniqueIdent t decl = spell (Derived UniqueName (OnUser t [decl]))

||| A child table's foreign key, by its inclusion dependency's name alone, in the table's own constraint namespace.
export
foreignKeyIdent : IdentName -> IdentName -> SqlIdent
foreignKeyIdent t k = spell (TableConstraint t (DeclaredConstraint k))

||| A denial constraint's name (23514), spelled by the constraint's own name alone.
export
denialIdent : IdentName -> SqlIdent
denialIdent k = spell (TableConstraint k (DeclaredConstraint k))

||| A table's CHECK of a tuple constraint, by the constraint's name alone, in the table's own constraint namespace.
export
tupleCheckIdent : IdentName -> IdentName -> SqlIdent
tupleCheckIdent t k = spell (TableConstraint t (DeclaredConstraint k))

||| A column's CHECK of its type, by the column and the check's tag: `<column>__<tag>__check` in the table's namespace.
export
columnCheckIdent : IdentName -> IdentName -> IdentName -> SqlIdent
columnCheckIdent t c tag = spell (TableConstraint t (ColumnCheck c tag))

||| A domain's CHECK of its base type, by the check's tag: `<tag>__check` in the domain's namespace.
export
domainCheckIdent : IdentName -> IdentName -> SqlIdent
domainCheckIdent d tag = spell (TableConstraint d (DomainCheck tag))

||| A column's NOT NULL: `<column>__not_null` in the table's namespace.
export
notNullIdent : IdentName -> IdentName -> SqlIdent
notNullIdent t c = spell (TableConstraint t (NotNullOf c))

user : String -> Outcome IdentName
user s = case identName s of
  IsIdentName u    => Done u
  NotIdentName _ => Internal (MkIce InDdlConstraintName (Unadmitted (AdmittedName WholeInstallation)))

||| A computed attribute's check of a value its write's input gives: `<column>__derived__check` in its table's namespace,
||| the name the write function raises 23514 under where the given value is not the computed one (Plan.Statement's
||| InputCheck). The table holds no such object: the column is GENERATED, so no row can store another value.
export
computedCheckIdent : QualName -> IdentName -> Outcome SqlIdent
computedCheckIdent t c = andThen (user t.name.userNameText) (\tn => mapOutcome (columnCheckIdent tn c) (user "derived"))

||| A relation's primary key constraint's name.
export
primaryKeyOf : (s : CheckedSchema) -> Decl (envOf s) KRelation -> Outcome SqlIdent
primaryKeyOf s r = Done (primaryKeyIdent (declIdent (envOf s) r))

||| A relation's UNIQUE constraint's name: its first source's declaration (Keys.uniqueName), on the relation's table.
export
uniqueOf : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> UniqueEntry (Column s r) (Decl (envOf s) KConstraint) -> Outcome SqlIdent
uniqueOf s r u = Done (uniqueIdent (declIdent (envOf s) r) (declIdent (envOf s) (uniqueName u)))

||| A key whose last term is an overlap: its UNIQUE ... WITHOUT OVERLAPS constraint, and the GiST index PostgreSQL
||| names after it, `<table>__<columns>__excl` (Derived ExclusionName over its equality columns then its range column),
||| the name a write that overlaps a row reports under 23P01.
export
overlapKeyIdent : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> OverlapKeyEntry s r -> Outcome SqlIdent
overlapKeyIdent s r k =
  Done (spell (Derived ExclusionName (OnUser (declIdent (envOf s) r) (map (columnName s) (k.equal ++ [k.period])))))

||| A declared key's own name, as its UNIQUE is named (`<T>__<decl>__key`, in its schema's relation namespace): a key over
||| selected rows' partial unique index, the name PostgreSQL reports (CONSTRAINT_NAME) when a write puts two selected rows
||| at one key; and a probed key over a derived relation, the name its commit-time probe refuses two rows at one key under.
export
declaredKeyIdent : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> Decl (envOf s) KConstraint -> Outcome SqlIdent
declaredKeyIdent s r k =
  Done (uniqueIdent (declIdent (envOf s) r) (declIdent (envOf s) k))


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
    InclusionOf child _ => Done (foreignKeyIdent (declIdent (envOf s) child) (declIdent (envOf s) d))
    -- an inclusion into an import's key: its foreign key onto the publisher's key, on the child's table
    ImportReferenceOf child _ _ => Done (foreignKeyIdent (declIdent (envOf s) child) (declIdent (envOf s) d))
    PeriodReferenceOf child _ _ _ => Done (foreignKeyIdent (declIdent (envOf s) child) (declIdent (envOf s) d))
    TupleOf r _ => Done (tupleCheckIdent (declIdent (envOf s) r) (declIdent (envOf s) d))
    -- a base-table tuple constraint over an accumulated column probed at commit: its probe raises 23514 under its CHECK name
    AccumulatedTupleOf r _ => Done (tupleCheckIdent (declIdent (envOf s) r) (declIdent (envOf s) d))
    -- a dense sequence owning a position is held by the stamp and the primary key (group, position) it ends
    DenseSequenceOf r _ => primaryKeyOf s r
    -- a tuple constraint over a derived relation its body proves is never violated; its name is a CHECK's, never emitted
    FirstWriterOf r => primaryKeyOf s r
    ProvedTupleOf r => Done (tupleCheckIdent (declIdent (envOf s) r) (declIdent (envOf s) d))
    -- a tuple constraint over a derived relation probed at commit: its probe's violation is named as its CHECK would be
    ProbedTupleOf r _ => Done (tupleCheckIdent (declIdent (envOf s) r) (declIdent (envOf s) d))
    -- a denial constraint: its commit-time probe raises 23514 under the denial's own name
    ProvedDenialOf => Done (denialIdent (declIdent (envOf s) d))
    DenialOf _ _ _ => Done (denialIdent (declIdent (envOf s) d))
    -- a sequence's member group onto its owner's key: its foreign key, on the member's table
    SequenceOf q => Done (foreignKeyIdent (declIdent (envOf s) q.member) (declIdent (envOf s) d))
    -- a fold is held by the program appending its members, its accumulators no caller writes: the owner's primary key
    -- names it, the row its end stands in
    FoldOf f => primaryKeyOf s f.owner
    -- a hierarchy is one name on its relation's table, its slots' key's (`<T>__<decl>__key`): its partial unique index
    -- (23505), its row law's CHECK (23514) and its laws' commit-time probes (23514) all raise under it
    HierarchyOf q => declaredKeyIdent s q.relation d
    ErasableLinkOf _ r _ => primaryKeyOf s r
    EraseGuardOf _ _ _ _ _ _ => Done (denialIdent (declIdent (envOf s) d))
    ActionBudgetOf _ _ => Done (denialIdent (declIdent (envOf s) d))
    NoForeignRootOf _ => Done (denialIdent (declIdent (envOf s) d))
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

||| A unique index's name, the name a write that meets it is refused under (23505): its primary key's, a UNIQUE's by its
||| first source, a constraint's partial index by its declaration (`<T>__<decl>__key`).
export
uniqueIndexIdent : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> UniqueIndex s r -> Outcome SqlIdent
uniqueIndexIdent s r ix = case ix.origin of
  UniquePrimary => primaryKeyOf s r
  UniqueDeclared _ u => uniqueOf s r u
  UniqueImplied u => uniqueOf s r u
  UniqueSelected d => declaredKeyIdent s r d

