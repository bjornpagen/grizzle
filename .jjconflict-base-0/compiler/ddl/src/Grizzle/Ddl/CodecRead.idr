module Grizzle.Ddl.CodecRead

-- Reads a stored object back from the snapshot's canonical JSON, strictly: each node holds exactly its members, every
-- closed sum's text is one of its own, a table has columns, an object has statements. The path is kept reversed
-- (each segment consed) and turned around only when a node is refused.

import Data.List
import Data.String
import Grizzle.Base.Prelude
import Grizzle.Types
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Grizzle.Json
import Grizzle.Ddl.Key
import Grizzle.Ddl.Codec
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.PgAxiom
import Grizzle.Json
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Sql.Print
import Grizzle.Ddl.Role
import Grizzle.Ddl.Object
import Grizzle.Ddl.Key
import Grizzle.Ddl.Codec
import Grizzle.Ddl.Drop
import Grizzle.Name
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

||| A value read back, or the first node that is not one (its path) and why.
public export
data StoredRead : Type -> Type where
  StoredIs         : a -> StoredRead a
  StoredUnreadable : JsonPath -> String -> StoredRead a

export
bind : StoredRead a -> (a -> StoredRead b) -> StoredRead b
bind (StoredIs x) f           = f x
bind (StoredUnreadable p m) _ = StoredUnreadable p m

export
refuse : List JsonSegment -> String -> StoredRead a
refuse rp m = StoredUnreadable (reverse rp) m

public export
Members : Type
Members = List (String, Json)

-- An object node holding exactly the members named (the canonical text holds each once).
export
exactly : List JsonSegment -> List String -> Json -> StoredRead Members
exactly rp names (JObject ms) =
  if (if length ms == length names then all (\n => isFound (member n ms)) names else False)
    then StoredIs ms else refuse rp ("an object of exactly the members " ++ joinBy ", " names)
exactly rp _ _ = refuse rp "an object"

export
field : List JsonSegment -> Members -> String -> (List JsonSegment -> Json -> StoredRead a) -> StoredRead a
field rp ms n read = case member n ms of
  Found v => read (AtKey n :: rp) v
  Missing => refuse (AtKey n :: rp) "a member"

export
text : List JsonSegment -> Json -> StoredRead String
text _  (JString s) = StoredIs s
text rp _           = refuse rp "a string"

bool : List JsonSegment -> Json -> StoredRead Bool
bool _  (JBool b) = StoredIs b
bool rp _         = refuse rp "a boolean"

-- Each element read in order, the results kept reversed and turned around once at the end.
export
elements : (List JsonSegment -> Json -> StoredRead a) -> List JsonSegment -> Json -> StoredRead (List a)
elements read rp (JArray vs) = go 0 vs []
  where
    go : Nat -> List Json -> List a -> StoredRead (List a)
    go _ []        acc = StoredIs (reverse acc)
    go i (v :: vs') acc = case read (AtIndex i :: rp) v of
      StoredIs x             => go (S i) vs' (x :: acc)
      StoredUnreadable p m   => StoredUnreadable p m
elements _ rp _ = refuse rp "an array"

nonEmpty : List JsonSegment -> String -> List a -> StoredRead (NonEmpty a)
nonEmpty rp what []        = refuse rp ("at least one " ++ what)
nonEmpty _  _    (x :: xs) = StoredIs (MkNonEmpty x xs)

export
lookupText : (String -> Lookup a) -> String -> List JsonSegment -> Json -> StoredRead a
lookupText of_ what rp v = bind (text rp v) (\t => case of_ t of
  Found x => StoredIs x
  Missing => refuse rp (what ++ ", not " ++ t))

readKey : List JsonSegment -> Json -> StoredRead ObjKey
readKey rp v =
  bind (exactly rp ["class", "parts"] v) (\ms =>
  bind (field rp ms "class" (lookupText classOf "an object class")) (\c =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  bind (field rp ms "parts" (elements text)) (\ps => StoredIs (MkObjKey c ps))))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  bind (field rp ms "parts" (elements text)) (\ps => case keyFromParts c ps of
    Found k => StoredIs k
    Missing => refuse (AtKey "parts" :: rp) (case c of
      KeyGrant => "a grant key: CONNECT for a login, USAGE on a schema, DELETE on a table, one privilege on one column, or a revoke from PUBLIC"
      _ => "the names of a " ++ classText c ++ " key"))))

