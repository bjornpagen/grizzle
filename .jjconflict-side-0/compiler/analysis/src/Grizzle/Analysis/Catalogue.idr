||| The catalogue: every program of an installation as its statements and accesses, and every constraint as the
||| atoms of its violation query, in the vocabulary the concurrency proof reads.
|||
||| Architecture section 2.14. A program's statements are its accesses in the statement types of Vandevoort,
||| Ketsman, Koch and Neven ("Detecting Robustness against MVRC for Transaction Programs with Predicate Reads",
||| EDBT 2023, Figure 5), each with its attribute sets and the lock groups whose key its parameters bind. The
||| catalogue is closed: nothing else runs against the installation's relations (only grizzle writes).
module Grizzle.Analysis.Catalogue

import Data.List
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Json
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Data.Fin
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.TypeSpelling
import Grizzle.Desc.Interface
import Grizzle.Schema.Names
import Grizzle.Json
import Grizzle.Name
import Grizzle.Desc.Ast
import Grizzle.Base.Collections
import Grizzle.Refusal
import Grizzle.Sql.Ast
import Decidable.Equality
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Logical.Write
import Grizzle.Logical.Program
import Grizzle.Check.Program
import Grizzle.Logical.Build
import Grizzle.Check.Schema
import Grizzle.Schema.Env
import Grizzle.Check.Schema.SetWise
import Grizzle.Check.Schema.Derived
import Grizzle.Logical.SetWiseCheck
import Grizzle.Logical.Definitions
import Grizzle.Logical.DerivedCheck
import Grizzle.Schema.Env
import Grizzle.Analysis.Delta.Shape
import Grizzle.Analysis.Delta.Term
import Grizzle.Analysis.Delta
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

%default total

-- ===========================================================================================================
-- Attribute sets
-- ===========================================================================================================

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A set of a relation's attributes, by their ordinals in its heading. Inserts and deletes touch every
=======
||| A set of a relation's attributes, by their names: an attribute is the same attribute in every generation of its
||| relation whatever columns are added beside it, so two catalogues (two generations side by side, `checkAcross`)
||| compare attributes by identity, never by a heading ordinal a new column shifts. Inserts and deletes touch every
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
||| A set of a relation's attributes, by their names: an attribute is the same attribute in every generation of its
||| relation whatever columns are added beside it, so two catalogues (two generations side by side, `checkAcross`)
||| compare attributes by identity, never by a heading ordinal a new column shifts. Inserts and deletes touch every
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
||| A set of a relation's attributes, by their names: an attribute is the same attribute in every generation of its
||| relation whatever columns are added beside it, so two catalogues (two generations side by side, `checkAcross`)
||| compare attributes by identity, never by a heading ordinal a new column shifts. Inserts and deletes touch every
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| A set of a relation's attributes, by their names: an attribute is the same attribute in every generation of its
||| relation whatever columns are added beside it, so two catalogues (two generations side by side, `checkAcross`)
||| compare attributes by identity, never by a heading ordinal a new column shifts. Inserts and deletes touch every
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| attribute (`allAttrs`, EDBT 2023: "Attr(o) = Attr(R)" for an insert or a delete).
export
data Attrs : Type where
  AllAttrs : Attrs
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  SomeAttrs : (ascending : List Bits32) -> Attrs

insertAsc : Bits32 -> List Bits32 -> List Bits32
=======
  SomeAttrs : (ascending : List AttrName) -> Attrs

insertAsc : AttrName -> List AttrName -> List AttrName
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  SomeAttrs : (ascending : List AttrName) -> Attrs

insertAsc : AttrName -> List AttrName -> List AttrName
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  SomeAttrs : (ascending : List AttrName) -> Attrs

insertAsc : AttrName -> List AttrName -> List AttrName
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  SomeAttrs : (ascending : List AttrName) -> Attrs

insertAsc : AttrName -> List AttrName -> List AttrName
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
insertAsc x [] = [x]
insertAsc x (y :: ys) =
  if x < y then x :: y :: ys
  else if x == y then y :: ys
  else y :: insertAsc x ys

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| The attribute set of these ordinals, held ascending without repeats.
export
attrs : List Bits32 -> Attrs
attrs xs = SomeAttrs (foldr insertAsc [] xs)

=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The attribute set of these names, held ascending without repeats.
export
attrs : List AttrName -> Attrs
attrs xs = SomeAttrs (foldr insertAsc [] xs)

||| The attributes at these positions of a heading. Every position a catalogue states is one its heading holds; one past
||| it would name no attribute, and the set is then every attribute, so the analyses see more conflicts, never fewer.
export
attrsAt : (Heading r) -> List Nat -> Attrs
attrsAt h ns = named [] ns
  where
    named : List AttrName -> List Nat -> Attrs
    named acc [] = attrs acc
    named acc (n :: rest) = case indexList n h.attributes of
      Found a => named (attributeName a :: acc) rest
      Missing => AllAttrs

||| Every attribute either set holds.
export
attrsUnion : Attrs -> Attrs -> Attrs
attrsUnion AllAttrs _ = AllAttrs
attrsUnion _ AllAttrs = AllAttrs
attrsUnion (SomeAttrs xs) (SomeAttrs ys) = attrs (xs ++ ys)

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
allAttrs : Attrs
allAttrs = AllAttrs

export
noAttrs : Attrs
noAttrs = SomeAttrs []

export
attrsEmpty : Attrs -> Bool
attrsEmpty AllAttrs = False
attrsEmpty (SomeAttrs []) = True
attrsEmpty (SomeAttrs (_ :: _)) = False

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
meetAsc : List Bits32 -> List Bits32 -> Bool
=======
meetAsc : List AttrName -> List AttrName -> Bool
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
meetAsc : List AttrName -> List AttrName -> Bool
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
meetAsc : List AttrName -> List AttrName -> Bool
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
meetAsc : List AttrName -> List AttrName -> Bool
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
meetAsc [] _ = False
meetAsc (_ :: _) [] = False
meetAsc (x :: xs) (y :: ys) =
  if x == y then True
  else if x < y then meetAsc xs (y :: ys)
  else meetAsc (x :: xs) ys

||| Whether two attribute sets share an attribute.
export
attrsMeet : Attrs -> Attrs -> Bool
attrsMeet AllAttrs b = not (attrsEmpty b)
attrsMeet a AllAttrs = not (attrsEmpty a)
attrsMeet (SomeAttrs xs) (SomeAttrs ys) = meetAsc xs ys

export
Eq Attrs where
  AllAttrs == AllAttrs = True
  SomeAttrs xs == SomeAttrs ys = xs == ys
  _ == _ = False

-- ===========================================================================================================
-- Relations, lock groups and their keys
-- ===========================================================================================================

||| A relation of the installation, base or derived, by its schema-qualified name.
public export
record RelRef where
  constructor MkRelRef
  relName : QualName

export
Eq RelRef where
  MkRelRef a == MkRelRef b = a == b

export
Ord RelRef where
  compare (MkRelRef a) (MkRelRef b) = compare a b

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A constraint of the installation, by the identity the checker gives it.
public export
record ConstraintRef where
  constructor MkConstraintRef
  constraintId : String

export
Eq ConstraintRef where
  MkConstraintRef a == MkConstraintRef b = a == b

export
Ord ConstraintRef where
  compare (MkConstraintRef a) (MkConstraintRef b) = compare a b

||| A lock group taken at a key: a declared one (the rows under one key prefix, taken as one), or a constraint's
||| own key (one lock per key value of a key or an inclusion dependency whose atoms lie in several declared
||| groups: its writers and its probes meet at the value, not at a group).
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A constraint of the installation: a base relation's primary key, by its relation, or a declared constraint (a key,
||| an exclusion, an inclusion dependency or a tuple constraint), by its declaration. No other constraint is the
||| catalogue's: a write's guard and a computed attribute's check are its refusals' (Plan.Statement.Violated).
public export
data ConstraintRef : Type where
  PrimaryKeyOf : (relation : QualName) -> ConstraintRef
  ConstraintDecl : (constraint : QualName) -> ConstraintRef

constraintRefTag : ConstraintRef -> Bits8
constraintRefTag (ConstraintDecl _) = 0
constraintRefTag (PrimaryKeyOf _) = 1

export
Eq ConstraintRef where
  PrimaryKeyOf a == PrimaryKeyOf b = a == b
  ConstraintDecl a == ConstraintDecl b = a == b
  _ == _ = False

||| By kind (a declared constraint first), then by name: the order of their identities' texts (`constraintId`), as
||| a name's characters all follow the `.` between its schema and its name.
export
Ord ConstraintRef where
  compare (PrimaryKeyOf a) (PrimaryKeyOf b) = compare a b
  compare (ConstraintDecl a) (ConstraintDecl b) = compare a b
  compare a b = compare (constraintRefTag a) (constraintRefTag b)

||| A constraint's declaration path: a primary key's is its relation's.
export
constraintPath : ConstraintRef -> DeclPath
constraintPath (PrimaryKeyOf q) = MkDeclPath DeclRelation q
constraintPath (ConstraintDecl q) = MkDeclPath DeclConstraint q

||| A constraint's identity text, its kind's word then its qualified name (`key s.r`, `constraint s.c`): the
||| catalogue's wire form of it, and the frame a constraint key's lock tag hashes, so it never changes for a
||| declaration that stays.
export
constraintId : ConstraintRef -> String
constraintId (PrimaryKeyOf q) = "key " ++ q.schema.schemaText ++ "." ++ q.name
constraintId (ConstraintDecl q) = "constraint " ++ q.schema.schemaText ++ "." ++ q.name

||| How many values a bulk group's grain takes: at most `values` (every grain attribute of a type of finitely many
||| values: an enumeration's labels, a boolean's two), or unbounded, at most one a row.
public export
data GrainDomain : Type where
  FiniteGrain : (values : Nat) -> GrainDomain
  OpenGrain : GrainDomain

export
Eq GrainDomain where
  FiniteGrain a == FiniteGrain b = a == b
  OpenGrain == OpenGrain = True
  _ == _ = False

||| A lock group taken at a key: a declared one (the rows under one key prefix, taken as one), a constraint's own key
||| (one lock per key value of a key or an inclusion dependency whose atoms lie in several declared groups: its
||| writers and its probes meet at the value, not at a group), or a bulk group's grain (one lock per value of the
||| grain's attributes, a projection of the group's key: a batch writer holds it exclusively in place of its rows' keys,
||| a writer of single keys shared beside its key's own). Every row of a grain's instance lies in the instances of the
||| group keys projecting to its value, so a grain's binding is a function of the group's.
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
data GroupId : Type where
  Declared : (group : QualName) -> GroupId
  ConstraintKey : (constraint : ConstraintRef) -> GroupId
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
  GrainOf : (group : QualName) -> (domain : GrainDomain) -> GroupId
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  GrainOf : (group : QualName) -> (domain : GrainDomain) -> GroupId
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  GrainOf : (group : QualName) -> (domain : GrainDomain) -> GroupId
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  GrainOf : (group : QualName) -> (domain : GrainDomain) -> GroupId
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

groupIdTag : GroupId -> Bits8
groupIdTag (Declared _) = 0
groupIdTag (ConstraintKey _) = 1
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
groupIdTag (GrainOf _ _) = 2
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
groupIdTag (GrainOf _ _) = 2
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
groupIdTag (GrainOf _ _) = 2
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
groupIdTag (GrainOf _ _) = 2
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

export
Eq GroupId where
  Declared a == Declared b = a == b
  ConstraintKey a == ConstraintKey b = a == b
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
  GrainOf a d == GrainOf b e = andB (a == b) (d == e)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  GrainOf a d == GrainOf b e = andB (a == b) (d == e)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  GrainOf a d == GrainOf b e = andB (a == b) (d == e)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  GrainOf a d == GrainOf b e = andB (a == b) (d == e)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  _ == _ = False

export
Ord GroupId where
  compare (Declared a) (Declared b) = compare a b
  compare (ConstraintKey a) (ConstraintKey b) = compare a b
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
  compare (GrainOf a _) (GrainOf b _) = compare a b
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  compare (GrainOf a _) (GrainOf b _) = compare a b
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  compare (GrainOf a _) (GrainOf b _) = compare a b
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  compare (GrainOf a _) (GrainOf b _) = compare a b
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  compare a b = compare (groupIdTag a) (groupIdTag b)

||| A lock group: one taken at a key, or a whole relation, whose lock has no key. Every access can be serialized
||| by its relation's whole-relation lock; a keyed group serializes only the accesses whose parameters bind its key.
public export
data LockGroupRef : Type where
  KeyedGroup : (group : GroupId) -> LockGroupRef
  WholeRelation : (rel : RelRef) -> LockGroupRef

lockGroupTag : LockGroupRef -> Bits8
lockGroupTag (KeyedGroup _) = 0
lockGroupTag (WholeRelation _) = 1

export
Eq LockGroupRef where
  KeyedGroup a == KeyedGroup b = a == b
  WholeRelation a == WholeRelation b = a == b
  _ == _ = False

||| Keyed groups first (declared ones, then constraints' keys), then whole relations, each by name: the lock
||| order's group order (`RankTable`).
export
Ord LockGroupRef where
  compare (KeyedGroup a) (KeyedGroup b) = compare a b
  compare (WholeRelation a) (WholeRelation b) = compare a b
  compare a b = compare (lockGroupTag a) (lockGroupTag b)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| One column of a lock key: a parameter, a field of a batch parameter's rows (one key per row), a claim, a
||| constant, or a column a read statement of the function found (the function then takes its locks right after
||| that statement, every statement before being a read that locks nothing).
public export
data KeyTerm : Type where
  KeyParam : (param : String) -> KeyTerm
  KeyBatchField : (batch : String) -> (field : String) -> KeyTerm
  KeyClaim : (claim : String) -> KeyTerm
  ||| A constant: its key slot's type and its PostgreSQL input text (hashed through the type's send form, as a
  ||| run-time value of the slot is, so the constant and the value lock one id).
  KeyConst : (type : ScalarTy) -> (literal : String) -> KeyTerm
  KeyFromRead : (statement : Nat) -> (column : String) -> KeyTerm

keyTermTag : KeyTerm -> Bits8
keyTermTag (KeyParam _) = 0
keyTermTag (KeyBatchField _ _) = 1
keyTermTag (KeyClaim _) = 2
keyTermTag (KeyConst _ _) = 3
keyTermTag (KeyFromRead _ _) = 4

||| The statement a key needs read before its lock can be taken, if any (one past the last such statement).
export
keyNeedsRead : NonEmpty KeyTerm -> Nat
keyNeedsRead k = foldl (\acc, t => case t of { KeyFromRead s _ => max acc (S s); _ => acc }) 0 (neToList k)

export
Eq KeyTerm where
  KeyParam a == KeyParam b = a == b
  KeyBatchField a f == KeyBatchField b g = andB (a == b) (f == g)
  KeyClaim a == KeyClaim b = a == b
  KeyConst t a == KeyConst u b = andB (t == u) (a == b)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| One column of a lock key, typed by its key slot: a parameter, a field of a batch parameter's rows (one key per
||| row), a claim, a constant, or a column a read statement of the function found (the function then takes its locks
||| right after that statement, every statement before being a read that locks nothing). The slot type is the lock
||| group key's at that position; the lowering frames the term's value by it, so a source of another type is refused
||| where it is spelled, never hashed into another lock id.
public export
data KeyTerm : TypeSpelling -> Type where
  KeyParam : (param : String) -> KeyTerm t
  KeyBatchField : (batch : String) -> (field : String) -> KeyTerm t
  ||| A claim, by its member (`<claims>__<field>`, Logical.Claim.claimMember): one key per claim (claimKey).
  KeyClaim : (claim : String) -> KeyTerm t
  ||| A constant of its slot's type: its PostgreSQL input text, free of U+0000 by its type (hashed through the slot
  ||| type's send form, as a run-time value of the slot is, so the constant and the value lock one id).
  KeyConst : (literal : PgText) -> KeyTerm t
  KeyFromRead : (statement : Nat) -> (column : String) -> KeyTerm t

keyTermTag : KeyTerm t -> Bits8
keyTermTag (KeyParam _) = 0
keyTermTag (KeyBatchField _ _) = 1
keyTermTag (KeyClaim _) = 2
keyTermTag (KeyConst _) = 3
keyTermTag (KeyFromRead _ _) = 4

export
Eq (KeyTerm t) where
  KeyParam a == KeyParam b = a == b
  KeyBatchField a f == KeyBatchField b g = andB (a == b) (f == g)
  KeyClaim a == KeyClaim b = a == b
  KeyConst a == KeyConst b = a.raw == b.raw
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
  KeyFromRead a c == KeyFromRead b d = andB (a == b) (c == d)
  _ == _ = False

export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
Ord KeyTerm where
  compare (KeyParam a) (KeyParam b) = compare a b
  compare (KeyBatchField a f) (KeyBatchField b g) = case compare a b of { EQ => compare f g; o => o }
  compare (KeyClaim a) (KeyClaim b) = compare a b
  compare (KeyConst t a) (KeyConst u b) = case compare (scalarTyKey t) (scalarTyKey u) of { EQ => compare a b; o => o }
  compare (KeyFromRead a c) (KeyFromRead b d) = case compare a b of { EQ => compare c d; o => o }
  compare a b = compare (keyTermTag a) (keyTermTag b)

=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
Ord (KeyTerm t) where
  compare (KeyParam a) (KeyParam b) = compare a b
  compare (KeyBatchField a f) (KeyBatchField b g) = case compare a b of { EQ => compare f g; o => o }
  compare (KeyClaim a) (KeyClaim b) = compare a b
  compare (KeyConst a) (KeyConst b) = compare a.raw b.raw
  compare (KeyFromRead a c) (KeyFromRead b d) = case compare a b of { EQ => compare c d; o => o }
  compare a b = compare (keyTermTag a) (keyTermTag b)

||| A lock key's terms, one per slot of its type list, in the key's order. Its own cons (`:&`), so a key of the wrong
||| arity, or a term at another slot's type, does not type-check.
public export
data KeyTuple : List TypeSpelling -> Type where
  KNil : KeyTuple []
  (:&) : KeyTerm t -> KeyTuple ts -> KeyTuple (t :: ts)

infixr 5 :&

||| Each term of a key, with its slot type.
export
keyTermsOf : {ts : List TypeSpelling} -> KeyTuple ts -> List (t ** KeyTerm t)
keyTermsOf KNil = []
keyTermsOf {ts = t :: _} (k :& ks) = (t ** k) :: keyTermsOf ks

-- Two terms alike, whatever slot type each stands at (the key's types are compared beside them).
eqTerm : KeyTerm t -> KeyTerm u -> Bool
eqTerm (KeyParam a) (KeyParam b) = a == b
eqTerm (KeyBatchField a f) (KeyBatchField b g) = andB (a == b) (f == g)
eqTerm (KeyClaim a) (KeyClaim b) = a == b
eqTerm (KeyConst a) (KeyConst b) = a.raw == b.raw
eqTerm (KeyFromRead a c) (KeyFromRead b d) = andB (a == b) (c == d)
eqTerm _ _ = False

compareTerm : KeyTerm t -> KeyTerm u -> Ordering
compareTerm (KeyParam a) (KeyParam b) = compare a b
compareTerm (KeyBatchField a f) (KeyBatchField b g) = case compare a b of { EQ => compare f g; o => o }
compareTerm (KeyClaim a) (KeyClaim b) = compare a b
compareTerm (KeyConst a) (KeyConst b) = compare a.raw b.raw
compareTerm (KeyFromRead a c) (KeyFromRead b d) = case compare a b of { EQ => compare c d; o => o }
compareTerm a b = compare (keyTermTag a) (keyTermTag b)

eqTuple : KeyTuple ts -> KeyTuple us -> Bool
eqTuple KNil KNil = True
eqTuple (a :& as) (b :& bs) = eqTerm a b && eqTuple as bs
eqTuple _ _ = False

compareTuple : KeyTuple ts -> KeyTuple us -> Ordering
compareTuple KNil KNil = EQ
compareTuple KNil (_ :& _) = LT
compareTuple (_ :& _) KNil = GT
compareTuple (a :& as) (b :& bs) = case compareTerm a b of { EQ => compareTuple as bs; o => o }

||| A lock key: its slot types (the lock group key's, in order) and a term at each.
public export
record GroupKey where
  constructor MkGroupKey
  keyTys : NonEmpty TypeSpelling
  terms : KeyTuple (neToList keyTys)

export
Eq GroupKey where
  MkGroupKey ts a == MkGroupKey us b = neToList ts == neToList us && eqTuple a b

export
Ord GroupKey where
  compare (MkGroupKey ts a) (MkGroupKey us b) = case compare (map spellingText (neToList ts)) (map spellingText (neToList us)) of
    EQ => compareTuple a b
    o => o

||| The statement a key needs read before its lock can be taken, if any (one past the last such statement).
export
keyNeedsRead : GroupKey -> Nat
keyNeedsRead k = foldl (\acc, (_ ** t) => case t of { KeyFromRead s _ => max acc (S s); _ => acc }) 0 (keyTermsOf k.terms)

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
||| A keyed lock group whose whole key this access's rows hold at these terms (one per key column, in the group
||| key's order): every row the access touches lies in the group's instance at that key.
public export
record GroupBinding where
  constructor MkGroupBinding
  bindGroup : GroupId
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  bindKey : NonEmpty KeyTerm
=======
  bindKey : GroupKey
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  bindKey : GroupKey
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  bindKey : GroupKey
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  bindKey : GroupKey
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- ===========================================================================================================
-- Accesses and statements (EDBT 2023, Figure 5, at grizzle's granularity)
-- ===========================================================================================================

||| The order in which a statement that locks several rows takes their row locks. A set-based statement locks
||| in key order only where its lowering orders it so; a predicate scan locks in scan order.
public export
data RowOrder : Type where
  OneRow : RowOrder
  KeyOrder : RowOrder
  ScanOrder : RowOrder

||| Which columns an update's new versions change, which fixes PostgreSQL's row lock mode: `FOR UPDATE` where a
||| key column (one a unique index or a foreign key reads) changes, `FOR NO KEY UPDATE` otherwise.
public export
data UpdateReach : Type where
  NonKeyColumns : UpdateReach
  KeyColumns : UpdateReach

||| Which unique indexes an insert enters: the relation's key alone (whose key leads with the relation's lock
||| group, so a conflict there is a conflict on a row of the group's instance), or a secondary unique key as well,
||| whose conflicts cross lock groups and whose index order need not be the key's.
public export
data UniqueSlots : Type where
  KeySlotOnly : UniqueSlots
  WithSecondaryUnique : UniqueSlots

||| An explicit locking read's PostgreSQL mode.
public export
data LockingRead : Type where
  ForKeyShare : LockingRead
  ForShare : LockingRead

||| One access of a statement to one relation, in EDBT 2023's statement types. A key-based access (`KeySel`,
||| `KeyUpd`, `KeyDel`, `KeyLock`) reads or writes exactly one existing row by its whole key, the call aborting
||| where the row is missing (EDBT 2023, section 5.4); an access that may find no row is a predicate access with
||| the key's attributes in its predicate set. A batch of keys is a key-based access too (it is the loop of one
||| key-based statement per row, unfolded).
public export
data AccessOp : Type where
  ||| A key lookup reading these attributes.
  KeySel : (read : Attrs) -> AccessOp
  ||| A predicate read: the attributes its predicate reads, and those it reads from the rows it finds.
  PredSel : (pred : Attrs) -> (read : Attrs) -> AccessOp
  ||| An insert: it writes every attribute and waits on a concurrent insert of the same key in any unique index
  ||| it enters. An upsert (`INSERT ... ON CONFLICT DO UPDATE`) is this and a `KeyUpd` in one statement.
  Ins : (rows : RowOrder) -> (slots : UniqueSlots) -> AccessOp
  ||| A key-based update reading and writing these attributes, the row read under its own lock.
  KeyUpd : (rows : RowOrder) -> (reach : UpdateReach) -> (read : Attrs) -> (write : Attrs) -> AccessOp
  ||| A predicate update.
  PredUpd : (rows : RowOrder) -> (reach : UpdateReach) -> (pred : Attrs) -> (read : Attrs) -> (write : Attrs)
         -> AccessOp
  ||| A key-based delete.
  KeyDel : (rows : RowOrder) -> AccessOp
  ||| A predicate delete.
  PredDel : (rows : RowOrder) -> (pred : Attrs) -> AccessOp
  ||| A key-based locking read (`SELECT ... FOR KEY SHARE | FOR SHARE`), read promotion in the sense of
  ||| Vandevoort et al. (PVLDB 2021): it holds its row until commit, so it orders itself against every
  ||| conflicting write as an update of the attributes it reads would.
  KeyLock : (rows : RowOrder) -> (mode : LockingRead) -> (read : Attrs) -> AccessOp
  ||| A predicate locking read: the rows a predicate finds, each locked as it is found (a foreign key's check of
  ||| a referenced row's delete takes `FOR KEY SHARE` on the referencing rows so).
  PredLock : (rows : RowOrder) -> (mode : LockingRead) -> (pred : Attrs) -> AccessOp

||| Whether an access writes or row-locks what it touches.
public export
opWrites : AccessOp -> Bool
opWrites (KeySel _) = False
opWrites (PredSel _ _) = False
opWrites (Ins _ _) = True
opWrites (KeyUpd _ _ _ _) = True
opWrites (PredUpd _ _ _ _ _) = True
opWrites (KeyDel _) = True
opWrites (PredDel _ _) = True
opWrites (KeyLock _ _ _) = True
opWrites (PredLock _ _ _) = True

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
||| Whether an access inserts rows.
public export
opInserts : AccessOp -> Bool
opInserts (Ins _ _) = True
opInserts (KeySel _) = False
opInserts (PredSel _ _) = False
opInserts (KeyUpd _ _ _ _) = False
opInserts (PredUpd _ _ _ _ _) = False
opInserts (KeyDel _) = False
opInserts (PredDel _ _) = False
opInserts (KeyLock _ _ _) = False
opInserts (PredLock _ _ _) = False

||| Whether an access deletes rows.
public export
opDeletes : AccessOp -> Bool
opDeletes (KeyDel _) = True
opDeletes (PredDel _ _) = True
opDeletes (KeySel _) = False
opDeletes (PredSel _ _) = False
opDeletes (Ins _ _) = False
opDeletes (KeyUpd _ _ _ _) = False
opDeletes (PredUpd _ _ _ _ _) = False
opDeletes (KeyLock _ _ _) = False
opDeletes (PredLock _ _ _) = False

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
||| Why an access reads: the program's own work, or a constraint check's read. A check read is either the key
||| probe of an inclusion dependency's referenced side (a `KeySel` of the referenced key's attributes alone: the
||| check fails where the row is missing) or another read of the violation query.
public export
data CheckRead : Type where
  ParentProbe : CheckRead
  ViolationRead : CheckRead

public export
data AccessOrigin : Type where
  ProgramAccess : AccessOrigin
  CheckAccess : (constraint : ConstraintRef) -> (read : CheckRead) -> AccessOrigin

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| One access: its relation, what it does there, the declared lock groups whose key its parameters bind, and
||| why it is there.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| What a constraint's check may do to a relation: read it (by a key or a predicate), or lock the rows it reads (a
||| locking read). A check never inserts, updates or deletes.
public export
data CheckOp : AccessOp -> Type where
  ReadsByKey : CheckOp (KeySel read)
  ReadsByPredicate : CheckOp (PredSel pred read)
  LocksByKey : CheckOp (KeyLock rows mode read)
  LocksByPredicate : CheckOp (PredLock rows mode pred)

