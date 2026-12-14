||| Bind a checked cross-installation read to a projection in each owner's private schema.
||| The provider controls the source projection. The consumer's invoker view has a real PostgreSQL
||| dependency on exactly the columns its program uses. No grant touches a base relation.
module Grizzle.Migrate.Published

import Grizzle.PgAxiom
import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Encoding.Sha256
import Grizzle.Name
import Grizzle.Refusal
import Grizzle.Sql.Ast
import Grizzle.Ddl.Role
import Grizzle.Ddl.Object
import Grizzle.Migrate.Installation

%default total

public export
data PublicationError
  = EmptyProjection QualName
  | InvalidColumn QualName String NameFault
  | InvalidSpelling Obj
  | ConflictingNames Obj Obj

column : QualName -> Attribute -> Either PublicationError Obj
column rel a = case userName a.attributeName of
  IsUserName u          => Right (UserColumn u)
  NotUserName text why => Left (InvalidColumn rel text why)

projection : Heading -> Either PublicationError (NonEmpty Obj)
projection (MkHeading q [] _) = Left (EmptyProjection q)
projection (MkHeading q (a :: rest) _) =
  MkNonEmpty <$> column q a <*> traverse (column q) rest

||| The same digest in two different schemas identifies the two ends of one dependency.
||| A changed projection, permission or provider contract cannot retarget a live view where it stands.
export
data Binding : Type where
  Bound : QualIdent -> QualIdent -> RoleRef ReadRole -> NonEmpty SqlIdent -> Binding

export
sourceName : Binding -> QualIdent
sourceName (Bound n _ _ _) = n

export
importName : Binding -> QualIdent
importName (Bound _ n _ _) = n

export
readerRole : Binding -> RoleRef ReadRole
readerRole (Bound _ _ r _) = r

export
readColumns : Binding -> NonEmpty SqlIdent
readColumns (Bound _ _ _ cs) = cs

export
bindRead : (0 ax : Holds AxNameDataLen) -> ReadEdge -> Either PublicationError Binding
bindRead ax edge = withReadEdge edge $ \consumer, publisher, principal, h, _ => do
  columns <- projection h
  let owner = InternalsSchema publisher.root
      localSchema = InternalsSchema consumer.root
      reader = Grizzle.Name.ReadRole consumer.root principal
      relation = Content StoredTable (publicationName edge)
  case checkNames ax (owner :: localSchema :: reader :: relation :: neToList columns) of
    NameTooLong o => Left (InvalidSpelling o)
    NameUnreadable o => Left (InvalidSpelling o)
    NamesCollide a b => Left (ConflictingNames a b)
    NamesOk _ =>
      Right (Bound (spellIn owner relation) (spellIn localSchema relation)
                   (roleRef (MkRoleObj (spell reader) ReadRole)) (neMap spell columns))

||| An explicit projection prevents a later publisher column from widening this query's result.
export
importView : Binding -> ViewObj
importView b =
  let rel = spell (Alias 0)
      item = \col => SelectExpr (ECol rel col) (Labelled col)
      MkNonEmpty first rest = (readColumns b)
      body = MkSelectCore SelectAll (item first ::: map item rest)
                          [FromTable (sourceName b) rel] NoWhere [] NoHaving in
      MkViewObj (importName b) (MkSelectStmt [] (BodySingle body) [] NoLimit NoOffset)

||| The source grants belong in the publisher's snapshot. The consuming role has no write privilege.
export
sourceGrants : Binding -> NonEmpty (GrantObj ReadRole)
sourceGrants b = neMap (\c => GrantSelect (sourceName b) c (readerRole b)) (readColumns b)

export
importGrants : Binding -> NonEmpty (GrantObj ReadRole)
importGrants b = neMap (\c => GrantSelect (importName b) c (readerRole b)) (readColumns b)

||| Repeated references in a join share one installed view. Each distinct binding remains a separate object.
export
bindings : (0 ax : Holds AxNameDataLen) -> Candidate -> Either PublicationError (List Binding)
bindings ax target = do
  byName <- foldlM add emptyMap (readDependencies target)
  Right (map snd (mapToList byName))
  where
    add : TotalMap QualIdent Binding -> ReadEdge -> Either PublicationError (TotalMap QualIdent Binding)
    add installed edge = do
      b <- bindRead ax edge
      Right (insertMap (importName b) b installed)