||| A name PostgreSQL could hold.
export
catalog : List JsonSegment -> Json -> StoredRead CatalogName
catalog rp v = bind (text rp v) (\t => case readCatalogName t of
  Found n => StoredIs n
  Missing => refuse rp "a name of 1 to 63 bytes, NUL-free")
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

readPart : List JsonSegment -> Json -> StoredRead StoredPart
readPart rp v =
  bind (exactly rp ["definition", "name"] v) (\ms =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  bind (field rp ms "definition" text) (\d => bind (field rp ms "name" text) (\n => StoredIs (MkStoredPart n d))))
=======
  bind (field rp ms "definition" text) (\d => bind (field rp ms "name" catalog) (\n => StoredIs (MkStoredPart n d))))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  bind (field rp ms "definition" text) (\d => bind (field rp ms "name" catalog) (\n => StoredIs (MkStoredPart n d))))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  bind (field rp ms "definition" text) (\d => bind (field rp ms "name" catalog) (\n => StoredIs (MkStoredPart n d))))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  bind (field rp ms "definition" text) (\d => bind (field rp ms "name" catalog) (\n => StoredIs (MkStoredPart n d))))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

readFill : List JsonSegment -> Json -> StoredRead StoredFill
readFill rp v@(JObject ms) = case member "kind" ms of
  Found (JString "supplied")  => bind (exactly rp ["kind"] v) (\_ => StoredIs FillSupplied)
  Found (JString "xact")      => bind (exactly rp ["kind"] v) (\_ => StoredIs FillXact)
  Found (JString "generated") =>
    bind (exactly rp ["expression", "kind"] v) (\ms' => bind (field rp ms' "expression" text) (StoredIs . FillGenerated))
  _ => refuse (AtKey "kind" :: rp) "\"supplied\", \"generated\" or \"xact\""
readFill rp _ = refuse rp "an object"

readColumn : List JsonSegment -> Json -> StoredRead StoredColumn
readColumn rp v =
  bind (exactly rp ["fill", "name", "notNull", "type"] v) (\ms =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  bind (field rp ms "fill" readFill) (\f => bind (field rp ms "name" text) (\n =>
  bind (field rp ms "notNull" text) (\nn => bind (field rp ms "type" text) (\t => StoredIs (MkStoredColumn n t nn f))))))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  bind (field rp ms "fill" readFill) (\f => bind (field rp ms "name" catalog) (\n =>
  bind (field rp ms "notNull" catalog) (\nn => bind (field rp ms "type" text) (\t => case (f, t) of
    (FillXact, "xid8") => StoredIs (MkStoredColumn n t nn f)
    (FillXact, _) => refuse (AtKey "type" :: rp) "xid8, a transaction column's type"
    _ => StoredIs (MkStoredColumn n t nn f))))))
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