||| Which operations an access of an origin may make: a program's, any; a check's, a read or a locking read alone.
public export
data OriginOp : AccessOrigin -> AccessOp -> Type where
  ProgramOp : OriginOp ProgramAccess op
  CheckReads : CheckOp op -> OriginOp (CheckAccess constraint read) op

||| One access: its relation, what it does there, the lock groups whose key its terms bind, and why it is there, with
||| the erased proof that its operation is one its origin may make (found by the constructor's auto search wherever the
||| operation is written out), so no check's access writes.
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
record Access where
  constructor MkAccess
  rel : RelRef
  op : AccessOp
  binds : List GroupBinding
  origin : AccessOrigin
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
  {auto 0 allowed : OriginOp origin op}

||| A check's key read promoted to a locking read in `mode` (the parent probe of a constraint a row lock enforces), its
||| rows taken in `rows`; any other access as it stands.
export
lockingProbe : RowOrder -> LockingRead -> Access -> Access
lockingProbe rows mode (MkAccess r (KeySel a) bs (CheckAccess c role)) = MkAccess r (KeyLock rows mode a) bs (CheckAccess c role)
lockingProbe _ _ a = a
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

||| One SQL statement: every access it makes at its one snapshot (a join reads several relations at once), in
||| the order it takes their row locks (an insert's own row before the foreign-key check its trigger runs).
public export
record Statement where
  constructor MkStatement
  accesses : NonEmpty Access

||| Whether a statement writes or locks rows: then it may wait on a row lock, after which EvalPlanQual re-reads its
||| target rows at the commit it waited for while its other reads keep the statement's snapshot (RB-11-2), so an
||| edge into it and an edge out of it at this statement are ordered (`Grizzle.Analysis.Cycles.siteDanger`).
public export
statementWrites : Statement -> Bool
statementWrites (MkStatement (MkNonEmpty a as)) = any (\x => opWrites x.op) (a :: as)

||| A read's access: a key lookup or a predicate read. A read takes no lock and checks no constraint.
public export
data ReadOp : Type where
  KeyRead : (read : Attrs) -> ReadOp
  PredRead : (pred : Attrs) -> (read : Attrs) -> ReadOp

public export
record ReadAccess where
  constructor MkReadAccess
  readRel : RelRef
  readOp : ReadOp

readAccess : ReadAccess -> Access
readAccess (MkReadAccess r (KeyRead a)) = MkAccess r (KeySel a) [] ProgramAccess
readAccess (MkReadAccess r (PredRead p a)) = MkAccess r (PredSel p a) [] ProgramAccess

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
||| What a split read's rows feed: one change (its index in Change order), or every statement reading a let (its index
||| among the program's lets, the first first).
public export
data SplitFeeds = FeedsChange Nat | FillsLet Nat

export
Eq SplitFeeds where
  FeedsChange a == FeedsChange b = a == b
  FillsLet a == FillsLet b = a == b
  _ == _ = False

export
Show SplitFeeds where
  show (FeedsChange i) = "change " ++ show i
  show (FillsLet k) = "let " ++ show k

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
||| A program of the catalogue. A read (a query, a page, a live start) is one statement at one snapshot in a
||| READ ONLY transaction. A write function (a write, or a load's apply function) is its statements in order,
||| each with its own snapshot (READ COMMITTED inside a volatile PL/pgSQL function), the lock statement not among
||| them: the lock plan adds it before the first.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A Change's source query run as its own read statement before the function's other statements, its rows kept
||| for the Change: the read a lock key may draw its values from (`KeyFromRead n` names split read n). It locks
||| nothing by its type.
public export
record SplitRead where
  constructor MkSplitRead
  change : Nat
  splitAccesses : NonEmpty ReadAccess

public export
data ProgramBody : Type where
  SnapshotRead : (reads : NonEmpty ReadAccess) -> ProgramBody
  ||| A write function: its split reads (statements 0 to k - 1, in Change order), then its other statements.
  WriteBody : (splitReads : List SplitRead) -> (statements : NonEmpty Statement) -> ProgramBody
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A Change's source query run as its own read statement before its stratum's other statements, its rows kept for the
||| Change, or a let's body, its rows kept for every statement reading the let. Split reads are numbered across the
||| function: each stratum's lets', then its changes'; the first stratum's are its first statements, the reads a lock key
||| may draw its values from (`KeyFromRead n` names split read n). It locks nothing by its type.
public export
record SplitRead where
  constructor MkSplitRead
  feeds : SplitFeeds
  splitAccesses : NonEmpty ReadAccess

||| One stratum of a write function as it runs: its split reads, then its changes' statements, so its changes read the
||| state the strata before it left (the first stratum's split reads run before any other statement of the function).
public export
record StratumBody where
  constructor MkStratumBody
  splitReads : List SplitRead
  statements : NonEmpty Statement

public export
data ProgramBody : Type where
  SnapshotRead : (reads : NonEmpty ReadAccess) -> ProgramBody
  ||| A write function: its strata in order, then its closing statements (its read-backs' and its commit-time probes').
  WriteBody : (strata : NonEmpty StratumBody) -> (closing : List Statement) -> ProgramBody

||| A write function's first split reads: its first stratum's, its statements 0 to k - 1, the ones a lock may follow.
public export
leadingSplitReads : NonEmpty StratumBody -> List SplitRead
leadingSplitReads (MkNonEmpty st _) = st.splitReads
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
record ProgramFacts where
  constructor MkProgramFacts
  path : DeclPath
  body : ProgramBody

||| A program's statements in order; a read's one statement is its reads.
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
programStatements : ProgramFacts -> List Statement
programStatements p = case p.body of
  SnapshotRead (MkNonEmpty r rs) => [MkStatement (MkNonEmpty (readAccess r) (map readAccess rs))]
  WriteBody rs (MkNonEmpty s ss) =>
    map (\r => let MkNonEmpty a as = r.splitAccesses in MkStatement (MkNonEmpty (readAccess a) (map readAccess as))) rs
      ++ (s :: ss)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
programStatements : ProgramFacts -> NonEmpty Statement
programStatements p = case p.body of
  SnapshotRead rs => MkNonEmpty (readStatement rs) []
  WriteBody (MkNonEmpty st sts) closing =>
    case stratumStatements st of
      MkNonEmpty s ss => MkNonEmpty s (ss ++ concatMap (neToList . stratumStatements) sts ++ closing)
  where
    readStatement : NonEmpty ReadAccess -> Statement
    readStatement (MkNonEmpty r rs) = MkStatement (MkNonEmpty (readAccess r) (map readAccess rs))
    -- a stratum's split reads, then its own statements
    stratumStatements : StratumBody -> NonEmpty Statement
    stratumStatements b = case map (\r => readStatement r.splitAccesses) b.splitReads of
      [] => b.statements
      (r :: more) => MkNonEmpty r (more ++ neToList b.statements)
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

||| A single-snapshot read-only program: its edges never move backward in commit time (Robust's lemma).
public export
isSnapshotRead : ProgramFacts -> Bool
isSnapshotRead p = case p.body of
  SnapshotRead _ => True
  WriteBody _ _ => False

-- ===========================================================================================================
-- Constraints
-- ===========================================================================================================

||| How many rows of a negative atom can answer one candidate violation: at most one (the antijoin matches the
||| atom's key, as an inclusion dependency's referenced key), or several, when the last of them can be deleted by
||| two transactions each seeing the other's row still there.
public export
data Matches : Type where
  AtMostOneMatch : Matches
  ManyMatches : Matches

||| How one atom of a violation query reacts to writes. A positive atom (a relation the query joins) gains
||| violations from inserts and from updates of its attributes; a negative atom (an antijoin's right side, the
||| referenced side of an inclusion dependency) gains them from deletes and updates. An aggregate compared with a
||| bound gains them when it grows (an upper bound: inserts and updates), shrinks (a lower bound: deletes and
||| updates) or either way; a sum over values of either sign is `AggregateEither`. The atom's attributes are every
||| attribute the query reads of it: join, predicate and aggregated ones.
public export
data AtomRole : Type where
  PositiveAtom : AtomRole
  NegativeAtom : (matches : Matches) -> AtomRole
  AggregateGrows : AtomRole
  AggregateShrinks : AtomRole
  AggregateEither : AtomRole

||| One atom occurrence of a violation query: its relation, role and the attributes the query reads there.
public export
record Atom where
  constructor MkAtom
  atomRel : RelRef
  role : AtomRole
  atomAttrs : Attrs

||| Whether one atom alone can hold a cross term: an aggregate compared with a bound, or a negative atom several
||| rows can answer (two deletes of its last two answers, each seeing the other's row).
export
isAggregate : AtomRole -> Bool
isAggregate PositiveAtom = False
isAggregate (NegativeAtom AtMostOneMatch) = False
isAggregate (NegativeAtom ManyMatches) = True
isAggregate AggregateGrows = True
isAggregate AggregateShrinks = True
isAggregate AggregateEither = True

||| The shape of a checked constraint's violation query, as far as coordination needs it. An inclusion
||| dependency whose referenced side the check probes by its whole key names those two atoms (by position in
||| `atoms`): its probe can hold the referenced row.
public export
data CheckShape : Type where
  KeyedInclusion : (child : Nat) -> (parent : Nat) -> CheckShape
  Denial : CheckShape

||| How a constraint is held, as the checker and the implication proof (`Grizzle.Analysis.Entails`) decided:
||| PostgreSQL's own enforcement (a key's unique index, a foreign key it checks unplanned, a CHECK), or a set-wise
||| check statement in every write function whose delta can violate it. A check the implication proof removes is
||| removed per write (`Grizzle.Analysis.Entails`' Untouched), so no class states it for every write.
public export
data ConstraintClass : Type where
  NativeKey : ConstraintClass
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
  ||| A key whose last term is an overlap, held by its exclusion (WITHOUT OVERLAPS) index.
  NativeExclusion : ConstraintClass
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  ||| A key whose last term is an overlap, held by its exclusion (WITHOUT OVERLAPS) index.
  NativeExclusion : ConstraintClass
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  ||| A key whose last term is an overlap, held by its exclusion (WITHOUT OVERLAPS) index.
  NativeExclusion : ConstraintClass
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  ||| A key whose last term is an overlap, held by its exclusion (WITHOUT OVERLAPS) index.
  NativeExclusion : ConstraintClass
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  NativeInclusion : ConstraintClass
  NativeTuple : ConstraintClass
  SetWise : (atoms : NonEmpty Atom) -> (shape : CheckShape) -> ConstraintClass

public export
record ConstraintFacts where
  constructor MkConstraintFacts
  ref : ConstraintRef
  cls : ConstraintClass

||| The catalogue: every program of the installation (write and apply functions, reads, pages, live starts) and
||| every constraint. It is closed: nothing else runs against the installation's relations (only grizzle writes).
public export
record Catalogue where
  constructor MkCatalogue
  programs : List ProgramFacts
  constraints : List ConstraintFacts

-- ===========================================================================================================
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
-- The catalogue in the snapshot (canonical JSON, C-CORE's Json; embedded by Ddl.Snapshot as `catalogue`)
=======
-- The catalogue as canonical JSON, written and read back (a recorded generation, Analysis.Robust; the catalogue test)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
-- The catalogue as canonical JSON, written and read back (a recorded generation, Analysis.Robust; the catalogue test)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
-- The catalogue as canonical JSON, written and read back (a recorded generation, Analysis.Robust; the catalogue test)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
-- The catalogue as canonical JSON, written and read back (a recorded generation, Analysis.Robust; the catalogue test)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- ===========================================================================================================

export
tagged : String -> List (String, Json) -> Json
tagged k ms = JObject (("kind", JString k) :: ms)

export
natJson : Nat -> Json
natJson n = JInt (natToInteger n)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| Read on from what was read; Missing stays Missing.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
qualJson : QualName -> Json
qualJson q = JObject [("name", JString q.name), ("schema", JString q.schema.schemaText)]

pathJson : DeclPath -> Json
pathJson d = JObject [("kind", JInt (cast (declKindIndex d.declKind))), ("name", qualJson d.declName)]

attrsJson : Attrs -> Json
attrsJson AllAttrs = tagged "all" []
attrsJson (SomeAttrs xs) = tagged "some" [("names", JArray (map (JString . attrNameText) xs))]

relJson : RelRef -> Json
relJson r = qualJson r.relName

-- A key term with its slot's type, every term (the type is what its lock id hashes the value by, so a recorded binding
-- reads back at its own types).
termJson : (t : TypeSpelling) -> KeyTerm t -> Json
termJson t term = case term of
  KeyParam p => tagged "param" [("param", JString p), ("type", JString (spellingText t))]
  KeyBatchField b fl => tagged "batchField" [("batch", JString b), ("field", JString fl), ("type", JString (spellingText t))]
  KeyClaim c => tagged "claim" [("claim", JString c), ("type", JString (spellingText t))]
  KeyConst l => tagged "const" [("literal", JString l.raw), ("type", JString (spellingText t))]
  KeyFromRead st c => tagged "read" [("column", JString c), ("statement", natJson st), ("type", JString (spellingText t))]

export
keyJson : GroupKey -> Json
keyJson k = JArray (map (\(t ** term) => termJson t term) (keyTermsOf k.terms))

constraintJson : ConstraintRef -> Json
constraintJson c = JString (constraintId c)

export
groupIdJson : GroupId -> Json
groupIdJson (Declared q) = tagged "declared" [("group", qualJson q)]
groupIdJson (ConstraintKey c) = tagged "constraintKey" [("constraint", constraintJson c)]
groupIdJson (GrainOf q d) = tagged "grain" [("domain", domainJson d), ("group", qualJson q)]
  where
    domainJson : GrainDomain -> Json
    domainJson (FiniteGrain n) = tagged "finite" [("values", natJson n)]
    domainJson OpenGrain = tagged "open" []

export
relJsonOf : RelRef -> Json
relJsonOf = relJson

bindingJson : GroupBinding -> Json
bindingJson b = JObject [("group", groupIdJson b.bindGroup), ("key", keyJson b.bindKey)]

rowsJson : RowOrder -> Json
rowsJson OneRow = JString "one"
rowsJson KeyOrder = JString "key"
rowsJson ScanOrder = JString "scan"

reachJson : UpdateReach -> Json
reachJson NonKeyColumns = JString "nonKey"
reachJson KeyColumns = JString "key"

lockingJson : LockingRead -> Json
lockingJson ForKeyShare = JString "forKeyShare"
lockingJson ForShare = JString "forShare"

slotsJson : UniqueSlots -> Json
slotsJson KeySlotOnly = JString "key"
slotsJson WithSecondaryUnique = JString "secondary"

opJson : AccessOp -> Json
opJson (KeySel r) = tagged "keySel" [("read", attrsJson r)]
opJson (PredSel p r) = tagged "predSel" [("pred", attrsJson p), ("read", attrsJson r)]
opJson (Ins o u) = tagged "ins" [("rows", rowsJson o), ("slots", slotsJson u)]
opJson (KeyUpd o c r w) =
  tagged "keyUpd" [("rows", rowsJson o), ("reach", reachJson c), ("read", attrsJson r), ("write", attrsJson w)]
opJson (PredUpd o c p r w) =
  tagged "predUpd" [ ("rows", rowsJson o), ("reach", reachJson c), ("pred", attrsJson p)
                   , ("read", attrsJson r), ("write", attrsJson w) ]
opJson (KeyDel o) = tagged "keyDel" [("rows", rowsJson o)]
opJson (PredDel o p) = tagged "predDel" [("rows", rowsJson o), ("pred", attrsJson p)]
opJson (KeyLock o m r) = tagged "keyLock" [("rows", rowsJson o), ("mode", lockingJson m), ("read", attrsJson r)]
opJson (PredLock o m p) = tagged "predLock" [("rows", rowsJson o), ("mode", lockingJson m), ("pred", attrsJson p)]

originJson : AccessOrigin -> Json
originJson ProgramAccess = tagged "program" []
originJson (CheckAccess c ParentProbe) = tagged "check" [("constraint", constraintJson c), ("read", JString "parentProbe")]
originJson (CheckAccess c ViolationRead) = tagged "check" [("constraint", constraintJson c), ("read", JString "violation")]

accessJson : Access -> Json
accessJson a = JObject
  [ ("binds", JArray (map bindingJson a.binds)), ("op", opJson a.op), ("origin", originJson a.origin)
  , ("relation", relJson a.rel) ]

readOpJson : ReadOp -> Json
readOpJson (KeyRead r) = tagged "keyRead" [("read", attrsJson r)]
readOpJson (PredRead p r) = tagged "predRead" [("pred", attrsJson p), ("read", attrsJson r)]

readAccessJson : ReadAccess -> Json
readAccessJson r = JObject [("op", readOpJson r.readOp), ("relation", relJson r.readRel)]

splitReadJson : SplitRead -> Json
splitReadJson r = case r.feeds of
  FeedsChange c => JObject [("change", natJson c), ("reads", reads)]
  FillsLet l => JObject [("let", natJson l), ("reads", reads)]
  where
    reads : Json
    reads = JArray (map readAccessJson (neToList r.splitAccesses))

bodyJson : ProgramBody -> Json
bodyJson (SnapshotRead rs) = tagged "snapshotRead" [("reads", JArray (map readAccessJson (neToList rs)))]
bodyJson (WriteBody strata closing) =
  tagged "write"
    [ ("closing", JArray (map statementJson closing))
    , ("strata", JArray (map (\b => JObject
        [ ("splitReads", JArray (map splitReadJson b.splitReads))
        , ("statements", JArray (map statementJson (neToList b.statements))) ]) (neToList strata))) ]
  where
    statementJson : Statement -> Json
    statementJson s = JArray (map accessJson (neToList s.accesses))

programJson : ProgramFacts -> Json
programJson p = JObject [("body", bodyJson p.body), ("path", pathJson p.path)]

roleJson : AtomRole -> Json
roleJson PositiveAtom = JString "positive"
roleJson (NegativeAtom AtMostOneMatch) = JString "negativeOne"
roleJson (NegativeAtom ManyMatches) = JString "negativeMany"
roleJson AggregateGrows = JString "aggregateGrows"
roleJson AggregateShrinks = JString "aggregateShrinks"
roleJson AggregateEither = JString "aggregateEither"

atomJson : Atom -> Json
atomJson a = JObject [("attrs", attrsJson a.atomAttrs), ("relation", relJson a.atomRel), ("role", roleJson a.role)]

shapeJson : CheckShape -> Json
shapeJson (KeyedInclusion c p) = tagged "keyedInclusion" [("child", natJson c), ("parent", natJson p)]
shapeJson Denial = tagged "denial" []

classJson : ConstraintClass -> Json
classJson NativeKey = tagged "nativeKey" []
classJson NativeExclusion = tagged "nativeExclusion" []
classJson NativeInclusion = tagged "nativeInclusion" []
classJson NativeTuple = tagged "nativeTuple" []
classJson (SetWise as sh) = tagged "setWise" [("atoms", JArray (map atomJson (neToList as))), ("shape", shapeJson sh)]

constraintFactsJson : ConstraintFacts -> Json
constraintFactsJson c = JObject [("class", classJson c.cls), ("constraint", constraintJson c.ref)]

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
readThen : Lookup a -> (a -> Lookup b) -> Lookup b
readThen x f = lookupElim Missing f x

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| Read a list through a reader of its elements; Missing where any element is unreadable.
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export
readEach : (Json -> Lookup a) -> Json -> Lookup (List a)
readEach f (JArray xs) = go xs
  where
    go : List Json -> Lookup (List a)
    go [] = Found []
    go (y :: ys) = readThen (f y) (\v => mapLookup (v ::) (go ys))
readEach _ _ = Missing

readNonEmpty : (Json -> Lookup a) -> Json -> Lookup (NonEmpty a)
readNonEmpty f j = readThen (readEach f j) (\xs => case neFromList xs of { HasElements ne => Found ne; EmptyList => Missing })

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
export
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
readString : Json -> Lookup String
readString (JString t) = Found t
readString _ = Missing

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
-- An author's name as the catalogue states it (an attribute's).
readUserName : Json -> Lookup UserName
readUserName (JString s) = case userName s of
  IsUserName u => Found u
  NotUserName _ _ => Missing
readUserName _ = Missing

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
readNat : Json -> Lookup Nat
readNat (JInt i) = if i >= 0 then Found (integerToNat i) else Missing
readNat _ = Missing

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
readBits32 : Json -> Lookup Bits32
readBits32 (JInt i) = if andB (i >= 0) (i <= 4294967295) then Found (fromInteger i) else Missing
readBits32 _ = Missing

at : String -> Json -> Lookup Json
at k (JObject ms) = member k ms
at _ _ = Missing

export
kindOf : Json -> Lookup String
kindOf j = readThen (at "kind" j) readString

export
field : String -> (Json -> Lookup a) -> Json -> Lookup a
field k f j = readThen (at k j) f

qualJson : QualName -> Json
qualJson q = JObject [("name", JString q.name), ("schema", JString q.schema.schemaText)]
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export
field : String -> (Json -> Lookup a) -> Json -> Lookup a
field k f (JObject ms) = readThen (member k ms) f
field _ _ _ = Missing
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

readQual : Json -> Lookup QualName
readQual j = readThen (field "schema" readString j) (\sc =>
  mapLookup (MkQualName (MkSchemaName sc)) (field "name" readString j))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
pathJson : DeclPath -> Json
pathJson d = JObject [("kind", JInt (cast (declKindIndex d.declKind))), ("name", qualJson d.declName)]

=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
readPath : Json -> Lookup DeclPath
readPath j = readThen (field "kind" readKindIndex j) (\k => mapLookup (MkDeclPath k) (field "name" readQual j))
  where
    readKindIndex : Json -> Lookup DeclKind
    readKindIndex (JInt i) = if andB (i >= 0) (i <= 255) then declKindFromIndex (fromInteger i) else Missing
    readKindIndex _ = Missing

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
attrsJson : Attrs -> Json
attrsJson AllAttrs = tagged "all" []
attrsJson (SomeAttrs xs) = tagged "some" [("ordinals", JArray (map (JInt . cast) xs))]

readAttrs : Json -> Lookup Attrs
readAttrs j = readThen (kindOf j) pick
  where
    pick : String -> Lookup Attrs
    pick "all" = Found AllAttrs
    pick "some" = mapLookup attrs (field "ordinals" (readEach readBits32) j)
    pick _ = Missing

relJson : RelRef -> Json
relJson r = qualJson r.relName

readRel : Json -> Lookup RelRef
readRel j = mapLookup MkRelRef (readQual j)

termJson : KeyTerm -> Json
termJson (KeyParam p) = tagged "param" [("param", JString p)]
termJson (KeyBatchField b f) = tagged "batchField" [("batch", JString b), ("field", JString f)]
termJson (KeyClaim c) = tagged "claim" [("claim", JString c)]
termJson (KeyConst t l) = tagged "const" [("literal", JString l), ("type", JString (scalarTyKey t))]
termJson (KeyFromRead st c) = tagged "read" [("column", JString c), ("statement", natJson st)]

export
readTerm : Json -> Lookup KeyTerm
readTerm j = readThen (kindOf j) pick
  where
    pick : String -> Lookup KeyTerm
    pick "param" = mapLookup KeyParam (field "param" readString j)
    pick "batchField" = readThen (field "batch" readString j) (\b => mapLookup (KeyBatchField b) (field "field" readString j))
    pick "claim" = mapLookup KeyClaim (field "claim" readString j)
    pick "const" = readThen (field "type" (\x => readThen (readString x) scalarTyFromKey) j) (\t =>
                     mapLookup (KeyConst t) (field "literal" readString j))
    pick "read" = readThen (field "statement" readNat j) (\st => mapLookup (KeyFromRead st) (field "column" readString j))
    pick _ = Missing

export
keyJson : NonEmpty KeyTerm -> Json
keyJson k = JArray (map termJson (neToList k))

export
readKey : Json -> Lookup (NonEmpty KeyTerm)
readKey = readNonEmpty readTerm

constraintJson : ConstraintRef -> Json
constraintJson c = JString c.constraintId

export
groupIdJson : GroupId -> Json
groupIdJson (Declared q) = tagged "declared" [("group", qualJson q)]
groupIdJson (ConstraintKey c) = tagged "constraintKey" [("constraint", constraintJson c)]

export
readGroupId : Json -> Lookup GroupId
readGroupId j = readThen (kindOf j) pick
  where
    pick : String -> Lookup GroupId
    pick "declared" = mapLookup Declared (field "group" readQual j)
    pick "constraintKey" = mapLookup (ConstraintKey . MkConstraintRef) (field "constraint" readString j)
    pick _ = Missing

export
relJsonOf : RelRef -> Json
relJsonOf = relJson
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
readAttrs : Json -> Lookup Attrs
readAttrs j = readThen (field "kind" Found j) pick
  where
    pick : Json -> Lookup Attrs
    pick (JString "all") = Found AllAttrs
    pick (JString "some") = mapLookup (attrs . map Authored) (field "names" (readEach readUserName) j)
    pick _ = Missing

readRel : Json -> Lookup RelRef
readRel j = mapLookup MkRelRef (readQual j)

-- A qualified name's `s.n` text, split at its one `.` (no name holds one: Grizzle.Name's naming rule).
readQualText : List Char -> Lookup QualName
readQualText cs = case break (== '.') cs of
  (s@(_ :: _), '.' :: n@(_ :: _)) => if elem '.' n then Missing else Found (MkQualName (MkSchemaName (pack s)) (pack n))
  _ => Missing

-- A constraint by its identity text (`constraintId`'s).
readConstraintId : List Char -> Lookup ConstraintRef
readConstraintId t = case break (== ' ') t of
  (['k', 'e', 'y'], ' ' :: q) => mapLookup PrimaryKeyOf (readQualText q)
  (['c', 'o', 'n', 's', 't', 'r', 'a', 'i', 'n', 't'], ' ' :: q) => mapLookup ConstraintDecl (readQualText q)
  _ => Missing

-- A text PostgreSQL takes as a value: one free of U+0000.
readPgText : Json -> Lookup PgText
readPgText (JString s) with (hasNul s) proof noNul
  _ | False = Found (MkPgText s noNul)
  _ | True = Missing
readPgText _ = Missing

-- A key term at the slot type it states.
readTerm : Json -> Lookup (t ** KeyTerm t)
readTerm j =
  readThen (field "type" (\x => readThen (readString x) readSpellingText) j) (\t =>
  readThen (readThen (field "kind" Found j) (pick t)) (\k => Found (t ** k)))
  where
    pick : (t : TypeSpelling) -> Json -> Lookup (KeyTerm t)
    pick _ (JString "param") = mapLookup KeyParam (field "param" readString j)
    pick _ (JString "batchField") = readThen (field "batch" readString j) (\b => mapLookup (KeyBatchField b) (field "field" readString j))
    pick _ (JString "claim") = mapLookup KeyClaim (field "claim" readString j)
    pick _ (JString "const") = mapLookup KeyConst (field "literal" readPgText j)
    pick _ (JString "read") = readThen (field "statement" readNat j) (\st => mapLookup (KeyFromRead st) (field "column" readString j))
    pick _ _ = Missing

-- A key, its slot types the terms' own, in order.
export
readKey : Json -> Lookup GroupKey
readKey j = mapLookup keyOf (readNonEmpty readTerm j)
  where
    tupleOf : List (u ** KeyTerm u) -> (ts ** KeyTuple ts)
    tupleOf [] = ([] ** KNil)
    tupleOf ((u ** k) :: rest) = let (us ** tup) = tupleOf rest in (u :: us ** k :& tup)

    keyOf : NonEmpty (t ** KeyTerm t) -> GroupKey
    keyOf (MkNonEmpty (t ** k) rest) = let (ts ** tup) = tupleOf rest in MkGroupKey (MkNonEmpty t ts) (k :& tup)

readConstraint : Json -> Lookup ConstraintRef
readConstraint j = readThen (readString j) (readConstraintId . unpack)

export
readGroupId : Json -> Lookup GroupId
readGroupId j = readThen (field "kind" Found j) pick
  where
    readDomain : Json -> Lookup GrainDomain
    readDomain d = readThen (field "kind" Found d) (\k => case k of
      JString "finite" => mapLookup FiniteGrain (field "values" readNat d)
      JString "open" => Found OpenGrain
      _ => Missing)

    pick : Json -> Lookup GroupId
    pick (JString "declared") = mapLookup Declared (field "group" readQual j)
    pick (JString "constraintKey") = mapLookup ConstraintKey (field "constraint" readConstraint j)
    pick (JString "grain") = readThen (field "group" readQual j) (\q => mapLookup (GrainOf q) (field "domain" readDomain j))
    pick _ = Missing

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
readRelOf : Json -> Lookup RelRef
readRelOf = readRel

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
bindingJson : GroupBinding -> Json
bindingJson b = JObject [("group", groupIdJson b.bindGroup), ("key", keyJson b.bindKey)]

readBinding : Json -> Lookup GroupBinding
readBinding j = readThen (field "group" readGroupId j) (\g => mapLookup (MkGroupBinding g) (field "key" readKey j))

rowsWord : RowOrder -> String
rowsWord OneRow = "one"
rowsWord KeyOrder = "key"
rowsWord ScanOrder = "scan"

=======
readBinding : Json -> Lookup GroupBinding
readBinding j = readThen (field "group" readGroupId j) (\g => mapLookup (MkGroupBinding g) (field "key" readKey j))

>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
readBinding : Json -> Lookup GroupBinding
readBinding j = readThen (field "group" readGroupId j) (\g => mapLookup (MkGroupBinding g) (field "key" readKey j))

>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
readBinding : Json -> Lookup GroupBinding
readBinding j = readThen (field "group" readGroupId j) (\g => mapLookup (MkGroupBinding g) (field "key" readKey j))

>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
readBinding : Json -> Lookup GroupBinding
readBinding j = readThen (field "group" readGroupId j) (\g => mapLookup (MkGroupBinding g) (field "key" readKey j))

>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
readRows : Json -> Lookup RowOrder
readRows (JString "one") = Found OneRow
readRows (JString "key") = Found KeyOrder
readRows (JString "scan") = Found ScanOrder
readRows _ = Missing

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
reachJson : UpdateReach -> Json
reachJson NonKeyColumns = JString "nonKey"
reachJson KeyColumns = JString "key"

=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
readReach : Json -> Lookup UpdateReach
readReach (JString "nonKey") = Found NonKeyColumns
readReach (JString "key") = Found KeyColumns
readReach _ = Missing

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
lockingJson : LockingRead -> Json
lockingJson ForKeyShare = JString "forKeyShare"
lockingJson ForShare = JString "forShare"

=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
readLocking : Json -> Lookup LockingRead
readLocking (JString "forKeyShare") = Found ForKeyShare
readLocking (JString "forShare") = Found ForShare
readLocking _ = Missing

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
slotsJson : UniqueSlots -> Json
slotsJson KeySlotOnly = JString "key"
slotsJson WithSecondaryUnique = JString "secondary"

=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
readSlots : Json -> Lookup UniqueSlots
readSlots (JString "key") = Found KeySlotOnly
readSlots (JString "secondary") = Found WithSecondaryUnique
readSlots _ = Missing

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
opJson : AccessOp -> Json
opJson (KeySel r) = tagged "keySel" [("read", attrsJson r)]
opJson (PredSel p r) = tagged "predSel" [("pred", attrsJson p), ("read", attrsJson r)]
opJson (Ins o u) = tagged "ins" [("rows", JString (rowsWord o)), ("slots", slotsJson u)]
opJson (KeyUpd o c r w) =
  tagged "keyUpd" [("rows", JString (rowsWord o)), ("reach", reachJson c), ("read", attrsJson r), ("write", attrsJson w)]
opJson (PredUpd o c p r w) =
  tagged "predUpd" [ ("rows", JString (rowsWord o)), ("reach", reachJson c), ("pred", attrsJson p)
                   , ("read", attrsJson r), ("write", attrsJson w) ]
opJson (KeyDel o) = tagged "keyDel" [("rows", JString (rowsWord o))]
opJson (PredDel o p) = tagged "predDel" [("rows", JString (rowsWord o)), ("pred", attrsJson p)]
opJson (KeyLock o m r) = tagged "keyLock" [("rows", JString (rowsWord o)), ("mode", lockingJson m), ("read", attrsJson r)]
opJson (PredLock o m p) = tagged "predLock" [("rows", JString (rowsWord o)), ("mode", lockingJson m), ("pred", attrsJson p)]

readOp : Json -> Lookup AccessOp
readOp j = readThen (kindOf j) pick
  where
    a : String -> Lookup Attrs
    a k = field k readAttrs j
    pick : String -> Lookup AccessOp
    pick "keySel" = mapLookup KeySel (a "read")
    pick "predSel" = readThen (a "pred") (\p => mapLookup (PredSel p) (a "read"))
    pick "ins" = readThen (field "rows" readRows j) (\o => mapLookup (Ins o) (field "slots" readSlots j))
    pick "keyUpd" = readThen (field "rows" readRows j) (\o => readThen (field "reach" readReach j) (\c =>
                      readThen (a "read") (\r => mapLookup (KeyUpd o c r) (a "write"))))
    pick "predUpd" = readThen (field "rows" readRows j) (\o => readThen (field "reach" readReach j) (\c =>
                       readThen (a "pred") (\p => readThen (a "read") (\r => mapLookup (PredUpd o c p r) (a "write")))))
    pick "keyDel" = mapLookup KeyDel (field "rows" readRows j)
    pick "predDel" = readThen (field "rows" readRows j) (\o => mapLookup (PredDel o) (a "pred"))
    pick "keyLock" = readThen (field "rows" readRows j) (\o => readThen (field "mode" readLocking j) (\m => mapLookup (KeyLock o m) (a "read")))
    pick "predLock" = readThen (field "rows" readRows j) (\o => readThen (field "mode" readLocking j) (\m => mapLookup (PredLock o m) (a "pred")))
    pick _ = Missing

originJson : AccessOrigin -> Json
originJson ProgramAccess = tagged "program" []
originJson (CheckAccess c ParentProbe) = tagged "check" [("constraint", constraintJson c), ("read", JString "parentProbe")]
originJson (CheckAccess c ViolationRead) = tagged "check" [("constraint", constraintJson c), ("read", JString "violation")]

readOrigin : Json -> Lookup AccessOrigin
readOrigin j = readThen (kindOf j) pick
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
readOp : Json -> Lookup AccessOp
readOp j = readThen (field "kind" Found j) pick
  where
    pick : Json -> Lookup AccessOp
    pick (JString "keySel") = mapLookup KeySel (field "read" readAttrs j)
    pick (JString "predSel") = readThen (field "pred" readAttrs j) (\p => mapLookup (PredSel p) (field "read" readAttrs j))
    pick (JString "ins") = readThen (field "rows" readRows j) (\o => mapLookup (Ins o) (field "slots" readSlots j))
    pick (JString "keyUpd") = readThen (field "rows" readRows j) (\o => readThen (field "reach" readReach j) (\c =>
                      readThen (field "read" readAttrs j) (\r => mapLookup (KeyUpd o c r) (field "write" readAttrs j))))
    pick (JString "predUpd") = readThen (field "rows" readRows j) (\o => readThen (field "reach" readReach j) (\c =>
                       readThen (field "pred" readAttrs j) (\p => readThen (field "read" readAttrs j) (\r => mapLookup (PredUpd o c p r) (field "write" readAttrs j)))))
    pick (JString "keyDel") = mapLookup KeyDel (field "rows" readRows j)
    pick (JString "predDel") = readThen (field "rows" readRows j) (\o => mapLookup (PredDel o) (field "pred" readAttrs j))
    pick (JString "keyLock") = readThen (field "rows" readRows j) (\o => readThen (field "mode" readLocking j) (\m => mapLookup (KeyLock o m) (field "read" readAttrs j)))
    pick (JString "predLock") = readThen (field "rows" readRows j) (\o => readThen (field "mode" readLocking j) (\m => mapLookup (PredLock o m) (field "pred" readAttrs j)))
    pick _ = Missing

readOrigin : Json -> Lookup AccessOrigin
readOrigin j = readThen (field "kind" Found j) pick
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
  where
    role : Json -> Lookup CheckRead
    role (JString "parentProbe") = Found ParentProbe
    role (JString "violation") = Found ViolationRead
    role _ = Missing
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    pick : String -> Lookup AccessOrigin
    pick "program" = Found ProgramAccess
    pick "check" = readThen (field "constraint" readString j) (\c =>
                     mapLookup (CheckAccess (MkConstraintRef c)) (field "read" role j))
    pick _ = Missing

accessJson : Access -> Json
accessJson a = JObject
  [ ("binds", JArray (map bindingJson a.binds)), ("op", opJson a.op), ("origin", originJson a.origin)
  , ("relation", relJson a.rel) ]
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    pick : Json -> Lookup AccessOrigin
    pick (JString "program") = Found ProgramAccess
    pick (JString "check") = readThen (field "constraint" readConstraint j) (\c =>
                     mapLookup (CheckAccess c) (field "read" role j))
    pick _ = Missing

-- Whether an operation is one a check may make: a read or a locking read.
checkOpOf : (op : AccessOp) -> Lookup (CheckOp op)
checkOpOf (KeySel _) = Found ReadsByKey
checkOpOf (PredSel _ _) = Found ReadsByPredicate
checkOpOf (KeyLock _ _ _) = Found LocksByKey
checkOpOf (PredLock _ _ _) = Found LocksByPredicate
checkOpOf (Ins _ _) = Missing
checkOpOf (KeyUpd _ _ _ _) = Missing
checkOpOf (PredUpd _ _ _ _ _) = Missing
checkOpOf (KeyDel _) = Missing
checkOpOf (PredDel _ _) = Missing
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

decodeAccess : Json -> Lookup Access
decodeAccess j =
  readThen (field "relation" readRel j) (\r =>
  readThen (field "op" readOp j) (\o =>
  readThen (field "binds" (readEach readBinding) j) (\bs =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  mapLookup (MkAccess r o bs) (field "origin" readOrigin j))))

readOpJson : ReadOp -> Json
readOpJson (KeyRead r) = tagged "keyRead" [("read", attrsJson r)]
readOpJson (PredRead p r) = tagged "predRead" [("pred", attrsJson p), ("read", attrsJson r)]

readReadOp : Json -> Lookup ReadOp
readReadOp j = readThen (kindOf j) pick
  where
    pick : String -> Lookup ReadOp
    pick "keyRead" = mapLookup KeyRead (field "read" readAttrs j)
    pick "predRead" = readThen (field "pred" readAttrs j) (\p => mapLookup (PredRead p) (field "read" readAttrs j))
    pick _ = Missing

readAccessJson : ReadAccess -> Json
readAccessJson r = JObject [("op", readOpJson r.readOp), ("relation", relJson r.readRel)]

readReadAccess : Json -> Lookup ReadAccess
readReadAccess j = readThen (field "relation" readRel j) (\r => mapLookup (MkReadAccess r) (field "op" readReadOp j))

bodyJson : ProgramBody -> Json
bodyJson (SnapshotRead rs) = tagged "snapshotRead" [("reads", JArray (map readAccessJson (neToList rs)))]
bodyJson (WriteBody rs ss) =
  tagged "write"
    [ ("splitReads", JArray (map (\r => JObject [("change", natJson r.change), ("reads", JArray (map readAccessJson (neToList r.splitAccesses)))]) rs))
    , ("statements", JArray (map (\s => JArray (map accessJson (neToList s.accesses))) (neToList ss))) ]

readBody : Json -> Lookup ProgramBody
readBody j = readThen (kindOf j) pick
  where
    pick : String -> Lookup ProgramBody
    pick "snapshotRead" = mapLookup SnapshotRead (field "reads" (readNonEmpty readReadAccess) j)
    pick "write" =
      readThen (field "splitReads" (readEach split) j) (\rs =>
        mapLookup (WriteBody rs) (field "statements" (readNonEmpty (\x => mapLookup MkStatement (readNonEmpty decodeAccess x))) j))
      where
        split : Json -> Lookup SplitRead
        split x = readThen (field "change" readNat x) (\c => mapLookup (MkSplitRead c) (field "reads" (readNonEmpty readReadAccess) x))
    pick _ = Missing

programJson : ProgramFacts -> Json
programJson p = JObject [("body", bodyJson p.body), ("path", pathJson p.path)]

readProgram : Json -> Lookup ProgramFacts
readProgram j = readThen (field "path" readPath j) (\d => mapLookup (MkProgramFacts d) (field "body" readBody j))

roleJson : AtomRole -> Json
roleJson PositiveAtom = JString "positive"
roleJson (NegativeAtom AtMostOneMatch) = JString "negativeOne"
roleJson (NegativeAtom ManyMatches) = JString "negativeMany"
roleJson AggregateGrows = JString "aggregateGrows"
roleJson AggregateShrinks = JString "aggregateShrinks"
roleJson AggregateEither = JString "aggregateEither"

=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  readThen (field "origin" readOrigin j) (\origin => case origin of
    ProgramAccess => Found (MkAccess r o bs ProgramAccess)
    CheckAccess c rd => mapLookup (\ok => MkAccess r o bs (CheckAccess c rd) {allowed = CheckReads ok}) (checkOpOf o)))))

readReadOp : Json -> Lookup ReadOp
readReadOp j = readThen (field "kind" Found j) pick
  where
    pick : Json -> Lookup ReadOp
    pick (JString "keyRead") = mapLookup KeyRead (field "read" readAttrs j)
    pick (JString "predRead") = readThen (field "pred" readAttrs j) (\p => mapLookup (PredRead p) (field "read" readAttrs j))
    pick _ = Missing

readReadAccess : Json -> Lookup ReadAccess
readReadAccess j = readThen (field "relation" readRel j) (\r => mapLookup (MkReadAccess r) (field "op" readReadOp j))

readBody : Json -> Lookup ProgramBody
readBody j = readThen (field "kind" Found j) pick
  where
    pick : Json -> Lookup ProgramBody
    pick (JString "snapshotRead") = mapLookup SnapshotRead (field "reads" (readNonEmpty readReadAccess) j)
    pick (JString "write") =
      readThen (field "strata" (readNonEmpty stratum) j) (\ss => mapLookup (WriteBody ss) (field "closing" (readEach statement) j))
      where
        statement : Json -> Lookup Statement
        statement x = mapLookup MkStatement (readNonEmpty decodeAccess x)
        split : Json -> Lookup SplitRead
        split x = readThen feeds (\f => mapLookup (MkSplitRead f) (field "reads" (readNonEmpty readReadAccess) x))
          where
            feeds : Lookup SplitFeeds
            feeds = case field "change" readNat x of
              Found c => Found (FeedsChange c)
              Missing => mapLookup FillsLet (field "let" readNat x)
        stratum : Json -> Lookup StratumBody
        stratum x = readThen (field "splitReads" (readEach split) x) (\rs =>
          mapLookup (MkStratumBody rs) (field "statements" (readNonEmpty statement) x))
    pick _ = Missing

readProgram : Json -> Lookup ProgramFacts
readProgram j = readThen (field "path" readPath j) (\d => mapLookup (MkProgramFacts d) (field "body" readBody j))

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
readRole : Json -> Lookup AtomRole
readRole (JString "positive") = Found PositiveAtom
readRole (JString "negativeOne") = Found (NegativeAtom AtMostOneMatch)
readRole (JString "negativeMany") = Found (NegativeAtom ManyMatches)
readRole (JString "aggregateGrows") = Found AggregateGrows
readRole (JString "aggregateShrinks") = Found AggregateShrinks
readRole (JString "aggregateEither") = Found AggregateEither
readRole _ = Missing

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
atomJson : Atom -> Json
atomJson a = JObject [("attrs", attrsJson a.atomAttrs), ("relation", relJson a.atomRel), ("role", roleJson a.role)]

=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
readAtom : Json -> Lookup Atom
readAtom j = readThen (field "relation" readRel j) (\r =>
  readThen (field "role" readRole j) (\o => mapLookup (MkAtom r o) (field "attrs" readAttrs j)))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
shapeJson : CheckShape -> Json
shapeJson (KeyedInclusion c p) = tagged "keyedInclusion" [("child", natJson c), ("parent", natJson p)]
shapeJson Denial = tagged "denial" []

readShape : Json -> Lookup CheckShape
readShape j = readThen (kindOf j) pick
  where
    pick : String -> Lookup CheckShape
    pick "keyedInclusion" = readThen (field "child" readNat j) (\c => mapLookup (KeyedInclusion c) (field "parent" readNat j))
    pick "denial" = Found Denial
    pick _ = Missing

classJson : ConstraintClass -> Json
classJson NativeKey = tagged "nativeKey" []
classJson NativeInclusion = tagged "nativeInclusion" []
classJson NativeTuple = tagged "nativeTuple" []
classJson (SetWise as sh) = tagged "setWise" [("atoms", JArray (map atomJson (neToList as))), ("shape", shapeJson sh)]

readClass : Json -> Lookup ConstraintClass
readClass j = readThen (kindOf j) pick
  where
    pick : String -> Lookup ConstraintClass
    pick "nativeKey" = Found NativeKey
    pick "nativeInclusion" = Found NativeInclusion
    pick "nativeTuple" = Found NativeTuple
    pick "setWise" = readThen (field "atoms" (readNonEmpty readAtom) j) (\as => mapLookup (SetWise as) (field "shape" readShape j))
    pick _ = Missing

constraintFactsJson : ConstraintFacts -> Json
constraintFactsJson c = JObject [("class", classJson c.cls), ("constraint", constraintJson c.ref)]

readConstraintFacts : Json -> Lookup ConstraintFacts
readConstraintFacts j = readThen (field "constraint" readString j) (\c =>
  mapLookup (MkConstraintFacts (MkConstraintRef c)) (field "class" readClass j))

||| The catalogue as the snapshot holds it.
export
catalogueJson : Catalogue -> Json
catalogueJson c = JObject
  [ ("constraints", JArray (map constraintFactsJson c.constraints)), ("programs", JArray (map programJson c.programs)) ]

||| The catalogue a snapshot holds; Missing where the member is not one this encoder writes.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
readShape : Json -> Lookup CheckShape
readShape j = readThen (field "kind" Found j) pick
  where
    pick : Json -> Lookup CheckShape
    pick (JString "keyedInclusion") = readThen (field "child" readNat j) (\c => mapLookup (KeyedInclusion c) (field "parent" readNat j))
    pick (JString "denial") = Found Denial
    pick _ = Missing

readClass : Json -> Lookup ConstraintClass
readClass j = readThen (field "kind" Found j) pick
  where
    pick : Json -> Lookup ConstraintClass
    pick (JString "nativeKey") = Found NativeKey
    pick (JString "nativeExclusion") = Found NativeExclusion
    pick (JString "nativeInclusion") = Found NativeInclusion
    pick (JString "nativeTuple") = Found NativeTuple
    pick (JString "setWise") = readThen (field "atoms" (readNonEmpty readAtom) j) (\as => mapLookup (SetWise as) (field "shape" readShape j))
    pick _ = Missing

readConstraintFacts : Json -> Lookup ConstraintFacts
readConstraintFacts j = readThen (field "constraint" readConstraint j) (\c =>
  mapLookup (MkConstraintFacts c) (field "class" readClass j))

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
catalogueFromJson : Json -> Lookup Catalogue
catalogueFromJson j = readThen (field "programs" (readEach readProgram) j) (\ps =>
  mapLookup (MkCatalogue ps) (field "constraints" (readEach readConstraintFacts) j))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| What an access is for the summary graph and the row order, as one canonical text: its relation, statement type
||| with attribute sets, and bound groups (its origin aside). Accesses of one text are alike everywhere the
||| analyses look, so they form one class.
export
accessShape : Access -> String
accessShape a = printJson (JObject [("binds", JArray (map bindingJson a.binds)), ("op", opJson a.op), ("relation", relJson a.rel)])
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The catalogue as canonical JSON.
export
catalogueJson : Catalogue -> Json
catalogueJson c = JObject
  [ ("constraints", JArray (map constraintFactsJson c.constraints)), ("programs", JArray (map programJson c.programs)) ]

||| What an access is for the summary graph and the row order, as one canonical JSON value: its relation, statement type
||| with attribute sets, and bound groups (its origin aside). Accesses of one shape are alike everywhere the
||| analyses look, so they form one class.
export
accessShape : Access -> Json
accessShape a = JObject [("binds", JArray (map bindingJson a.binds)), ("op", opJson a.op), ("relation", relJson a.rel)]

-- ===========================================================================================================
-- The catalogue of a logical set
-- ===========================================================================================================

-- What one atom of a region reads, as the catalogue sees it.
data AtomSource : (0 r : Roster) -> Type where
  ||| A catalogue relation (base or derived), its heading.
  FromRelation : QualName -> (Heading r) -> (AtomSource r)
  ||| A rows parameter of the program, its heading.
  FromRows : (source : RowsSource) -> (Heading r) -> (AtomSource r)
  ||| A let binding or a constant relation: nothing of the catalogue.
  FromNothing : (AtomSource r)
  ||| A declared function: its body's reads are not known here.
  FromCall : (fn : String) -> (AtomSource r)

atomSource : Atom {r} renv cenv h -> (AtomSource r)
atomSource (AtomRel (MkRelRef q hd _ _)) = FromRelation q hd
atomSource (AtomDerived (MkDerivedRef q hd _)) = FromRelation q hd
atomSource (AtomRows p hd) = FromRows p hd
atomSource (AtomLet _ _) = FromNothing
atomSource (AtomValues _ _) = FromNothing
atomSource (AtomCall fn _ _) = FromCall fn

-- A region's atoms by row: row 0 is the last atom.
atomRows : Atoms {r} renv cenv out -> List (AtomSource r)
atomRows AtomsNil = []
atomRows (AtomsSnoc rest a) = atomSource a :: atomRows rest
atomRows (AtomsBuiltin rest _ hd) = FromNothing :: atomRows rest



projCols : Proj {r} ctx fs -> List (Nat, Nat)
projCols ProjNil = []
projCols (ProjCons e rest) = exprCols e ++ projCols rest

-- What a program's terms read: each catalogue relation with the heading positions read of it, or the function a term
-- calls (whose body's reads are not known).
data Reads : Type where
  ReadsRelations : TotalMap QualName Attrs -> Reads
  ReadsCall : (fn : String) -> Reads

noReads : Reads
noReads = ReadsRelations emptyMap

joinReads : Reads -> Reads -> Reads
joinReads (ReadsCall f) _ = ReadsCall f
joinReads _ (ReadsCall f) = ReadsCall f
joinReads (ReadsRelations a) (ReadsRelations b) = ReadsRelations (unionMapWith attrsUnion a b)

-- A region's atoms, each with the positions its region reads at its row.
regionReads : List (AtomSource r) -> List (Nat, Nat) -> Reads
regionReads sources used = go Z sources
  where
    go : Nat -> List (AtomSource r) -> Reads
    go _ [] = noReads
    go i (FromRelation q hd :: rest) =
      joinReads (ReadsRelations (singletonMap q (attrsAt hd (map snd (filter (\(r, _) => r == i) used))))) (go (S i) rest)
    go i (FromCall fn :: _) = ReadsCall fn
    go i (_ :: rest) = go (S i) rest

mutual
  ||| What a term reads of the catalogue: every relation occurrence of every region, with the positions its region's
  ||| selection and projection read at it (a grouping, an order and a dependent join's output read their input's
  ||| projected columns, counted at the input).
  relReads : Rel {r} renv cenv h -> Reads
  relReads (Join _ atoms sel proj _ _) = regionReads (atomRows atoms) (concatMap exprCols sel ++ projCols proj)
  relReads (GroupBy _ input _ _) = relReads input
  relReads (OrderLimit input _ _) = relReads input
  relReads (FacetUnion a b rest _) = joinReads (relReads a) (joinReads (relReads b) (armReads rest))
  relReads (Fix base arm _) = joinReads (relReads base) (relReads arm)
  relReads (Let bound body _) = joinReads (relReads bound) (relReads body)
  relReads (DJoin _ left right _ _) = joinReads (relReads left) (relReads right)

  armReads : List (Rel {r} renv cenv h) -> Reads
  armReads [] = noReads
  armReads (a :: as) = joinReads (relReads a) (armReads as)

termsReads : List (SomeRel r) -> Reads
termsReads = foldl (\acc, (MkSomeRel _ _ _ r) => joinReads acc (relReads r)) noReads

-- A program's reads as read accesses (a predicate read of the positions read, by relation), or the refusal of a call.
readAccesses : JsonPath -> Reads -> Outcome (List ReadAccess)
readAccesses _ (ReadsRelations m) =
  Done (map (\(q, a) => MkReadAccess (MkRelRef q) (PredRead a a)) (mapToList m))
readAccesses at (ReadsCall fn) =
  Refused (MkNonEmpty (MkRefusal (InDescription at) (NotImplemented (CallWhereConcurrencyProofReads fn))) [])

-- Constraints ---------------------------------------------------------------------------------------------------

||| A declared constraint's identity in the catalogue (its declaration is a constraint's by its type).
export
declaredRef : (s : CheckedSchema) -> Decl (envOf s) KConstraint -> ConstraintRef
declaredRef s d = ConstraintDecl (declName (envOf s) d)

-- Whether the positions hold some key of the relation.
holdsKey : NonEmpty (NonEmpty Nat) -> List Nat -> Bool
holdsKey keys ps = any (\k => all (\c => elem c ps) (neToList k)) (neToList keys)

-- Whether the positions are exactly the primary key's.
isPrimaryKey : NonEmpty (NonEmpty Nat) -> List Nat -> Bool
isPrimaryKey (MkNonEmpty k _) ps = andB (all (\c => elem c ps) (neToList k)) (all (\c => elem c (neToList k)) ps)

-- The relation a set-wise check's side names.
sideRel : (s : CheckedSchema) -> Decl (envOf s) KRelation -> RelRef
sideRel s r = MkRelRef (declName (envOf s) r)

-- A set-wise check's identity in the catalogue: its constraint's checked path.
setWiseRef : {s : CheckedSchema} -> SetWiseCheck s -> ConstraintRef
setWiseRef k = declaredRef s (checkPath k)

-- A side as the delta calculus reads it: its leaf fixed by the columns its selection reads.
shapeRows : CheckRows s r -> SideSelection
shapeRows rows = case sideReads rows of
  (c :: cs) => SelectedOn (MkNonEmpty c cs)
  [] => Unselected

-- A probed tuple constraint over a derived relation, or its probed key, as the concurrency proof reads it: a denial
-- whose atoms are the relations its definition reads (a key's, twice: two rows agreeing on it) (Logical.Definitions.sideReadsOf), every attribute, each by how the definition reads
-- it: a positive read gains violations from inserts and updates, an antijoin's from deletes and updates (several rows
-- may answer it), one below an aggregation, an order or a recursion either way. A definition reading no relation
-- (a VALUES list) has rows no write changes: no facts.
derivedFacts : ConstraintRef -> List (QualName, ReadHow) -> List ConstraintFacts
derivedFacts ref reads = case map atom reads of
    (a :: as) => [MkConstraintFacts ref (SetWise (MkNonEmpty a as) Denial)]
    [] => []
  where
    atom : (QualName, ReadHow) -> Atom
    atom (q, ReadsPositively) = MkAtom (MkRelRef q) PositiveAtom AllAttrs
    atom (q, ReadsNegatively) = MkAtom (MkRelRef q) (NegativeAtom ManyMatches) AllAttrs
    atom (q, ReadsOpaquely) = MkAtom (MkRelRef q) AggregateEither AllAttrs

-- A set-wise check's constraint facts: the child's paired and selected positions a positive atom, the parent's a
-- negative one that one row answers where its paired positions hold a key; probed by its whole primary key, a keyed
-- inclusion. Every position is the catalogue's (Logical.SetWiseCheck). A check over a derived side is a denial over
-- the relations its sides' definitions read (Logical.Definitions.sideReadsOf), the parent's with their roles turned
-- (a row it loses can break the check), never over the derived relation's own name, which no write touches: a
-- conflict of two writes to those relations is the proof's to see.
setWiseFacts : {s : CheckedSchema} -> Definitions (rosterOf (envOf s)) -> SetWiseCheck s -> List ConstraintFacts
setWiseFacts d k = case checkObligation k of
  ProbeThroughDefinitions =>
    derivedFacts (setWiseRef k) (sideReadsOf d (declName (envOf s) (checkChild k))
                                   ++ map (\(q, how) => (q, negated how)) (sideReadsOf d (declName (envOf s) (checkParent k))))
  _ =>
    let pairs = neToList (pairedPositions k)
        pps = map snd pairs
        pkeys = keyPositions s (checkParent k)
        cread = nub (map fst pairs ++ sideReads (checkChildRows k))
        pread = nub (pps ++ sideReads (checkParentRows k))
        matches = if holdsKey pkeys pps then AtMostOneMatch else ManyMatches
        shape = if isPrimaryKey pkeys pps then KeyedInclusion 0 1 else Denial
    in [MkConstraintFacts (setWiseRef k)
         (SetWise (MkNonEmpty (MkAtom (sideRel s (checkChild k)) PositiveAtom (attrsAt (heading (envOf s) (checkChild k)) cread))
                              [MkAtom (sideRel s (checkParent k)) (NegativeAtom matches) (attrsAt (heading (envOf s) (checkParent k)) pread)]) shape)]

-- Whether a set-wise check is a native inclusion dependency the catalogue enforces at commit.
nativeAtCommit : {s : CheckedSchema} -> SetWiseCheck s -> Bool
nativeAtCommit k = case constraintRole s (checkPath k) of
  InclusionOf _ (NativeInclusion _) => True
  InclusionOf _ (SetWise _) => False
  KeyOf _ _ => False
  OverlapKeyOf _ _ => False
  PartialKeyOf _ _ _ => False
  ProbedKeyOf _ _ => False
  TupleOf _ _ => False
  DenseSequenceOf _ _ => False
  ProvedTupleOf _ => False
  ProbedTupleOf _ _ => False
  SequenceOf _ => True
  FoldOf _ => False
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
  HierarchyOf _ => False
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  HierarchyOf _ => False
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  HierarchyOf _ => False
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A schema's set-wise checks in the catalogue's order: the native ones checked at commit, then the set-wise ones. Read
||| once per installation: the catalogue and the planner take the same list, so a write's probes are one derivation.
export
orderedChecks : (s : CheckedSchema) -> Outcome (List (SetWiseCheck s))
orderedChecks s = mapOutcome (\ks => filter nativeAtCommit ks ++ filter (not . nativeAtCommit) ks) (setWiseChecks s)

-- A schema's declared constraints in the catalogue's groups, each in declaration order: its keys and exclusions, its
-- native inclusions (one a FOREIGN KEY enforces at each statement as itself, one enforced at commit as its check), and
-- its tuple constraints.
record DeclaredGroups where
  constructor MkDeclaredGroups
  keyed : List ConstraintFacts
  native : List ConstraintFacts
  tuple : List ConstraintFacts

-- Every constraint of the checked catalogue as the concurrency proof reads it: each base relation's primary key, each
-- declared key, each inclusion dependency (native at each statement, else its one checked set-wise check) and each
-- tuple constraint, each read off its checked declaration in one walk of the declarations; a native inclusion enforced
-- at commit is its own check (Logical.SetWiseCheck.atCommitCheck, the check setWiseChecks holds for it).
constraintsOfSchema : (s : CheckedSchema) -> Definitions (rosterOf (envOf s)) -> List (SetWiseCheck s) -> List ConstraintFacts
constraintsOfSchema s d checks =
  let groups = foldr group (MkDeclaredGroups [] [] []) (declarations (envOf s) KConstraint)
      setWise = concatMap (setWiseFacts d) (filter (not . nativeAtCommit) checks)
  in concatMap primary (declarations (envOf s) KRelation) ++ groups.keyed ++ groups.native ++ setWise ++ groups.tuple
  where
    -- a base relation holds its key natively; a derived or an imported one is no table of this installation's
    primary : Decl (envOf s) KRelation -> List ConstraintFacts
    primary r = case definition s r of
      BaseInsertOnly _ => [MkConstraintFacts (PrimaryKeyOf (declName (envOf s) r)) NativeKey]
      BaseMutable _ _ => [MkConstraintFacts (PrimaryKeyOf (declName (envOf s) r)) NativeKey]
      DerivedBody dr => case dr.key of
        KeyedByProbe _ => let rs = sideReadsOf d (declName (envOf s) r) in derivedFacts (PrimaryKeyOf (declName (envOf s) r)) (rs ++ rs)
        KeyedByHeading => []
        KeyedByBody _ _ => []
      ImportedFrom _ => []
    group : Decl (envOf s) KConstraint -> DeclaredGroups -> DeclaredGroups
    group k gs = case constraintRole s k of
      KeyOf _ _ => { keyed $= (MkConstraintFacts (declaredRef s k) NativeKey ::) } gs
      OverlapKeyOf _ _ => { keyed $= (MkConstraintFacts (declaredRef s k) NativeExclusion ::) } gs
      -- a partial unique index holds it natively, as a UNIQUE does, among the rows its selection holds of
      PartialKeyOf _ _ _ => { keyed $= (MkConstraintFacts (declaredRef s k) NativeKey ::) } gs
      -- a key over a derived relation its body does not prove: probed at commit, a denial over what its body reads, as the
      -- relation's own probed key is
      ProbedKeyOf r _ => let rs = sideReadsOf d (declName (envOf s) r) in { keyed $= (derivedFacts (declaredRef s k) (rs ++ rs) ++) } gs
      InclusionOf _ (NativeInclusion i) => case nativeEnforcement i of
        Immediate _ => { native $= (MkConstraintFacts (declaredRef s k) NativeInclusion ::) } gs
        AtCommit => { native $= (setWiseFacts d (atCommitCheck i) ++) } gs
      InclusionOf _ (SetWise _) => gs
      TupleOf _ _ => { tuple $= (MkConstraintFacts (declaredRef s k) NativeTuple ::) } gs
      DenseSequenceOf _ _ => gs
      ProvedTupleOf _ => gs
      ProbedTupleOf r _ => { tuple $= (derivedFacts (declaredRef s k) (sideReadsOf d (declName (envOf s) r)) ++) } gs
      SequenceOf q => case nativeEnforcement q.inclusion of
        Immediate _ => { native $= (MkConstraintFacts (declaredRef s k) NativeInclusion ::) } gs
        AtCommit => { native $= (setWiseFacts d (atCommitCheck q.inclusion) ++) } gs
      FoldOf _ => gs
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
      -- a hierarchy holds its slots' key natively (a partial unique index) and its row law as a CHECK; its set-wise laws are
      -- its checks'
      HierarchyOf _ => { keyed $= (MkConstraintFacts (declaredRef s k) NativeKey ::), tuple $= (MkConstraintFacts (declaredRef s k) NativeTuple ::) } gs
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      -- a hierarchy holds its slots' key natively (a partial unique index) and its row law as a CHECK; its set-wise laws are
      -- its checks'
      HierarchyOf _ => { keyed $= (MkConstraintFacts (declaredRef s k) NativeKey ::), tuple $= (MkConstraintFacts (declaredRef s k) NativeTuple ::) } gs
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      -- a hierarchy holds its slots' key natively (a partial unique index) and its row law as a CHECK; its set-wise laws are
      -- its checks'
      HierarchyOf _ => { keyed $= (MkConstraintFacts (declaredRef s k) NativeKey ::), tuple $= (MkConstraintFacts (declaredRef s k) NativeTuple ::) } gs
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- Writes ----------------------------------------------------------------------------------------------------------

-- What a term is, as a lock key reads it: a parameter, a claim, a column of a row of its context (that row and that
-- column, as the term holds them), or other.
data TermSource : List (Heading r) -> Type where
  SourceParam : String -> TermSource {r} ctx
  SourceClaim : (ClaimSpec r) -> TermSource {r} ctx
  SourceCol : RowIx {r} ctx h -> ColIx h tp -> TermSource ctx
  SourceOther : TermSource {r} ctx

||| A claim's lock key term: keyed by its member (`<claims>__<field>`, one per claim), so two claims that share a field
||| name (Org.id, Team.id) are two keys, never one.
export
claimKey : (ClaimSpec r) -> KeyTerm t
claimKey c = KeyClaim (claimMember c)

sourceOf : Expr {r} ctx tp -> TermSource ctx
sourceOf (EParam p _) = SourceParam p
sourceOf (EClaim c) = SourceClaim c
sourceOf (ECol r c) = SourceCol r c
sourceOf _ = SourceOther

-- The attribute at a position its field type is found at.
attributeAt : (fs : List (Attribute r)) -> (pos : Nat) -> (0 prf : fieldTyAt fs pos = Found tp) -> (Attribute r)
attributeAt [] _ Refl impossible
attributeAt (f :: _) Z _ = f
attributeAt (_ :: fs) (S n) prf = attributeAt fs n prf

-- The attribute a column of a heading is.
colAttribute : (h : (Heading r)) -> ColIx {r} h tp -> (Attribute r)
colAttribute h (MkColIx pos _ prf) = attributeAt (attributes h) pos prf

-- What a row of a region's context is, the region read with no correlation row (a write's input): one of its atoms,
-- or one of its builtins.
data RowAt : List (Heading r) -> Heading r -> Type where
  RowOfAtom : Atom {r} renv [] h -> RowAt renv h
  RowOfBuiltin : RowAt renv h

