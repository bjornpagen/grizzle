||| Exhaust directed reads between three independent installations. The oracle is set inclusion and, on explicit
||| removal, the absence of a remaining reader. Every owner offers the same name, columns, keys and policy.
module InstallationTest

import System
import Data.List
import Grizzle.Base.Prelude
import Grizzle.Encoding.Sha256
import Grizzle.Types
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Grizzle.Name
import Grizzle.Logical.Rel
import Grizzle.Desc.Interface
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.TypeSpelling
import Grizzle.Name
import Grizzle.Logical.Rel
import Grizzle.Desc.Interface
import Grizzle.Desc.Ast
import Grizzle.Desc.Encode
import Grizzle.Desc.History
import Grizzle.PgAxiom
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Check.Installation
import Grizzle.Check.Published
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
import Grizzle.Migrate.Installation

%default total

subsets : List a -> List (List a)
subsets [] = [[]]
subsets (x :: xs) = let rest = subsets xs in rest ++ map (x ::) rest

record Project where
  constructor MkProject
  principal : UserName
  policy, first, next : Digest

document : QualName
document = MkQualName (MkSchemaName "Public") "Document"

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
domain : String -> ScalarTy
domain s = TyRefinement (MkQualName (MkSchemaName s) "Score")
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- A published column: its name, its type as spelled, and its type definition's pin.
col : (n : String) -> {auto 0 named : isUserName n = True} -> TypeSpelling -> String -> PublishedColumn
col n t pin = MkPublishedColumn (Authored (userNameLit n)) t (sha256Utf8 pin)

-- A refinement named by schema `s`, spelled alike under any definition.
domain : String -> TypeSpelling
domain s = SpellRefinement (MkQualName (MkSchemaName s) "Score")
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

-- The demanded columns have a composite primary key in a different order from the canonical heading.
plain : Project -> RootName -> PublishedRelation
plain p r =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  let h = MkHeading document [MkAttribute "id" TyInt8, MkAttribute "score" (domain "Points"),
                              MkAttribute "tenant" TyInt4] Refl
  in Publish r p.principal p.policy (MkRelRef document h (neSingleton (MkNonEmpty 2 [0])))
=======
  let h = [col "id" SpellInt8 "int8", col "score" (domain "Points") "Points", col "tenant" SpellInt4 "int4"]
  in Publish r p.principal p.policy (MkPublishedRef document h (neSingleton (MkNonEmpty 2 [0])))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  let h = [col "id" SpellInt8 "int8", col "score" (domain "Points") "Points", col "tenant" SpellInt4 "int4"]
  in Publish r p.principal p.policy (MkPublishedRef document h (neSingleton (MkNonEmpty 2 [0])))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  let h = [col "id" SpellInt8 "int8", col "score" (domain "Points") "Points", col "tenant" SpellInt4 "int4"]
  in Publish r p.principal p.policy (MkPublishedRef document h (neSingleton (MkNonEmpty 2 [0])))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  let h = [col "id" SpellInt8 "int8", col "score" (domain "Points") "Points", col "tenant" SpellInt4 "int4"]
  in Publish r p.principal p.policy (MkPublishedRef document h (neSingleton (MkNonEmpty 2 [0])))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

Edge : Type
Edge = (RootName, RootName)

graph : Project -> List RootName -> List Edge -> List Edge -> List Generation
graph p owners grants reads = map one owners
  where
    one : RootName -> Generation
    one r = MkGeneration (Initial r) p.first
      [plain p c | (c, o) <- grants, r == o]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
      [readAll o (plain p c) | (c, o) <- reads, c == r]
=======
      [Reads o (plain p c) | (c, o) <- reads, c == r]
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
      [Reads o (plain p c) | (c, o) <- reads, c == r]
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      [Reads o (plain p c) | (c, o) <- reads, c == r]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      [Reads o (plain p c) | (c, o) <- reads, c == r]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

removal : Project -> List Edge -> Candidate -> RootName -> Bool
removal p reads c r = case uninstall (MkVersion r 0 p.first) c of
  Left (Unavailable who dep) => dep.publisher == r && elem (who.root, r) reads
  Left _ => False
  Right t => not (elem r (map snd reads)) &&
             length (readDependencies (after t)) == length (filter (\e => fst e /= r) reads)

