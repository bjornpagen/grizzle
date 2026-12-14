module Grizzle.Ddl.CodecRead

-- Reads a stored object back from the snapshot's canonical JSON, strictly: each node holds exactly its members, every
-- closed sum's text is one of its own, a table has columns, an object has statements. The path is kept reversed
-- (each segment consed) and turned around only when a node is refused.

import Data.List
import Data.String
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Json
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Ddl.Role
import Grizzle.Ddl.Object
import Grizzle.Ddl.Key
import Grizzle.Ddl.Codec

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
  bind (field rp ms "parts" (elements text)) (\ps => case c of
    -- A grant's key is one of GrantKey's four shapes exactly: a grouped or table-wide SELECT, INSERT or UPDATE key
    -- (whose REVOKE would cascade over the table's column grants) is none of them.
    KeyGrant => case readGrantKey ps of
      Found _ => StoredIs (MkObjKey c ps)
      Missing => refuse (AtKey "parts" :: rp) "a grant key: CONNECT for a login, USAGE on a schema, DELETE on a table, or one privilege on one column"
    _ => StoredIs (MkObjKey c ps))))

readPart : List JsonSegment -> Json -> StoredRead StoredPart
readPart rp v =
  bind (exactly rp ["definition", "name"] v) (\ms =>
  bind (field rp ms "definition" text) (\d => bind (field rp ms "name" text) (\n => StoredIs (MkStoredPart n d))))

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
  bind (field rp ms "fill" readFill) (\f => bind (field rp ms "name" text) (\n =>
  bind (field rp ms "notNull" text) (\nn => bind (field rp ms "type" text) (\t => StoredIs (MkStoredColumn n t nn f))))))

readConstraint : List JsonSegment -> Json -> StoredRead StoredConstraint
readConstraint rp v@(JObject ms) = case member "kind" ms of
  Found (JString "unique") => plain UniqueConstraint
  Found (JString "check")  => plain CheckConstraint
  Found (JString "refinement") =>
    bind (exactly rp ["column", "definition", "kind", "name"] v) (\ms' =>
    bind (field rp ms' "column" text) (\c => part ms' (RefinementConstraint c)))
  _ => refuse (AtKey "kind" :: rp) "\"unique\", \"check\" or \"refinement\""
  where
    part : Members -> ConstraintKind -> StoredRead StoredConstraint
    part ms' k = bind (field rp ms' "definition" text) (\d =>
                 bind (field rp ms' "name" text) (\n => StoredIs (MkStoredConstraint k (MkStoredPart n d))))
    plain : ConstraintKind -> StoredRead StoredConstraint
    plain k = bind (exactly rp ["definition", "kind", "name"] v) (\ms' => part ms' k)
readConstraint rp _ = refuse rp "an object"

readOwner : List JsonSegment -> Json -> StoredRead StoredOwner
readOwner rp v@(JObject ms) = case member "kind" ms of
  Found (JString "own") => bind (exactly rp ["kind"] v) (\_ => StoredIs OwnObject)
  Found (JString "ownedBy") => bind (exactly rp ["key", "kind"] v) (\ms' => bind (field rp ms' "key" readKey) (StoredIs . OwnedBy))
  _ => refuse (AtKey "kind" :: rp) "\"own\" or \"ownedBy\""
readOwner rp _ = refuse rp "an object"

readNaming : List JsonSegment -> Json -> StoredRead StoredNaming
readNaming _ (JString "author") = StoredIs AuthorNamed
readNaming _ (JString "content") = StoredIs ContentNamed
readNaming rp _ = refuse rp "\"author\" or \"content\""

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

-- A grant's stored drop revokes exactly what its key grants: a column key's drop is a one-column REVOKE, so no stored
-- drop can revoke a privilege on the whole table (which would cascade over every column grant). A CONNECT grant's
-- database is named only when it runs, so no prefix identifies it: the stored object must be exactly the one its login
-- prints (its create, its revoke, its dependency on the login and its kind).
checkGrant : List JsonSegment -> StoredObject -> StoredRead StoredObject
checkGrant rp o = case o.key of
  MkObjKey KeyGrant ps => case readGrantKey ps of
    Found (ConnectKey r) =>
      let expected = storedOf {lockEv = \_, _ => ()} (DbGrant LoginRole (GrantConnect r)) in
      if printJson (storedJson expected) == printJson (storedJson o) then StoredIs o
        else refuse rp "the database CONNECT grant and revoke for the named login"
    Found (UsageKey _ _) => starts "REVOKE USAGE ON SCHEMA "
    Found (DeleteKey _ _ _) => starts "REVOKE DELETE ON TABLE "
    Found (ColumnKey _ p _ _ _) => starts ("REVOKE " ++ privilegeText p ++ " (")
    Missing => refuse (AtKey "key" :: rp) "a grant key"
  _ => StoredIs o
  where
    starts : String -> StoredRead StoredObject
    starts pre = if isPrefixOf pre o.drop then StoredIs o else refuse (AtKey "drop" :: rp) ("a drop beginning " ++ pre)

||| Reads one stored object strictly, at the given path (the snapshot's `objects[i]`).
export
readStored : JsonPath -> Json -> StoredRead StoredObject
readStored p v =
  let rp = reverse p in
  bind (exactly rp ["deps", "drop", "key", "kind", "naming", "owner", "parts", "statements"] v) (\ms =>
  bind (field rp ms "deps" (elements readKey)) (\ds =>
  bind (field rp ms "drop" text) (\dr =>
  bind (field rp ms "key" readKey) (\k =>
  bind (field rp ms "kind" (lookupText kindOf "an object kind")) (\kd =>
  bind (field rp ms "naming" readNaming) (\nm =>
  bind (field rp ms "owner" readOwner) (\ow =>
  bind (field rp ms "parts" readParts) (\ps =>
  bind (field rp ms "statements" (elements text)) (\ss =>
  bind (nonEmpty (AtKey "statements" :: rp) "statement" ss) (\ss1 => checkGrant rp (MkStoredObject k kd ds ss1 dr ps ow nm)))))))))))