readConstraint : List JsonSegment -> Json -> StoredRead StoredConstraint
readConstraint rp v@(JObject ms) = case member "kind" ms of
  Found (JString "unique") => plain UniqueConstraint
  Found (JString "check")  => plain CheckConstraint
  Found (JString "refinement") =>
    bind (exactly rp ["column", "definition", "kind", "name"] v) (\ms' =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    bind (field rp ms' "column" text) (\c => part ms' (RefinementConstraint c)))
=======
    bind (field rp ms' "column" catalog) (\c => part ms' (RefinementConstraint c)))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    bind (field rp ms' "column" catalog) (\c => part ms' (RefinementConstraint c)))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    bind (field rp ms' "column" catalog) (\c => part ms' (RefinementConstraint c)))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    bind (field rp ms' "column" catalog) (\c => part ms' (RefinementConstraint c)))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  _ => refuse (AtKey "kind" :: rp) "\"unique\", \"check\" or \"refinement\""
  where
    part : Members -> ConstraintKind -> StoredRead StoredConstraint
    part ms' k = bind (field rp ms' "definition" text) (\d =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
                 bind (field rp ms' "name" text) (\n => StoredIs (MkStoredConstraint k (MkStoredPart n d))))
=======
                 bind (field rp ms' "name" catalog) (\n => StoredIs (MkStoredConstraint k (MkStoredPart n d))))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
                 bind (field rp ms' "name" catalog) (\n => StoredIs (MkStoredConstraint k (MkStoredPart n d))))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
                 bind (field rp ms' "name" catalog) (\n => StoredIs (MkStoredConstraint k (MkStoredPart n d))))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
                 bind (field rp ms' "name" catalog) (\n => StoredIs (MkStoredConstraint k (MkStoredPart n d))))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    plain : ConstraintKind -> StoredRead StoredConstraint
    plain k = bind (exactly rp ["definition", "kind", "name"] v) (\ms' => part ms' k)
readConstraint rp _ = refuse rp "an object"

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
readParts : List JsonSegment -> Json -> StoredRead StoredParts
readParts rp v@(JObject ms) = case member "kind" ms of
  Found (JString "none") => bind (exactly rp ["kind"] v) (\_ => StoredIs NoParts)
  Found (JString "table") =>
    bind (exactly rp ["columns", "constraints", "kind", "logged", "primaryKey"] v) (\ms' =>
    bind (field rp ms' "columns" (elements readColumn)) (\cs =>
    bind (nonEmpty (AtKey "columns" :: rp) "column" cs) (\cs1 =>
    bind (field rp ms' "constraints" (elements readConstraint)) (\ks =>
    bind (field rp ms' "logged" bool) (\l =>
    bind (field rp ms' "primaryKey" readPart) (\pk => StoredIs (TableParts l cs1 pk ks)))))))
  Found (JString "domain") =>
    bind (exactly rp ["base", "checks", "kind"] v) (\ms' =>
    bind (field rp ms' "base" text) (\b => bind (field rp ms' "checks" (elements readPart)) (StoredIs . DomainParts b)))
  Found (JString "function") =>
    bind (exactly rp ["callers", "kind", "paramTypes"] v) (\ms' =>
    bind (field rp ms' "callers" (elements text)) (\cs =>
    bind (field rp ms' "paramTypes" (elements text)) (\ts => StoredIs (FunctionParts ts cs))))
  Found (JString "foreignKey") =>
    bind (exactly rp ["columns", "kind", "targetColumns"] v) (\ms' =>
    bind (field rp ms' "columns" (elements text)) (\cs =>
    bind (field rp ms' "targetColumns" (elements text)) (\ts => StoredIs (ForeignKeyParts cs ts))))
  _ => refuse (AtKey "kind" :: rp) "\"none\", \"table\", \"domain\", \"function\" or \"foreignKey\""
readParts rp _ = refuse rp "an object"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- An owner a kind's objects may have: its own (a kind that stands alone), or the object it is attached to.
readOwner : (k : ObjKind) -> List JsonSegment -> Json -> StoredRead (StoredOwner k)
readOwner k rp v@(JObject ms) = case member "kind" ms of
  Found (JString "own") => case standalone k of
    Found s => bind (exactly rp ["kind"] v) (\_ => StoredIs (OwnObject s))
    Missing => refuse (AtKey "kind" :: rp) "\"ownedBy\": this kind is always attached"
  Found (JString "ownedBy") => case attachable k of
    Found a => bind (exactly rp ["key", "kind"] v) (\ms' => bind (field rp ms' "key" readKey) (StoredIs . OwnedBy a))
    Missing => refuse (AtKey "kind" :: rp) "\"own\": this kind is its own"
  _ => refuse (AtKey "kind" :: rp) "\"own\" or \"ownedBy\""
readOwner _ rp _ = refuse rp "an object"

readNaming : List JsonSegment -> Json -> StoredRead StoredNaming
readNaming _ (JString "author") = StoredIs AuthorNamed
readNaming _ (JString "content") = StoredIs ContentNamed
readNaming rp _ = refuse rp "\"author\" or \"content\""

-- The two column lists of a foreign key, pairwise: equally long and not empty.
pairsOf : List JsonSegment -> List CatalogName -> List CatalogName -> StoredRead (NonEmpty (CatalogName, CatalogName))
pairsOf rp (c :: cs) (t :: ts) =
  if length cs == length ts then StoredIs (MkNonEmpty (c, t) (zip cs ts))
    else refuse (AtKey "targetColumns" :: rp) "as many referenced columns as columns"
pairsOf rp _ _ = refuse (AtKey "columns" :: rp) "at least one column, and as many referenced columns"

readNone : (0 _ : Partless k) -> List JsonSegment -> Json -> StoredRead (StoredParts k)
readNone p rp v = bind (exactly rp ["kind"] v) (\ms =>
  case member "kind" ms of
    Found (JString "none") => StoredIs (NoParts p)
    _ => refuse (AtKey "kind" :: rp) "\"none\": this kind is stored with no parts")

readParts : (k : ObjKind) -> List JsonSegment -> Json -> StoredRead (StoredParts k)
readParts KTable rp v = case v of
  -- a written table ("table"), or a stored derived relation's ("filledTable"), its fill beside its parts
  JObject ms => case member "kind" ms of
    Found (JString "table") => bind (exactly rp ["columns", "constraints", "kind", "logged", "primaryKey"] v) (\ms' => tableOf ms' TableWritten)
    Found (JString "filledTable") =>
      bind (exactly rp ["columns", "constraints", "fill", "kind", "logged", "primaryKey"] v) (\ms' =>
      bind (field rp ms' "fill" text) (\f => tableOf ms' (TableFilled f)))
    _ => refuse (AtKey "kind" :: rp) "\"table\" or \"filledTable\", a table's parts"
  _ => refuse rp "an object"
  where
    tableOf : Members -> StoredTableFill -> StoredRead (StoredParts KTable)
    tableOf ms fill =
      bind (field rp ms "columns" (elements readColumn)) (\cs =>
      bind (nonEmpty (AtKey "columns" :: rp) "column" cs) (\cs1 =>
      bind (field rp ms "constraints" (elements readConstraint)) (\ks =>
      bind (field rp ms "logged" bool) (\l =>
      bind (field rp ms "primaryKey" readPart) (\pk =>
        StoredIs (TableParts (if l then Logged else Unlogged) cs1 pk ks fill))))))
readParts KDomain rp v = bind (exactly rp ["base", "checks", "kind"] v) (\ms =>
  case member "kind" ms of
    Found (JString "domain") =>
      bind (field rp ms "base" text) (\b => bind (field rp ms "checks" (elements readPart)) (StoredIs . DomainParts b))
    _ => refuse (AtKey "kind" :: rp) "\"domain\", a domain's parts")
readParts KFunction rp v = bind (exactly rp ["callers", "kind", "paramTypes"] v) (\ms =>
  case member "kind" ms of
    Found (JString "function") =>
      bind (field rp ms "callers" (elements catalog)) (\cs =>
      bind (field rp ms "paramTypes" (elements text)) (\ts => StoredIs (FunctionParts ts cs)))
    _ => refuse (AtKey "kind" :: rp) "\"function\", a function's parts")
readParts KWriteFunction rp v = bind (exactly rp ["callers", "kind", "paramTypes"] v) (\ms =>
  case member "kind" ms of
    Found (JString "function") =>
      bind (field rp ms "callers" (elements catalog)) (\cs =>
      bind (field rp ms "paramTypes" (elements text)) (\ts => case cs of
        [c] => StoredIs (WriteFunctionParts ts c)
        _ => refuse (AtKey "callers" :: rp) "a write function's one caller"))
    _ => refuse (AtKey "kind" :: rp) "\"function\", a write function's parts")
readParts KForeignKey rp v = bind (exactly rp ["columns", "kind", "targetColumns"] v) (\ms =>
  case member "kind" ms of
    Found (JString "foreignKey") =>
      bind (field rp ms "columns" (elements catalog)) (\cs =>
      bind (field rp ms "targetColumns" (elements catalog)) (\ts =>
      bind (pairsOf rp cs ts) (StoredIs . ForeignKeyParts)))
    _ => refuse (AtKey "kind" :: rp) "\"foreignKey\", a foreign key's parts")
readParts KSchema rp v = readNone PartlessSchema rp v
readParts KRole rp v@(JObject ms) = case member "kind" ms of
  Found (JString "nologin") => bind (exactly rp ["kind"] v) (\_ => StoredIs (RoleParts NoSessions))
  Found (JString "login") =>
    bind (exactly rp ["connections", "kind"] v) (\ms' => bind (field rp ms' "connections" limit) (StoredIs . RoleParts . LoginSessions))
  _ => refuse (AtKey "kind" :: rp) "\"nologin\" or \"login\", a role's sessions"
  where
    limit : List JsonSegment -> Json -> StoredRead ConnLimit
    limit lp (JInt n) with (1 <= n) proof p
      _ | False = refuse lp "a CONNECTION LIMIT, 1 to 2147483647"
      _ | True with (pgMaxConnLimit < n) proof q
        _ | True = refuse lp "a CONNECTION LIMIT, 1 to 2147483647"
        _ | False = StoredIs (MkConnLimit n p q)
    limit lp _ = refuse lp "an integer"
readParts KRole rp _ = refuse rp "an object"
readParts KMembership rp v = readNone PartlessMembership rp v
readParts KComposite rp v = readNone PartlessComposite rp v
readParts KIndex rp v = readNone PartlessIndex rp v
readParts KView rp v = readNone PartlessView rp v
readParts KGrant rp v = readNone PartlessGrant rp v
readParts KRlsEnable rp v = readNone PartlessRlsEnable rp v
readParts KPolicy rp v = readNone PartlessPolicy rp v

-- A grant's stored drop revokes exactly what its key grants: a column key's drop is a one-column REVOKE, so no stored
-- drop can revoke a privilege on the whole table (which would cascade over every column grant). A CONNECT grant's
-- database is named only when it runs, so no prefix identifies it: the stored object must be exactly the one its login
-- prints (its create, its revoke, its dependency on the login and its kind).
-- A key of the kind's class, as proof (a foreign key keyed as a constraint, a grant as a grant, ...).
ofClass : (c : ObjClass) -> (k : ObjKey) -> Lookup (objClass k = c)
ofClass KeySchema (SchemaKey _) = Found Refl
ofClass KeyRole (RoleKey _) = Found Refl
ofClass KeyMembership (MembershipKey _ _) = Found Refl
ofClass KeyTypeRel (TypeRelKey _) = Found Refl
ofClass KeyIndex (IndexKey _) = Found Refl
ofClass KeyConstraint (ConstraintKey _ _) = Found Refl
ofClass KeyFunction (FunctionKey _) = Found Refl
ofClass KeyGrant (GrantObjKey _) = Found Refl
ofClass KeyRlsEnable (RlsEnableKey _) = Found Refl
ofClass KeyPolicy (PolicyKey _ _) = Found Refl
ofClass _ _ = Missing

checkGrant : List JsonSegment -> StoredObject -> StoredRead StoredObject
checkGrant rp o = case o.key of
  GrantObjKey (ConnectKey l) => case parse RoleSpace (catalogText l) of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    Found (Name.LoginRole root u) =>
      let login = loginRoleRef root u
          expected = storedOf {ev = NoBodies} (DbGrant LoginRole (GrantConnect login)) in
      if expected == o then StoredIs o
        else refuse rp "the database CONNECT grant and revoke for the named login"
=======
    Found (Name.LoginRole root u) => connects (loginRoleRef root u)
    Found (Name.HubRole root) => connects (hubRoleRef root)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    Found (Name.LoginRole root u) => connects (loginRoleRef root u)
    Found (Name.HubRole root) => connects (hubRoleRef root)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    Found (Name.LoginRole root u) => connects (loginRoleRef root u)
    Found (Name.HubRole root) => connects (hubRoleRef root)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    _ => refuse (AtKey "key" :: rp) "a login role's CONNECT grant"
  GrantObjKey (UsageKey _ _) => starts "REVOKE USAGE ON SCHEMA "
  GrantObjKey (DeleteKey _ _) => starts "REVOKE DELETE ON TABLE "
  GrantObjKey (LockShareKey _ _) => starts "REVOKE SELECT ON TABLE "
  GrantObjKey (ColumnKey _ p _ _) => starts ("REVOKE " ++ privilegeText p ++ " (")
  GrantObjKey (PublicRevokeKey r) =>
    if o.drop == render (publicRevokeDrop r) then StoredIs o else refuse (AtKey "drop" :: rp) ("the grant back " ++ render (publicRevokeDrop r))
  -- an index drops in the folder's one transaction (Ddl.Drop): never CONCURRENTLY, which no transaction block runs
  IndexKey _ =>
    if isPrefixOf "DROP INDEX CONCURRENTLY " o.drop then refuse (AtKey "drop" :: rp) "a plain DROP INDEX, which a transaction runs"
      else starts "DROP INDEX "
  _ => StoredIs o
  where
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    -- the stored CONNECT of a login (a declared one's, or the watch hub's), as the install grants it
    connects : RoleRef LoginRole -> StoredRead StoredObject
    connects login =
      if storedOf {ev = NoBodies} (DbGrant LoginRole (GrantConnect login)) == o then StoredIs o
        else refuse rp "the database CONNECT grant and revoke for the named login"

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    starts : String -> StoredRead StoredObject
    starts pre = if isPrefixOf pre o.drop then StoredIs o else refuse (AtKey "drop" :: rp) ("a drop beginning " ++ pre)

-- A foreign key depends on its own table and at most one other relation, the one it references (none: itself), so
-- the plan reads its referenced table off its dependencies exactly.
checkForeignKey : List JsonSegment -> StoredObject -> StoredRead StoredObject
checkForeignKey rp o@(MkStoredObject k KForeignKey ds _ _ _ _ _ prf) =
  let own = TypeRelKey (constraintTable k prf)
      others = filter (\d => isRelation d && d /= own) ds in
  if any (== own) ds && length others <= 1 then StoredIs o
    else refuse (AtKey "deps" :: rp) "a foreign key's own table and at most one table it references"
checkForeignKey _ o = StoredIs o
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

||| Reads one stored object strictly, at the given path (the snapshot's `objects[i]`).
export
readStored : JsonPath -> Json -> StoredRead StoredObject
readStored p v =
  let rp = reverse p in
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  bind (exactly rp ["deps", "drop", "key", "kind", "parts", "statements"] v) (\ms =>
=======
  bind (exactly rp ["deps", "drop", "key", "kind", "naming", "owner", "parts", "statements"] v) (\ms =>
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  bind (exactly rp ["deps", "drop", "key", "kind", "naming", "owner", "parts", "statements"] v) (\ms =>
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  bind (exactly rp ["deps", "drop", "key", "kind", "naming", "owner", "parts", "statements"] v) (\ms =>
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  bind (exactly rp ["deps", "drop", "key", "kind", "naming", "owner", "parts", "statements"] v) (\ms =>
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  bind (field rp ms "deps" (elements readKey)) (\ds =>
  bind (field rp ms "drop" text) (\dr =>
  bind (field rp ms "key" readKey) (\k =>
  bind (field rp ms "kind" (lookupText kindOf "an object kind")) (\kd =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  bind (field rp ms "parts" readParts) (\ps =>
  bind (field rp ms "statements" (elements text)) (\ss =>
  bind (nonEmpty (AtKey "statements" :: rp) "statement" ss) (\ss1 => StoredIs (MkStoredObject k kd ds ss1 dr ps)))))))))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  bind (field rp ms "naming" readNaming) (\nm =>
  bind (field rp ms "owner" (readOwner kd)) (\ow =>
  bind (field rp ms "parts" (readParts kd)) (\ps =>
  bind (field rp ms "statements" (elements text)) (\ss =>
  bind (nonEmpty (AtKey "statements" :: rp) "statement" ss) (\ss1 => case ofClass (kindClass kd) k of
    { Found prf => bind (checkGrant rp (MkStoredObject k kd ds ss1 dr ps ow nm prf)) (checkForeignKey rp)
    ; Missing => refuse (AtKey "key" :: rp) ("a " ++ classText (kindClass kd) ++ " key, the class of a " ++ kindText kd) }))))))))))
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
