module Grizzle.Ddl.Key

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
-- Object identity in PostgreSQL's namespaces (ObjKey) and the walker of the SQL AST collecting the keys a statement
-- names. The walker threads an accumulator (each key consed once), so it runs in time linear in the statement.

import Data.List
import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
import Grizzle.Sql.Ast

%default total

-- PostgreSQL's namespaces: pg_type and pg_class overlap on tables and views (each has a row type), so domains,
-- composite types, tables and views are one class (a domain or composite named like a table collides); indexes are
-- their own (an index is in pg_class only, named apart from tables by Name). Installed functions are not
-- overloaded (Name spells each once), so a function is keyed by its name. The tags order Ddl.Plan's ready objects.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- Object identity in PostgreSQL's namespaces (ObjKey), one constructor per namespace, and the walker of the SQL AST
-- collecting the keys a statement names. The walker threads an accumulator (each key consed once), so it runs in time
-- linear in the statement. Identity texts exist only in the snapshot codec (Ddl.Codec keyParts, Ddl.CodecRead readKey).

import Data.List
import Data.List1
import Data.Vect
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.PgAxiom
import Grizzle.Types
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Ddl.Role
import Grizzle.Ddl.Object

%default total

||| An object's name as PostgreSQL's catalog holds it (pg_namespace.nspname, pg_class.relname, pg_proc.proname,
||| pg_authid.rolname, ...): its characters, without the quoting a statement spells it with, so a name spelled by
||| Grizzle.Name and the same name read back from a snapshot are one. Opaque: minted from a spelled identifier
||| (catalogName) or, at the snapshot boundary only, from stored text PostgreSQL could hold as a name (readCatalogName).
export
data CatalogName : Type where
  MkCatalogName : String -> CatalogName

export
catalogName : SqlIdent -> CatalogName
catalogName i = MkCatalogName (identText i)

||| A stored name read back: non-empty, NUL-free and at most NAMEDATALEN - 1 bytes (AxNameDataLen), as every name
||| Grizzle.Name spells is. For the snapshot codec alone.
export
readCatalogName : String -> Lookup CatalogName
readCatalogName t =
  if t /= "" && not (any (== '\0') (unpack t)) && utf8Length t <= cast pgMaxIdentifierBytes
    then Found (MkCatalogName t) else Missing

export
catalogText : CatalogName -> String
catalogText (MkCatalogName t) = t

export
Eq CatalogName where
  MkCatalogName a == MkCatalogName b = a == b

||| The text's order (C.UTF-8 byte order, AxCUtf8Order).
export
Ord CatalogName where
  compare (MkCatalogName a) (MkCatalogName b) = compare a b

||| A schema-qualified catalog name.
public export
record QualCatalog where
  constructor MkQualCatalog
  schema : CatalogName
  name   : CatalogName

export
catalogQual : QualIdent -> QualCatalog
catalogQual q = MkQualCatalog (catalogName q.schema) (catalogName q.name)

export
Eq QualCatalog where
  MkQualCatalog s1 n1 == MkQualCatalog s2 n2 = s1 == s2 && n1 == n2

export
Ord QualCatalog where
  compare (MkQualCatalog s1 n1) (MkQualCatalog s2 n2) = case compare s1 s2 of
    EQ => compare n1 n2
    o => o

||| A column privilege: one column's SELECT, INSERT or UPDATE (PostgreSQL's attacl bits grizzle grants).
public export
data ColumnPrivilege = PrivSelect | PrivInsert | PrivUpdate

export
privilegeText : ColumnPrivilege -> String
privilegeText PrivSelect = "SELECT"
privilegeText PrivInsert = "INSERT"
privilegeText PrivUpdate = "UPDATE"