checkGraph : Project -> List RootName -> List Edge -> List Edge -> Bool
checkGraph p owners grants reads = case admit (graph p owners grants reads) of
  Left (Unavailable c dep) => elem (c.root, dep.publisher) reads && not (elem (c.root, dep.publisher) grants)
  Left _ => False
  Right world =>
    let edges = readDependencies world in
    all (\r => elem r grants) reads &&
    sort (map pair edges) == sort reads && all (removal p reads world) owners
  where
    pair : ReadEdge -> Edge
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    pair edge = withReadEdge edge (\c, o, _, _, _ => (c.root, o.root))

-- The requested key refers to names. A new column before that key moves its positions. The other two axes change
-- a required attribute or key order while a second owner continues to offer the original shape.
data Score = Omitted | Same | DifferentDomain

provider : Project -> RootName -> Score -> Bool -> Bool -> Either String PublishedRelation
provider p c score more reversed =
  let attrs = (if more then [MkAttribute "extra" TyBool] else []) ++
              [MkAttribute "id" TyInt8] ++ column score ++ [MkAttribute "tenant" TyInt4]
      pos : Nat = if more then 1 else 0
      key = if reversed then MkNonEmpty pos [minus (length attrs) 1]
                        else MkNonEmpty (minus (length attrs) 1) [pos] in
  case mkHeading document attrs of
    AttributeTwice n => Left n
    HeadingOk h => Right (Publish c p.principal p.policy (MkRelRef document h (neSingleton key)))
  where
    column : Score -> List Attribute
    column Omitted = []
    column Same = [MkAttribute "score" (domain "Points")]
    column DifferentDomain = [MkAttribute "score" (domain "Percent")]
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    pair edge = withReadEdge edge (\c, o, _, _, _, _ => (c.root, o.root))

-- The requested key refers to names. A new column before that key moves its positions. The other two axes change
-- a required attribute or key order while a second owner continues to offer the original shape.
data Score = Omitted | Same | DifferentDomain | OtherDefinition

provider : Project -> RootName -> Score -> Bool -> Bool -> Either String PublishedRelation
provider p c score more reversed =
  let attrs = (if more then [col "extra" SpellBool "bool"] else []) ++
              [col "id" SpellInt8 "int8"] ++ column score ++ [col "tenant" SpellInt4 "int4"]
      pos : Nat = if more then 1 else 0
      key = if reversed then MkNonEmpty pos [minus (length attrs) 1]
                        else MkNonEmpty (minus (length attrs) 1) [pos] in
  Right (Publish c p.principal p.policy (MkPublishedRef document attrs (neSingleton key)))
  where
    column : Score -> List PublishedColumn
    column Omitted = []
    column Same = [col "score" (domain "Points") "Points"]
    column DifferentDomain = [col "score" (domain "Percent") "Percent"]
    column OtherDefinition = [col "score" (domain "Points") "Points, redefined"]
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

checkChange : Project -> RootName -> RootName -> RootName -> Score -> Bool -> Bool -> Bool
checkChange p owner reader other score more reversed =
  let original = plain p reader
      old = MkGeneration (Initial owner) p.first [original] []
      world : Generation -> List Generation
      world g = [g, MkGeneration (Initial other) p.first [original] [],
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
                 MkGeneration (Initial reader) p.first [] [readAll owner original]]
