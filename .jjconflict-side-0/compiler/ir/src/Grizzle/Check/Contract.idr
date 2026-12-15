||| A principal's contract: what a login serving it is bound to beside the programs it calls. It covers the claims the
||| principal holds (each claim's declaration, member, origin, edge path, type, and a refinement's base type) and every
||| policy it holds (relation and rows: every row, or the predicate as admitted with the claims it reads), every scope
||| rule (refinement, claim, and the mapping it reaches the refinement through, if any) and every layer it opens. A login's contract id digests it, so a policy that moves from `sub` to `org.id` changes the id even when no
||| SQL text or role name changes, and a login bound under the old policy is not the new one's.
module Grizzle.Check.Contract

import Data.List
import Data.List1
import Data.String
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.TypeSpelling
import Grizzle.Json
import Grizzle.Name
import Grizzle.Desc.Ast
import Grizzle.Desc.Spec
import Grizzle.Desc.Wire.Write
import Grizzle.Logical.Claim
import Grizzle.Roster
import Grizzle.Schema.Env
import Grizzle.Schema.Names
import Grizzle.Check.Catalogue
import Grizzle.Check.Claims
import Grizzle.Check.Access

%default total

str : String -> Json
str = JString

qual : QualName -> Json
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
qual q = JObject [("schema", str q.schema.schemaText), ("name", str q.name.userNameText)]
=======
qual q = JObject [("schema", str q.schema.schemaText), ("name", str q.name)]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
qual q = JObject [("schema", str q.schema.schemaText), ("name", str q.name)]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- A set is the wire's (setJson): its elements in the order of their canonical text, each once.

originJson : ClaimOrigin -> Json
originJson (FromToken AtPayload) = JObject [("kind", str "token"), ("at", str "payload")]
originJson (FromToken (AtClaim k)) = JObject [("kind", str "token"), ("at", str "claim"), ("claim", str k)]
originJson FromAttested = JObject [("kind", str "attested")]

||| A held claim as a contract states it: its declaration, member, origin, edge path, type and the type's base.
export
claimJson : RosterSpell r -> ClaimSpec r -> Json
claimJson sp c = JObject
  [ ("declaration", qual (claimDeclaration c)), ("member", str (claimMember c)), ("origin", originJson (claimOrigin c))
  , ("path", JArray (map str (forget (claimJsonPath c)))), ("type", str (spellingText (spellIn sp (claimType c))))
  , ("base", str (spellingText (spellIn sp (claimBase c)))) ]

rowsJson : (s : CheckedSchema) -> {0 p : Decl (envOf s) KPrincipal} -> {0 r : Decl (envOf s) KRelation} -> CheckedRows s p r -> Json
rowsJson s rows = case rowsView rows of
  AllOf => JObject [("kind", str "all")]
  Restricted _ e hs => JObject [("kind", str "where"), ("predicate", encodeExpr e), ("claims", setJson (map (str . claimMember . heldSpec s) hs))]

columnJson : (s : CheckedSchema) -> {0 r : Decl (envOf s) KRelation} -> Column s r -> Json
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
columnJson s c = str (identNameText (columnName s c))
=======
columnJson s c = str (userNameText (columnName s c))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
columnJson s c = str (userNameText (columnName s c))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

throughJson : (s : CheckedSchema) -> CheckedThrough s -> Json
throughJson _ ClaimDirect = JObject [("kind", str "claim")]
throughJson s (MappedBy m src tgt _) =
  JObject [("kind", str "mapping"), ("relation", qual (declName (envOf s) m)), ("source", columnJson s src), ("target", columnJson s tgt)]

||| The principal's contract, canonical: its claims (anonymous, or every held claim), its policies, scope rules and opened
||| layers, each a set.
export
principalContract : {s : CheckedSchema} -> CheckedPolicies s -> Decl (envOf s) KPrincipal -> Json
principalContract cp p = JObject
  [ ("principal", qual (declName (envOf s) p))
  , ("claims", case principalSlice s p of
       Anonymous => JObject [("kind", str "anonymous")]
       Authenticated hs => JObject [("kind", str "authenticated"), ("held", setJson (map (claimJson (spellerOf (rosterNames (envOf s))) . heldSpec s) (neToList hs)))])
  , ("policies", setJson (concatMap policyOf (policies cp)))
  , ("scopes", setJson (concatMap scopeOf (scopeRules cp)))
  , ("opens", setJson (concatMap openOf (openedLayers cp))) ]
  where
    policyOf : SomePolicy s -> List Json
    policyOf (MkSomePolicy q r pol) = if q == p then [JObject [("relation", qual (declName (envOf s) r)), ("rows", rowsJson s (policyRows pol))]] else []
    scopeOf : SomeScope s -> List Json
    scopeOf (MkSomeScope q sc) = if q == p
      then [JObject [ ("refinement", qual (declName (envOf s) (scopeRefinement sc))), ("claim", str (claimMember (heldSpec s (scopeClaim sc))))
                    , ("through", throughJson s (scopeThrough sc)) ]]
      else []
    openOf : Opened s -> List Json
    openOf o = if o.principal == p then [str o.layer.schemaText] else []