atomAtRow : Atoms {r} renv [] out -> RowIx out h -> RowAt renv h
atomAtRow AtomsNil (MkRowIx _ Refl) impossible
atomAtRow (AtomsSnoc _ a) (MkRowIx Z Refl) = RowOfAtom a
atomAtRow (AtomsSnoc rest _) (MkRowIx (S n) prf) = atomAtRow rest (MkRowIx n prf)
atomAtRow (AtomsBuiltin _ _ hd) (MkRowIx Z Refl) = RowOfBuiltin
atomAtRow (AtomsBuiltin rest _ hd) (MkRowIx (S n) prf) = atomAtRow rest (MkRowIx n prf)

-- A column of the one row of a one-row context (a change's assignment reads its input row alone).
onlyRowCol : RowIx {r} [h] h' -> ColIx h' tp -> ColIx h tp
onlyRowCol (MkRowIx Z Refl) c = c
onlyRowCol (MkRowIx (S _) Refl) _ impossible

-- How a change's input reads its program's lets for a lock key: each by its split read (their numbers, the latest let
-- first, as the relation environment lists them; the write function's own lock statement reads them), or not at all (a founding's key is read off the call's inputs
-- alone).
data LetRows = LetsAsReads (List Nat) | LetsUnread

-- The lock key term of an input column: what feeds it, where the input states it as a parameter, a claim, a rows
-- parameter's field, or a let's column where the let's rows are a read's (`LetsAsReads ns`: the let at relation position
-- p is split read p of ns). A key read by a split read of the change's own is that read's column.
inputTerm : {0 t : TypeSpelling} -> LetRows -> (input : Rel {r} ls [] h) -> ColIx h tp -> Lookup (KeyTerm t)
inputTerm lets (Join _ atoms _ proj _ _) (MkColIx pos _ prf) = case sourceOf (projAt proj pos prf) of
  SourceParam p => Found (KeyParam p)
  SourceClaim c => Found (claimKey c)
  SourceCol r c => case atomAtRow atoms r of
    RowOfAtom (AtomRows (RowsOfParam p) hd) => Found (KeyBatchField p (attrNameText (attributeName (colAttribute hd c))))
    -- a nested read's parent rows feed no write
    RowOfAtom (AtomRows RowsOfParent _) => Missing
    -- the tuples a write added feed no change of its own stratum
    RowOfAtom (AtomRows (RowsAdded _) _) => Missing
    RowOfAtom (AtomRel _) => Missing
    RowOfAtom (AtomDerived _) => Missing
    RowOfAtom (AtomLet hd ix) => case lets of
      LetsAsReads ns => mapLookup (\n => KeyFromRead n (attrNameText (attributeName (colAttribute hd c)))) (indexList (letPos ix) ns)
      LetsUnread => Missing
    RowOfAtom (AtomValues _ _) => Missing
    RowOfAtom (AtomCall _ _ _) => Missing
    RowOfBuiltin => Missing
  SourceOther => Missing
inputTerm _ _ _ = Missing

-- The assignment's term at a target position.
assignedAt : Assignment {r} ctx fs -> (pos : Nat) -> (0 prf : fieldTyAt fs pos = Found tp) -> TermSource ctx
assignedAt AssignNil _ Refl impossible
assignedAt (AssignFrom e _) Z _ = sourceOf e
assignedAt (AssignFilled _) Z _ = SourceOther
assignedAt (AssignStamped _ _) Z _ = SourceOther
assignedAt (AssignChecked _ _) Z _ = SourceOther
assignedAt (AssignNow _ _) Z _ = SourceOther
assignedAt (AssignKept _) Z _ = SourceOther
assignedAt (AssignFrom _ rest) (S n) prf = assignedAt rest n prf
assignedAt (AssignFilled rest) (S n) prf = assignedAt rest n prf
assignedAt (AssignStamped _ rest) (S n) prf = assignedAt rest n prf
assignedAt (AssignChecked _ rest) (S n) prf = assignedAt rest n prf
assignedAt (AssignNow _ rest) (S n) prf = assignedAt rest n prf
assignedAt (AssignKept rest) (S n) prf = assignedAt rest n prf

-- How a change finds the input row a key term reads: by the input itself, or by its split read.
data InputRows = ByInput LetRows | BySplitRead Nat

-- The key term a target column is written from.
keyTermAt : {0 k : TypeSpelling} -> InputRows -> (c : Write.Change r ls) -> ColIx {r} c.targetHeading tp -> Lookup (KeyTerm k)
keyTermAt rows c (MkColIx pos _ prf) = case assignedAt c.assignment pos prf of
  SourceParam p => Found (KeyParam p)
  SourceClaim cl => Found (claimKey cl)
  SourceCol r col => case rows of
    BySplitRead n => Found (KeyFromRead n (attrNameText (attributeName (colAttribute c.inputHeading (onlyRowCol r col)))))
    ByInput lets => inputTerm lets c.input (onlyRowCol r col)
  SourceOther => Missing

-- A key as a change writes it: the terms its target's columns at `positions` (in order) are written from, at the
-- slot types `tys`, or Missing where one of them is no parameter, claim or input field.
keyAt : (s : CheckedSchema) -> {0 ls : List (Heading (rosterOf (envOf s)))} -> InputRows -> (c : Write.Change (rosterOf (envOf s)) ls) -> (tys : NonEmpty TypeSpelling)
     -> NonEmpty Nat -> Outcome (Lookup GroupKey)
keyAt s rows c tys positions = andThen (gatherAll leadCol (neToList positions)) (\cols =>
    mapOutcome (mapLookup (MkGroupKey tys)) (tupleAt (neToList tys) cols))
  where
    -- a column position of the relation as a column of the change's target, its heading
    leadCol : Nat -> Outcome (tp ** ColIx {r = rosterOf (envOf s)} c.targetHeading tp)
    leadCol pos = case lookupColAt c.targetHeading pos of
      ColFound t i => Done (t ** i)
      ColMissing => Internal (MkIce InAnalysisCatalogue (PastItsEnd MColumn (SubjectRelation (relRefName c.target))))
    -- the key at its slot types, each column of its slot's type (the checker typed them alike), or none where a
    -- column's term is no parameter, claim or input field
    tupleAt : (ks : List TypeSpelling) -> List (tp ** ColIx {r = rosterOf (envOf s)} c.targetHeading tp) -> Outcome (Lookup (KeyTuple ks))
    tupleAt [] [] = Done (Found KNil)
    tupleAt (k :: ks) ((tp ** i) :: cols) = if spellTy (envOf s) tp == k
      then (case keyTermAt {k} rows c i of
        Found t => mapOutcome (mapLookup (t :&)) (tupleAt ks cols)
        Missing => Done Missing)
      else Internal (MkIce InAnalysisCatalogue (Mistyping (TermType k (spellTy (envOf s) tp))))
    tupleAt _ _ = Internal (MkIce InAnalysisCatalogue (LengthsDiffer PairArguments (SubjectRelation (relRefName c.target))))

-- A group's key as a change writes it: the terms its relation's lead columns (the group's key, in its order) are
-- written from, at the group key's slot types.
groupKeyOf : (s : CheckedSchema) -> {0 ls : List (Heading (rosterOf (envOf s)))} -> InputRows -> (c : Write.Change (rosterOf (envOf s)) ls) -> (r : Decl (envOf s) KRelation)
          -> (g : Decl (envOf s) KLockGroup) -> NonEmpty (Column s r) -> Outcome (Lookup GroupKey)
groupKeyOf s rows c r g lead = keyAt s rows c (neMap (spellTy (envOf s)) (groupKey s g)) (neMap columnPos lead)

||| A set-wise check over a derived parent locked at its paired values (its own key, `ConstraintKey`, one lock per value):
||| its child, a table whose arriving rows the check probes, at its paired columns; and each relation the parent's
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| definition reads, at the columns its arms project the paired attributes from. A writer inserting into such a
=======
||| definition reads under an antijoin or below an aggregation, or that is not insert-only (a write of it can remove a
||| parent row), at the columns its arms hold the paired attributes at. An insert-only relation read only positively is
||| no lock's: its rows only arrive, so no probe's find is undone by them. A writer inserting into such a
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
||| definition reads under an antijoin or below an aggregation, or that is not insert-only (a write of it can remove a
||| parent row), at the columns its arms hold the paired attributes at. An insert-only relation read only positively is
||| no lock's: its rows only arrive, so no probe's find is undone by them. A writer inserting into such a
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| definition reads under an antijoin or below an aggregation, or that is not insert-only (a write of it can remove a
||| parent row), at the columns its arms hold the paired attributes at. An insert-only relation read only positively is
||| no lock's: its rows only arrive, so no probe's find is undone by them. A writer inserting into such a
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| relation binds the check's key at the terms it writes those columns from, and the child's writer binds it, for its
||| probe's reads of them, at the terms it writes its paired columns from, so the two meet at the values both touch and
||| calls at disjoint values take disjoint locks. A relation an arm projects a paired attribute of from no plain column,
||| two arms project from two column lists, or whose columns leave its primary key (an insert's key wait then reaches a
||| row at other values) is bound by no one: its relation's own lock serializes it.
record ParentKeying where
  constructor MkParentKeying
  ref : ConstraintRef
  child : QualName
  slots : NonEmpty TypeSpelling
  childAt : NonEmpty Nat
  readsAt : List (QualName, NonEmpty Nat)

-- Each found, or Missing.
neFound : (a -> Lookup b) -> NonEmpty a -> Lookup (NonEmpty b)
neFound f (MkNonEmpty x xs) = case (f x, go xs) of
    (Found y, Found ys) => Found (MkNonEmpty y ys)
    _ => Missing
  where
    go : List a -> Lookup (List b)
    go [] = Found []
    go (z :: zs) = case (f z, go zs) of
      (Found y, Found ys) => Found (y :: ys)
      _ => Missing

||| The checks of a schema that lock at their paired values (`ParentKeying`): each set-wise check probed through its
||| parent's definition, its child a table, neither side selected, its sides typing every pair alike (the two writers'
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| key terms frame one value as one lock id), its parent's definition arms of one relation each (Logical.Definitions
||| armColumns, the forms Plan.Catalogue's probes seek).
=======
||| key terms frame one value as one lock id), keyed at the pairs every arm of its parent's definition holds at a
||| relation's plain column (Logical.Definitions armColumns: through lets, existence tests and an aggregation's group
||| key), at least one; a check whose arms hold none locks by relation.
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
||| key terms frame one value as one lock id), keyed at the pairs every arm of its parent's definition holds at a
||| relation's plain column (Logical.Definitions armColumns: through lets, existence tests and an aggregation's group
||| key), at least one; a check whose arms hold none locks by relation.
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| key terms frame one value as one lock id), keyed at the pairs every arm of its parent's definition holds at a
||| relation's plain column (Logical.Definitions armColumns: through lets, existence tests and an aggregation's group
||| key), at least one; a check whose arms hold none locks by relation.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
parentKeyings : (s : CheckedSchema) -> Definitions (rosterOf (envOf s)) -> List (SetWiseCheck s) -> List ParentKeying
parentKeyings s d = concatMap keying
  where
    slotAt : Decl (envOf s) KRelation -> Nat -> Lookup TypeSpelling
    slotAt r pos = case lookupColAt (heading (envOf s) r) pos of
      ColFound t _ => Found (spellTy (envOf s) t)
      ColMissing => Missing

    withinKey : QualName -> NonEmpty Nat -> Bool
    withinKey q cs = case relationNamed s q of
      Found r => let MkNonEmpty pk _ = keyPositions s r in all (\c => elem c (neToList pk)) (neToList cs)
      Missing => False

    -- a relation the arms read keyed where every arm reading it projects the paired attributes from one column list
    keyedAt : List (QualName, NonEmpty Nat) -> QualName -> List (QualName, NonEmpty Nat)
    keyedAt arms q = case filter (\(x, _) => x == q) arms of
      ((_, cs) :: more) =>
        if andB (all (\(_, ds) => neToList ds == neToList cs) more) (withinKey q cs) then [(q, cs)] else []
      [] => []

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    keyed : SetWiseCheck s -> DefinitionOf (rosterOf (envOf s)) -> List ParentKeying
    keyed k def =
      let pairs = pairedPositions k in
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    -- whether a write of `q` can remove a parent row: the definition reads it under an antijoin or below an
    -- aggregation (Logical.Definitions.sideReadsOf), or it is no insert-only relation (its deletes and updates take rows
    -- away). A relation read only positively whose rows only arrive gives parent rows that only arrive, so no write of it
    -- undoes a probe's find: it binds no lock (provable checks emit nothing).
    canRemove : SetWiseCheck s -> QualName -> Bool
    canRemove k q =
      orB (any (\(x, how) => andB (x == q) (how /= ReadsPositively)) (sideReadsOf d (declName (envOf s) (checkParent k))))
          (case relationNamed s q of
             Found r => case definition s r of
               BaseInsertOnly _ => False
               _ => True
             Missing => True)

    -- the pairs every arm holds at a relation's plain column: the check is keyed at those (a coarser key than all its
    -- pairs, each lock covering every value of the others), so a pair an arm computes (a literal, an aggregate) leaves
    -- the key, never the check unkeyed
    heldPairs : DefinitionOf (rosterOf (envOf s)) -> NonEmpty (Nat, Nat) -> List (Nat, Nat)
    heldPairs def pairs = filter (\(_, pp) => isFound (armColumns (MkNonEmpty pp []) def.defBody)) (neToList pairs)

    keyedOn : SetWiseCheck s -> DefinitionOf (rosterOf (envOf s)) -> NonEmpty (Nat, Nat) -> List ParentKeying
    keyedOn k def pairs =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      case (neFound (slotAt (checkParent k) . snd) pairs, neFound (slotAt (checkChild k) . fst) pairs, armColumns (neMap snd pairs) def.defBody) of
        (Found ps, Found cs, Found arms) =>
          if neToList ps == neToList cs
            then [MkParentKeying (setWiseRef k) (declName (envOf s) (checkChild k)) ps (neMap fst pairs)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
                                 (concatMap (keyedAt arms) (nub (map fst arms)))]
            else []
        _ => []

