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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Data.String
import Data.List1
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Decidable.Equality
import Data.String
import Data.List1
import Data.Vect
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
import Grizzle.Json
import Grizzle.Refusal
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Grizzle.Base.Collections
import Grizzle.Name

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

=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Refusal.Format
import Grizzle.Base.Collections
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.UserName
import Grizzle.Desc.Ast

%default total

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
||| A relation's names' text, "<schema>.<table>".
export
relationText : QualName -> String
relationText r = r.schema.schemaText ++ "." ++ r.name

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| The names' text, "<schema>.<table>[.<column>]", as the author wrote it.
export
qualifiedText : QualifiedName -> String
qualifiedText q =
  relationText q.relation
    ++ (case q.part of
          WholeRelation => ""
          Attribute c   => "." ++ c)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A target's names' text, "<schema>.<table>[.<column>]", as the author wrote it: the key the authorization's
||| checks compare names by.
export
targetText : AnyTarget -> String
targetText (MkTarget (RelTarget r)) = relationText r
targetText (MkTarget (AttrTarget r a)) = relationText r ++ "." ++ a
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

||| Parse "<schema>.<table>" or "<schema>.<table>.<column>"; any other count of parts, or an empty part, is not a
||| name.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
parseQualifiedName : String -> Lookup QualifiedName
parseQualifiedName s =
  case forget (split (== '.') s) of
    [sc, t]    => if sc /= "" && t /= ""
                     then Found (MkQualifiedName (MkQualName (MkSchemaName sc) t) WholeRelation) else Missing
    [sc, t, c] => if sc /= "" && t /= "" && c /= ""
                     then Found (MkQualifiedName (MkQualName (MkSchemaName sc) t) (Attribute c)) else Missing
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
parseTarget : String -> Lookup AnyTarget
parseTarget s =
  case forget (split (== '.') s) of
    [sc, t]    => if sc /= "" && t /= ""
                     then Found (MkTarget (RelTarget (MkQualName (MkSchemaName sc) t))) else Missing
    [sc, t, c] => if sc /= "" && t /= "" && c /= ""
                     then Found (MkTarget (AttrTarget (MkQualName (MkSchemaName sc) t) c)) else Missing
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
    _          => Missing

||| What a rename binds: a relation to its new name (another schema allowed), or a column of one relation to its new
||| name within that relation.
public export
data RenameTarget : Type where
  RenameRelationTo : (from : QualName) -> (to : QualName) -> RenameTarget
  RenameColumnTo   : (relation : QualName) -> (from : String) -> (to : String) -> RenameTarget

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| The binding's two names' texts, as the author wrote them.
export
renameTexts : RenameTarget -> (String, String)
renameTexts (RenameRelationTo f t) = (relationText f, relationText t)
renameTexts (RenameColumnTo r f t) = (relationText r ++ "." ++ f, relationText r ++ "." ++ t)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The binding's two names.
export
renameTargets : RenameTarget -> (AnyTarget, AnyTarget)
renameTargets (RenameRelationTo f t) = (MkTarget (RelTarget f), MkTarget (RelTarget t))
renameTargets (RenameColumnTo r f t) = (MkTarget (AttrTarget r f), MkTarget (AttrTarget r t))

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
record RenameEntry where
  constructor MkRenameEntry
  renameAt : JsonPath
  target   : RenameTarget

||| A drop: a relation or a column the next snapshot loses, data and all.
public export
record DropEntry where
  constructor MkDropEntry
  dropAt : JsonPath
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  name   : QualifiedName
=======
  name   : AnyTarget
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  name   : AnyTarget
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  name   : AnyTarget
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  name   : AnyTarget
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| The fill's column's text, "<schema>.<table>.<column>".
export
fillColumnText : FillEntry -> String
fillColumnText f = relationText f.relation ++ "." ++ f.column

||| A migration's authorization. Every member present (empty when the author states none).
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The fill's column.
export
fillTarget : FillEntry -> MigrationTarget ClassAttribute
fillTarget f = AttrTarget f.relation f.column

