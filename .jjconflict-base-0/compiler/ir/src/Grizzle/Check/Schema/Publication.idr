||| A publication's identity: the digest of its canonical definition, which names everything a recipient's read depends
||| on (Neon publish-1, verdict 6): the publisher's root, the publication's qualified name, its source relation as the
||| description writes it, the projected heading at its exact domains and the projected keys. A change to any of them
||| changes the digest, so a recipient bound to one definition never reads another under the same name.
module Grizzle.Check.Schema.Publication

import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Json
import Grizzle.Name
import Grizzle.Encoding.Sha256
import Grizzle.Desc.Ast
import Grizzle.Desc.Spec
import Grizzle.Desc.Encode
import Grizzle.Desc.Wire.Knot
import Grizzle.Desc.Wire.Spec
import Grizzle.Desc.Wire.Write
import Grizzle.Check.Schema.Derived

%default total

||| The domain of a publication's digest.
publicationDomain : DigestDomain
publicationDomain = digestDomain "grizzle.publication.v1" Refl

||| The attributes of a relation's description a projection names, each with its type, in the description's order.
export
projectedHeading : RelationDesc -> List Name -> List AttributeDesc
projectedHeading r ns = filter (\a => any (\n => n.text == a.name.text) ns) heading
  where
    heading : List AttributeDesc
    heading = case r.definition of
      DefinitionBase _ _ attrs => map (\a => MkAttribute a.name a.type) (neToList attrs)
      DefinitionDerived _ hd _ _ => neToList hd
      DefinitionImported _ _ hd => neToList hd

||| A declaration from the same catalogue that checked the column, indexed by the kind it resolved.
public export
data PublishedDomain : DeclKind -> Type where
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  Refined : SchemaName -> RefinementDesc -> PublishedDomain DeclRefinement
  Enumerated : SchemaName -> EnumerationDesc -> PublishedDomain DeclEnumeration
  Summed : SchemaName -> SumTypeDesc -> PublishedDomain DeclSum
=======
  Refined : RefinementDesc -> PublishedDomain DeclRefinement
  Enumerated : EnumerationDesc -> PublishedDomain DeclEnumeration
  Summed : SumTypeDesc -> PublishedDomain DeclSum
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  Refined : RefinementDesc -> PublishedDomain DeclRefinement
  Enumerated : EnumerationDesc -> PublishedDomain DeclEnumeration
  Summed : SumTypeDesc -> PublishedDomain DeclSum
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  Refined : RefinementDesc -> PublishedDomain DeclRefinement
  Enumerated : EnumerationDesc -> PublishedDomain DeclEnumeration
  Summed : SumTypeDesc -> PublishedDomain DeclSum
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

Need : Type
Need = (DeclKind, String)

needs : TypeDesc -> List Need
needs (TypeRefinement n) = [(DeclRefinement, n.text)]
needs (TypeEnum n _) = [(DeclEnumeration, n.text)]
needs (TypeSet n) = [(DeclEnumeration, n.text)]
needs (TypeSum n) = [(DeclSum, n.text)]
needs (TypeRange t) = needs t
needs (TypeScalar _) = []
needs (TypeNumeric _) = []
needs (TypeText _ _) = []
needs (TypeVector _) = []
needs (TypeBytea _ _) = []
needs (TypeSearch _) = []
needs (TypePattern _) = []
needs TypeInferred = []

depends : PublishedDomain k -> List Need
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
depends (Refined _ r) = needs r.base ++ concatMap needs (checkTypes r.check)
depends (Enumerated _ _) = []
depends (Summed _ s) = concatMap (\a => concatMap (needs . (.type)) a.attributes ++
                                        concatMap needs (checkTypes a.check)) (neToList s.arms)

