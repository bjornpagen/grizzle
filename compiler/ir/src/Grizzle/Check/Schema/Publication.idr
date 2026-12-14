||| A publication's identity: the digest of its canonical definition, which names everything a recipient's read depends
||| on (Neon publish-1, verdict 6): the publisher's root, the publication's qualified name, its source relation as the
||| description writes it, the projected heading at its exact domains and the projected keys. A change to any of them
||| changes the digest, so a recipient bound to one definition never reads another under the same name.
module Grizzle.Check.Schema.Publication

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Json
import Grizzle.Name
import Grizzle.Encoding.Sha256
import Grizzle.Desc.Ast
import Grizzle.Desc.Spec
import Grizzle.Desc.Encode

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
      DefinitionDerived _ hd _ => neToList hd
      DefinitionImported _ _ hd => neToList hd

||| The digest of a publication's definition: its publisher's root, its qualified name, its source relation, its
||| projected heading (each attribute with its type, in the source's heading order) and its projected keys (each key's
||| positions in the projected heading, in the key's order, the keys in the source's order).
export
publicationDigest : (publisher : RootName) -> (publication : QualName) -> (source : RelationDesc)
                 -> (heading : List AttributeDesc) -> (keys : List (List Nat)) -> Digest
publicationDigest publisher q source heading keys =
  jsonDigest publicationDomain $ JObject
    [ ("publisher", JString (userNameText publisher))
    , ("publication", JObject [("schema", JString q.schema.schemaText), ("name", JString q.name)])
    , ("source", relationJson source)
    , ("heading", JArray (map encodeAttribute heading))
    , ("keys", JArray (map (\k => JArray (map (JInt . natToInteger) k)) keys)) ]