=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                                 (concatMap (keyedAt arms) (filter (canRemove k) (nub (map fst arms))))]
            else []
        _ => []

    keyed : SetWiseCheck s -> DefinitionOf (rosterOf (envOf s)) -> List ParentKeying
    keyed k def = case heldPairs def (pairedPositions k) of
      [] => []
      (pr :: prs) => keyedOn k def (MkNonEmpty pr prs)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    keying : SetWiseCheck s -> List ParentKeying
    keying k = case checkObligation k of
      ProbeThroughDefinitions =>
        case (lookupMap (declName (envOf s) (checkChild k)) d, lookupMap (declName (envOf s) (checkParent k)) d,
              sideReads (checkChildRows k), sideReads (checkParentRows k)) of
          (Missing, Found def, [], []) => keyed k def
          _ => []
      ProbeArrivals => []
      ProbeBothWays _ => []
      ProbeAdvances => []

-- The check's key bound at a key, where one is found.
keyBinding : ConstraintRef -> Lookup GroupKey -> List GroupBinding
keyBinding ref (Found key) = [MkGroupBinding (ConstraintKey ref) key]
keyBinding _ Missing = []

-- The checks' keys an insert into a relation their parents' definitions read binds, at the terms it writes their
-- columns from (`ParentKeying`); any other change binds none (an update or a deletion moves rows between values).
parentBindings : (s : CheckedSchema) -> {0 ls : List (Heading (rosterOf (envOf s)))} -> List ParentKeying -> InputRows -> Write.Change (rosterOf (envOf s)) ls -> Outcome (List GroupBinding)
parentBindings s keyings rows c = case c.op of
  InsertOp _ => mapOutcome concat (gatherAll one [ (k.ref, k.slots, cs) | k <- keyings, (q, cs) <- k.readsAt, q == relRefName c.target ])
  PutOp => Done []
  UpdateOp => Done []
  DeleteOp => Done []
  DeleteUnderOp => Done []
  where
    one : (ConstraintRef, NonEmpty TypeSpelling, NonEmpty Nat) -> Outcome (List GroupBinding)
    one (ref, tys, cs) = mapOutcome (keyBinding ref) (keyAt s rows c tys cs)