canonical : PublishedDomain k -> Json
canonical (Refined s r) = JArray [JString s.schemaText, encodeOut encodeKnot (SObj refinementObj) r]
canonical (Enumerated s e) = JArray [JString s.schemaText, encodeOut encodeKnot (SObj enumerationObj) e]
canonical (Summed s u) = JArray [JString s.schemaText, encodeOut encodeKnot (SObj sumTypeObj) u]
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
depends (Refined r) = needs r.base ++ concatMap needs (checkTypes r.check)
depends (Enumerated _) = []
depends (Summed s) = concatMap (\a => concatMap (needs . (.type)) a.attributes ++
                                        concatMap needs (checkTypes a.check)) (neToList s.arms)

canonical : PublishedDomain k -> Json
canonical (Refined r) = encodeOut encodeKnot (SObj refinementObj) r
canonical (Enumerated e) = encodeOut encodeKnot (SObj enumerationObj) e
canonical (Summed u) = encodeOut encodeKnot (SObj sumTypeObj) u
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| The declaration count bounds distinct visits, including cycles. A missing dependency never shortens a pin.
closure : ((k : DeclKind) -> String -> Lookup (PublishedDomain k)) ->
          Nat -> List Need -> TotalMap Need Json -> Lookup (List Json)
closure _ _ [] seen = Found (map snd (mapToList seen))
closure resolve left (d@(k, n) :: ds) seen =
  if memberMap d seen then closure resolve left ds seen else case left of
    Z => Missing
    S remaining => case resolve k n of
      Missing => Missing
      Found dom => closure resolve remaining (depends dom ++ ds)
                     (insertMap d (JArray [JString (declKindText k), canonical dom]) seen)

||| A projection with no named domains keeps its original digest. Otherwise include each reachable definition once,
||| ordered by kind and name independently of catalogue slot numbers.
export
publicationDigest : ((k : DeclKind) -> String -> Lookup (PublishedDomain k)) -> Nat ->
                    RootName -> QualName -> RelationDesc -> List AttributeDesc -> List (List Nat) -> Lookup Digest
publicationDigest resolve count publisher q source heading keys =
  case closure resolve count (concatMap (needs . (.type)) heading) emptyMap of
    Missing => Missing
    Found [] => Found (jsonDigest publicationDomain body)
    Found domains => Found (jsonDigest (digestDomain "grizzle.publication.v2" Refl)
                            (JObject [("definition", body), ("domains", JArray domains)]))
  where
    body : Json
    body = JObject
      [ ("publisher", JString (userNameText publisher))
      , ("publication", JObject [("schema", JString q.schema.schemaText), ("name", JString q.name)])
      , ("source", relationJson source)
      , ("heading", JArray (map encodeAttribute heading))
      , ("keys", JArray (map (\k => JArray (map (JInt . natToInteger) k)) keys)) ]

-- The domain of a column type's pin.
domainPinDomain : DigestDomain
domainPinDomain = digestDomain "grizzle.domain.v1" Refl

||| A declared domain's pin: the digest of its own definition and every definition it reaches, each once, as its
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| catalogue's descriptions write them (its layer, its members, its base, its check). Two installations' types of one
||| spelling are one type exactly when their pins agree, so an enumeration of one name and other members, or a
||| refinement of one name and another base or check, is another type across installations.
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| catalogue's descriptions write them (its name, its members, its base, its check), never the layer that lists it.
||| Two installations' types of one spelling are one type exactly when their pins agree, so an enumeration of one name
||| and other members, or a refinement of one name and another base or check, is another type across installations,
||| and one declaration both sides read (a publisher's refinement its importer's heading names) is one type, whichever
||| layer of each installation lists it.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export
domainPin : ((k : DeclKind) -> String -> Lookup (PublishedDomain k)) -> Nat -> (k : DeclKind) -> PublishedDomain k -> Lookup Digest
domainPin resolve count k dom =
  mapLookup (\js => jsonDigest domainPinDomain (JArray (JArray [JString (declKindText k), canonical dom] :: js)))
    (closure resolve count (depends dom) emptyMap)

||| A built-in type's pin: its spelling alone, which is its whole definition.
export
builtinPin : String -> Digest
builtinPin spelled = jsonDigest domainPinDomain (JString spelled)
