||| A migration's authorization, as `grizzle migrate new` and `grizzle plan` pass it (docs/engine.md v1,
||| `authorization`): the renames, drops and fills the author states, each with its JSON path in the request, so a
||| refusal of it is located at the argument it came from. Plain data, decoded by Compile.Cli and read by
||| Migrate.Print's `authorize`.
|||
||| The shapes make the contract's forbidden states unrepresentable: a rename is of a relation or of a column within
||| one relation (`RenameTarget`), never across classes or tables; a fill names a column and holds one scalar
||| (`FillValue`). Names are the schema's own unquoted identifiers, which hold no '.', so "<schema>.<table>" and
||| "<schema>.<table>.<column>" parse unambiguously. Compile.Cli refuses at decode what the types still admit: a
||| rename whose two sides are equal, a name given twice in one member, a rename and a drop or fill of one name.
module Grizzle.Migrate.Auth

import Data.String
import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Json
import Grizzle.Refusal

%default total

||| A relation or one of its columns, by the schema's own names: what a drop names. Made only by
||| `parseQualifiedName`, so no part is empty and `qualifiedText` parses back to it.
export
record QualifiedName where
  constructor MkQualifiedName
  relation : QualName
  part     : AttributePart

export
qualifiedRelation : QualifiedName -> QualName
qualifiedRelation q = q.relation

export
qualifiedPart : QualifiedName -> AttributePart
qualifiedPart q = q.part

||| A relation's names' text, "<schema>.<table>".
export
relationText : QualName -> String
relationText r = r.schema.schemaText ++ "." ++ r.name

||| The names' text, "<schema>.<table>[.<column>]", as the author wrote it.
export
qualifiedText : QualifiedName -> String
qualifiedText q =
  relationText q.relation
    ++ (case q.part of
          WholeRelation => ""
          Attribute c   => "." ++ c)

||| Parse "<schema>.<table>" or "<schema>.<table>.<column>"; any other count of parts, or an empty part, is not a
||| name.
export
parseQualifiedName : String -> Lookup QualifiedName
parseQualifiedName s =
  case forget (split (== '.') s) of
    [sc, t]    => if sc /= "" && t /= ""
                     then Found (MkQualifiedName (MkQualName (MkSchemaName sc) t) WholeRelation) else Missing
    [sc, t, c] => if sc /= "" && t /= "" && c /= ""
                     then Found (MkQualifiedName (MkQualName (MkSchemaName sc) t) (Attribute c)) else Missing
    _          => Missing

||| What a rename binds: a relation to its new name (another schema allowed), or a column of one relation to its new
||| name within that relation.
public export
data RenameTarget : Type where
  RenameRelationTo : (from : QualName) -> (to : QualName) -> RenameTarget
  RenameColumnTo   : (relation : QualName) -> (from : String) -> (to : String) -> RenameTarget

||| The binding's two names' texts, as the author wrote them.
export
renameTexts : RenameTarget -> (String, String)
renameTexts (RenameRelationTo f t) = (relationText f, relationText t)
renameTexts (RenameColumnTo r f t) = (relationText r ++ "." ++ f, relationText r ++ "." ++ t)

public export
record RenameEntry where
  constructor MkRenameEntry
  renameAt : JsonPath
  target   : RenameTarget

||| A drop: a relation or a column the next snapshot loses, data and all.
public export
record DropEntry where
  constructor MkDropEntry
  dropAt : JsonPath
  name   : QualifiedName

||| The value an added NOT NULL column takes in the rows a table already holds, in the column type's input form.
public export
data FillValue : Type where
  FillText    : String -> FillValue
  FillInteger : Integer -> FillValue
  FillBoolean : Bool -> FillValue

public export
record FillEntry where
  constructor MkFillEntry
  fillAt   : JsonPath
  relation : QualName
  column   : String
  value    : FillValue

||| The fill's column's text, "<schema>.<table>.<column>".
export
fillColumnText : FillEntry -> String
fillColumnText f = relationText f.relation ++ "." ++ f.column

||| A migration's authorization. Every member present (empty when the author states none).
public export
record MigrationAuth where
  constructor MkMigrationAuth
  renames : List RenameEntry
  drops   : List DropEntry
  fills   : List FillEntry

||| An authorization stating nothing (every member empty).
public export
noAuthorization : MigrationAuth
noAuthorization = MkMigrationAuth [] [] []