||| Whether a key's terms draw on rows (a batch input's or a split read's): its lock ids are one a row.
export
keyDrawsRows : GroupKey -> Bool
keyDrawsRows k = any (\(_ ** t) => case t of { KeyBatchField _ _ => True; KeyFromRead _ _ => True; _ => False }) (keyTermsOf k.terms)

||| A group key's grain: its terms at the grain's positions, in the grain's order; none where a position is past the
||| key's end (Check.Catalogue's grain is positions of the group's key, which the key's terms follow one for one).
export
grainKey : GroupKey -> NonEmpty Nat -> Lookup GroupKey
grainKey k (MkNonEmpty i is) =
  let terms = keyTermsOf k.terms in
  readThen (termAt terms i) (\(t ** x) =>
    mapLookup (\rest => let (ts ** tup) = tupleOf rest in MkGroupKey (MkNonEmpty t ts) (x :& tup))
      (traverseLookup (termAt terms) is))
  where
    tupleOf : List (u ** KeyTerm u) -> (ts ** KeyTuple ts)
    tupleOf [] = ([] ** KNil)
    tupleOf ((u ** y) :: more) = let (us ** tup) = tupleOf more in (u :: us ** y :& tup)

    termAt : List (u ** KeyTerm u) -> Nat -> Lookup (u ** KeyTerm u)
    termAt [] _ = Missing
    termAt (y :: _) Z = Found y
    termAt (_ :: ys) (S n) = termAt ys n

    traverseLookup : (Nat -> Lookup b) -> List Nat -> Lookup (List b)
    traverseLookup _ [] = Found []
    traverseLookup f (n :: ns) = readThen (f n) (\y => mapLookup (y ::) (traverseLookup f ns))

||| How many values a grain of these attribute types takes: the product of each type's, where every one has finitely
||| many (an enumeration's labels, a boolean's two), else unbounded.
export
grainDomain : (s : CheckedSchema) -> NonEmpty (ScalarTy (rosterOf (envOf s))) -> GrainDomain
grainDomain s tys = foldl times (FiniteGrain 1) (map values (neToList tys))
  where
    values : ScalarTy (rosterOf (envOf s)) -> GrainDomain
    values TyBool = FiniteGrain 2
    values (TyEnum d) = FiniteGrain (neLength (enumLabels (envOf s) (MkDecl d)))
    values _ = OpenGrain
    times : GrainDomain -> GrainDomain -> GrainDomain
    times (FiniteGrain a) (FiniteGrain b) = FiniteGrain (a * b)
    times _ _ = OpenGrain

-- The lock group a change's rows lie in (its relation's checked definition: a mutable relation's group), bound at the
-- terms the key columns leading with the group's key are written from: every row it touches lies in the group's
-- instance at that key. A change no term binds wholly binds nothing.
bindingOf : (s : CheckedSchema) -> {0 ls : List (Heading (rosterOf (envOf s)))} -> InputRows -> (c : Write.Change (rosterOf (envOf s)) ls) -> (r : Decl (envOf s) KRelation) -> Outcome (List GroupBinding)
bindingOf s rows c r = case definition s r of
  BaseMutable g lead =>
    andThen (groupKeyOf s rows c r g lead) (\k => case k of { Found key => bindingsAt g key; Missing => Done [] })
  BaseInsertOnly _ => Done []
  DerivedBody _ => Done []
  ImportedFrom _ => Done []
  where
    -- a keyed group binds its key; a bulk group binds its grain at the key's grain, and its key beside it only where
    -- the key is one a call (its terms no row's): a key a batch's rows draw is never offered, so no plan locks a row
    bindingsAt : Decl (envOf s) KLockGroup -> GroupKey -> Outcome (List GroupBinding)
    bindingsAt g key = let e = lockGroupEntry s g in case e.locking of
      ByKey => Done [MkGroupBinding (Declared (declName (envOf s) g)) key]
      ByGrain grain => case grainKey key (neMap finToNat grain) of
        Missing => Internal (MkIce InAnalysisCatalogue (PastItsEnd MColumn (SubjectRelation (relRefName c.target))))
        Found gkey =>
          let at = MkGroupBinding (GrainOf (declName (envOf s) g) (grainDomain s (neMap (\i => snd (grainAttributeAt e.key i)) grain))) gkey
           in Done (if keyDrawsRows key then [at] else [MkGroupBinding (Declared (declName (envOf s) g)) key, at])

||| A set-wise check whose probes lock its parent's rows (Plan.Catalogue's locking probe: ProbeBothWays, a table parent
||| that may lose rows), neither side selected, every pair read as its value on both sides and typed alike: `pairs`
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| holds each pair's child and parent positions, `slots` their types. Every access of the check's cross terms (an
||| insert into the child, a delete of the parent, the arrivals' and the leavers' probes) binds the check's key
||| (`ConstraintKey`) at the paired values it touches, and each probe its relation's declared lock group where the
||| paired columns give its key, so two calls meet at the values both touch: a keyed lock, never the relation's.
=======
||| holds each pair's child and parent positions. Each of the check's probes binds its relation's declared lock group
||| where the paired columns give its key, so two calls meet at the values both touch: a keyed lock, never the
||| relation's. The check's own key binds nothing: the row lock its probes take holds the law (RowLockEPQ).
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
||| holds each pair's child and parent positions. Each of the check's probes binds its relation's declared lock group
||| where the paired columns give its key, so two calls meet at the values both touch: a keyed lock, never the
||| relation's. The check's own key binds nothing: the row lock its probes take holds the law (RowLockEPQ).
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| holds each pair's child and parent positions. Each of the check's probes binds its relation's declared lock group
||| where the paired columns give its key, so two calls meet at the values both touch: a keyed lock, never the
||| relation's. The check's own key binds nothing: the row lock its probes take holds the law (RowLockEPQ).
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
record LockedKeying where
  constructor MkLockedKeying
  ref : ConstraintRef
  child : QualName
  parent : QualName
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  slots : NonEmpty TypeSpelling
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  pairs : NonEmpty (Nat, Nat)

||| The checks of a schema whose probes lock their parent's rows at their paired values (`LockedKeying`).
lockedKeyings : (s : CheckedSchema) -> List (SetWiseCheck s) -> List LockedKeying
lockedKeyings s = concatMap keying
  where
    slotAt : Decl (envOf s) KRelation -> Nat -> Lookup TypeSpelling
    slotAt r pos = case lookupColAt (heading (envOf s) r) pos of
      ColFound t _ => Found (spellTy (envOf s) t)
      ColMissing => Missing

    byValue : ProbePair -> Bool
    byValue (MkProbePair _ AsValue _ AsValue) = True
    byValue _ = False

    keyed : SetWiseCheck s -> List LockedKeying
    keyed k =
      let pairs = pairedPositions k in
      case (neFound (slotAt (checkParent k) . snd) pairs, neFound (slotAt (checkChild k) . fst) pairs) of
        (Found ps, Found cs) =>
          if andB (neToList ps == neToList cs) (all byValue (neToList (probePairs k)))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
            then [MkLockedKeying (setWiseRef k) (declName (envOf s) (checkChild k)) (declName (envOf s) (checkParent k)) ps pairs]