||| An installation's declared retirement of its committed generation (its request entry's `retirePredecessor`): none,
||| or the committed generation it retires by ordinal, so an advance whose write functions cannot serve beside the
||| committed ones accepts its own contract alone (the snapshot's window `alone`, why `breaking`).
public export
data RetireDeclaration = NoRetirement | RetiresPredecessor Nat

||| One data step of a migration, as its installation's request entry states it (`grizzle migrate new --step`, its
||| input encoded by the program's own codec, so a malformed row is refused before the engine is asked): a call of the
||| write function of the program named `program` that `principal` calls, under the principal's claims (their canonical
||| JSON, as the role's writer prints them), on `args`, each parameter in its type's text input form, in the function's
||| parameter order. A step is a call of a declared program, so it states no SQL and checks no relation whole: it takes
||| the program's own keyed locks and runs its own checks, as a served call does.
public export
record DataStep where
  constructor MkDataStep
  program   : Name
  principal : UserName
  claims    : PgText
  args      : List PgText

||| A migration's authorization. Every member present (empty when the author states none); `retires` and `steps` are the
||| drafted installation's own declaration and data steps (Compile.Cli reads them from that installation's entry).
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
record MigrationAuth where
  constructor MkMigrationAuth
  renames : List RenameEntry
  drops   : List DropEntry
  fills   : List FillEntry
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c

||| An authorization stating nothing (every member empty).
public export
noAuthorization : MigrationAuth
noAuthorization = MkMigrationAuth [] [] []
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  retires : RetireDeclaration
  steps   : List DataStep

||| An authorization stating nothing (every member empty, no retirement, no step).
public export
noAuthorization : MigrationAuth
noAuthorization = MkMigrationAuth [] [] [] NoRetirement []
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

-- Decoding the request's member

refuse : JsonPath -> RefusalKind -> Outcome a
refuse p k = Refused (MkNonEmpty (MkRefusal (InAuthorization p) k) [])

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
malformed : JsonPath -> AuthMalformed -> Outcome a
malformed p m = refuse p (AuthorizationMalformed m)

>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
malformed : JsonPath -> AuthMalformed -> Outcome a
malformed p m = refuse p (AuthorizationMalformed m)

>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
malformed : JsonPath -> AuthMalformed -> Outcome a
malformed p m = refuse p (AuthorizationMalformed m)

>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
malformed : JsonPath -> AuthMalformed -> Outcome a
malformed p m = refuse p (AuthorizationMalformed m)

>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
lookupMember : String -> List (String, Json) -> Lookup Json
lookupMember _ [] = Missing
lookupMember k ((n, v) :: ms) = if n == k then Found v else lookupMember k ms

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Each key's value among the members, in the keys' order.
valuesOf : List (String, Json) -> Vect n AuthKey -> Lookup (Vect n Json)
valuesOf _ [] = Found []
valuesOf ms (k :: ks) = case lookupMember (authKey k) ms of
  Found v => case valuesOf ms ks of
    Found vs => Found (v :: vs)
    Missing => Missing
  Missing => Missing

||| An object holding exactly its shape's members, in any order: their values, in the shape's order.
exactly : JsonPath -> (s : AuthShape) -> Json -> Outcome (Vect (length (shapeKeys s)) Json)
exactly p s (JObject ms) =
  if length ms == length (shapeKeys s)
     then case valuesOf ms (fromList (shapeKeys s)) of
            Found vs => Done vs
            Missing => malformed p (NotShape s)
     else malformed p (NotShape s)
exactly p s _ = malformed p (NotShape s)

stringAt : JsonPath -> AuthField -> Json -> Outcome String
stringAt _ _ (JString s) = Done s
stringAt p f _ = malformed (p ++ [AtKey (authKey (fieldKey f))]) (FieldNotString f)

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
||| Whether a name part is an author's name as Name spells one (letters, digits and '_', within PostgreSQL's
||| identifier length, no reserved prefix).
identifierLike : String -> Bool
identifierLike s = case userName s of
  IsUserName _    => True
  NotUserName _ _ => False

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
relationLike : QualName -> Bool
relationLike r = identifierLike r.schema.schemaText && identifierLike r.name

partsLike : AnyTarget -> Bool
partsLike (MkTarget (RelTarget r)) = relationLike r
partsLike (MkTarget (AttrTarget r c)) = relationLike r && identifierLike c

nameAt : JsonPath -> String -> Outcome AnyTarget
nameAt p s =
  case parseTarget s of
    Found q => if partsLike q then Done q else malformed p (NotIdentifiers s)
    Missing => malformed p (NotQualified s)