-- Decoding the request's member

refuse : JsonPath -> RefusalKind -> Outcome a
refuse p k = Refused (MkNonEmpty (MkRefusal (InAuthorization p) k) [])

lookupMember : String -> List (String, Json) -> Lookup Json
lookupMember _ [] = Missing
lookupMember k ((n, v) :: ms) = if n == k then Found v else lookupMember k ms

||| An object holding exactly the members `names`, in any order.
exactly : JsonPath -> List String -> Json -> Outcome (List (String, Json))
exactly p names (JObject ms) =
  if length ms == length names && all (\n => isFound (lookupMember n ms)) names
     then Done ms
     else refuse p (AuthorizationMalformed ("an object with exactly the members " ++ joinBy ", " names))
exactly p names _ = refuse p (AuthorizationMalformed ("an object with exactly the members " ++ joinBy ", " names))

stringAt : JsonPath -> String -> List (String, Json) -> Outcome String
stringAt p k ms =
  case lookupMember k ms of
    Found (JString s) => Done s
    _ => refuse (p ++ [AtKey k]) (AuthorizationMalformed (k ++ " is a string"))

||| Whether a name part is spelled as a schema's own unquoted identifier: letters, digits and '_', not starting with
||| a digit (Name refuses the rest of what it does not spell).
identifierLike : String -> Bool
identifierLike s =
  case unpack s of
    [] => False
    (c :: cs) => (isAlpha c || c == '_') && all (\x => isAlphaNum x || x == '_') cs

partsLike : QualifiedName -> Bool
partsLike q =
  identifierLike q.relation.schema.schemaText && identifierLike q.relation.name
    && (case q.part of
          WholeRelation => True
          Attribute c => identifierLike c)

nameAt : JsonPath -> String -> Outcome QualifiedName
nameAt p s =
  case parseQualifiedName s of
    Found q => if partsLike q then Done q
               else refuse p (AuthorizationMalformed ("\"" ++ s ++ "\" is not <schema>.<table>[.<column>] of identifiers"))
    Missing => refuse p (AuthorizationMalformed ("\"" ++ s ++ "\" is not <schema>.<table>[.<column>]"))

arrayAt : JsonPath -> Json -> Outcome (List (JsonPath, Json))
arrayAt p (JArray xs) = Done (indexed 0 xs)
  where
    indexed : Nat -> List Json -> List (JsonPath, Json)
    indexed _ [] = []
    indexed i (x :: rest) = (p ++ [AtIndex i], x) :: indexed (S i) rest
arrayAt p _ = refuse p (AuthorizationMalformed "an array")


renameEntry : (JsonPath, Json) -> Outcome RenameEntry
renameEntry (p, j) =
  exactly p ["from", "to"] j `andThen` \ms =>
  both (stringAt p "from" ms `andThen` nameAt (p ++ [AtKey "from"]))
       (stringAt p "to" ms `andThen` nameAt (p ++ [AtKey "to"])) `andThen` \(f, t) =>
  if qualifiedText f == qualifiedText t then refuse p (RenameToItself (qualifiedText f)) else
  case (f.part, t.part) of
    (WholeRelation, WholeRelation) => Done (MkRenameEntry p (RenameRelationTo f.relation t.relation))
    (Attribute a, Attribute b) =>
      if eqQualName f.relation t.relation
         then Done (MkRenameEntry p (RenameColumnTo f.relation a b))
         else refuse p (RenameAcrossClasses (qualifiedText f) (qualifiedText t))
    _ => refuse p (RenameAcrossClasses (qualifiedText f) (qualifiedText t))

dropEntry : (JsonPath, Json) -> Outcome DropEntry
dropEntry (p, JString s) = mapOutcome (MkDropEntry p) (nameAt p s)
dropEntry (p, _) = refuse p (AuthorizationMalformed "a drop is a string")

fillValue : JsonPath -> String -> Json -> Outcome FillValue
fillValue _ _ (JString s) = Done (FillText s)
fillValue _ _ (JInt i)    = Done (FillInteger i)
fillValue _ _ (JBool b)   = Done (FillBoolean b)
fillValue p c _           = refuse p (FillNotScalar c)