=======
            then [MkLockedKeying (setWiseRef k) (declName (envOf s) (checkChild k)) (declName (envOf s) (checkParent k)) pairs]
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
            then [MkLockedKeying (setWiseRef k) (declName (envOf s) (checkChild k)) (declName (envOf s) (checkParent k)) pairs]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
            then [MkLockedKeying (setWiseRef k) (declName (envOf s) (checkChild k)) (declName (envOf s) (checkParent k)) pairs]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
            else []
        _ => []

    keying : SetWiseCheck s -> List LockedKeying
    keying k = case (checkObligation k, sideReads (checkChildRows k), sideReads (checkParentRows k)) of
      (ProbeBothWays _, [], []) => keyed k
      _ => []

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| A locked check's key a change binds: an insert into its child at the terms it writes the child's paired columns from,
||| a delete of its parent at the terms its key is written from at the parent's paired columns (a value it removes); any
||| other change none (an update of the parent's paired columns is refused at plan, PlanChildrenProbe).
lockedChangeKey : (s : CheckedSchema) -> {0 ls : List (Heading (rosterOf (envOf s)))} -> InputRows -> Write.Change (rosterOf (envOf s)) ls -> LockedKeying -> Outcome (Lookup GroupKey)
lockedChangeKey s rows c k =
  if relRefName c.target == k.child
    then case c.op of
      InsertOp _ => keyAt s rows c k.slots (neMap fst k.pairs)
      _ => Done Missing
    else if relRefName c.target == k.parent
      then case c.op of
        DeleteOp => keyAt s rows c k.slots (neMap snd k.pairs)
        DeleteUnderOp => keyAt s rows c k.slots (neMap snd k.pairs)
        _ => Done Missing
      else Done Missing

||| The locked checks' keys a change binds (lockedChangeKey).
lockedBindings : (s : CheckedSchema) -> {0 ls : List (Heading (rosterOf (envOf s)))} -> List LockedKeying -> InputRows -> Write.Change (rosterOf (envOf s)) ls -> Outcome (List GroupBinding)
lockedBindings s keyings rows c = mapOutcome concat (gatherAll (\k => mapOutcome (keyBinding k.ref) (lockedChangeKey s rows c k)) keyings)

=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The declared lock group a probe's relation `r` lies in at the paired values, read off the change `c` that brings them:
||| `r` a mutable relation whose group's key columns are each paired (`at` maps a position of `r` to the position of `c`'s
||| target the pair lands it on), its key the terms `c` writes those positions from; none otherwise.
pairedGroupOf : (s : CheckedSchema) -> {0 ls : List (Heading (rosterOf (envOf s)))} -> InputRows -> Write.Change (rosterOf (envOf s)) ls -> (r : Decl (envOf s) KRelation)
             -> (at : Nat -> Lookup Nat) -> Outcome (List GroupBinding)
pairedGroupOf s rows c r at = case definition s r of
  BaseMutable g lead => case neFound (at . columnPos) lead of
    Found ps => mapOutcome (\k => case k of { Found key => [MkGroupBinding (Declared (declName (envOf s) g)) key]; Missing => [] })
                  (keyAt s rows c (neMap (spellTy (envOf s)) (groupKey s g)) ps)
    Missing => Done []
  BaseInsertOnly _ => Done []
  DerivedBody _ => Done []
  ImportedFrom _ => Done []

||| The write-once lock group a change founds keys of (its relation clocked under a group whose first insert is
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| writeOnce, v1's sealed unit), with its relation's lead columns (the group's key) and the key its rows are written
||| at; no founding for any other relation. Its rows' group key is read off the write's own inputs: a lead column
||| written from no parameter, claim or input field leaves the key unbound.
public export
data Founds : (s : CheckedSchema) -> Decl (envOf s) KRelation -> Type where
  FoundsNone : Founds s r
  FoundsAt : (g : Decl (envOf s) KLockGroup) -> (lead : NonEmpty (Column s r)) -> GroupKey -> Founds s r
  FoundsUnbound : (g : Decl (envOf s) KLockGroup) -> Founds s r

export
foundingOf : (s : CheckedSchema) -> {0 ls : List (Heading (rosterOf (envOf s)))} -> (c : Write.Change (rosterOf (envOf s)) ls) -> (r : Decl (envOf s) KRelation) -> Outcome (Founds s r)
foundingOf s c r = case definition s r of
  BaseInsertOnly (ClockedUnder g lead) => case lockGroupFirstInsert s g of
    FirstInsertWriteOnce => mapOutcome (\k => case k of { Found key => FoundsAt g lead key; Missing => FoundsUnbound g })
                              (groupKeyOf s (ByInput LetsUnread) c r g lead)
    FirstInsertAny => Done FoundsNone
  _ => Done FoundsNone
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| writeOnce, v1's sealed unit), with its relation's lead columns (the group's key, in the group key's order); no
||| founding for any other relation. The keys founded are the lead values of the rows the change's statement adds
||| (Lower.Founding reads them off its RETURNING capture), never the keys it was sent: a row a conflict skips founds
||| nothing.
public export
data Founds : (s : CheckedSchema) -> Decl (envOf s) KRelation -> Type where
  FoundsNone : Founds s r
  FoundsAt : (g : Decl (envOf s) KLockGroup) -> (lead : NonEmpty (Column s r)) -> Founds s r

export
foundingOf : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> Founds s r
foundingOf s r = case definition s r of
  BaseInsertOnly (ClockedUnder g lead) => case lockGroupFirstInsert s g of
    FirstInsertWriteOnce => FoundsAt g lead
    FirstInsertAny => FoundsNone
  _ => FoundsNone
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- Whether a change's input is one row: a region of no atom (its parameters).
oneRow : Rel {r} renv [] h -> Bool
oneRow (Join _ AtomsNil _ _ _ _) = True
oneRow _ = False

-- The set positions of a change (by heading position): its assignment's from-input and filled ones, keys aside.
setPositions : Write.Change r ls -> List Nat
setPositions c = go Z c.assignment
  where
    key : List Nat
    key = let MkNonEmpty pk _ = relRefKeys c.target in neToList pk
    go : Nat -> Assignment {r} ctx fs -> List Nat
    go _ AssignNil = []
    go i (AssignFrom _ rest) = (if elem i key then [] else [i]) ++ go (S i) rest
    go i (AssignFilled rest) = (if elem i key then [] else [i]) ++ go (S i) rest
    go i (AssignStamped _ rest) = (if elem i key then [] else [i]) ++ go (S i) rest
    go i (AssignChecked _ rest) = (if elem i key then [] else [i]) ++ go (S i) rest
    go i (AssignNow _ rest) = (if elem i key then [] else [i]) ++ go (S i) rest
    go i (AssignKept rest) = go (S i) rest

-- The positions of a relation a unique index or a reference reads: its keys', and those an inclusion lands on (each
-- native inclusion into it, and each set-wise check whose parent it is).
keyColumns : (s : CheckedSchema) -> List (SetWiseCheck s) -> (r : Decl (envOf s) KRelation) -> List Nat
keyColumns s checks r =
  concatMap neToList (neToList (keyPositions s r)) ++ concatMap native (inclusionsIn s r) ++ concatMap probed checks
  where
    native : CheckedInclusion s -> List Nat
    native (NativeInclusion i) = map (\pr => columnPos pr.parentColumn) (neToList (nativePairs i))
    native (SetWise _) = []
    probed : SetWiseCheck s -> List Nat
    probed k = case decEqDecl (checkParent k) r of
      Yes _ => map snd (neToList (pairedPositions k))
      No _ => []

-- An upsert is an insert and a key update in one statement; a first-writer-wins insert reads the stored row back.
-- Its relation's declared keys beside its primary key are unique indexes an insert also takes a slot in.
targetAccesses : (s : CheckedSchema) -> {0 ls : List (Heading (rosterOf (envOf s)))} -> List (SetWiseCheck s) -> (r : Decl (envOf s) KRelation) -> List GroupBinding -> Write.Change (rosterOf (envOf s)) ls
              -> NonEmpty Access
targetAccesses s checks r bs c =
  let q = MkRelRef (relRefName c.target)
      rows = if oneRow c.input then OneRow else KeyOrder
      MkNonEmpty pk _ = relRefKeys c.target
      set = setPositions c
      reach = if any (\p => elem p (keyColumns s checks r)) set then KeyColumns else NonKeyColumns
      slots = case keys s r of
        MkNonEmpty _ [] => KeySlotOnly
        MkNonEmpty _ (_ :: _) => WithSecondaryUnique
      one = \op => MkAccess q op bs ProgramAccess
  in case c.op of
       InsertOp RefuseConflict => MkNonEmpty (one (Ins rows slots)) []
       InsertOp FirstWriterWins => MkNonEmpty (one (Ins rows slots)) [one (KeySel allAttrs)]
       PutOp => MkNonEmpty (one (Ins rows slots)) [one (KeyUpd rows reach (attrsAt c.targetHeading (neToList pk)) (attrsAt c.targetHeading set))]
       UpdateOp => MkNonEmpty (one (KeyUpd rows reach (attrsAt c.targetHeading (neToList pk)) (attrsAt c.targetHeading set))) []
       DeleteOp => MkNonEmpty (one (KeyDel rows)) []
       -- every row under the input's lead: a predicate delete over the lead's columns, under the group's lock
       DeleteUnderOp => MkNonEmpty (one (PredDel KeyOrder (attrsAt c.targetHeading (take (length (attributes c.inputHeading)) (neToList pk))))) []

-- What a change does to its relation, as the delta calculus reads a program's effects.
changeEffects : Write.Change r ls -> List WriteEffect
changeEffects c = case c.op of
  InsertOp _ => [Inserts]
  PutOp => Inserts :: updates
  UpdateOp => updates
  DeleteOp => [Deletes]
  DeleteUnderOp => [Deletes]
  where
    updates : List WriteEffect
    updates = case setPositions c of
      (p :: ps) => [Updates (MkNonEmpty p ps)]
      [] => []

-- What a write's changes do, by relation: each change's own, and each family owner's accumulators (a sequence's or counted
-- family's count, a fold's end) updated where a change inserts or deletes the family's members (Check.Schema.Fold: the
-- programs appending members write them).
effectsOf : (s : CheckedSchema) -> {0 ls : List (Heading (rosterOf (envOf s)))} -> List (Write.Change (rosterOf (envOf s)) ls) -> Effects
effectsOf s changes =
  MkEffects (foldl (\m, c => foldl (\m', (q, es) => insertWithMap (++) q es m') m ((relRefName c.target, changeEffects c) :: advances c)) emptyMap changes)
  where
    -- the accumulators of the owners a change's members advance, by owner
    accumulators : QualName -> List (QualName, Nat)
    accumulators member = concatMap (\k => case constraintRole s k of
        SequenceOf q => if declName (envOf s) q.member == member then [(declName (envOf s) q.owner, columnPos q.count)] else []
        FoldOf f => if declName (envOf s) f.member == member then [(declName (envOf s) f.owner, columnPos f.end)] else []
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
        HierarchyOf q => if declName (envOf s) q.relation == member then [(member, columnPos q.count)] else []
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
        HierarchyOf q => if declName (envOf s) q.relation == member then [(member, columnPos q.count)] else []
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
        HierarchyOf q => if declName (envOf s) q.relation == member then [(member, columnPos q.count)] else []
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        _ => []) (declarations (envOf s) KConstraint)
    movesMembers : Write.Change (rosterOf (envOf s)) ls -> Bool
    movesMembers c = case c.op of
      InsertOp _ => True
      PutOp => True
      DeleteOp => True
      DeleteUnderOp => True
      UpdateOp => False
    advances : Write.Change (rosterOf (envOf s)) ls -> List (QualName, List WriteEffect)
    advances c = if movesMembers c then map (\(o, p) => (o, [Updates (MkNonEmpty p [])])) (accumulators (relRefName c.target)) else []

||| How a set-wise check's probes read the parent: a plain read (its rows never leave), or a locking read in a mode.
public export
data ParentRead = PlainRead | LockingProbe LockingRead

parentReadOf : Obligation -> ParentRead
parentReadOf ProbeArrivals = PlainRead
parentReadOf (ProbeBothWays KeyShareLock) = LockingProbe ForKeyShare
parentReadOf (ProbeBothWays ShareLock) = LockingProbe ForShare
-- the arrivals' probe locks the parent rows it rests on FOR SHARE (Plan.Catalogue's locking probe), which blocks the
-- update of every append advancing their accumulator
parentReadOf ProbeAdvances = LockingProbe ForShare
parentReadOf ProbeThroughDefinitions = PlainRead

-- How the leavers' probe reads the parent: as the arrivals' do, but where the leaving is an append advancing the
-- parent's accumulator, whose own owner lock (Plan.Catalogue's planAppend, a keyed update) already holds the row.
leaverRead : Obligation -> ParentRead
leaverRead ProbeAdvances = PlainRead
leaverRead o = parentReadOf o

-- A probe of the parent at its paired positions, read as `how` states, its selection stated: by its primary key, one
-- row; else a predicate.
parentProbe : {s : CheckedSchema} -> ParentRead -> SetWiseCheck s -> Access
parentProbe how k =
  let ps = map snd (neToList (pairedPositions k))
      a = attrsAt (heading (envOf s) (checkParent k)) (ps ++ sideReads (checkParentRows k))
      keyed = isPrimaryKey (keyPositions s (checkParent k)) ps
  in case (how, keyed) of
       (PlainRead, True) => probe (KeySel a)
       (PlainRead, False) => probe (PredSel a a)
       (LockingProbe m, True) => probe (KeyLock KeyOrder m a)
       (LockingProbe m, False) => probe (PredLock KeyOrder m a)
  where
    probe : (op : AccessOp) -> {auto 0 reads : CheckOp op} -> Access
    probe op = MkAccess (sideRel s (checkParent k)) op [] (CheckAccess (setWiseRef k) ParentProbe) {allowed = CheckReads reads}

||| How a write makes a derived relation gain rows that a probe of a tuple constraint over it, or of its key, reads: rows
||| arrive by an insert into a relation its definition reads positively, probed through the definition (`RowsArrive`);
||| or it gains rows otherwise (`RowsGainedOtherwise`), by an update, a deletion under an antijoin or a change below an
||| aggregation.
public export
data DerivedGain = RowsArrive | RowsGainedOtherwise

||| The constraint a derived relation's probed key is: its own key, by the relation; a declared key, by its declaration.
export
keyCheckRef : {s : CheckedSchema} -> DerivedKeyCheck s -> ConstraintRef
keyCheckRef c = case keyCheckKey c of
  OwnKey => PrimaryKeyOf (declName (envOf s) (keyCheckRelation c))
  DeclaredKey k _ => declaredRef s k

||| One commit-time probe a write runs: a set-wise check and the probe its violation delta needs, or a probed tuple
||| constraint over a derived relation or a derived relation's probed key, the probe its gained rows need and the
||| relations its definition reads (at least one: a write gains rows of a relation only through one).
public export
data CommitProbe : CheckedSchema -> Type where
  MkCommitProbe : SetWiseCheck s -> SetWiseProbe -> CommitProbe s
  DerivedTupleProbe : DerivedTupleCheck s -> DerivedGain -> (reads : NonEmpty QualName) -> CommitProbe s
  DerivedKeyProbe : DerivedKeyCheck s -> DerivedGain -> (reads : NonEmpty QualName) -> CommitProbe s

-- What a write does to a relation, as a set-wise check over a derived side reads it.
effectsAt : Effects -> QualName -> List WriteEffect
effectsAt effects q = case lookupMap q effects.byRelation of
  Found es => es
  Missing => []

inserts : List WriteEffect -> Bool
inserts = any (\e => case e of { Inserts => True; _ => False })

removes : List WriteEffect -> Bool
removes = any (\e => case e of { Inserts => False; _ => True })

||| A relation a write founds the keys of: each row its change inserts lies at a key of a write-once group (its relation
||| clocked under the group, `lead` its columns holding the group's key, in the group key's order) that the call founds
||| (Lower.Founding: a key another transaction founded refuses the call, and a call is its transaction).
public export
record Founded (s : CheckedSchema) where
  constructor MkFounded
  relation : QualName
  group : Decl (envOf s) KLockGroup
  lead : NonEmpty Nat

||| The relations a per-call write founds the keys of: each it inserts into whose rows lie in a write-once group.
export
foundedBy : (s : CheckedSchema) -> WriteIR (rosterOf (envOf s)) -> List (Founded s)
foundedBy s w = concatMap one (writeChanges w)
  where
    one : Write.Change (rosterOf (envOf s)) w.letEnv -> List (Founded s)
    one c = case (c.op, relationNamed s (relRefName c.target)) of
      (InsertOp _, Found r) => case definition s r of
        BaseInsertOnly (ClockedUnder g lead) => case lockGroupFirstInsert s g of
          FirstInsertWriteOnce => [MkFounded (relRefName c.target) g (neMap columnPos lead)]
          FirstInsertAny => []
        _ => []
      _ => []