||| A grant's identity: CONNECT on this database, USAGE on a schema, DELETE on a table, or one privilege on one column of
||| a table, each with its grantee; or a revoke from PUBLIC. There is no table-wide SELECT, INSERT or UPDATE, so no key
||| can stand for one (its REVOKE would cascade over every column grant of the table).
public export
data GrantKey : Type where
  ||| CONNECT on the database the statement runs in, to a login (read back only as a login role's name).
  ConnectKey : (login : CatalogName) -> GrantKey
  UsageKey : (grantee : CatalogName) -> (schema : CatalogName) -> GrantKey
  DeleteKey : (grantee : CatalogName) -> (table : QualCatalog) -> GrantKey
  ||| A whole-table SELECT to a login, for its LOCK of the table in ACCESS SHARE mode.
  LockShareKey : (login : CatalogName) -> (table : QualCatalog) -> GrantKey
  ColumnKey : (grantee : CatalogName) -> ColumnPrivilege -> (table : QualCatalog) -> (column : CatalogName) -> GrantKey
  ||| A revoke from PUBLIC (Ddl.Object's DbPublicRevoke): no grizzle role is its grantee.
  PublicRevokeKey : PublicRevoke -> GrantKey

-- PostgreSQL's namespaces: pg_type and pg_class overlap on tables and views (each has a row type), so domains,
-- composite types, tables and views are one namespace (a domain or composite named like a table collides); indexes are
-- their own (an index is in pg_class only, named apart from tables by Name). Installed functions are not overloaded
-- (Name spells each once), so a function is keyed by its name.
||| An object's identity: its namespace, by constructor, and the catalog names that name it within it.
public export
data ObjKey : Type where
  SchemaKey     : CatalogName -> ObjKey
  RoleKey       : CatalogName -> ObjKey
  MembershipKey : (readRole : CatalogName) -> (login : CatalogName) -> ObjKey
  ||| A domain, composite type, table or view.
  TypeRelKey    : QualCatalog -> ObjKey
  ||| An index: its table's schema and its own name.
  IndexKey      : QualCatalog -> ObjKey
  ||| A table's constraint (a foreign key): its table and its name.
  ConstraintKey : (table : QualCatalog) -> CatalogName -> ObjKey
  FunctionKey   : QualCatalog -> ObjKey
  GrantObjKey   : GrantKey -> ObjKey
  ||| Row security on a table.
  RlsEnableKey  : (table : QualCatalog) -> ObjKey
  PolicyKey     : (table : QualCatalog) -> CatalogName -> ObjKey

||| The namespaces, as the snapshot's `class` texts name them; their tags order Ddl.Plan's ready objects.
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
data ObjClass = KeySchema | KeyRole | KeyMembership | KeyTypeRel | KeyIndex | KeyConstraint | KeyFunction
              | KeyGrant | KeyRlsEnable | KeyPolicy

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
export
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
public export
objClass : ObjKey -> ObjClass
objClass (SchemaKey _)       = KeySchema
objClass (RoleKey _)         = KeyRole
objClass (MembershipKey _ _) = KeyMembership
objClass (TypeRelKey _)      = KeyTypeRel
objClass (IndexKey _)        = KeyIndex
objClass (ConstraintKey _ _) = KeyConstraint
objClass (FunctionKey _)     = KeyFunction
objClass (GrantObjKey _)     = KeyGrant
objClass (RlsEnableKey _)    = KeyRlsEnable
objClass (PolicyKey _ _)     = KeyPolicy

public export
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
objClassTag : ObjClass -> Bits8
objClassTag KeySchema      = 0
objClassTag KeyRole        = 1
objClassTag KeyMembership  = 2
objClassTag KeyTypeRel     = 3
objClassTag KeyIndex       = 4
objClassTag KeyConstraint  = 5
objClassTag KeyFunction    = 6
objClassTag KeyGrant       = 7
objClassTag KeyRlsEnable   = 8
objClassTag KeyPolicy      = 9

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| An object's identity: its namespace and the identifier texts that name it within it, outermost first.
public export
record ObjKey where
  constructor MkObjKey
  objClass : ObjClass
  parts    : List String

export
Eq ObjKey where
  MkObjKey c1 p1 == MkObjKey c2 p2 = if objClassTag c1 == objClassTag c2 then p1 == p2 else False

export
Ord ObjKey where
  compare (MkObjKey c1 p1) (MkObjKey c2 p2) =
    case compare (objClassTag c1) (objClassTag c2) of
      EQ  => compare p1 p2
      ord => ord

export
qualParts : QualIdent -> List String
qualParts q = [identText q.schema, identText q.name]

export
typeRelKey : QualIdent -> ObjKey
typeRelKey q = MkObjKey KeyTypeRel (qualParts q)

export
fnKey : QualIdent -> ObjKey
fnKey q = MkObjKey KeyFunction (qualParts q)

export
roleKey : SqlIdent -> ObjKey
roleKey r = MkObjKey KeyRole [identText r]

export
schemaKey : SqlIdent -> ObjKey
schemaKey s = MkObjKey KeySchema [identText s]

public export
Acc : Type
Acc = List ObjKey -> List ObjKey

-- A named type is a domain, a composite, or a table's or view's row type: one class.
export
typeRefs : SqlType -> Acc
typeRefs (TyNamed q) acc = typeRelKey q :: acc
typeRefs (TyArray t) acc = typeRefs t acc
typeRefs _           acc = acc

litRefs : SqlLit -> Acc
litRefs (LitTyped t _ _)  acc = typeRefs t acc
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- Equality and order -------------------------------------------------------------------------------------------------

export
Eq ColumnPrivilege where
  PrivSelect == PrivSelect = True
  PrivInsert == PrivInsert = True
  PrivUpdate == PrivUpdate = True
  _ == _ = False

export
Eq GrantKey where
  ConnectKey a == ConnectKey b = a == b
  UsageKey r1 s1 == UsageKey r2 s2 = r1 == r2 && s1 == s2
  DeleteKey r1 t1 == DeleteKey r2 t2 = r1 == r2 && t1 == t2
  LockShareKey r1 t1 == LockShareKey r2 t2 = r1 == r2 && t1 == t2
  ColumnKey r1 p1 t1 c1 == ColumnKey r2 p2 t2 c2 = r1 == r2 && p1 == p2 && t1 == t2 && c1 == c2
  PublicRevokeKey LargeObjectWrites == PublicRevokeKey LargeObjectWrites = True
  _ == _ = False

export
Eq ObjKey where
  SchemaKey a == SchemaKey b = a == b
  RoleKey a == RoleKey b = a == b
  MembershipKey r1 l1 == MembershipKey r2 l2 = r1 == r2 && l1 == l2
  TypeRelKey a == TypeRelKey b = a == b
  IndexKey a == IndexKey b = a == b
  ConstraintKey t1 n1 == ConstraintKey t2 n2 = t1 == t2 && n1 == n2
  FunctionKey a == FunctionKey b = a == b
  GrantObjKey a == GrantObjKey b = a == b
  RlsEnableKey a == RlsEnableKey b = a == b
  PolicyKey t1 n1 == PolicyKey t2 n2 = t1 == t2 && n1 == n2
  _ == _ = False

-- A grant key's grantee and its privilege word, in the order the snapshot has always sorted grant keys by: the grantee's
-- name (PUBLIC for a revoke from PUBLIC), then the word's text (CONNECT < DELETE < INSERT < REVOKE EXECUTE < SELECT <
-- UPDATE < USAGE). Equal grantee and word mean one shape, whose remaining fields then compare in their stored order.
granteeOrder : GrantKey -> CatalogName
granteeOrder (ConnectKey l)        = l
granteeOrder (UsageKey r _)        = r
granteeOrder (DeleteKey r _)       = r
granteeOrder (LockShareKey r _)    = r
granteeOrder (ColumnKey r _ _ _)   = r
granteeOrder (PublicRevokeKey _)   = MkCatalogName "PUBLIC"

wordRank : GrantKey -> Nat
wordRank (ConnectKey _)               = 0
wordRank (DeleteKey _ _)              = 1
wordRank (ColumnKey _ PrivInsert _ _) = 2
wordRank (PublicRevokeKey _)          = 3
wordRank (ColumnKey _ PrivSelect _ _) = 4
wordRank (LockShareKey _ _)           = 5
wordRank (ColumnKey _ PrivUpdate _ _) = 6
wordRank (UsageKey _ _)               = 7

export
Ord GrantKey where
  compare a b = thenCompare (compare (granteeOrder a) (granteeOrder b)) (thenCompare (compare (wordRank a) (wordRank b))
    (case (a, b) of
       (UsageKey _ s1, UsageKey _ s2) => compare s1 s2
       (DeleteKey _ t1, DeleteKey _ t2) => compare t1 t2
       (LockShareKey _ t1, LockShareKey _ t2) => compare t1 t2
       (ColumnKey _ _ t1 c1, ColumnKey _ _ t2 c2) => thenCompare (compare t1 t2) (compare c1 c2)
       _ => EQ))

||| The order the snapshot sorts keys by (its `deps`, Ddl.Codec storedOf): the class tag, then the key's names in their
||| stored order (Ddl.Codec keyParts), compared field by field rather than as texts.
export
Ord ObjKey where
  compare a b = thenCompare (compare (objClassTag (objClass a)) (objClassTag (objClass b))) (case (a, b) of
    (SchemaKey x, SchemaKey y) => compare x y
    (RoleKey x, RoleKey y) => compare x y
    (MembershipKey r1 l1, MembershipKey r2 l2) => thenCompare (compare r1 r2) (compare l1 l2)
    (TypeRelKey x, TypeRelKey y) => compare x y
    (IndexKey x, IndexKey y) => compare x y
    (ConstraintKey t1 n1, ConstraintKey t2 n2) => thenCompare (compare t1 t2) (compare n1 n2)
    (FunctionKey x, FunctionKey y) => compare x y
    (GrantObjKey x, GrantObjKey y) => compare x y
    (RlsEnableKey x, RlsEnableKey y) => compare x y
    (PolicyKey t1 n1, PolicyKey t2 n2) => thenCompare (compare t1 t2) (compare n1 n2)
    _ => EQ)

-- The key's text form, both ways ----------------------------------------------------------------------------------

-- A grant key's parts spell its target's class by its tag: a schema's 0, a table's 3.
0 schemaTag : objClassTag KeySchema = 0
schemaTag = Refl

0 typeRelTag : objClassTag KeyTypeRel = 3
typeRelTag = Refl

||| A key's stored names, outermost first: the snapshot's `parts` (Ddl.Codec), read back by keyFromParts. A grant key's
||| are its grantee, privilege, its target's class tag, the target's names and the column.
export
keyParts : ObjKey -> List String
keyParts (SchemaKey s) = [catalogText s]
keyParts (RoleKey r) = [catalogText r]
keyParts (MembershipKey r l) = [catalogText r, catalogText l]
keyParts (TypeRelKey q) = [catalogText q.schema, catalogText q.name]
keyParts (IndexKey q) = [catalogText q.schema, catalogText q.name]
keyParts (ConstraintKey t n) = [catalogText t.schema, catalogText t.name, catalogText n]
keyParts (FunctionKey q) = [catalogText q.schema, catalogText q.name]
keyParts (GrantObjKey (ConnectKey r)) = [catalogText r, "CONNECT"]
keyParts (GrantObjKey (UsageKey r s)) = [catalogText r, "USAGE", "0", catalogText s]
keyParts (GrantObjKey (DeleteKey r t)) = [catalogText r, "DELETE", "3", catalogText t.schema, catalogText t.name]
keyParts (GrantObjKey (LockShareKey r t)) = [catalogText r, "SELECT TABLE", "3", catalogText t.schema, catalogText t.name]
keyParts (GrantObjKey (ColumnKey r p t c)) =
  [catalogText r, privilegeText p, "3", catalogText t.schema, catalogText t.name, catalogText c]
keyParts (GrantObjKey (PublicRevokeKey LargeObjectWrites)) = ["PUBLIC", "REVOKE EXECUTE", "largeObjectWrites"]
keyParts (RlsEnableKey t) = [catalogText t.schema, catalogText t.name]
keyParts (PolicyKey t n) = [catalogText t.schema, catalogText t.name, catalogText n]

-- Every part a name PostgreSQL could hold, or none.
readNames : List String -> Lookup (List CatalogName)
readNames [] = Found []
readNames (t :: ts) = case (readCatalogName t, readNames ts) of
  (Found n, Found ns) => Found (n :: ns)
  _ => Missing

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- The roles that log in, which alone are granted CONNECT and the call gate's lock: a declared login's, and the
-- watch hub's.
isLogin : Obj -> Bool
isLogin (Name.LoginRole _ _) = True
isLogin (Name.HubRole _) = True
isLogin _ = False

loginNamed : Lookup Obj -> Bool
loginNamed (Found o) = isLogin o
loginNamed Missing = False

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- One of GrantKey's shapes exactly, its literals as keyParts writes them (a grouped or table-wide SELECT, INSERT or
-- UPDATE key, whose REVOKE would cascade over the table's column grants, is none of them); a CONNECT grantee a login
-- role's name.
grantFromParts : List String -> Lookup GrantKey
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
grantFromParts [r, "CONNECT"] = case (parse RoleSpace r, readCatalogName r) of
  (Found (Name.LoginRole _ _), Found l) => Found (ConnectKey l)
=======
grantFromParts [r, "CONNECT"] = case (loginNamed (parse RoleSpace r), readCatalogName r) of
  (True, Found l) => Found (ConnectKey l)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
grantFromParts [r, "CONNECT"] = case (loginNamed (parse RoleSpace r), readCatalogName r) of
  (True, Found l) => Found (ConnectKey l)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
grantFromParts [r, "CONNECT"] = case (loginNamed (parse RoleSpace r), readCatalogName r) of
  (True, Found l) => Found (ConnectKey l)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  _ => Missing
grantFromParts ["PUBLIC", "REVOKE EXECUTE", "largeObjectWrites"] = Found (PublicRevokeKey LargeObjectWrites)
grantFromParts [r, "USAGE", "0", s] = case readNames [r, s] of
  Found [r', s'] => Found (UsageKey r' s')
  _ => Missing
grantFromParts [r, "DELETE", "3", s, t] = case readNames [r, s, t] of
  Found [r', s', t'] => Found (DeleteKey r' (MkQualCatalog s' t'))
  _ => Missing
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
grantFromParts [r, "SELECT TABLE", "3", s, t] = case (parse RoleSpace r, readNames [r, s, t]) of
  (Found (Name.LoginRole _ _), Found [r', s', t']) => Found (LockShareKey r' (MkQualCatalog s' t'))
=======
grantFromParts [r, "SELECT TABLE", "3", s, t] = case (loginNamed (parse RoleSpace r), readNames [r, s, t]) of
  (True, Found [r', s', t']) => Found (LockShareKey r' (MkQualCatalog s' t'))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
grantFromParts [r, "SELECT TABLE", "3", s, t] = case (loginNamed (parse RoleSpace r), readNames [r, s, t]) of
  (True, Found [r', s', t']) => Found (LockShareKey r' (MkQualCatalog s' t'))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
grantFromParts [r, "SELECT TABLE", "3", s, t] = case (loginNamed (parse RoleSpace r), readNames [r, s, t]) of
  (True, Found [r', s', t']) => Found (LockShareKey r' (MkQualCatalog s' t'))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  _ => Missing
grantFromParts [r, p, "3", s, t, c] = case (p, readNames [r, s, t, c]) of
  ("SELECT", Found [r', s', t', c']) => Found (ColumnKey r' PrivSelect (MkQualCatalog s' t') c')
  ("INSERT", Found [r', s', t', c']) => Found (ColumnKey r' PrivInsert (MkQualCatalog s' t') c')
  ("UPDATE", Found [r', s', t', c']) => Found (ColumnKey r' PrivUpdate (MkQualCatalog s' t') c')
  _ => Missing
grantFromParts _ = Missing

-- A key of a class whose parts are all names, by its exact arity.
namedKey : ObjClass -> List CatalogName -> Lookup ObjKey
namedKey KeySchema [s] = Found (SchemaKey s)
namedKey KeyRole [r] = Found (RoleKey r)
namedKey KeyMembership [r, l] = Found (MembershipKey r l)
namedKey KeyTypeRel [s, n] = Found (TypeRelKey (MkQualCatalog s n))
namedKey KeyIndex [s, n] = Found (IndexKey (MkQualCatalog s n))
namedKey KeyConstraint [s, t, n] = Found (ConstraintKey (MkQualCatalog s t) n)
namedKey KeyFunction [s, n] = Found (FunctionKey (MkQualCatalog s n))
namedKey KeyRlsEnable [s, t] = Found (RlsEnableKey (MkQualCatalog s t))
namedKey KeyPolicy [s, t, n] = Found (PolicyKey (MkQualCatalog s t) n)
namedKey _ _ = Missing

||| A key read back from its stored class and parts, strictly: the class's exact arity, each name one PostgreSQL could
||| hold, a grant one of GrantKey's shapes exactly.
export
keyFromParts : ObjClass -> List String -> Lookup ObjKey
keyFromParts KeyGrant ps = mapLookup GrantObjKey (grantFromParts ps)
keyFromParts c ps = case readNames ps of
  Found ns => namedKey c ns
  Missing => Missing

-- Keys of typed objects ----------------------------------------------------------------------------------------------

-- The names a key of one class holds: what a stored object's key is, once its kind fixes its class (Ddl.Codec's
-- keyMatchesKind). Every other key is of another class, so no clause is missing.

||| A grant's key.
export
grantOf : (k : ObjKey) -> (0 _ : objClass k = KeyGrant) -> GrantKey
grantOf (GrantObjKey g) _ = g
grantOf (SchemaKey _) Refl impossible
grantOf (RoleKey _) Refl impossible
grantOf (MembershipKey _ _) Refl impossible
grantOf (TypeRelKey _) Refl impossible
grantOf (IndexKey _) Refl impossible
grantOf (ConstraintKey _ _) Refl impossible
grantOf (FunctionKey _) Refl impossible
grantOf (RlsEnableKey _) Refl impossible
grantOf (PolicyKey _ _) Refl impossible

||| A constraint's table.
export
constraintTable : (k : ObjKey) -> (0 _ : objClass k = KeyConstraint) -> QualCatalog
constraintTable (ConstraintKey t _) _ = t
constraintTable (SchemaKey _) Refl impossible
constraintTable (RoleKey _) Refl impossible
constraintTable (MembershipKey _ _) Refl impossible
constraintTable (TypeRelKey _) Refl impossible
constraintTable (IndexKey _) Refl impossible
constraintTable (FunctionKey _) Refl impossible
constraintTable (GrantObjKey _) Refl impossible
constraintTable (RlsEnableKey _) Refl impossible
constraintTable (PolicyKey _ _) Refl impossible

||| A policy's table.
export
policyTable : (k : ObjKey) -> (0 _ : objClass k = KeyPolicy) -> QualCatalog
policyTable (PolicyKey t _) _ = t
policyTable (SchemaKey _) Refl impossible
policyTable (RoleKey _) Refl impossible
policyTable (MembershipKey _ _) Refl impossible
policyTable (TypeRelKey _) Refl impossible
policyTable (IndexKey _) Refl impossible
policyTable (ConstraintKey _ _) Refl impossible
policyTable (FunctionKey _) Refl impossible
policyTable (GrantObjKey _) Refl impossible
policyTable (RlsEnableKey _) Refl impossible

||| Row security's table.
export
rlsTable : (k : ObjKey) -> (0 _ : objClass k = KeyRlsEnable) -> QualCatalog
rlsTable (RlsEnableKey t) _ = t
rlsTable (SchemaKey _) Refl impossible
rlsTable (RoleKey _) Refl impossible
rlsTable (MembershipKey _ _) Refl impossible
rlsTable (TypeRelKey _) Refl impossible
rlsTable (IndexKey _) Refl impossible
rlsTable (ConstraintKey _ _) Refl impossible
rlsTable (FunctionKey _) Refl impossible
rlsTable (GrantObjKey _) Refl impossible
rlsTable (PolicyKey _ _) Refl impossible

-- Keys of typed objects ----------------------------------------------------------------------------------------------

public export
typeRelKey : QualIdent -> ObjKey
typeRelKey q = TypeRelKey (catalogQual q)

public export
fnKey : QualIdent -> ObjKey
fnKey q = FunctionKey (catalogQual q)

public export
roleKey : SqlIdent -> ObjKey
roleKey r = RoleKey (catalogName r)

public export
schemaKey : SqlIdent -> ObjKey
schemaKey s = SchemaKey (catalogName s)

export
isRelation : ObjKey -> Bool
isRelation (TypeRelKey _) = True
isRelation _ = False

export
isRole : ObjKey -> Bool
isRole (RoleKey _) = True
isRole _ = False

||| What a statement's CREATE names: an object it depends on, or an extension a type it names lives in (Sql.Ast
||| typeHome), which the migration installs first.
public export
data Ref = OnObject ObjKey | OnExtension Extension

public export
Acc : Type
Acc = List Ref -> List Ref

||| The objects among refs.
export
objectRefs : List Ref -> List ObjKey
objectRefs [] = []
objectRefs (OnObject k :: rs) = k :: objectRefs rs
objectRefs (OnExtension _ :: rs) = objectRefs rs

||| The extensions among refs.
export
extensionRefs : List Ref -> List Extension
extensionRefs [] = []
extensionRefs (OnObject _ :: rs) = extensionRefs rs
extensionRefs (OnExtension e :: rs) = e :: extensionRefs rs

-- A named type is a domain, a composite, or a table's or view's row type: one class.
namedRefs : SqlType -> Acc
namedRefs (TyNamed q) acc = OnObject (typeRelKey q) :: acc
namedRefs (TyArray t) acc = namedRefs t acc
namedRefs _           acc = acc

||| The refs of a type: the installation's type it names, and the extension it lives in.
export
typeRefs : SqlType -> Acc
typeRefs t acc = case typeHome t of
  InExtension e => OnExtension e :: namedRefs t acc
  InInstallation => namedRefs t acc
  InPgCatalog => namedRefs t acc

litRefs : SqlLit -> Acc
litRefs (LitTyped t _)  acc = typeRefs t acc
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
litRefs (LitEmptyArray t) acc = typeRefs t acc
litRefs _                 acc = acc

-- pg_catalog's functions are PostgreSQL's own; an installed one is an object of the install.
fnRefKeys : FnRef -> Acc
fnRefKeys (Catalog _)   acc = acc
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
fnRefKeys (Installed q) acc = fnKey q :: acc

rowFnKeys : RowFn -> Acc
rowFnKeys SrfUnnest         acc = acc
rowFnKeys (InstalledRows q) acc = fnKey q :: acc
=======
fnRefKeys (Installed q) acc = OnObject (fnKey (objIdent q)) :: acc
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
fnRefKeys (Installed q) acc = OnObject (fnKey (objIdent q)) :: acc
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
fnRefKeys (Installed q) acc = OnObject (fnKey (objIdent q)) :: acc
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
fnRefKeys (Installed q) acc = OnObject (fnKey (objIdent q)) :: acc
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- The relations, functions and types a statement names; CTE names are local and name nothing. Every recursion is
-- on a direct subterm (a non-empty list is matched, never converted), so it is structural.
mutual
  export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  exprRefs : SqlExpr n -> Acc
=======
  exprRefs : SqlExpr ar n -> Acc
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  exprRefs : SqlExpr ar n -> Acc
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  exprRefs : SqlExpr ar n -> Acc
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  exprRefs : SqlExpr ar n -> Acc
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  exprRefs (ELit l)                     acc = litRefs l acc
  exprRefs (EParam _)                   acc = acc
  exprRefs (ECol _ _)                   acc = acc
  exprRefs (EUnqualCol _)               acc = acc
  exprRefs (EVar _)                     acc = acc
  exprRefs EDomainValue                 acc = acc
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  exprRefs (EExcluded _)                acc = acc
  exprRefs (EFieldAccess e _)           acc = exprRefs e acc
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  exprRefs ESessionUser                 acc = acc
  exprRefs (EExcluded _)                acc = acc
  exprRefs (EFieldAccess e _)           acc = exprRefs e acc
  exprRefs (ESumArm e _)                acc = exprRefs e acc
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
  exprRefs (EUnOp _ e)                  acc = exprRefs e acc
  exprRefs (EBinOp _ a b)               acc = exprRefs a (exprRefs b acc)
  exprRefs (ECast e t)                  acc = exprRefs e (typeRefs t acc)
  exprRefs (EFnCall f as)               acc = fnRefKeys f (exprsRefs as acc)
  exprRefs (ESetConfig _ _ e)           acc = exprRefs e acc
  exprRefs (ECurrentSetting _)          acc = acc
  exprRefs (ECurrentSettingMissingOk _) acc = acc
  exprRefs EAggCountStar                acc = acc
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  exprRefs (EAggCount _ e)              acc = exprRefs e acc
  exprRefs (EAggGrouped a)              acc = aggRefs a acc
  exprRefs (EAggNullable a)             acc = aggRefs a acc
=======
  exprRefs (EAggNullable a)             acc = aggRefs a acc
  exprRefs (EAggOfGroup a)              acc = aggRefs a acc
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  exprRefs (EAggNullable a)             acc = aggRefs a acc
  exprRefs (EAggOfGroup a)              acc = aggRefs a acc
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  exprRefs (EAggNullable a)             acc = aggRefs a acc
  exprRefs (EAggOfGroup a)              acc = aggRefs a acc
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  exprRefs (EAggNullable a)             acc = aggRefs a acc
  exprRefs (EAggOfGroup a)              acc = aggRefs a acc
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  exprRefs (ECoalesce a b)              acc = exprRefs a (exprRefs b acc)
  exprRefs (ECase (w ::: ws) e)         acc = whenRefs w (whensRefs ws (exprRefs e acc))
  exprRefs (ECaseSimple x (w ::: ws) e) acc = exprRefs x (whenRefs w (whensRefs ws (exprRefs e acc)))
  exprRefs (EArray t es)                acc = typeRefs t (exprsRefs es acc)
  exprRefs (ERow (e ::: es))            acc = exprRefs e (exprsRefs es acc)
  exprRefs (EArraySubquery q)           acc = selectRefs q acc
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  exprRefs (EExists q)                  acc = selectRefs q acc
  exprRefs (ENotExists q)               acc = selectRefs q acc
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  exprRefs (EEqAny a b)                 acc = exprRefs a (exprRefs b acc)
  exprRefs (EInList a (b ::: bs))       acc = exprRefs a (exprRefs b (exprsRefs bs acc))
  exprRefs (EBetween a b c)             acc = exprRefs a (exprRefs b (exprRefs c acc))
  exprRefs (EIsNfc e)                   acc = exprRefs e acc
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c

  exprsRefs : List (SqlExpr NotNull) -> Acc
  exprsRefs []        acc = acc
  exprsRefs (e :: es) acc = exprRefs e (exprsRefs es acc)

  whenRefs : (SqlExpr NotNull, SqlExpr NotNull) -> Acc
  whenRefs (c, v) acc = exprRefs c (exprRefs v acc)

  whensRefs : List (SqlExpr NotNull, SqlExpr NotNull) -> Acc
  whensRefs []        acc = acc
  whensRefs (w :: ws) acc = whenRefs w (whensRefs ws acc)

  whereRefs : WhereClause -> Acc
  whereRefs NoWhere       acc = acc
  whereRefs (WhereExpr e) acc = exprRefs e acc

  aggRefs : AggCall -> Acc
  aggRefs (AggUnary _ _ a os)      acc = exprRefs a (ordersRefs os acc)
  aggRefs (AggStringCall _ v d os) acc = exprRefs v (exprRefs d (ordersRefs os acc))

  ordersRefs : List OrderItem -> Acc
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  exprRefs (ERunning a ps (MkOrderItem e _ ::: os)) acc = runningRefs a (exprsRefs ps (exprRefs e (ordersRefs os acc)))
  exprRefs (ERunningBefore a ps (MkOrderItem e _ ::: os)) acc = runningRefs a (exprsRefs ps (exprRefs e (ordersRefs os acc)))

  runningRefs : RunningAgg ar -> Acc
  runningRefs RunCount   acc = acc
  runningRefs (RunSum e) acc = exprRefs e acc
  runningRefs (RunMax e) acc = exprRefs e acc

  exprsRefs : List (SqlExpr ar NotNull) -> Acc
  exprsRefs []        acc = acc
  exprsRefs (e :: es) acc = exprRefs e (exprsRefs es acc)

  whenRefs : (SqlExpr ar NotNull, SqlExpr ar NotNull) -> Acc
  whenRefs (c, v) acc = exprRefs c (exprRefs v acc)

  whensRefs : List (SqlExpr ar NotNull, SqlExpr ar NotNull) -> Acc
  whensRefs []        acc = acc
  whensRefs (w :: ws) acc = whenRefs w (whensRefs ws acc)

  whereRefs : WhereClause ar -> Acc
  whereRefs NoWhere                acc = acc
  whereRefs (WhereExpr (c ::: cs)) acc = conjunctRefs c (conjunctsRefs cs acc)

  conjunctRefs : Conjunct ar -> Acc
  conjunctRefs (Holds e)       acc = exprRefs e acc
  conjunctRefs (ExistsIn q)    acc = selectRefs q acc
  conjunctRefs (NotExistsIn q) acc = selectRefs q acc
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
  conjunctRefs (AtOrPast _ (c ::: cs) q) acc = exprRefs c (exprsRefs cs (selectRefs q acc))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  conjunctRefs (AtOrPast _ (c ::: cs) q) acc = exprRefs c (exprsRefs cs (selectRefs q acc))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  conjunctRefs (AtOrPast _ (c ::: cs) q) acc = exprRefs c (exprsRefs cs (selectRefs q acc))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

  conjunctsRefs : List (Conjunct ar) -> Acc
  conjunctsRefs []        acc = acc
  conjunctsRefs (c :: cs) acc = conjunctRefs c (conjunctsRefs cs acc)

  aggRefs : AggCall ar -> Acc
  aggRefs (AggUnary _ _ a os)      acc = exprRefs a (ordersRefs os acc)

  ordersRefs : List (OrderItem ar) -> Acc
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
  ordersRefs []                      acc = acc
  ordersRefs (MkOrderItem e _ :: os) acc = exprRefs e (ordersRefs os acc)

  export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  selectRefs : SelectStmt -> Acc
  selectRefs (MkSelectStmt _ ctes body os NoLimit _ _)       acc = ctesRefs ctes (bodyRefs body (ordersRefs os acc))
  selectRefs (MkSelectStmt _ ctes body os (LimitExpr e) _ _) acc =
    ctesRefs ctes (bodyRefs body (ordersRefs os (exprRefs e acc)))

  ctesRefs : List Cte -> Acc
  ctesRefs []                    acc = acc
  ctesRefs (MkCte _ _ _ b :: cs) acc = sqlBodyRefs b (ctesRefs cs acc)

  export
  sqlBodyRefs : SqlBody -> Acc
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  selectRefs : SelectStmt ar -> Acc
  selectRefs (MkSelectStmt ctes body os NoLimit _)       acc = ctesRefs ctes (bodyRefs body (ordersRefs os acc))
  selectRefs (MkSelectStmt ctes body os (LimitExpr e) _) acc =
    ctesRefs ctes (bodyRefs body (ordersRefs os (exprRefs e acc)))

  ctesRefs : List (Cte ar) -> Acc
  ctesRefs []                    acc = acc
  ctesRefs (MkCte _ _ _ b :: cs) acc = sqlBodyRefs b (ctesRefs cs acc)
  ctesRefs (MkLockCte _ (i ::: is) fr wh (MkOrderItem oe _ ::: os) _ _ :: cs) acc =
    itemRefs i (itemsRefs is (fromsRefs fr (whereRefs wh (exprRefs oe (ordersRefs os (ctesRefs cs acc))))))

  export
  sqlBodyRefs : SqlBody ar -> Acc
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
  sqlBodyRefs (BodySelect q) acc = selectRefs q acc
  sqlBodyRefs (BodyInsert i) acc = insertRefs i acc
  sqlBodyRefs (BodyUpdate u) acc = updateRefs u acc
  sqlBodyRefs (BodyDelete d) acc = deleteRefs d acc

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  bodyRefs : SelectBody -> Acc
  bodyRefs (BodySingle c)              acc = coreRefs c acc
  bodyRefs (BodyUnionAll c (d ::: ds)) acc = coreRefs c (coreRefs d (coresRefs ds acc))

  coresRefs : List SelectCore -> Acc
  coresRefs []        acc = acc
  coresRefs (c :: cs) acc = coreRefs c (coresRefs cs acc)

  coreRefs : SelectCore -> Acc
  coreRefs (MkSelectCore d (i ::: is) from w gs NoHaving) acc =
    distinctRefs d (itemRefs i (itemsRefs is (fromsRefs from (whereRefs w (exprsRefs gs acc)))))
  coreRefs (MkSelectCore d (i ::: is) from w gs (HavingExpr h)) acc =
    distinctRefs d (itemRefs i (itemsRefs is (fromsRefs from (whereRefs w (exprsRefs gs (exprRefs h acc))))))

  distinctRefs : SelectDistinct -> Acc
  distinctRefs (SelectDistinctOn (e ::: es)) acc = exprRefs e (exprsRefs es acc)
  distinctRefs _                             acc = acc

  itemRefs : SelectItem -> Acc
  itemRefs (SelectExpr e _) acc = exprRefs e acc
  itemRefs _                acc = acc

  itemsRefs : List SelectItem -> Acc
  itemsRefs []        acc = acc
  itemsRefs (i :: is) acc = itemRefs i (itemsRefs is acc)

  fromsRefs : List FromItem -> Acc
  fromsRefs []        acc = acc
  fromsRefs (f :: fs) acc = fromRefs f (fromsRefs fs acc)

  fromRefs : FromItem -> Acc
  fromRefs (FromTable t _)                  acc = typeRelKey t :: acc
  fromRefs (FromCte _ _)                    acc = acc
  fromRefs (FromSubquery _ q _)             acc = selectRefs q acc
  fromRefs (FromFn _ f as _ _)              acc = rowFnKeys f (exprsRefs as acc)
  fromRefs (FromValues (r ::: rs) _ _)      acc = rowRefs r (rowsRefs rs acc)
  fromRefs (FromJoin (InnerJoin e) l r)     acc = exprRefs e (fromRefs l (fromRefs r acc))
  fromRefs (FromJoin CrossJoin l r)         acc = fromRefs l (fromRefs r acc)

  rowRefs : List1 (SqlExpr NotNull) -> Acc
  rowRefs (e ::: es) acc = exprRefs e (exprsRefs es acc)

  rowsRefs : List (List1 (SqlExpr NotNull)) -> Acc
  rowsRefs []        acc = acc
  rowsRefs (r :: rs) acc = rowRefs r (rowsRefs rs acc)

  setsRefs : List SetAssign -> Acc
  setsRefs []                      acc = acc
  setsRefs (MkSetAssign _ e :: ss) acc = exprRefs e (setsRefs ss acc)

  returningRefs : ReturningClause -> Acc
  returningRefs NoReturning                   acc = acc
  returningRefs (ReturningItems _ (i ::: is)) acc = itemRefs i (itemsRefs is acc)

  rowsReturningRefs : RowsReturning -> Acc
  rowsReturningRefs NoRowsReturned             acc = acc
  rowsReturningRefs (ReturningRows (i ::: is)) acc = itemRefs i (itemsRefs is acc)

  conflictRefs : OnConflict -> Acc
  conflictRefs (ConflictUpdate _ (MkSetAssign _ e ::: ss) w) acc = exprRefs e (setsRefs ss (whereRefs w acc))
  conflictRefs _                                             acc = acc

  dmlWhereRefs : DmlWhere -> Acc
  dmlWhereRefs (DmlWhereExpr e) acc = exprRefs e acc
  dmlWhereRefs _                acc = acc

  insertRefs : InsertStmt -> Acc
  insertRefs (MkInsertStmt ctes t _ _ (InsertValues (r ::: rs)) oc ret) acc =
    ctesRefs ctes (typeRelKey t :: rowRefs r (rowsRefs rs (conflictRefs oc (rowsReturningRefs ret acc))))
  insertRefs (MkInsertStmt ctes t _ _ (InsertSelect q) oc ret) acc =
    ctesRefs ctes (typeRelKey t :: selectRefs q (conflictRefs oc (rowsReturningRefs ret acc)))

  updateRefs : UpdateStmt -> Acc
  updateRefs (MkUpdateStmt ctes t _ (MkSetAssign _ e ::: ss) from w ret) acc =
    ctesRefs ctes (typeRelKey t :: exprRefs e (setsRefs ss (fromsRefs from (dmlWhereRefs w (returningRefs ret acc)))))

  deleteRefs : DeleteStmt -> Acc
  deleteRefs (MkDeleteStmt ctes t _ us w ret) acc =
    ctesRefs ctes (typeRelKey t :: fromsRefs us (dmlWhereRefs w (rowsReturningRefs ret acc)))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  bodyRefs : SelectBody ar -> Acc
  bodyRefs (BodySingle c)              acc = coreRefs c acc
  bodyRefs (BodyUnion _ c (d ::: ds)) acc = coreRefs c (coreRefs d (coresRefs ds acc))

  coresRefs : List (SelectCore ar) -> Acc
  coresRefs []        acc = acc
  coresRefs (c :: cs) acc = coreRefs c (coresRefs cs acc)

  coreRefs : SelectCore ar -> Acc
  coreRefs (MkSelectCore _ (i ::: is) from w gs NoHaving) acc =
    itemRefs i (itemsRefs is (fromsRefs from (whereRefs w (exprsRefs gs acc))))
  coreRefs (MkSelectCore _ (i ::: is) from w gs (HavingExpr h)) acc =
    itemRefs i (itemsRefs is (fromsRefs from (whereRefs w (exprsRefs gs (exprRefs h acc)))))

  itemExprRefs : ItemExpr ar -> Acc
  itemExprRefs (ItemPlain e) acc = exprRefs e acc
  itemExprRefs (ItemMark q) acc = selectRefs q acc
  itemExprRefs (ItemNot x) acc = itemExprRefs x acc
  itemExprRefs (ItemAnd a b) acc = itemExprRefs a (itemExprRefs b acc)
  itemExprRefs (ItemOr a b) acc = itemExprRefs a (itemExprRefs b acc)
  itemExprRefs (ItemCase ((c, v) ::: ws) e) acc = itemExprRefs c (itemExprRefs v (itemWhensRefs ws (itemExprRefs e acc)))

  itemWhensRefs : List (ItemExpr ar, ItemExpr ar) -> Acc
  itemWhensRefs [] acc = acc
  itemWhensRefs ((c, v) :: rest) acc = itemExprRefs c (itemExprRefs v (itemWhensRefs rest acc))

  itemRefs : SelectItem ar -> Acc
  itemRefs (SelectExpr e _) acc = exprRefs e acc
  itemRefs (SelectTerm i _) acc = itemExprRefs i acc
  itemRefs SelectStar       acc = acc

  itemsRefs : List (SelectItem ar) -> Acc
  itemsRefs []        acc = acc
  itemsRefs (i :: is) acc = itemRefs i (itemsRefs is acc)

  fromsRefs : List (FromItem ar) -> Acc
  fromsRefs []        acc = acc
  fromsRefs (f :: fs) acc = fromRefs f (fromsRefs fs acc)

  fromRefs : FromItem ar -> Acc
  fromRefs (FromTable t _)                  acc = OnObject (typeRelKey (objIdent t)) :: acc
  fromRefs (FromCte _ _)                    acc = acc
  fromRefs (FromSubquery _ q _)             acc = selectRefs q acc
  fromRefs (FromUnnest (a ::: as) _ _)      acc = exprRefs a (exprsRefs as acc)
  fromRefs (FromSnapshotXip s _ _)          acc = exprRefs s acc
  fromRefs (FromOwnedOutside _ _ _)         acc = acc
  fromRefs (FromExtensionsAbsent _ _ _ _)   acc = acc
  fromRefs (FromLargeObjects _ _ _)          acc = acc
  fromRefs (FromInstallerRole _ _ _)         acc = acc
  fromRefs (FromUnadministered ns _ _)       acc = exprRefs ns acc
  fromRefs (FromInstalled f as _ _)         acc = OnObject (fnKey (objIdent f)) :: exprsRefs as acc
  fromRefs (FromRowsFrom _ as _)            acc = exprsRefsV as acc
  fromRefs (FromJoin (InnerJoin e) l r)     acc = exprRefs e (fromRefs l (fromRefs r acc))
  fromRefs (FromJoin CrossJoin l r)         acc = fromRefs l (fromRefs r acc)

  exprsRefsV : Vect n (SqlExpr ar NotNull) -> Acc
  exprsRefsV [] acc = acc
  exprsRefsV (e :: es) acc = exprRefs e (exprsRefsV es acc)

  rowRefs : List1 (SqlExpr ar NotNull) -> Acc
  rowRefs (e ::: es) acc = exprRefs e (exprsRefs es acc)

  rowsRefs : List (List1 (SqlExpr ar NotNull)) -> Acc
  rowsRefs []        acc = acc
  rowsRefs (r :: rs) acc = rowRefs r (rowsRefs rs acc)

  setsRefs : List (SetAssign ar) -> Acc
  setsRefs []                      acc = acc
  setsRefs (MkSetAssign _ e :: ss) acc = exprRefs e (setsRefs ss acc)

  returningRefs : ReturningClause ar -> Acc
  returningRefs NoReturning                   acc = acc
  returningRefs (ReturningItems _ (i ::: is)) acc = itemRefs i (itemsRefs is acc)

  rowsReturningRefs : RowsReturning ar -> Acc
  rowsReturningRefs NoRowsReturned             acc = acc
  rowsReturningRefs (ReturningRows (i ::: is)) acc = itemRefs i (itemsRefs is acc)

  conflictRefs : OnConflict ar -> Acc
  conflictRefs (ConflictUpdate _ (MkSetAssign _ e ::: ss) w) acc = exprRefs e (setsRefs ss (whereRefs w acc))
  conflictRefs _                                             acc = acc

  dmlWhereRefs : DmlWhere ar -> Acc
  dmlWhereRefs (DmlWhereExpr (c ::: cs)) acc = conjunctRefs c (conjunctsRefs cs acc)
  dmlWhereRefs DmlNoWhere                acc = acc

  export
  insertRefs : InsertStmt ar -> Acc
  insertRefs (MkInsertStmt ctes t _ _ (InsertValues (r ::: rs)) oc ret) acc =
    ctesRefs ctes (OnObject (typeRelKey (objIdent t)) :: rowRefs r (rowsRefs rs (conflictRefs oc (rowsReturningRefs ret acc))))
  insertRefs (MkInsertStmt ctes t _ _ (InsertSelect q) oc ret) acc =
    ctesRefs ctes (OnObject (typeRelKey (objIdent t)) :: selectRefs q (conflictRefs oc (rowsReturningRefs ret acc)))

  export
  updateRefs : UpdateStmt ar -> Acc
  updateRefs (MkUpdateStmt ctes t _ (MkSetAssign _ e ::: ss) from w ret) acc =
    ctesRefs ctes (OnObject (typeRelKey (objIdent t)) :: exprRefs e (setsRefs ss (fromsRefs from (dmlWhereRefs w (returningRefs ret acc)))))

  deleteRefs : DeleteStmt ar -> Acc
  deleteRefs (MkDeleteStmt ctes t _ us w ret) acc =
    ctesRefs ctes (OnObject (typeRelKey (objIdent t)) :: fromsRefs us (dmlWhereRefs w (rowsReturningRefs ret acc)))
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