=======
                 MkGeneration (Initial reader) p.first [] [Reads owner original]]
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
                 MkGeneration (Initial reader) p.first [] [Reads owner original]]
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
                 MkGeneration (Initial reader) p.first [] [Reads owner original]]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
                 MkGeneration (Initial reader) p.first [] [Reads owner original]]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      parent = versionOf old in
  case (admit (world old), provider p reader score more reversed) of
    (Right a, Right pub) =>
      let changed = MkGeneration (Following parent) p.next [pub] [] in
      case (score, reversed, admit (world changed)) of
        (Omitted, _, Left (Incompatible _ _ _ (MissingColumn "score"))) => True
        (DifferentDomain, _, Left (Incompatible _ _ _ (ChangedType "score" from to))) =>
          from == domain "Points" && to == domain "Percent"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
        (Same, True, Left (Incompatible _ _ _ ChangedKeys)) => True
        (Same, False, Right b) => case (checkTransition a b, checkTransition b a) of
          (Right t, Left (NotAdjacent _ _)) => case readDependencies (after t) of
            [e] => withReadEdge e (\c, o, role, h, policy =>
              c.root == reader && o == versionOf changed && role == p.principal &&
              map attributeName h.attributes == ["id", "score", "tenant"] && policy == p.policy)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        (OtherDefinition, _, Left (Incompatible _ _ _ (ChangedType "score" from to))) =>
          from == domain "Points" && to == domain "Points"
        (Same, True, Left (Incompatible _ _ _ ChangedKeys)) => True
        (Same, False, Right b) => case (checkTransition a b, checkTransition b a) of
          (Right t, Left (NotAdjacent _ _)) => case readDependencies (after t) of
            [e] => withReadEdge e (\c, o, role, _, h, policy =>
              c.root == reader && o == versionOf changed && role == p.principal &&
              map (attrNameText . columnName) h == ["id", "score", "tenant"] && policy == p.policy)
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
            _ => False
          _ => False
        _ => False
    _ => False

-- At each owner, mutate a single component of authority or history. A valid projection under the other
-- consumer principal, policy or owner still cannot justify this read.
checkIdentity : Project -> RootName -> RootName -> RootName -> Bool
checkIdentity p owner reader other =
  let pub = plain p reader
      g = MkGeneration (Initial owner) p.first [pub] []
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
      requester = MkGeneration (Initial reader) p.first [] [readAll owner pub]
      approved = admit [g, requester]
      changedRole = plain ({ principal := other } p) reader
      changedPolicy = plain ({ policy := p.next } p) reader
      forged = { reads := [readAll owner (plain p other)] } requester
      local = MkGeneration (Initial reader) p.first [pub] [readAll reader pub]
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      requester = MkGeneration (Initial reader) p.first [] [Reads owner pub]
      approved = admit [g, requester]
      changedRole = plain ({ principal := other } p) reader
      changedPolicy = plain ({ policy := p.next } p) reader
      forged = { reads := [Reads owner (plain p other)] } requester
      local = MkGeneration (Initial reader) p.first [pub] [Reads reader pub]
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
      changed = { published := [changedRole] } g
      correct = versionOf g
      skipped = MkGeneration (Following ({ ordinal := S correct.ordinal } correct)) p.next [pub] []
      wrongParent = { predecessor := Following ({ contract := p.next } correct) } skipped
      later = MkGeneration (Following (versionOf requester)) p.next [] requester.reads in
    case approved of
      Left _ => False
      Right c =>
        (case admit [g, g] of
           Left (RepeatedRoot r) => r == owner
           _ => False) &&
        (case admit [{ published := [pub, pub] } g] of
           Left (RepeatedPublication v r who name) =>
             v == correct && r == reader && who == p.principal && name == document
           _ => False) &&
        (case admit [local] of
           Left (LocalRead v q) => v.root == reader && q == document
           _ => False) &&
        (case admit [changed, requester] of
           Left (Unavailable _ dep) => dep.publisher == owner
           _ => False) &&
        (case admit [{ published := [changedPolicy] } g, requester] of
           Left (Incompatible _ _ _ ChangedDefinition) => True
           _ => False) &&
        (case admit [g, forged] of
           Left (Incompatible _ _ _ WrongRecipient) => True
           _ => False) &&
        all (\x => case admit [x, requester] >>= checkTransition c of
                     Left (NotAdjacent a b) => a == correct && b == versionOf x
                     _ => False) [skipped, wrongParent] &&
        (case admit [g] >>= checkTransition c of
           Left (ImplicitRemoval r) => r == reader
           _ => False) &&
        (case admit [g, later] >>= checkTransition c of
           Right t => case (readDependencies (before t), readDependencies (after t)) of
             ([a], [b]) => publicationName a == publicationName b
             _ => False
           Left _ => False)