arrayAt : JsonPath -> AuthMember -> Json -> Outcome (List (JsonPath, Json))
arrayAt p _ (JArray xs) = Done (indexed 0 xs)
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
    indexed : Nat -> List Json -> List (JsonPath, Json)
    indexed _ [] = []
    indexed i (x :: rest) = (p ++ [AtIndex i], x) :: indexed (S i) rest
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
fillValue p c (JString s) =
  if any (== '\0') (unpack s) then refuse p (AuthorizationMalformed ("the fill of " ++ c ++ " holds NUL, which no text column stores"))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
arrayAt p m _ = malformed p (MemberNotArray m)

relationIsNotAttribute : Not (ClassRelation = ClassAttribute)
relationIsNotAttribute Refl impossible

attributeIsNotRelation : Not (ClassAttribute = ClassRelation)
attributeIsNotRelation Refl impossible

||| A rename's two names bound, or refused: to itself, across classes, or an attribute into another relation.
renameOf : JsonPath -> AnyTarget -> AnyTarget -> Outcome RenameEntry
renameOf p f@(MkTarget (RelTarget a)) (MkTarget (RelTarget b)) =
  if a == b then refuse p (RenameToItself f) else Done (MkRenameEntry p (RenameRelationTo a b))
renameOf p f@(MkTarget (AttrTarget r a)) (MkTarget (AttrTarget s b)) = case decEq r s of
  Yes Refl => if a == b then refuse p (RenameToItself f) else Done (MkRenameEntry p (RenameColumnTo r a b))
  No differ => refuse p (RenameAcrossRelations r a s b differ)
renameOf p (MkTarget f@(RelTarget _)) (MkTarget t@(AttrTarget _ _)) = refuse p (RenameAcrossClasses f t relationIsNotAttribute)
renameOf p (MkTarget f@(AttrTarget _ _)) (MkTarget t@(RelTarget _)) = refuse p (RenameAcrossClasses f t attributeIsNotRelation)

renameEntry : (JsonPath, Json) -> Outcome RenameEntry
renameEntry (p, j) =
  exactly p ShapeRename j `andThen` \vs => case vs of
    [from, to] =>
      both (stringAt p FieldFrom from `andThen` nameAt (p ++ [AtKey (authKey KeyFrom)]))
           (stringAt p FieldTo to `andThen` nameAt (p ++ [AtKey (authKey KeyTo)])) `andThen` \(f, t) =>
      renameOf p f t

dropEntry : (JsonPath, Json) -> Outcome DropEntry
dropEntry (p, JString s) = mapOutcome (MkDropEntry p) (nameAt p s)
dropEntry (p, _) = malformed p DropNotString

fillValue : JsonPath -> MigrationTarget ClassAttribute -> Json -> Outcome FillValue
fillValue p c (JString s) =
  if any (== '\0') (unpack s) then malformed p (FillHoldsNul c)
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
  else Done (FillText s)
fillValue _ _ (JInt i)    = Done (FillInteger i)
fillValue _ _ (JBool b)   = Done (FillBoolean b)
fillValue p c _           = refuse p (FillNotScalar c)

fillEntry : (JsonPath, Json) -> Outcome FillEntry
fillEntry (p, j) =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  exactly p ["column", "value"] j `andThen` \ms =>
  (stringAt p "column" ms `andThen` nameAt (p ++ [AtKey "column"])) `andThen` \q =>
  case (q.part, lookupMember "value" ms) of
    (Attribute c, Found v) => mapOutcome (MkFillEntry p q.relation c) (fillValue (p ++ [AtKey "value"]) (qualifiedText q) v)
    (Attribute _, Missing) => refuse p (AuthorizationMalformed "value")
    (WholeRelation, _) => refuse (p ++ [AtKey "column"]) (AuthorizationMalformed "a fill names a column")

||| A name given twice within `names` (each with its path), the later one refused. O(n log n).
twice : String -> List (JsonPath, String) -> List Refusal
twice member = go emptyMap
  where
    go : TotalMap String () -> List (JsonPath, String) -> List Refusal
    go _ [] = []
    go seen ((p, n) :: rest) =
      if memberMap n seen
         then MkRefusal (InAuthorization p) (AuthorizationNameTwice member n) :: go seen rest
         else go (insertMap n () seen) rest
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  exactly p ShapeFill j `andThen` \vs => case vs of
    [column, v] =>
      let at = p ++ [AtKey (authKey KeyColumn)] in
      (stringAt p FieldColumn column `andThen` nameAt at) `andThen` \q => case q of
        MkTarget (AttrTarget r c) => mapOutcome (MkFillEntry p r c) (fillValue (p ++ [AtKey "value"]) (AttrTarget r c) v)
        MkTarget (RelTarget r) => malformed at (FillOfRelation (RelTarget r))