-- An atom of a region as a key-freshness proof reads it, by its row (row 0 the region's last atom): a table, a derived
-- relation, or another source.
data RowAtom = RowTable QualName | RowDerived QualName | RowOther

rowAtoms : Atoms {r} renv c out -> List RowAtom
rowAtoms AtomsNil = []
rowAtoms (AtomsSnoc rest a) = kind a :: rowAtoms rest
  where
    kind : Atom {r} renv c h -> RowAtom
    kind (AtomRel (MkRelRef q _ _ _)) = RowTable q
    kind (AtomDerived (MkDerivedRef q _ _)) = RowDerived q
    kind _ = RowOther
rowAtoms (AtomsBuiltin rest _ _) = RowOther :: rowAtoms rest

-- A column of a row of a region's context, read plainly: (row, column).
colRef : Expr {r} ctx t -> Lookup (Nat, Nat)
colRef (ECol (MkRowIx ri _) (MkColIx pos _ _)) = Found (ri, pos)
colRef _ = Missing

-- The column of row `j` a conjunct of the selection equates with column `p` of row `i`.
equated : List (Expr {r} ctx TyBool) -> (i : Nat) -> (j : Nat) -> (p : Nat) -> Lookup Nat
equated sel i j p = firstFound one sel
  where
    one : Expr {r} ctx TyBool -> Lookup Nat
    one e = case equalityRead e of
      EqualityOf a b => case (colRef a, colRef b) of
        (Found x, Found y) =>
          if x == (i, p) && fst y == j then Found (snd y)
          else if y == (i, p) && fst x == j then Found (snd x) else Missing
        _ => Missing
      NotAnEquality => Missing

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| Whether the rows a write inserts into `t` provably make no row arrive in the derived relation `q` (its definition
||| read through every derived relation it reads): the write founds `t`'s keys (`Founded`), and every positive read of
||| `t` in the definition stands in a region joining a table `l` whose columns the region equates with `t`'s lead,
||| where `l` holds no row at a fresh key. That holds where `l` is a base relation the write does not change and an
||| inclusion of every row of `l` (native, or a set-wise check of an unselected child) lands those columns on the lead
||| of a member of the same write-once group: before the call no member held a row at the key (another transaction's
||| founding of it refuses the call), the inclusion held at the last commit, so no row of `l` stood there, and the
||| call adds none. Bjorn's rule, provable checks emit nothing: the probe of those arrivals is not emitted. A read of
||| `t` below an aggregation, an order, a recursion, a let's bound term or an antijoin's right side has no such proof.
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- The lead of a member of a founded relation's group (a relation clocked under it), in the group key's order.
memberLead : (s : CheckedSchema) -> Founded s -> Decl (envOf s) KRelation -> Lookup (List Nat)
memberLead s f p = case definition s p of
  BaseInsertOnly (ClockedUnder g lead) =>
    if declName (envOf s) g == declName (envOf s) f.group then Found (map columnPos (neToList lead)) else Missing
  _ => Missing

-- Each of `cs` paired, in order, with the lead position beside it.
lands : List (Nat, Nat) -> NonEmpty Nat -> List Nat -> Bool
lands pairs cs leadF = andB (length leadF == length (neToList cs)) (all (\pr => elem pr pairs) (zip (neToList cs) leadF))

||| Whether the base relation `l` held no row at a key of `f`'s group the call founds, at its columns `cs` (in the group
||| key's order), before the call: `l` a member of the group at its lead, or an inclusion of every row of `l` (native, or
||| a set-wise check of an unselected child) landing `cs` on a member's lead. Before the call no member held a row at the
||| key (another transaction's founding of it refuses the call), and the inclusion held at the last commit.
heldEmpty : (s : CheckedSchema) -> List (SetWiseCheck s) -> Founded s -> QualName -> NonEmpty Nat -> Bool
heldEmpty s checks f l cs = case relationNamed s l of
    Found lr => andB (base lr) (orB (memberLead s f lr == Found (neToList cs)) (orB (any native (inclusionsOut s lr)) (any setWise checks)))
    Missing => False
  where
    base : Decl (envOf s) KRelation -> Bool
    base r = case definition s r of
      BaseInsertOnly _ => True
      BaseMutable _ _ => True
      DerivedBody _ => False
      ImportedFrom _ => False
    native : CheckedInclusion s -> Bool
    native (NativeInclusion i) = case memberLead s f (nativeParent i) of
      Found leadF => lands (map (\pr => (columnPos pr.childColumn, columnPos pr.parentColumn)) (neToList (nativePairs i))) cs leadF
      Missing => False
    native (SetWise _) = False
    setWise : SetWiseCheck s -> Bool
    setWise k = andB (declName (envOf s) (checkChild k) == l) $ andB (isNil (sideReads (checkChildRows k))) $
      case memberLead s f (checkParent k) of
        Found leadF => lands (neToList (pairedPositions k)) cs leadF
        Missing => False

||| Whether the rows a write inserts into `t` provably make no row arrive in the derived relation `q` (its definition
||| read through every derived relation it reads): the write founds `t`'s keys (`Founded`), and every positive read of
||| `t` in the definition stands in a region joining a table `l` whose columns the region equates with `t`'s lead,
||| where `l` holds no row at a fresh key: `l` a base relation the write does not change that held none before the call
||| (heldEmpty), so the call adds none. Bjorn's rule, provable checks emit nothing: the probe of those arrivals is not
||| emitted. A read of `t` below an aggregation, an order, a recursion, a let's bound term or an antijoin's right side
||| has no such proof.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export
arrivalsNone : (s : CheckedSchema) -> Definitions (rosterOf (envOf s)) -> List (SetWiseCheck s) -> Effects -> List (Founded s)
            -> (t : QualName) -> (q : QualName) -> Bool
arrivalsNone s d checks effects founded t q = case (findFirst (\f => f.relation == t) founded, lookupMap q d) of
    (Found f, Found def) => emptyRel f (S (mapSize d)) def.defBody
    _ => False
  where
    occurs : Rel {r = rosterOf (envOf s)} renv c h -> Bool
    occurs term = any (\(x, _) => x == t) (readsOf d term)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    -- the lead of a member of the group (a relation clocked under it), in the group key's order
    memberLead : Founded s -> Decl (envOf s) KRelation -> Lookup (List Nat)
    memberLead f p = case definition s p of
      BaseInsertOnly (ClockedUnder g lead) =>
        if declName (envOf s) g == declName (envOf s) f.group then Found (map columnPos (neToList lead)) else Missing
      _ => Missing

    lands : List (Nat, Nat) -> NonEmpty Nat -> List Nat -> Bool
    lands pairs cs leadF = andB (length leadF == length (neToList cs)) (all (\pr => elem pr pairs) (zip (neToList cs) leadF))

    base : Decl (envOf s) KRelation -> Bool
    base r = case definition s r of
      BaseInsertOnly _ => True
      BaseMutable _ _ => True
      DerivedBody _ => False
      ImportedFrom _ => False

    -- `l` holds no row at a fresh key of `f`'s group, at its columns `cs`
    freshEmpty : Founded s -> QualName -> NonEmpty Nat -> Bool
    freshEmpty f l cs = andB (isNil (effectsAt effects l)) $ case relationNamed s l of
        Found lr => andB (base lr) (orB (any native (inclusionsOut s lr)) (any setWise checks))
        Missing => False
      where
        native : CheckedInclusion s -> Bool
        native (NativeInclusion i) = case memberLead f (nativeParent i) of
          Found leadF => lands (map (\pr => (columnPos pr.childColumn, columnPos pr.parentColumn)) (neToList (nativePairs i))) cs leadF
          Missing => False
        native (SetWise _) = False
        setWise : SetWiseCheck s -> Bool
        setWise k = andB (declName (envOf s) (checkChild k) == l) $ andB (isNil (sideReads (checkChildRows k))) $
          case memberLead f (checkParent k) of
            Found leadF => lands (neToList (pairedPositions k)) cs leadF
            Missing => False
=======
    -- `l` holds no row at a fresh key of `f`'s group, at its columns `cs`
    freshEmpty : Founded s -> QualName -> NonEmpty Nat -> Bool
    freshEmpty f l cs = andB (isNil (effectsAt effects l)) (heldEmpty s checks f l cs)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    -- `l` holds no row at a fresh key of `f`'s group, at its columns `cs`
    freshEmpty : Founded s -> QualName -> NonEmpty Nat -> Bool
    freshEmpty f l cs = andB (isNil (effectsAt effects l)) (heldEmpty s checks f l cs)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    -- `l` holds no row at a fresh key of `f`'s group, at its columns `cs`
    freshEmpty : Founded s -> QualName -> NonEmpty Nat -> Bool
    freshEmpty f l cs = andB (isNil (effectsAt effects l)) (heldEmpty s checks f l cs)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

    -- row `i` (a read of `t`) is joined to a table holding no row at the fresh key
    partnered : Founded s -> List (Expr {r = rosterOf (envOf s)} ctx TyBool) -> List RowAtom -> Nat -> Bool
    partnered f sel rows i = any partner (zip [0 .. length rows] rows)
      where
        partner : (Nat, RowAtom) -> Bool
        partner (j, RowTable l) = andB (not (j == i)) $ case neFound (equated sel i j) f.lead of
          Found cs => freshEmpty f l cs
          Missing => False
        partner _ = False

    -- each read of `t` in a term proved empty at the fresh key; `fuel` bounds the definitions read through
    mutual
      emptyRel : Founded s -> Nat -> Rel {r = rosterOf (envOf s)} renv c h -> Bool
      emptyRel f fuel term@(Join _ atoms sel _ _ _) = orB (not (occurs term)) (rowsEmpty f fuel sel (rowAtoms atoms) 0 (rowAtoms atoms))
      emptyRel f fuel term@(FacetUnion a b rest _) =
        orB (not (occurs term)) (andB (emptyRel f fuel a) (andB (emptyRel f fuel b) (emptyArms f fuel rest)))
      emptyRel f fuel term@(DJoin DSemi left right _ _) = orB (not (occurs term)) (andB (emptyRel f fuel left) (emptyRel f fuel right))
      emptyRel f fuel term@(DJoin DInner left right _ _) = orB (not (occurs term)) (andB (emptyRel f fuel left) (emptyRel f fuel right))
      emptyRel f fuel term@(DJoin DAnti left right _ _) = orB (not (occurs term)) (andB (emptyRel f fuel left) (not (occurs right)))
      emptyRel _ _ term = not (occurs term)

      emptyArms : Founded s -> Nat -> List (Rel {r = rosterOf (envOf s)} renv c h) -> Bool
      emptyArms _ _ [] = True
      emptyArms f fuel (a :: as) = andB (emptyRel f fuel a) (emptyArms f fuel as)

      rowsEmpty : Founded s -> Nat -> List (Expr {r = rosterOf (envOf s)} ctx TyBool) -> List RowAtom -> Nat -> List RowAtom -> Bool
      rowsEmpty _ _ _ _ _ [] = True
      rowsEmpty f fuel sel rows i (x :: xs) = andB (row f fuel sel rows i x) (rowsEmpty f fuel sel rows (S i) xs)

      row : Founded s -> Nat -> List (Expr {r = rosterOf (envOf s)} ctx TyBool) -> List RowAtom -> Nat -> RowAtom -> Bool
      row f _ sel rows i (RowTable x) = orB (not (x == t)) (partnered f sel rows i)
      row _ Z _ _ _ (RowDerived x) = not (any (\(y, _) => y == t) (sideReadsOf d x))
      row f (S k) _ _ _ (RowDerived x) = orB (not (any (\(y, _) => y == t) (sideReadsOf d x))) $ case lookupMap x d of
        Found def => emptyRel f k def.defBody
        Missing => False
      row _ _ _ _ _ RowOther = True

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- Each element's lookup, where every one is found.
foundAll : (a -> Lookup b) -> List a -> Lookup (List b)
foundAll _ [] = Found []
foundAll f (x :: xs) = case (f x, foundAll f xs) of
  (Found y, Found ys) => Found (y :: ys)
  _ => Missing

-- The column of a projection's `p`th term, where that term reads a column plainly: (row, column).
projCol : Proj {r} ctx fs -> Nat -> Lookup (Nat, Nat)
projCol ProjNil _ = Missing
projCol (ProjCons e _) Z = colRef e
projCol (ProjCons _ rest) (S k) = projCol rest k

||| Whether the rows a write inserts into `t` provably remove no row the derived relation `q` held before the call (its
||| definition read through every derived relation it reads), the dual of arrivalsNone: the write founds `t`'s keys
||| (`Founded`), and every negative read of `t` in the definition is the right side of an antijoin that reads `t` only
||| positively and anchored, each read's row carrying `t`'s lead (a read of `t`, or of a derived relation whose every
||| row from `t` carries it at its own columns) at columns the right side equates with the left row's, which the left
||| side projects from a table holding no row at a fresh key before the call (heldEmpty). An added row of `t` lies at a
||| key the call founds, so the left rows it removes lie at that key, where no row, and so no row of `q`, stood before
||| the call: the rows `q` loses are its own call's, whose children are the call's arrivals, probed against `q` at
||| commit. Bjorn's rule, provable checks emit nothing: the leavers' probe is not emitted. A read of `t` below an
||| aggregation, an order, a recursion or a mark, or right of an antijoin unanchored, has no such proof.
export
leaversNone : (s : CheckedSchema) -> Definitions (rosterOf (envOf s)) -> List (SetWiseCheck s) -> List (Founded s)
           -> (t : QualName) -> (q : QualName) -> Bool
leaversNone s d checks founded t q = case (findFirst (\f => f.relation == t) founded, lookupMap q d) of
    (Found f, Found def) => keeps f (S (mapSize d)) def.defBody
    _ => False
  where
    occurs : Rel {r = rosterOf (envOf s)} renv c h -> Bool
    occurs term = any (\(x, _) => x == t) (readsOf d term)

    readsT : QualName -> Bool
    readsT x = any (\(y, _) => y == t) (sideReadsOf d x)

    -- a row of a region reads `t`
    rowReads : RowAtom -> Bool
    rowReads (RowTable x) = x == t
    rowReads (RowDerived x) = readsT x
    rowReads RowOther = False

    -- every read's columns, where all agree; none where none reads or two differ
    agree : List (Lookup (List Nat)) -> Lookup (List Nat)
    agree [] = Missing
    agree (Found x :: rest) = if all (== Found x) rest then Found x else Missing
    agree (Missing :: _) = Missing

    -- the head positions projecting row `i`'s columns `lc`: each a head term reading that column, or one the
    -- selection equates with it
    headAt : List (Expr {r = rosterOf (envOf s)} ctx TyBool) -> Proj {r = rosterOf (envOf s)} ctx fs -> Nat -> List Nat -> Lookup (List Nat)
    headAt sel p i lc = foundAll one lc
      where
        projWidth : Proj {r = rosterOf (envOf s)} ctx gs -> Nat
        projWidth ProjNil = Z
        projWidth (ProjCons _ more) = S (projWidth more)
        hits : Nat -> Nat -> Bool
        hits c h = case projCol p h of
          Found (rj, cj) => orB ((rj, cj) == (i, c)) (equated sel i rj c == Found cj)
          Missing => False
        one : Nat -> Lookup Nat
        one c = findFirst (hits c) (take (projWidth p) [0 .. projWidth p])

    -- the left side's rows held none before the call at its row's columns `ps` (in the group key's order): each
    -- region projects them from one table's columns, or a table's the region equates with those, that held none
    mutual
      leftHeldEmpty : Founded s -> Rel {r = rosterOf (envOf s)} renv c l -> List Nat -> Bool
      leftHeldEmpty f (Join _ atoms sel pb _ _) ps = case foundAll (projCol pb) ps of
          Found ((ri, c0) :: more) =>
            if all (\(rj, _) => rj == ri) more
              then let cs = MkNonEmpty c0 (map snd more) in any (heldAt cs ri) (zip [0 .. length rows] rows)
              else False
          _ => False
        where
          rows : List RowAtom
          rows = rowAtoms atoms
          heldAt : NonEmpty Nat -> Nat -> (Nat, RowAtom) -> Bool
          heldAt cs ri (j, RowTable l) =
            if j == ri then heldEmpty s checks f l cs
            else case neFound (equated sel ri j) cs of
                   Found cs' => heldEmpty s checks f l cs'
                   Missing => False
          heldAt _ _ _ = False
      leftHeldEmpty f (FacetUnion a b rest _) ps = andB (leftHeldEmpty f a ps) (andB (leftHeldEmpty f b ps) (leftArms f rest ps))
      leftHeldEmpty f (DJoin DSemi left _ _ _) ps = leftHeldEmpty f left ps
      leftHeldEmpty f (DJoin DAnti left _ _ _) ps = leftHeldEmpty f left ps
      leftHeldEmpty _ _ _ = False

      leftArms : Founded s -> List (Rel {r = rosterOf (envOf s)} renv c l) -> List Nat -> Bool
      leftArms _ [] _ = True
      leftArms f (a :: as) ps = andB (leftHeldEmpty f a ps) (leftArms f as ps)

    mutual
      -- the columns of a derived relation `x` every row of it read from `t` carries `t`'s lead at (in the group key's
      -- order), through its definition; `fuel` bounds the definitions read through
      leadOf : Founded s -> Nat -> QualName -> Lookup (List Nat)
      leadOf _ Z _ = Missing
      leadOf f (S k) x = case lookupMap x d of
        Found def => termLead f k def.defBody
        Missing => Missing

      termLead : Founded s -> Nat -> Rel {r = rosterOf (envOf s)} renv c h -> Lookup (List Nat)
      termLead f fuel (Join _ atoms sel p _ _) = agree (rowLeads f fuel sel p 0 (rowAtoms atoms))
      termLead f fuel (FacetUnion a b rest _) = agree (armLead f fuel a ++ armLead f fuel b ++ armLeads f fuel rest)
      termLead _ _ _ = Missing

      -- each reading row's head positions carrying `t`'s lead (row `i` first)
      rowLeads : Founded s -> Nat -> List (Expr {r = rosterOf (envOf s)} ctx TyBool) -> Proj {r = rosterOf (envOf s)} ctx fs -> Nat -> List RowAtom -> List (Lookup (List Nat))
      rowLeads _ _ _ _ _ [] = []
      rowLeads f fuel sel p i (a :: as) =
        let rest = rowLeads f fuel sel p (S i) as in
        if rowReads a
          then (case rowCarries f fuel a of
                  Found lc => headAt sel p i lc
                  Missing => Missing) :: rest
          else rest

      -- each arm reading `t`'s positions
      armLeads : Founded s -> Nat -> List (Rel {r = rosterOf (envOf s)} renv c h) -> List (Lookup (List Nat))
      armLeads _ _ [] = []
      armLeads f fuel (a :: as) = if occurs a then termLead f fuel a :: armLeads f fuel as else armLeads f fuel as

      armLead : Founded s -> Nat -> Rel {r = rosterOf (envOf s)} renv c h -> List (Lookup (List Nat))
      armLead f fuel a = if occurs a then [termLead f fuel a] else []

      -- the columns a row of a region carries `t`'s lead at: `t`'s own lead, or a derived relation's (leadOf)
      rowCarries : Founded s -> Nat -> RowAtom -> Lookup (List Nat)
      rowCarries f _ (RowTable x) = if x == t then Found (neToList f.lead) else Missing
      rowCarries f fuel (RowDerived x) = leadOf f fuel x
      rowCarries _ _ RowOther = Missing

    -- every read of `t` in an antijoin's right side carries `t`'s lead at columns it equates with the left row's
    -- (the row after the region's atoms), where the left side held none before the call
    mutual
      anchored : Founded s -> Nat -> Rel {r = rosterOf (envOf s)} renv c l -> Rel {r = rosterOf (envOf s)} renv (l :: c) rh -> Bool
      anchored f fuel left (Join _ atoms sel _ _ _) =
        let rows = rowAtoms atoms
            n = length rows in
        all (\(i, a) => case rowCarries f fuel a of
                           Found (lc :: lcs) => case neFound (equated sel i n) (MkNonEmpty lc lcs) of
                             Found ps => leftHeldEmpty f left (neToList ps)
                             Missing => False
                           _ => False)
            (filter (\(_, a) => rowReads a) (zip [0 .. n] rows))
      anchored f fuel left (FacetUnion a b rest _) = andB (anchored f fuel left a) (andB (anchored f fuel left b) (anchoredArms f fuel left rest))
      anchored _ _ _ term = not (occurs term)

      anchoredArms : Founded s -> Nat -> Rel {r = rosterOf (envOf s)} renv c l -> List (Rel {r = rosterOf (envOf s)} renv (l :: c) rh) -> Bool
      anchoredArms _ _ _ [] = True
      anchoredArms f fuel left (a :: as) = andB (anchored f fuel left a) (anchoredArms f fuel left as)

    -- every negative read of `t` in a term is an anchored antijoin's (`anchored`); a positive read loses no row
    mutual
      keeps : Founded s -> Nat -> Rel {r = rosterOf (envOf s)} renv c h -> Bool
      keeps f fuel (Join _ atoms _ _ _ _) = keepsRows f fuel (rowAtoms atoms)
      keeps f fuel (FacetUnion a b rest _) = andB (keeps f fuel a) (andB (keeps f fuel b) (keepsArms f fuel rest))
      keeps f fuel (Let bound body _) = andB (keeps f fuel bound) (keeps f fuel body)
      keeps f fuel (DJoin DAnti left right _ _) = andB (keeps f fuel left) (anchored f fuel left right)
      keeps f fuel (DJoin DSemi left right _ _) = andB (keeps f fuel left) (keeps f fuel right)
      keeps f fuel (DJoin DInner left right _ _) = andB (keeps f fuel left) (keeps f fuel right)
      keeps f fuel (DJoin DMark left right _ _) = andB (keeps f fuel left) (not (occurs right))
      keeps _ _ term = not (occurs term)

      keepsArms : Founded s -> Nat -> List (Rel {r = rosterOf (envOf s)} renv c h) -> Bool
      keepsArms _ _ [] = True
      keepsArms f fuel (a :: as) = andB (keeps f fuel a) (keepsArms f fuel as)

      -- a derived relation's rows reading `t` read through its definition
      keepsRows : Founded s -> Nat -> List RowAtom -> Bool
      keepsRows _ _ [] = True
      keepsRows f fuel (RowDerived x :: rest) = andB (keepsDerived f fuel x) (keepsRows f fuel rest)
      keepsRows f fuel (_ :: rest) = keepsRows f fuel rest

      keepsDerived : Founded s -> Nat -> QualName -> Bool
      keepsDerived _ Z x = not (readsT x)
      keepsDerived f (S k) x = orB (not (readsT x)) $ case lookupMap x d of
        Found def => keeps f k def.defBody
        Missing => False

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| How a write makes a relation (a table, or a derived relation through its definition, Logical.Definitions.sideReadsOf)
||| gain rows: they arrive by an insert into a relation it reads positively (but where `none` proves those inserts make
||| no row arrive, arrivalsNone); it gains them otherwise by an update of one, a deletion under its antijoin, or any
||| change below an aggregation, an order or a recursion.
record Gains where
  constructor MkGains
  arrive : Bool
  otherwise : Bool

gainsOf : Definitions r -> Effects -> (none : QualName -> QualName -> Bool) -> QualName -> Gains
gainsOf d effects none q =
  let reads = sideReadsOf d q in
  MkGains (any (\(t, how) => andB (how == ReadsPositively) (andB (inserts (effectsAt effects t)) (not (none t q)))) reads)
          (any (\(t, how) => let es = effectsAt effects t in case how of
                  ReadsPositively => any (\e => case e of { Updates _ => True; _ => False }) es
                  ReadsNegatively => removes es
                  ReadsOpaquely => not (isNil es)) reads)

||| The probes a write needs of a set-wise check whose side is derived, read off how each side reads the relations the
||| write changes (Logical.Definitions.sideReadsOf): an insert into a relation the child reads positively makes child
||| rows arrive, sought in the parent (`SeekParentOfArrivals`), unless `none` proves they make none arrive; any other
||| change that can add a violation (the child gaining rows otherwise, by an update, a deletion under its antijoin or
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| below an aggregation; the parent losing rows) asks the leavers' probe (`SeekChildrenOfLeavers`). A write changing
||| neither side's relations probes nothing.
export
definedProbes : (Definitions r) -> Effects -> (none : QualName -> QualName -> Bool) -> (child : QualName) -> (parent : QualName)
             -> List SetWiseProbe
definedProbes d effects none child parent =
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| below an aggregation; the parent losing rows, by an insert under its antijoin unless `kept` proves it removes no row
||| the parent held before the call, leaversNone) asks the leavers' probe (`SeekChildrenOfLeavers`). A write changing
||| neither side's relations probes nothing.
export
definedProbes : (Definitions r) -> Effects -> (none : QualName -> QualName -> Bool) -> (kept : QualName -> QualName -> Bool)
             -> (child : QualName) -> (parent : QualName) -> List SetWiseProbe
definedProbes d effects none kept child parent =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  let parentReads = sideReadsOf d parent
      gains = gainsOf d effects none child
      arrive = gains.arrive
      gainsOtherwise = gains.otherwise
      parentLoses = any (\(q, how) => let es = effectsAt effects q in case how of
                           ReadsPositively => removes es
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
                           ReadsNegatively => any (\e => case e of { Deletes => False; _ => True }) es
=======
                           ReadsNegatively => any (\e => case e of { Deletes => False; Inserts => not (kept q parent); Updates _ => True }) es
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
                           ReadsNegatively => any (\e => case e of { Deletes => False; Inserts => not (kept q parent); Updates _ => True }) es
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
                           ReadsNegatively => any (\e => case e of { Deletes => False; Inserts => not (kept q parent); Updates _ => True }) es
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                           ReadsOpaquely => not (isNil es)) parentReads
  in (if arrive then [SeekParentOfArrivals] else []) ++ (if orB gainsOtherwise parentLoses then [SeekChildrenOfLeavers] else [])

-- Every probe a program's writes need, in statement order: per set-wise check, one per probe its violation delta needs;
-- then per probed tuple constraint over a derived relation and probed derived key, one per way the write makes the
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
-- relation gain rows. Arrivals the write's founded keys prove empty (arrivalsNone) are probed by none.
=======
-- relation gain rows. Arrivals the write's founded keys prove empty (arrivalsNone), and leavers they prove none of
-- (leaversNone), are probed by none.
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
-- relation gain rows. Arrivals the write's founded keys prove empty (arrivalsNone), and leavers they prove none of
-- (leaversNone), are probed by none.
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
-- relation gain rows. Arrivals the write's founded keys prove empty (arrivalsNone), and leavers they prove none of
-- (leaversNone), are probed by none.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
probesFor : (s : CheckedSchema) -> Definitions (rosterOf (envOf s)) -> Effects -> List (Founded s) -> List (SetWiseCheck s)
         -> List (DerivedTupleCheck s) -> List (DerivedKeyCheck s) -> List (CommitProbe s)
probesFor s d effects founded checks tuples keys =
  concatMap (\k => map (MkCommitProbe k) (probesOf k)) checks
    ++ concatMap (\c => gained (tupleCheckRelation c) (DerivedTupleProbe c)) tuples
    ++ concatMap (\c => gained (keyCheckRelation c) (DerivedKeyProbe c)) keys
  where
    none : QualName -> QualName -> Bool
    none = arrivalsNone s d checks effects founded
    -- one probe per way the write makes the derived relation gain rows, each with the relations its definition reads
    gained : Decl (envOf s) KRelation -> (DerivedGain -> NonEmpty QualName -> CommitProbe s) -> List (CommitProbe s)
    gained r probe =
      let q = declName (envOf s) r
          gains = gainsOf d effects none q
      in case nub (map fst (sideReadsOf d q)) of
           [] => []
           (t :: ts) => map (\p => probe p (MkNonEmpty t ts))
                            ((if gains.arrive then [RowsArrive] else []) ++ (if gains.otherwise then [RowsGainedOtherwise] else []))
    shapeOf : SetWiseCheck s -> OpShape
    shapeOf k = setWiseViolation (declName (envOf s) (checkChild k)) (keyPositions s (checkChild k)) (shapeRows (checkChildRows k))
                                 (declName (envOf s) (checkParent k)) (keyPositions s (checkParent k)) (shapeRows (checkParentRows k))
                                 (pairedPositions k)
    probesOf : SetWiseCheck s -> List SetWiseProbe
    probesOf k = case checkObligation k of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      ProbeThroughDefinitions => definedProbes d effects none (declName (envOf s) (checkChild k)) (declName (envOf s) (checkParent k))
=======
      ProbeThroughDefinitions => definedProbes d effects none (leaversNone s d checks founded) (declName (envOf s) (checkChild k)) (declName (envOf s) (checkParent k))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      ProbeThroughDefinitions => definedProbes d effects none (leaversNone s d checks founded) (declName (envOf s) (checkChild k)) (declName (envOf s) (checkParent k))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      ProbeThroughDefinitions => definedProbes d effects none (leaversNone s d checks founded) (declName (envOf s) (checkChild k)) (declName (envOf s) (checkParent k))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      _ => setWiseProbes effects (shapeOf k)

||| A write's commit-time probes in its catalogue statements' order (catalogueOf's last statements of the write): each
||| of the installation's ordered checks (orderedChecks) its changes can break, with each probe its violation delta
||| needs, but those of arrivals the keys it founds prove empty (`founded`: the per-call write's foundedBy; a load founds
||| no key). The catalogue's probe statements are these, so the planner reads the same probes, never a recount.
export
commitProbesOf : {s : CheckedSchema} -> Definitions (rosterOf (envOf s)) -> List (SetWiseCheck s) -> (founded : List (Founded s))
              -> WriteIR (rosterOf (envOf s)) -> List (CommitProbe s)
commitProbesOf d checks founded w = probesFor s d (effectsOf s (writeChanges w)) founded checks (derivedTupleChecks s) (derivedKeyChecks s)

-- A probe through derived relations' definitions: one statement reading each relation they read, every attribute (the
-- relations its planned probe seeks, Plan.Catalogue), never a derived relation's own name, which no write touches; each
-- read bound where its probe seeks it at a key (`bound`).
definedStatement : ConstraintRef -> (bound : QualName -> List GroupBinding) -> NonEmpty QualName -> Statement
definedStatement ref bound reads = MkStatement (neMap (\q => MkAccess (MkRelRef q) (PredSel AllAttrs AllAttrs) (bound q) (CheckAccess ref ViolationRead)) reads)

-- A probe's statement: the parent seek of the arrivals, or the leavers' children read then each one's parent seek; a
-- set-wise check over a derived side, a probed tuple constraint and a probed key read their definitions' relations. A
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
-- derived side's arrivals probe reads the parent's definition's relations, sought at the arrivals' values (bound at
-- the check's key where `bound` holds one), and a derived child's other relations; a child table's arrivals are the
-- write's own rows, which it reads no table for. A locked check's probes (LockedKeying) bind what `locked` gives them
-- for their kind: its key at the values they touch, and the declared groups those values key.
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- derived side's arrivals probe reads the parent's definition's relations a write can undo its find through (all but
-- those it reads positively and only ever gain rows), sought at the arrivals' values (bound at the check's key where
-- `bound` holds one), and a derived child's other relations; a child table's arrivals are the write's own rows, which
-- it reads no table for. A locked check's probes (LockedKeying) bind what `locked` gives them for their kind: its key at
-- the values they touch, and the declared groups those values key.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
probeStatement : {s : CheckedSchema} -> Definitions (rosterOf (envOf s)) -> (bound : ConstraintRef -> QualName -> List GroupBinding)
              -> (locked : SetWiseProbe -> ConstraintRef -> List GroupBinding) -> CommitProbe s -> List Statement