-- No reads or publications can reveal a missing owner here. Exhaust the independent before and after inputs
-- against the separately supplied inventory. The oracle counts occurrences for each owner.
inventories : Project -> List RootName -> Bool
inventories p owners =
  let sets = subsets owners
      lists = sets ++ [[r, r] | r <- owners] in
    all id [check prior installed fresh proposed | prior <- sets, installed <- lists,
             fresh <- lists, proposed <- lists]
  where
    countIn : RootName -> List RootName -> Nat
    countIn r rs = length (filter (== r) rs)

    check : (prior, installed, fresh, proposed : List RootName) -> Bool
    check prior installed fresh proposed =
      let required = installed ++ fresh
          exact = \r => countIn r installed == countIn r prior &&
                         countIn r required == countIn r proposed && countIn r proposed <= 1
          inv = MkInventory installed fresh in
      case admit (graph p prior [] []) of
        Left _ => False
        Right old => case checkInventory inv old (graph p proposed [] []) of
          Right done => all exact owners && null (readDependencies (after (checkedTransition done)))
          Left (RepeatedRoot r) => countIn r proposed > 1
          Left (ImplicitRemoval r) => elem r prior && not (elem r proposed)
          Left (InstalledRootsDiffer want got) => want == installed && sort got == sort prior && sort want /= sort got
          Left (TargetRootsDiffer want got) => want == required && sort got == sort proposed && sort want /= sort got
          Left _ => False

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- Build real catalogues. The publisher offers two columns, the reader binds just its key.
-- Obtain the definition from the checker, so no test holds a second spelling of the pin.
checkedPair : (0 pg : Pg19Assumed) -> Name -> Name -> Either String CheckedBundle
checkedPair pg owner reader = do
  let field = MkName "id" Refl
      title = MkName "title" Refl
      item = MkName "Item" Refl
      items = MkName "items" Refl
      visitor = MkName "visitor" Refl
      ty = TypeScalar ScalarInt4
      base = MkRelation item (DefinitionBase (neSingleton field) (WriteInsertOnly ClockOwnRows)
                            (MkNonEmpty (MkBaseAttribute field ty WritingCaller) [MkBaseAttribute title ty WritingCaller]))
      offer = MkPublication items item (MkNonEmpty field [title]) (neSingleton (MkRecipient reader visitor))
  source <- checked owner base [] [offer]
  Done (Publishes (MkNonEmpty p [])) <- pure (installationPublishes source)
    | _ => Left "publisher did not make exactly one offer"
  let fromOwner = MkImportSource owner owner items (PinnedDigest (publishedDefinition p))
      imported = MkRelation (MkName "Zone" Refl)
                    (DefinitionImported (neSingleton field) fromOwner (neSingleton (MkAttribute field ty)))
  target <- checked reader imported [MkPrincipal visitor [] [] [] [] [] [] [] []] []
  case checkBundle (MkNonEmpty source [target]) of
    Bundled b => Right b
    BundleRefused (MkNonEmpty r _) => Left (renderDoc (refusalMessage r.refusal))
    BundleIce e => Left (renderDoc (iceDoc e))
  where
    checked : Name -> RelationDesc -> List PrincipalDesc -> List PublicationDesc -> Either String CheckedInstallation
    checked root r users offers =
      let d = oneLayer (MkSchema root noNames [] [] [] [r] [] [] [] [] [] [] [] [] users [] [] offers [] [] []) in
      case (checkInstallation pg) Fresh authorsOnly (unspanned d (MkEmitMap [])) of
        Done c => Right c
        Refused (MkNonEmpty r _) => Left (renderDoc (refusalMessage r))
        Internal e => Left (renderDoc (iceDoc e))

failing "Mismatch between: source and target"
  rebind : (source, target : CheckedBundle) -> SealedGeneration source -> SealedGeneration target
  rebind source target sealed = sealed

failing "SealGeneration is private"
  unseal : SealedGeneration b -> Predecessor
  unseal (SealGeneration p _ _) = p