||| The text a member's target is compared by.
memberKey : (m : AuthMember) -> AuthMemberTarget m -> String
memberKey AuthRenames t = targetText t
memberKey AuthDrops t = targetText t
memberKey AuthFills t = targetText (MkTarget t)

||| A name given twice within one member's `names` (each with its path), the later one refused. O(n log n).
twice : (m : AuthMember) -> List (JsonPath, AuthMemberTarget m) -> List Refusal
twice member = go emptyMap
  where
    go : TotalMap String () -> List (JsonPath, AuthMemberTarget member) -> List Refusal
    go _ [] = []
    go seen ((p, n) :: rest) =
      let k = memberKey member n in
      if memberMap k seen
         then MkRefusal (InAuthorization p) (AuthorizationNameTwice member n) :: go seen rest
         else go (insertMap k () seen) rest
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

setOf : List String -> TotalMap String ()
setOf xs = mapFromList (map (\x => (x, ())) xs)

||| Drops name the previous snapshot (a column by its table's previous name), fills the next, a relation rename one of
||| each, a column rename its table by the next name. Each name is carried into the space it is compared in: a
||| dropped column's table forward through the relation renames, so a column is never both dropped and filled or
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| renamed. They conflict when: a relation is both dropped and renamed; a column is dropped and renamed, or dropped
||| and filled; a filled column is a column rename's `to`; a dropped relation keeps a column dropped, renamed or
||| filled (unless another relation is renamed to its name). O(n log n) in the entries.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| renamed, and a column rename's table back to its previous name. They conflict when: a relation is both dropped and
||| renamed, or dropped while a column of it is renamed;
||| a column is dropped and renamed, or dropped and filled; a filled column is a column rename's `to`; a dropped
||| relation keeps a column dropped or filled (unless another relation is renamed to its name). O(n log n) in the
||| entries.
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
conflicts : MigrationAuth -> List Refusal
conflicts a =
  let relRenames = concatMap (\e => case e.target of
                                      RenameRelationTo f t => [(relationText f, relationText t)]
                                      RenameColumnTo _ _ _ => []) a.renames
      forward = mapFromList relRenames
      fwd = \r => case lookupMap r forward of { Found t => t; Missing => r }
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
      backward = mapFromList (map (\(f, t) => (t, f)) relRenames)
      bwd = \r => case lookupMap r backward of { Found f => f; Missing => r }
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
      backward = mapFromList (map (\(f, t) => (t, f)) relRenames)
      bwd = \r => case lookupMap r backward of { Found f => f; Missing => r }
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      backward = mapFromList (map (\(f, t) => (t, f)) relRenames)
      bwd = \r => case lookupMap r backward of { Found f => f; Missing => r }
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      backward = mapFromList (map (\(f, t) => (t, f)) relRenames)
      bwd = \r => case lookupMap r backward of { Found f => f; Missing => r }
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      relFroms = setOf (map fst relRenames)
      relTos = setOf (map snd relRenames)
      colFroms = setOf (concatMap (\e => case e.target of
                                          RenameColumnTo r f _ => [relationText r ++ "." ++ f]
                                          RenameRelationTo _ _ => []) a.renames)
      colTos = setOf (concatMap (\e => case e.target of
                                        RenameColumnTo r _ t => [relationText r ++ "." ++ t]
                                        RenameRelationTo _ _ => []) a.renames)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
      colRenameTables = setOf (concatMap (\e => case e.target of
                                                 RenameColumnTo r _ _ => [relationText r]
                                                 RenameRelationTo _ _ => []) a.renames)
      droppedRels = setOf (concatMap (\d => case qualifiedPart d.name of
                                              WholeRelation => [relationText (qualifiedRelation d.name)]
                                              Attribute _ => []) a.drops)
      droppedCols = setOf (concatMap (\d => case qualifiedPart d.name of
                                              Attribute c => [fwd (relationText (qualifiedRelation d.name)) ++ "." ++ c]
                                              WholeRelation => []) a.drops)
      goneUnderName = \r => memberMap r droppedRels && not (memberMap r relTos)
      refuse = \p, n => MkRefusal (InAuthorization p) (AuthorizationConflict n) in
  concatMap (\d => let n = qualifiedText d.name
                       rel = relationText (qualifiedRelation d.name) in
                   case qualifiedPart d.name of
                     WholeRelation =>
                       if memberMap rel relFroms || memberMap rel colRenameTables then [refuse d.dropAt n] else []
                     Attribute c =>
                       let next = fwd rel ++ "." ++ c in
                       if memberMap next colFroms || memberMap rel droppedRels then [refuse d.dropAt n] else []) a.drops
  ++ concatMap (\f => let n = fillColumnText f in
                      if memberMap n colTos || memberMap n droppedCols || goneUnderName (relationText f.relation)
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      -- The previous names of the tables a column rename names by their next: a dropped relation is a previous name.
      colRenameTables = setOf (concatMap (\e => case e.target of
                                                 RenameColumnTo r _ _ => [bwd (relationText r)]
                                                 RenameRelationTo _ _ => []) a.renames)
      droppedRels = setOf (concatMap (\d => case d.name of
                                              MkTarget (RelTarget r) => [relationText r]
                                              MkTarget (AttrTarget _ _) => []) a.drops)
      droppedCols = setOf (concatMap (\d => case d.name of
                                              MkTarget (AttrTarget r c) => [fwd (relationText r) ++ "." ++ c]
                                              MkTarget (RelTarget _) => []) a.drops)
      goneUnderName = \r => memberMap r droppedRels && not (memberMap r relTos)
      refuse = \p, c => MkRefusal (InAuthorization p) (AuthorizationConflict c) in
  concatMap (\d => case d.name of
                     MkTarget (RelTarget r) =>
                       let rel = relationText r in
                       if memberMap rel relFroms then [refuse d.dropAt (RenamedAndDropped d.name)]
                       else if memberMap rel colRenameTables then [refuse d.dropAt (DroppedWithAttributeRenamed (RelTarget r))]
                       else []
                     MkTarget (AttrTarget r c) =>
                       let rel = relationText r in
                       if memberMap (fwd rel ++ "." ++ c) colFroms then [refuse d.dropAt (RenamedAndDropped d.name)]
                       else if memberMap rel droppedRels then [refuse d.dropAt (WithinDropped (AttrTarget r c))]
                       else []) a.drops
  ++ concatMap (\f => let n = targetText (MkTarget (fillTarget f)) in
                      if memberMap n colTos then [refuse f.fillAt (RenamedAndFilled (fillTarget f))]
                      else if memberMap n droppedCols then [refuse f.fillAt (DroppedAndFilled (fillTarget f))]
                      else if goneUnderName (relationText f.relation) then [refuse f.fillAt (WithinDropped (fillTarget f))]
                      else []) a.fills

||| Decode the request's `authorization` member (paths relative to it, as InAuthorization locates them): `{renames:[{from,to}], drops:[name], fills:[{column,value}]}`,
||| every member present. Refuses, each at its entry: a malformed member or name, a rename across classes (GZ1006) or
||| relations (GZ1014), a rename to itself, a non-scalar fill (GZ1008), a name twice within one member, a name both
||| renamed and dropped or filled.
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
decodeAuthorization : Json -> Outcome MigrationAuth
decodeAuthorization j =
  let p = the JsonPath [] in
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  exactly p ShapeAuthorization j `andThen` \vs => case vs of
    [renames, drops, fills] =>
      both (arrayAt (p ++ [AtKey (authKey KeyRenames)]) AuthRenames renames `andThen` gatherAll renameEntry)
           (both (arrayAt (p ++ [AtKey (authKey KeyDrops)]) AuthDrops drops `andThen` gatherAll dropEntry)
                 (arrayAt (p ++ [AtKey (authKey KeyFills)]) AuthFills fills `andThen` gatherAll fillEntry)) `andThen` \(rs, (ds, fs)) =>
      let a = MkMigrationAuth rs ds fs NoRetirement []
          problems = twice AuthRenames (map (\e => (e.renameAt ++ [AtKey "from"], fst (renameTargets e.target))) rs)
                     ++ twice AuthRenames (map (\e => (e.renameAt ++ [AtKey "to"], snd (renameTargets e.target))) rs)
                     ++ twice AuthDrops (map (\d => (d.dropAt, d.name)) ds)
                     ++ twice AuthFills (map (\f => (f.fillAt, fillTarget f)) fs)
                     ++ conflicts a in
      case problems of
        [] => Done a
        (r :: more) => Refused (MkNonEmpty r more)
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