probeStatement d bound locked (MkCommitProbe k p) = case (checkObligation k, p) of
  (ProbeThroughDefinitions, SeekParentOfArrivals) =>
    let child = declName (envOf s) (checkChild k)
        childReads = case lookupMap child d of
          Found _ => sideReadsOf d child
          Missing => []
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    in defined (setWiseRef k) (bound (setWiseRef k)) (childReads ++ sideReadsOf d (declName (envOf s) (checkParent k)))
=======
    in defined (setWiseRef k) (bound (setWiseRef k)) (childReads ++ filter undoable (sideReadsOf d (declName (envOf s) (checkParent k))))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    in defined (setWiseRef k) (bound (setWiseRef k)) (childReads ++ filter undoable (sideReadsOf d (declName (envOf s) (checkParent k))))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    in defined (setWiseRef k) (bound (setWiseRef k)) (childReads ++ filter undoable (sideReadsOf d (declName (envOf s) (checkParent k))))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  (ProbeThroughDefinitions, SeekChildrenOfLeavers) =>
    defined (setWiseRef k) (\_ => []) (sideReadsOf d (declName (envOf s) (checkChild k)) ++ sideReadsOf d (declName (envOf s) (checkParent k)))
  (_, SeekParentOfArrivals) =>
    [MkStatement (MkNonEmpty (boundBy (locked SeekParentOfArrivals (setWiseRef k)) (parentProbe (parentReadOf (checkObligation k)) k)) [])]
  (_, SeekChildrenOfLeavers) =>
    let a = attrsAt (heading (envOf s) (checkChild k)) (map fst (neToList (pairedPositions k)) ++ sideReads (checkChildRows k))
        bs = locked SeekChildrenOfLeavers (setWiseRef k) in
    [MkStatement (MkNonEmpty (MkAccess (sideRel s (checkChild k)) (PredSel a a) bs (CheckAccess (setWiseRef k) ViolationRead))
                             [boundBy bs (parentProbe (leaverRead (checkObligation k)) k)])]
  where
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    -- a parent read a concurrent write can undo the probe's find through: any read but a positive one of an
    -- insert-only relation, whose rows only arrive, so the parent rows it gives only arrive and no write of it can
    -- make an arrival the probe found held lose its parent (provable checks emit nothing: it conflicts with no writer)
    undoable : (QualName, ReadHow) -> Bool
    undoable (q, how) = case (how, relationNamed s q) of
      (ReadsPositively, Found r) => case definition s r of
        BaseInsertOnly _ => False
        _ => True
      _ => True

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    defined : ConstraintRef -> (QualName -> List GroupBinding) -> List (QualName, ReadHow) -> List Statement
    defined ref b reads = case nub (map fst reads) of
      (q :: qs) => [definedStatement ref b (MkNonEmpty q qs)]
      [] => []
    boundBy : List GroupBinding -> Access -> Access
    boundBy bs a = { binds $= (bs ++) } a
probeStatement _ _ _ (DerivedTupleProbe c _ reads) = [definedStatement (ConstraintDecl (declName (envOf s) (tupleCheckPath c))) (\_ => []) reads]
probeStatement _ _ _ (DerivedKeyProbe c _ reads) = [definedStatement (keyCheckRef c) (\_ => []) reads]

-- A change's native foreign key checks: each inclusion out of its relation onto a key, probed (FOR KEY SHARE, as
-- ri_FastPathCheck locks) where the change writes the paired columns.
foreignKeyChecks : (s : CheckedSchema) -> {0 ls : List (Heading (rosterOf (envOf s)))} -> (r : Decl (envOf s) KRelation) -> Write.Change (rosterOf (envOf s)) ls -> List Access
foreignKeyChecks s r c = concatMap check (inclusionsOut s r)
  where
    writesPaired : List Nat -> Bool
    writesPaired ps = case c.op of
      InsertOp _ => True
      PutOp => True
      UpdateOp => any (\p => elem p ps) (setPositions c)
      DeleteOp => False
      DeleteUnderOp => False
    native : ResolvedInclusion s -> List Access
    native i =
      let cps = map (\pr => columnPos pr.childColumn) (neToList (nativePairs i))
          pps = map (\pr => columnPos pr.parentColumn) (neToList (nativePairs i))
          rows = if oneRow c.input then OneRow else KeyOrder
      in if writesPaired cps
           then [MkAccess (sideRel s (nativeParent i)) (KeyLock rows ForKeyShare (attrsAt (heading (envOf s) (nativeParent i)) pps)) []
                          (CheckAccess (declaredRef s (nativePath i)) ParentProbe)]
           else []
    check : CheckedInclusion s -> List Access
    check (NativeInclusion i) = case nativeEnforcement i of
      Immediate _ => native i
      AtCommit => []
    check (SetWise _) = []

-- A write's read-backs as the catalogue sees them: one statement of their reads, or none where they read nothing of the
-- catalogue (a write with no read-back reads none).
data ReadBackFacts : Type where
  ReadBackStatement : Statement -> ReadBackFacts
  ReadsNoCatalogue : ReadBackFacts

-- The write's closing statements in order: its read-backs' one where they read the catalogue, its probes'.
closingOf : ReadBackFacts -> List Statement -> List Statement
closingOf (ReadBackStatement st) probes = st :: probes
closingOf ReadsNoCatalogue probes = probes

-- How a write numbers its split reads: each let's (the first first), and each split change's by its index.
record Numbering where
  constructor MkNumbering
  letNumbers : List Nat
  changeNumbers : List (Nat, Nat)

-- A write function's facts: each stratum in order, its split reads (each of its lets', in order, then each of its changes'
-- whose input or guards read the catalogue, in change order, numbered across the function: a let reading no relation of
-- the catalogue is no read of its own yet) then one statement per change (its relation's access, then its native
-- checks); then its read-backs' one statement and the commit-time probes of every set-wise check its writes can break.
-- A check locked at its paired values (`ParentKeying`) binds its probe's reads at the terms the write's one insert into
-- its child writes its paired columns from, and an insert into a relation its parent's definition reads at the terms it
-- writes their columns from.
writeFacts : (s : CheckedSchema) -> (Definitions (rosterOf (envOf s))) -> List (SetWiseCheck s) -> List ParentKeying -> List LockedKeying
          -> (WriteIR (rosterOf (envOf s))) -> Outcome ProgramFacts
writeFacts s defs checks keyings lockeds w =
  andThen (gatherAll letFill lets) (\fills =>
  andThen (gatherAll changeReads changes) (\readsPer =>
  let (MkNumbering letNums changeNums) = numberSplits 0 0 0 [] [] (strata w) (map (not . null) readsPer)
      rowsOf = \i => case lookupAssoc i changeNums of
                       Found n => BySplitRead n
                       Missing => ByInput (LetsAsReads (reverse letNums)) in
  andThen (gatherAll (\(i, c) => changeStatement (rowsOf i) c) (zip [0 .. length changes] changes)) (\stmts =>
  andThen readBackStatement (\rb =>
  andThen (gatherAll (childKey (zip (map rowsOf [0 .. length changes]) changes)) keyings) (\childKeys =>
  andThen (gatherAll (probeBinds (zip (map rowsOf [0 .. length changes]) changes)) lockeds) (\lockedBinds =>
    let probes = concatMap (probeStatement defs (readerBinds (concat childKeys)) (lockedOf lockedBinds)) (commitProbesOf defs checks (foundedBy s w) w)
        splits = zip [0 .. length changes] readsPer in
    case bodiesOf 0 0 fills splits stmts (strata w) of
      (b :: bs) => Done (MkProgramFacts w.path (WriteBody (MkNonEmpty b bs) (closingOf rb probes)))
      [] => Internal (MkIce InAnalysisCatalogue (WasEmpty (EmptyOf MStatement) (SubjectDecl w.path)))))))))
  where
    changes : List (Write.Change (rosterOf (envOf s)) w.letEnv)
    changes = writeChanges w

    lets : List (Nat, SomeLet (rosterOf (envOf s)))
    lets = let ls = letsInOrder w.lets in zip [0 .. length ls] ls

    -- let i's split read
    letFill : (Nat, SomeLet (rosterOf (envOf s))) -> Outcome SplitRead
    letFill (i, l) = andThen (readAccesses w.at (termsReads [MkSomeRel l.before [] l.letHeading l.letBody])) (\rs => case rs of
      (r :: more) => Done (MkSplitRead (FillsLet i) (MkNonEmpty r more))
      [] => Refused (MkNonEmpty (MkRefusal (InDescription l.letAt) (NotImplemented LetReadingNoRelation)) []))

    changeReads : Write.Change (rosterOf (envOf s)) w.letEnv -> Outcome (List ReadAccess)
    changeReads c = readAccesses w.at (termsReads (MkSomeRel w.letEnv [] c.inputHeading c.input
                       :: map (\g => MkSomeRel [] [c.inputHeading] (predHeading g) (predBody g)) c.guards))

    -- each change with how its key terms read its input rows: by its split read (numbered across the function from

    numbersFrom : Nat -> Nat -> List Nat
    numbersFrom _ Z = []
    numbersFrom a (S m) = a :: numbersFrom (S a) m

    -- Each let's and each split change's split read's number, across the function: stratum k's lets' first (in order),
    -- then its changes' whose input or guards read the catalogue (`reads`, in change order).
    numberSplits : (k : Nat) -> (i : Nat) -> (n : Nat) -> List Nat -> List (Nat, Nat) -> List (Stratum (rosterOf (envOf s)) w.letEnv)
                -> List Bool -> Numbering
    numberSplits _ _ _ ls cs [] _ = MkNumbering ls cs
    numberSplits k i n ls cs (st :: rest) reads =
      let m = length (filter (\(_, l) => l.letStratum == k) lets)
          here = length (stratumChanges st)
          mine = zip [i .. i + here] (take here reads)
          split = map fst (filter snd mine)
          n' = n + m in
      numberSplits (S k) (i + here) (n' + length split) (ls ++ numbersFrom n m) (cs ++ zip split [n' .. n' + length split])
        rest (drop here reads)

    -- Each stratum's body: its lets' split reads (in order), its changes' split reads (in change order), then its
    -- changes' statements.
    bodiesOf : (k : Nat) -> (i : Nat) -> List SplitRead -> List (Nat, List ReadAccess) -> List Statement
            -> List (Stratum (rosterOf (envOf s)) w.letEnv) -> List StratumBody
    bodiesOf _ _ _ _ _ [] = []
    bodiesOf k i fills splits stmts (st :: rest) =
      let here = length (stratumChanges st)
          mine = filter (\f => case f.feeds of { FillsLet j => elem j (map fst (filter (\(_, l) => l.letStratum == k) lets)); FeedsChange _ => False }) fills
          own = concatMap (\(c, rs) => case rs of { [] => []; (r :: more) => [MkSplitRead (FeedsChange c) (MkNonEmpty r more)] }) (take here splits) in
      case take here stmts of
        (x :: xs) => MkStratumBody (mine ++ own) (MkNonEmpty x xs) :: bodiesOf (S k) (i + here) fills (drop here splits) (drop here stmts) rest
        [] => bodiesOf (S k) (i + here) fills (drop here splits) (drop here stmts) rest

    childKey : List (InputRows, Write.Change (rosterOf (envOf s)) w.letEnv) -> ParentKeying -> Outcome (List (ConstraintRef, GroupKey))
    childKey cs k =
      case filter (\(_, c) => andB (relRefName c.target == k.child) (isInsert c.op)) cs of
        [(rows, c)] => mapOutcome (\found => case found of { Found key => [(k.ref, key)]; Missing => [] })
                         (keyAt s rows c k.slots k.childAt)
        _ => Done []
      where
        isInsert : Write.ChangeOp -> Bool
        isInsert (InsertOp _) = True
        isInsert PutOp = False
        isInsert UpdateOp = False
        isInsert DeleteOp = False
        isInsert DeleteUnderOp = False

    -- a keyed check's probe reads of the relations its parent's definition reads keyed, bound at its child's key
    readerBinds : List (ConstraintRef, GroupKey) -> ConstraintRef -> QualName -> List GroupBinding
    readerBinds found ref q =
      case (lookupAssocBy (==) ref found, findFirst (\k => k.ref == ref) keyings) of
        (Found key, Found k) => if any (\(x, _) => x == q) k.readsAt then [MkGroupBinding (ConstraintKey ref) key] else []
        _ => []

    -- a locked check's probes' bindings (LockedKeying), each kind read off the change bringing its values: the arrivals'
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    -- off the write's one insert into the child (the check's key, and the parent's declared group the paired values
    -- key); the leavers' off its one delete of the parent (the check's key, the parent's group and the child's group the
    -- removed values key). A kind with no such change, or several, binds nothing.
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    -- off the write's one insert into the child (the parent's declared group the paired values key); the leavers' off its
    -- one delete of the parent (the parent's group and the child's group the removed values key). A kind with no such
    -- change, or several, binds nothing. No probe binds the check's own key: the row lock its probe takes holds the law
    -- (Confluence's RowLockEPQ), so an advisory lock of it would lock a second time what the row lock holds.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    probeBinds : List (InputRows, Write.Change (rosterOf (envOf s)) w.letEnv) -> LockedKeying
              -> Outcome (ConstraintRef, List GroupBinding, List GroupBinding)
    probeBinds cs k = case (relationNamed s k.child, relationNamed s k.parent) of
      (Found child, Found parent) =>
        andThen (case filter (\(_, c) => andB (relRefName c.target == k.child) (inserts (changeEffects c))) cs of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
                   [(rows, c)] =>
                     andThen (keyAt s rows c k.slots (neMap fst k.pairs)) (\key =>
                       mapOutcome (\g => keyBinding k.ref key ++ g) (pairedGroupOf s rows c parent (pairedWith snd fst)))
=======
                   [(rows, c)] => pairedGroupOf s rows c parent (pairedWith snd fst)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
                   [(rows, c)] => pairedGroupOf s rows c parent (pairedWith snd fst)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
                   [(rows, c)] => pairedGroupOf s rows c parent (pairedWith snd fst)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                   _ => Done []) (\arrive =>
        mapOutcome (\leave => (k.ref, arrive, leave))
          (case filter (\(_, c) => andB (relRefName c.target == k.parent) (removing c.op)) cs of
             [(rows, c)] =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
               andThen (keyAt s rows c k.slots (neMap snd k.pairs)) (\key =>
               andThen (bindingOf s rows c parent) (\pg =>
                 mapOutcome (\cg => keyBinding k.ref key ++ pg ++ cg) (pairedGroupOf s rows c child (pairedWith fst snd))))
=======
               andThen (bindingOf s rows c parent) (\pg =>
                 mapOutcome (\cg => pg ++ cg) (pairedGroupOf s rows c child (pairedWith fst snd)))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
               andThen (bindingOf s rows c parent) (\pg =>
                 mapOutcome (\cg => pg ++ cg) (pairedGroupOf s rows c child (pairedWith fst snd)))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
               andThen (bindingOf s rows c parent) (\pg =>
                 mapOutcome (\cg => pg ++ cg) (pairedGroupOf s rows c child (pairedWith fst snd)))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
             _ => Done []))
      _ => Internal (MkIce InAnalysisCatalogue (Missed (LookupDecl (MkDeclPath DeclRelation k.parent))))
      where
        -- the position a pair lands a position of one side on, on the other
        pairedWith : ((Nat, Nat) -> Nat) -> ((Nat, Nat) -> Nat) -> Nat -> Lookup Nat
        pairedWith from to pos = mapLookup to (findFirst (\pr => from pr == pos) (neToList k.pairs))
        removing : Write.ChangeOp -> Bool
        removing DeleteOp = True
        removing DeleteUnderOp = True
        removing _ = False

    -- the bindings a locked check's probe of a kind takes
    lockedOf : List (ConstraintRef, List GroupBinding, List GroupBinding) -> SetWiseProbe -> ConstraintRef -> List GroupBinding
    lockedOf found SeekParentOfArrivals ref = case findFirst (\(r, _, _) => r == ref) found of
      Found (_, arrive, _) => arrive
      Missing => []
    lockedOf found SeekChildrenOfLeavers ref = case findFirst (\(r, _, _) => r == ref) found of
      Found (_, _, leave) => leave
      Missing => []

    -- a change's statement: its relation's access and its native foreign key checks, each read off its relation's
    -- checked declaration (found once by the change's target)
    changeStatement : InputRows -> Write.Change (rosterOf (envOf s)) w.letEnv -> Outcome Statement
    changeStatement rows c =
      case relationNamed s (relRefName c.target) of
        Found r => andThen (bindingOf s rows c r) (\bs =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
                    andThen (lockedBindings s lockeds rows c) (\ls =>
                    mapOutcome (\ks => let MkNonEmpty a as = targetAccesses s checks r (bs ++ ls ++ ks) c in
                                       MkStatement (MkNonEmpty a (as ++ foreignKeyChecks s r c)))
                               (parentBindings s keyings rows c)))
=======
                    mapOutcome (\ks => let MkNonEmpty a as = targetAccesses s checks r (bs ++ ks) c in
                                       MkStatement (MkNonEmpty a (as ++ foreignKeyChecks s r c)))
                               (parentBindings s keyings rows c))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
                    mapOutcome (\ks => let MkNonEmpty a as = targetAccesses s checks r (bs ++ ks) c in
                                       MkStatement (MkNonEmpty a (as ++ foreignKeyChecks s r c)))
                               (parentBindings s keyings rows c))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
                    mapOutcome (\ks => let MkNonEmpty a as = targetAccesses s checks r (bs ++ ks) c in
                                       MkStatement (MkNonEmpty a (as ++ foreignKeyChecks s r c)))
                               (parentBindings s keyings rows c))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        Missing => Internal (MkIce InAnalysisCatalogue (Missed (LookupDecl (MkDeclPath DeclRelation (relRefName c.target)))))

    -- the read-backs' one statement: their reads of the catalogue at one snapshot, where they read any
    readBackStatement : Outcome ReadBackFacts
    readBackStatement =
      let backs = concatMap (\(MkReadBack _ t p) => nestedRoots w.letEnv [] t p) (readBacks w)
                  ++ map (\a => MkSomeRel [] [] a.armHead a.armRel) (answerArms w.outcome) in
      andThen (readAccesses w.at (termsReads backs)) (\rs =>
        Done (case rs of
          [] => ReadsNoCatalogue
          (r :: more) => ReadBackStatement (MkStatement (MkNonEmpty (readAccess r) (map readAccess more)))))


-- What a program is to the catalogue: a node, its facts; or none, a read that reads nothing of the catalogue.
data ProgramNode : Type where
  ProgramNodeOf : ProgramFacts -> ProgramNode
  ReadsNothing : ProgramNode

nodeFacts : List ProgramNode -> List ProgramFacts
nodeFacts [] = []
nodeFacts (ProgramNodeOf f :: rest) = f :: nodeFacts rest
nodeFacts (ReadsNothing :: rest) = nodeFacts rest

-- A read program's node: its one statement's reads at one snapshot.
readNode : DeclPath -> JsonPath -> List (SomeRel r) -> Outcome ProgramNode
readNode path at terms = mapOutcome (\rs => case rs of
    [] => ReadsNothing
    (r :: more) => ProgramNodeOf (MkProgramFacts path (SnapshotRead (MkNonEmpty r more)))) (readAccesses at (termsReads terms))

||| The catalogue of a logical set: every program as its statements and accesses (a read as its one snapshot's reads, a
||| write function as its split reads, one statement per change, its read-backs and its commit-time probes), and every
||| constraint of the checked schema. A program that reads nothing of the catalogue is no node of it. Its set-wise checks
||| are the installation's ordered checks (orderedChecks), read once off the checker's admission (Logical.SetWiseCheck);
||| nothing here resolves a side again.
export
catalogueOf : (ls : LogicalSet) -> List (SetWiseCheck (schemaOf ls)) -> Outcome Catalogue
catalogueOf ls checks =
  mapOutcome (\ps => MkCatalogue (nodeFacts ps) (constraintsOfSchema (schemaOf ls) (definitionsOf ls) checks))
             (gatherAll (program (parentKeyings (schemaOf ls) (definitionsOf ls) checks)) (logicalPrograms ls))
  where
    program : List ParentKeying -> LogicalProgram (SetRoster ls) -> Outcome ProgramNode
    program _ p@(ReadLogical _) = readNode (programPath p) (programAt p) (programTerms p)
    program keyings (WriteLogical w) = mapOutcome ProgramNodeOf (writeFacts (schemaOf ls) (definitionsOf ls) checks keyings (lockedKeyings (schemaOf ls) checks) w)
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