-- Each installation can advance independently. A third root cannot claim either side's evidence.
sealedPair : Project -> CheckedBundle -> (owner, reader, absent : RootName) -> List RootName -> Bool
sealedPair p b owner reader absent advanced =
  case (generation owner, generation reader, generation absent) of
    (Right source, Right target, Left _) => case (bundleContracts b, source.published, admit [source, target]) of
      ([bound], [offer], Right c) =>
        let h = take 1 (publishedAttributes offer)
            name = MkQualName (MkSchemaName (userNameText owner)) "items"
            requested = Publish reader (userNameLit "visitor") (contractDefinition bound)
                          (MkPublishedRef name h (neSingleton (neSingleton 0))) in
        versionOf source == expected owner && versionOf target == expected reader &&
        map (\c => (attrNameText c.columnName, c.columnType)) (publishedAttributes offer) == [("id", SpellInt4), ("title", SpellInt4)] &&
        null source.reads && null target.published &&
        target.reads == [Reads owner requested] && length (readDependencies c) == 1
      _ => False
    _ => False
  where
    generation : RootName -> Either Ice Generation
    generation r =
      let prior = if elem r advanced then Following (MkVersion r 0 p.first) else Initial r in
      map generationOfBundle (sealedGeneration b prior p.next)

    expected : RootName -> Version
    expected r = MkVersion r (if elem r advanced then 1 else 0) p.next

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
assert : String -> Bool -> IO ()
assert label True = putStrLn ("grizzle-ddl: holds: " ++ label)
assert label False = do
  putStrLn ("FAILED: " ++ label)
  exitFailure

export
checkInstallations : IO ()
checkInstallations = case (userName "QTI", userName "Metis", userName "Analytics", userName "Analyst") of
  (IsUserName q, IsUserName m, IsUserName a, IsUserName role) => do
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    let p = MkProject role (sha256Utf8 "visible") (sha256Utf8 "first") (sha256Utf8 "next")
        owners = [q, m, a]
        graphs = subsets [(c, o) | c <- owners, o <- owners, c /= o]
    assert "every simultaneous read resolves in this candidate and prevents removal of its publisher"
      (all (\grants => all (checkGraph p owners grants) graphs) graphs)
    assert "only the current QTI projection can satisfy Analytics, irrespective of Metis or a retained QTI version"
      (all id [checkChange p q a m col more rev | col <- [Omitted, Same, DifferentDomain],
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    pg <- assumePg19
    Right b <- pure ((checkedPair pg) (MkName "QTI" Refl) (MkName "Analytics" Refl))
      | Left reason => assert reason False
    let p = MkProject role (sha256Utf8 "visible") (sha256Utf8 "first") (sha256Utf8 "next")
        owners = [q, m, a]
        graphs = subsets [(c, o) | c <- owners, o <- owners, c /= o]
    assert "a checked bundle seals each member's exact projection and refuses an absent owner"
      (all (sealedPair p b q a m) (subsets owners))
    assert "every simultaneous read resolves in this candidate and prevents removal of its publisher"
      (all (\grants => all (checkGraph p owners grants) graphs) graphs)
    assert "only the current QTI projection can satisfy Analytics, irrespective of Metis or a retained QTI version"
      (all id [checkChange p q a m score more rev | score <- [Omitted, Same, DifferentDomain, OtherDefinition],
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
           more <- [False, True], rev <- [False, True]])
    assert "one owner per installation, linked successors and permission for the requesting principal"
      (all id [checkIdentity p x y z | x <- owners, y <- owners, z <- owners, x /= y, y /= z, x /= z])
    assert "the installed roots and declared additions appear exactly once, including owners without reads"
      (inventories p owners)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    putStrLn "grizzle-ddl: 4 installation checks hold"
=======
    putStrLn "grizzle-ddl: 5 installation checks hold"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    putStrLn "grizzle-ddl: 5 installation checks hold"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    putStrLn "grizzle-ddl: 5 installation checks hold"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    putStrLn "grizzle-ddl: 5 installation checks hold"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  _ => assert "valid installation and principal names" False

main : IO ()
main = checkInstallations
