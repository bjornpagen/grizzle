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
enumDomain r = case (userName r.name.schema.schemaText, userName r.name.name, userName "live") of
  (IsUserName l, IsUserName n, IsUserName tag) =>
    let codes = map (\(c, _) => ELit (LitInt (natToInteger c))) (liveHandles r)
        live = PredCheck (EEqAny EDomainValue (EArray (TyBuiltin TInt2) codes)) in
    Done (MkDomainObj (spellIn (UserSchema l) (UserRelation n)) (TyBuiltin TInt2) [MkNamedCheck (domainCheckIdent n tag) live])
  _ => Internal (MkIce ("Ddl.EnumCodes: the enumeration " ++ r.name.name ++ " reached DDL under a name the checker refuses"))

||| Every enumerated type's domain, in the codebook's order.
export
enumDomains : Codebook -> Outcome (List DomainObj)
enumDomains cb = gatherAll enumDomain (codebookEnums cb)

