module Grizzle.Ddl.EnumCodes

-- Each enumerated type of an installation's codebook (Grizzle.Check.Codebook) is a NOT NULL domain `"<layer>"."<Enum>" AS
-- smallint` whose CHECK admits exactly its live codes (`VALUE = ANY (ARRAY[…]::int2[])`), so a retired code is
-- refused on every write.

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Desc.History
import Grizzle.Check.Codebook
import Grizzle.Ddl.Object
import Grizzle.Ddl.ConstraintName

%default total

||| An enumerated type's domain: `"<layer>"."<Enum>" AS smallint NOT NULL`, its CHECK `live` admitting exactly its live codes.
export
enumDomain : EnumCodes -> Outcome DomainObj
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
enumDomain r = case (identName r.name.schema.schemaText, identName r.name.name.userNameText, identName "live") of
  (IsIdentName l, IsIdentName n, IsIdentName tag) =>
=======
enumDomain r = case (userName r.name.schema.schemaText, userName r.name.name, userName "live") of
  (IsUserName l, IsUserName n, IsUserName tag) =>
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
enumDomain r = case (userName r.name.schema.schemaText, userName r.name.name, userName "live") of
  (IsUserName l, IsUserName n, IsUserName tag) =>
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    let codes = map (\(c, _) => ELit (LitInt (natToInteger c))) (liveHandles r)
        live = PredCheck (EEqAny EDomainValue (EArray (TyBuiltin TInt2) codes)) in
    Done (MkDomainObj (spellIn (UserSchema l) (UserRelation n)) (TyBuiltin TInt2) [MkNamedCheck (domainCheckIdent n tag) live])
  _ => Internal (MkIce InDdlEnumCodes (Unadmitted (AdmittedName (SubjectDecl (MkDeclPath DeclEnumeration r.name)))))

||| Every enumerated type's domain, in the codebook's order.
export
enumDomains : Codebook -> Outcome (List DomainObj)
enumDomains cb = gatherAll enumDomain (codebookEnums cb)

