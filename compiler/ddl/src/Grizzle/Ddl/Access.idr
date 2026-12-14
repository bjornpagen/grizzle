||| The publisher side of a publication (XINST): the provider projection a consumer reads, and the one grant across
||| installations. A projection is built only from Access.Published's proof for the publication's heading, so it reads
||| exactly the published columns of exactly the published relation. It is an owner-rights view
||| (Ddl.Object.ProviderViewObj, security_barrier, no security_invoker) owned by the publisher principal's own read role,
||| so that role's RLS policies hold at run time for every row a consumer reads, and a revocation in the publisher's
||| policy takes effect at once. The one grant to another installation's role is SELECT on that view's published
||| columns, built only from a projection: no grant across installations names a base table.
module Grizzle.Ddl.Access

import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Name
import Grizzle.Encoding.Sha256
import Grizzle.Sql.Ast
import Grizzle.Logical.Sql
import Grizzle.Ddl.Role
import Grizzle.Ddl.Object
import Grizzle.Access.Views
import Grizzle.Access.Published
import Grizzle.Migrate.Installation
import Grizzle.Migrate.Published

%default total

||| A read edge's published heading: its relation and exactly the published attributes.
export
edgeHeading : ReadEdge -> Heading
edgeHeading e = withReadEdge e (\_, _, _, h, _ => h)

||| Why no projection is built: the publication's binding is refused (Migrate.Published), or the holder of the
||| publisher's policy has no grizzle role (the pipeline's error: every principal has one).
public export
data ProjectionError = BindingRefused PublicationError | NoRoleOf DeclPath

||| One publication's provider view and its binding. Built only by `providerProjection`.
export
data ProviderProjection : Type where
  MkProviderProjection : ProviderViewObj -> Binding -> ProviderProjection

||| The projection of `edge`'s heading, from the publisher's proof that `holder` may read it at every row: the view
||| `SELECT <published columns> FROM <the relation's table>` at the binding's source name, owned by `holder`'s read role.
export
providerProjection : CatalogRender -> DdlRoles -> (edge : ReadEdge) -> (holder : DeclPath)
                  -> (0 ok : PublishedWithin views holder (edgeHeading edge)) -> Either ProjectionError ProviderProjection
providerProjection cat roles edge holder _ = case (bindRead edge, rolesOf roles holder) of
  (Left why, _) => Left (BindingRefused why)
  (_, Missing) => Left (NoRoleOf holder)
  (Right b, Found (owner, _)) =>
    let h = edgeHeading edge
        rel = spell (Alias 0)
        item = \a => let col = catAttribute cat a.attributeName in SelectExpr (ECol rel col) (Labelled col) in
    case h.attributes of
      [] => Left (BindingRefused (EmptyProjection h.relation))
      (a :: as) =>
        Right (MkProviderProjection
                 (MkProviderViewObj (sourceName b)
                    (MkSelectStmt False []
                       (BodySingle (MkSelectCore SelectAll (item a ::: map item as) [FromTable (catTable cat h.relation) rel]
                                      NoWhere [] NoHaving))
                       [] NoLimit NoOffset NoRowLock)
                    owner)
                 b)

||| The provider view a projection installs.
export
providerView : ProviderProjection -> ProviderViewObj
providerView (MkProviderProjection v _) = v

||| The one grant across installations: SELECT on the provider view's published columns to the consumer's reader role.
export
publishedGrant : ProviderProjection -> GrantObj ReadRole
publishedGrant (MkProviderProjection v b) = GrantSelect v.name (readColumns b) (readerRole b)