fillEntry : (JsonPath, Json) -> Outcome FillEntry
fillEntry (p, j) =
  exactly p ["column", "value"] j `andThen` \ms =>
  (stringAt p "column" ms `andThen` nameAt (p ++ [AtKey "column"])) `andThen` \q =>
  case (q.part, lookupMember "value" ms) of
    (Attribute c, Found v) => mapOutcome (MkFillEntry p q.relation c) (fillValue (p ++ [AtKey "value"]) (qualifiedText q) v)
    (Attribute _, Missing) => refuse p (AuthorizationMalformed "value")
    (WholeRelation, _) => refuse (p ++ [AtKey "column"]) (AuthorizationMalformed "a fill names a column")

||| A name given twice within `names` (each with its path), the later one refused.
twice : String -> List (JsonPath, String) -> List Refusal
twice member = go []
  where
    go : List String -> List (JsonPath, String) -> List Refusal
    go _ [] = []
    go seen ((p, n) :: rest) =
      if any (== n) seen
         then MkRefusal (InAuthorization p) (AuthorizationNameTwice member n) :: go seen rest
         else go (n :: seen) rest

||| A drop names the previous snapshot's relation or column, a fill the next snapshot's column, a rename one of each
||| (its `from` the previous name, its `to` the next). They conflict when two of them name one thing in one
||| snapshot: a drop and a rename's `from`, a fill and a rename's `to`, a drop and a fill of one column, a relation
||| dropped and a column of it dropped, filled or renamed.
conflicts : MigrationAuth -> List Refusal
conflicts a =
  let froms = map (\e => fst (renameTexts e.target)) a.renames
      tos   = map (\e => snd (renameTexts e.target)) a.renames
      columnRenameRelations = concatMap (\e => case e.target of
                                                 RenameColumnTo r _ _ => [relationText r]
                                                 RenameRelationTo _ _ => []) a.renames
      droppedRelations = concatMap (\d => case qualifiedPart d.name of
                                            WholeRelation => [relationText (qualifiedRelation d.name)]
                                            Attribute _ => []) a.drops
      fillTexts = map fillColumnText a.fills
      refuse = \p, n => MkRefusal (InAuthorization p) (AuthorizationConflict n) in
  concatMap (\d => let n = qualifiedText d.name in
                   if any (== n) froms || any (== n) fillTexts
                        || (case qualifiedPart d.name of
                              Attribute _ => any (== relationText (qualifiedRelation d.name)) droppedRelations
                              WholeRelation => any (== n) columnRenameRelations)
                      then [refuse d.dropAt n] else []) a.drops
  ++ concatMap (\f => let n = fillColumnText f in
                      if any (== n) tos || any (== relationText f.relation) droppedRelations
                         then [refuse f.fillAt n] else []) a.fills

memberArray : JsonPath -> List (String, Json) -> String -> Outcome (List (JsonPath, Json))
memberArray p ms k =
  case lookupMember k ms of
    Found v => arrayAt (p ++ [AtKey k]) v
    Missing => refuse p (AuthorizationMalformed k)

||| Decode the request's `authorization` member (paths relative to it, as InAuthorization locates them): `{renames:[{from,to}], drops:[name], fills:[{column,value}]}`,
||| every member present. Refuses, each at its entry: a malformed member or name, a rename across classes or tables
||| (GZ1006), a rename to itself, a non-scalar fill (GZ1008), a name twice within one member, a name both renamed and
||| dropped or filled.
export
decodeAuthorization : Json -> Outcome MigrationAuth
decodeAuthorization j =
  let p = the JsonPath [] in
  exactly p ["renames", "drops", "fills"] j `andThen` \ms =>
  both (memberArray p ms "renames" `andThen` gatherAll renameEntry)
       (both (memberArray p ms "drops" `andThen` gatherAll dropEntry)
             (memberArray p ms "fills" `andThen` gatherAll fillEntry)) `andThen` \(rs, (ds, fs)) =>
  let a = MkMigrationAuth rs ds fs
      problems = twice "renames" (map (\e => (e.renameAt ++ [AtKey "from"], fst (renameTexts e.target))) rs)
                 ++ twice "renames" (map (\e => (e.renameAt ++ [AtKey "to"], snd (renameTexts e.target))) rs)
                 ++ twice "drops" (map (\d => (d.dropAt, qualifiedText d.name)) ds)
                 ++ twice "fills" (map (\f => (f.fillAt, fillColumnText f)) fs)
                 ++ conflicts a in
  case problems of
    [] => Done a
    (r :: more) => Refused (MkNonEmpty r more)
