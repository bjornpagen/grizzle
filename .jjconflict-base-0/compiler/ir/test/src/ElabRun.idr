||| The elaborator is the one typing of a program's terms (Logical.Build): the e2e fixture's query (Web.itemsByTag),
||| and edits of its one selection conjunct and its one binding, each run through the checker and the elaborator,
||| each answer checked: admitted, or refused at the term's node with the refusal the type makes.
module ElabRun

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.PgAxiom
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.PgAxiom
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.PgAxiom
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.PgAxiom
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Data.List
import Data.String
import System.File
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Desc.Ast
import Grizzle.Desc.Decode
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Grizzle.Check.Schema
import Grizzle.Check.Program
import Grizzle.Check.Access
import Grizzle.Logical.Build
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Json
import Grizzle.Check.Schema
import Grizzle.Check.Program
import Grizzle.Logical.Arm
import Grizzle.Check.Access
import Grizzle.Logical.Build
import Grizzle.Check.Installation
import Grizzle.Desc.History
import Grizzle.Logical.Typing
import Grizzle.UserName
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

%default total

-- The fixture's selection conjunct as the canonical description writes it.
conjunct : String
conjunct = "{\"kind\":\"compare\",\"left\":{\"atom\":0,\"attribute\":\"tag\",\"kind\":\"attribute\"},\"op\":\"eq\",\"right\":{\"kind\":\"param\",\"name\":\"tag\"}}"

-- The text with its first occurrence of `old` replaced (the whole text when there is none).
replaceFirst : String -> String -> String -> String
replaceFirst old new s = pack (go (unpack s))
  where
    pre : List Char
    pre = unpack old
    go : List Char -> List Char
    go [] = []
    go cs@(c :: rest) = if isPrefixOf pre cs then unpack new ++ drop (length pre) cs else c :: go rest

-- What the checker and the elaborator answer: admitted, or each refusal as its path and message.
data Answer = Admitted | RefusedWith (List (JsonPath, String)) | Failed String

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
answer : String -> Answer
answer text = case decodeInputBytes (bytesFromUtf8 text) of
  NotDecoded _ => Failed "the description does not decode"
  Decoded i => case checkSchema i.description of
    Refused rs => RefusedWith (shown rs)
    Internal _ => Failed "the schema check failed internally"
    Done cs => case (checkPolicies cs, admitPrograms cs) of
      (Done cp, Done ap) => case checkBindings cp ap of
        Done cb => case buildLogical cs cp ap cb of
          Done _ => Admitted
          Refused rs => RefusedWith (shown rs)
          Internal (MkIce m) => Failed m
        _ => Failed "the bindings were refused"
      (_, Refused rs) => RefusedWith (shown rs)
      _ => Failed "the policies were refused"
  where
    shown : NonEmpty Refusal -> List (JsonPath, String)
    shown rs = map (\r => case r of
      MkRefusal (InDescription p) _ => (p, formatRefusal r)
      MkRefusal _ _ => ([], formatRefusal r)) (neToList rs)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
answer : (0 pg : Pg19Assumed) -> String -> Answer
answer pg text = case decodeInputBytes (bytesFromUtf8 text) of
  NotDecoded u => Failed ("the description does not decode: " ++ u.message ++ " at " ++ printJsonPath u.path)
  Decoded i => case (checkSchema pg) i of
    Refused rs => RefusedWith (shown rs)
    Internal _ => Failed "the schema check failed internally"
    Done _ => case checkInstallation pg Fresh authorsOnly i of
      Done _ => Admitted
      Refused rs => RefusedWith (shown rs)
      Internal m => Failed (renderDoc (iceDoc m))
  where
    shown : NonEmpty Refusal -> List (JsonPath, String)
    shown rs = map (\r => case r of
      MkRefusal (InDescription p) _ => (p, renderDoc (refusalMessage r))
      MkRefusal _ _ => ([], renderDoc (refusalMessage r))) (neToList rs)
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

selection : JsonPath
selection = [AtKey "schemas", AtIndex 0, AtKey "queries", AtIndex 0, AtKey "body", AtKey "arms", AtIndex 0,
             AtKey "selection", AtIndex 0]

-- The fixture's one binding (Item.id to Tag.item) as the canonical description writes it.
binding : String
binding = "{\"attribute\":\"id\",\"value\":{\"atom\":0,\"attribute\":\"item\",\"kind\":\"attribute\"}}"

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
-- Item's attributes as the canonical description opens them, and the same with an attribute `at` of the given type
-- written as the transaction time put first (`at` sorts before `id`).
itemAttributes : String
itemAttributes = "\"definition\":{\"attributes\":[{\"name\":\"id\""

transactionTimeAt : String -> String
transactionTimeAt ty =
  "\"definition\":{\"attributes\":[{\"name\":\"at\",\"type\":" ++ ty ++ ",\"writing\":{\"kind\":\"transactionTime\"}},{\"name\":\"id\""

-- The fixture's selection conjunct replaced by a semijoin of Item binding `attribute` to the tag's item.
semijoinOn : String -> String
semijoinOn attribute = "{\"bindings\":[{\"attribute\":\"" ++ attribute ++ "\",\"value\":{\"atom\":0,\"attribute\":\"item\",\"kind\":\"attribute\"}}],\"kind\":\"semijoin\",\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}"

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
record Case where
  constructor MkCase
  label : String
  -- the fixture's text it replaces, and the text it puts there
  replaced : String
  replacement : String
  -- Admitted, or the one refusal's path and a text its message holds
  expected : Lookup (JsonPath, String)

cases : List Case
cases =
  [ MkCase "the fixture: an equality of a text attribute and a text parameter" conjunct conjunct Missing
  , MkCase "an ordering of a text attribute and a text parameter (ordered under C.UTF-8)" conjunct
      (replaceFirst "\"op\":\"eq\"" "\"op\":\"lt\"" conjunct) Missing
  , MkCase "an attribute its atom lacks" conjunct
      (replaceFirst "\"attribute\":\"tag\"" "\"attribute\":\"tagz\"" conjunct)
      (Found (selection ++ [AtKey "left"], "tagz"))
  , MkCase "a parameter the query does not declare" conjunct
      (replaceFirst "\"name\":\"tag\"" "\"name\":\"other\"" conjunct)
      (Found (selection ++ [AtKey "right"], "other"))
  , MkCase "a comparison of a text and an ItemId" conjunct
      (replaceFirst "{\"kind\":\"param\",\"name\":\"tag\"}" "{\"atom\":1,\"attribute\":\"id\",\"kind\":\"attribute\"}" conjunct)
      (Found (selection, "a comparison of two types"))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  , MkCase "an ordering of a refinement type (compared at its base, not here)" conjunct
      (replaceFirst "\"op\":\"eq\"" "\"op\":\"lt\""
        (replaceFirst "{\"atom\":0,\"attribute\":\"tag\",\"kind\":\"attribute\"}" "{\"atom\":0,\"attribute\":\"item\",\"kind\":\"attribute\"}"
          (replaceFirst "{\"kind\":\"param\",\"name\":\"tag\"}" "{\"atom\":1,\"attribute\":\"id\",\"kind\":\"attribute\"}" conjunct)))
      (Found (selection, "an ordering of this type"))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  , MkCase "an ordering of a refinement type is its base's (an ItemId orders as its text)" conjunct
      (replaceFirst "\"op\":\"eq\"" "\"op\":\"lt\""
        (replaceFirst "{\"atom\":0,\"attribute\":\"tag\",\"kind\":\"attribute\"}" "{\"atom\":0,\"attribute\":\"item\",\"kind\":\"attribute\"}"
          (replaceFirst "{\"kind\":\"param\",\"name\":\"tag\"}" "{\"atom\":1,\"attribute\":\"id\",\"kind\":\"attribute\"}" conjunct)))
      Missing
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
  , MkCase "a binding of an ItemId to a text" binding
      (replaceFirst "\"attribute\":\"item\"" "\"attribute\":\"tag\"" binding)
      (Found ([AtKey "schemas", AtIndex 0, AtKey "queries", AtIndex 0, AtKey "body", AtKey "arms", AtIndex 0,
               AtKey "atoms", AtIndex 1, AtKey "bindings", AtIndex 0], "a binding of two types"))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  ]

=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  , MkCase "a binding to a term outside the slice (a refinement's value) is refused once, at the term (never also as a binding to a predicate)" binding
      (replaceFirst "{\"atom\":0,\"attribute\":\"item\",\"kind\":\"attribute\"}" "{\"kind\":\"value\"}" binding)
      (Found ([AtKey "schemas", AtIndex 0, AtKey "queries", AtIndex 0, AtKey "body", AtKey "arms", AtIndex 0,
               AtKey "atoms", AtIndex 1, AtKey "bindings", AtIndex 0, AtKey "value"], "this expression"))
  , MkCase "lowerAscii of an ItemId returns text, so binding it to an ItemId fails once at the binding" binding
      (replaceFirst "{\"atom\":0,\"attribute\":\"item\",\"kind\":\"attribute\"}" "{\"args\":[{\"atom\":0,\"attribute\":\"item\",\"kind\":\"attribute\"}],\"fn\":\"lowerAscii\",\"kind\":\"compute\"}" binding)
      (Found ([AtKey "schemas", AtIndex 0, AtKey "queries", AtIndex 0, AtKey "body", AtKey "arms", AtIndex 0,
               AtKey "atoms", AtIndex 1, AtKey "bindings", AtIndex 0], "a binding of two types"))
  , MkCase "a compute with the wrong arity is refused once at the term" binding
      (replaceFirst "{\"atom\":0,\"attribute\":\"item\",\"kind\":\"attribute\"}" "{\"args\":[],\"fn\":\"lowerAscii\",\"kind\":\"compute\"}" binding)
      (Found ([AtKey "schemas", AtIndex 0, AtKey "queries", AtIndex 0, AtKey "body", AtKey "arms", AtIndex 0,
               AtKey "atoms", AtIndex 1, AtKey "bindings", AtIndex 0, AtKey "value"], "no lowerAscii takes ()"))
  , MkCase "a semijoin over the fixture's Item by its id is admitted" conjunct (semijoinOn "id") Missing
  , MkCase "a semijoin binding an attribute its source lacks is refused at the binding, never an ICE" conjunct (semijoinOn "idz")
      (Found (selection ++ [AtKey "bindings", AtIndex 0], "idz"))
  , MkCase "a bool written as the transaction time is refused at its attribute" itemAttributes
      (transactionTimeAt "{\"kind\":\"bool\"}")
      (Found ([AtKey "schemas", AtIndex 0, AtKey "relations", AtIndex 0, AtKey "definition", AtKey "attributes", AtIndex 0],
              "is written as the transaction time"))
  , MkCase "a timestamp written as the transaction time is admitted" itemAttributes
      (transactionTimeAt "{\"kind\":\"timestamp\"}") Missing
  ]

-- Whole descriptions, each answered as it stands: a derived relation whose heading types an attribute as an enumeration
-- and whose head projects a text literal there (the literal is the enumeration's handle: admitted, never an ICE), and a
-- principal reading an enumeration by name (refused at that read, its refusal never lost to an ICE).
derivedEnumHead : String
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa:.jjconflict-base-0/compiler/ir/test/src/ElabRun.idr
<<<<<<< 49a0d51f6d32621556b9c98d61c500f0484e301a:.jjconflict-base-0/compiler/ir/test/src/ElabRun.idr
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
derivedEnumHead = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[{\"name\":\"Mode\",\"values\":{\"kind\":\"ordered\",\"values\":[\"draft\",\"live\"]}}],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"literal\",\"value\":{\"kind\":\"text\",\"text\":\"draft\"}}},\"name\":\"mode\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"mode\",\"type\":{\"kind\":\"enum\",\"name\":\"Mode\",\"only\":{\"kind\":\"every\"}}}],\"key\":{\"attributes\":[\"id\",\"mode\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"Drafts\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":42}"

principalReadsEnum : String
principalReadsEnum = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[{\"name\":\"Mode\",\"values\":{\"kind\":\"ordered\",\"values\":[\"draft\",\"live\"]}}],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"reader\",\"opens\":[],\"reads\":[\"Item\",\"Mode\"],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"literal\",\"value\":{\"kind\":\"text\",\"text\":\"draft\"}}},\"name\":\"mode\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"mode\",\"type\":{\"kind\":\"enum\",\"name\":\"Mode\",\"only\":{\"kind\":\"every\"}}}],\"key\":{\"attributes\":[\"id\",\"mode\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"Drafts\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":42}"

-- A derived relation Sharded projecting `shard(count, id)` (or another compute) into its int4 attribute shard.
shardTyped : String
shardTyped = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"args\":[{\"kind\":\"literal\",\"value\":{\"kind\":\"typed\",\"text\":\"16\",\"type\":{\"kind\":\"int4\"}}},{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}],\"fn\":\"shard\",\"kind\":\"compute\"}},\"name\":\"shard\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"shard\",\"type\":{\"kind\":\"int4\"}}],\"key\":{\"attributes\":[\"id\",\"shard\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"Sharded\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":42}"

shardBare : String
shardBare = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"args\":[{\"kind\":\"literal\",\"value\":{\"integer\":\"16\",\"kind\":\"integer\"}},{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}],\"fn\":\"shard\",\"kind\":\"compute\"}},\"name\":\"shard\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"shard\",\"type\":{\"kind\":\"int4\"}}],\"key\":{\"attributes\":[\"id\",\"shard\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"Sharded\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":42}"

shardZero : String
shardZero = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"args\":[{\"kind\":\"literal\",\"value\":{\"integer\":\"0\",\"kind\":\"integer\"}},{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}],\"fn\":\"shard\",\"kind\":\"compute\"}},\"name\":\"shard\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"shard\",\"type\":{\"kind\":\"int4\"}}],\"key\":{\"attributes\":[\"id\",\"shard\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"Sharded\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":42}"

shardNotLiteral : String
shardNotLiteral = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"args\":[{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"},{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}],\"fn\":\"shard\",\"kind\":\"compute\"}},\"name\":\"shard\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"shard\",\"type\":{\"kind\":\"int4\"}}],\"key\":{\"attributes\":[\"id\",\"shard\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"Sharded\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":42}"

shardNothing : String
shardNothing = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"args\":[{\"kind\":\"literal\",\"value\":{\"integer\":\"4\",\"kind\":\"integer\"}}],\"fn\":\"shard\",\"kind\":\"compute\"}},\"name\":\"shard\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"shard\",\"type\":{\"kind\":\"int4\"}}],\"key\":{\"attributes\":[\"id\",\"shard\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"Sharded\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":42}"

computeAtTypes : String
computeAtTypes = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"args\":[{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"},{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}],\"fn\":\"plusMillis\",\"kind\":\"compute\"}},\"name\":\"shard\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"shard\",\"type\":{\"kind\":\"int4\"}}],\"key\":{\"attributes\":[\"id\",\"shard\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"Sharded\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":42}"
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
derivedEnumHead = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[{\"name\":\"Mode\",\"values\":{\"kind\":\"ordered\",\"values\":[\"draft\",\"live\"]}}],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"literal\",\"value\":{\"kind\":\"text\",\"text\":\"draft\"}}},\"name\":\"mode\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"mode\",\"type\":{\"kind\":\"enum\",\"name\":\"Mode\",\"only\":{\"kind\":\"every\"}}}],\"key\":{\"attributes\":[\"id\",\"mode\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"Drafts\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":43}"
=======
derivedEnumHead = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[{\"name\":\"Mode\",\"values\":{\"kind\":\"ordered\",\"values\":[\"draft\",\"live\"]}}],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"literal\",\"value\":{\"kind\":\"text\",\"text\":\"draft\"}}},\"name\":\"mode\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"mode\",\"type\":{\"kind\":\"enum\",\"name\":\"Mode\",\"only\":{\"kind\":\"every\"}}}],\"key\":{\"attributes\":[\"id\",\"mode\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"Drafts\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
>>>>>>> 8938cedc8e5291555071084add3a0e144a9970b3:compiler/ir/test/src/ElabRun.idr

principalReadsEnum : String
principalReadsEnum = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[{\"name\":\"Mode\",\"values\":{\"kind\":\"ordered\",\"values\":[\"draft\",\"live\"]}}],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"reader\",\"opens\":[],\"reads\":[\"Item\",\"Mode\"],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"literal\",\"value\":{\"kind\":\"text\",\"text\":\"draft\"}}},\"name\":\"mode\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"mode\",\"type\":{\"kind\":\"enum\",\"name\":\"Mode\",\"only\":{\"kind\":\"every\"}}}],\"key\":{\"attributes\":[\"id\",\"mode\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"Drafts\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

-- A derived relation Sharded projecting `shard(count, id)` (or another compute) into its int4 attribute shard.
shardTyped : String
shardTyped = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"args\":[{\"kind\":\"literal\",\"value\":{\"kind\":\"typed\",\"text\":\"16\",\"type\":{\"kind\":\"int4\"}}},{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}],\"fn\":\"shard\",\"kind\":\"compute\"}},\"name\":\"shard\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"shard\",\"type\":{\"kind\":\"int4\"}}],\"key\":{\"attributes\":[\"id\",\"shard\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"Sharded\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

shardBare : String
shardBare = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"args\":[{\"kind\":\"literal\",\"value\":{\"integer\":\"16\",\"kind\":\"integer\"}},{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}],\"fn\":\"shard\",\"kind\":\"compute\"}},\"name\":\"shard\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"shard\",\"type\":{\"kind\":\"int4\"}}],\"key\":{\"attributes\":[\"id\",\"shard\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"Sharded\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

shardZero : String
shardZero = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"args\":[{\"kind\":\"literal\",\"value\":{\"integer\":\"0\",\"kind\":\"integer\"}},{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}],\"fn\":\"shard\",\"kind\":\"compute\"}},\"name\":\"shard\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"shard\",\"type\":{\"kind\":\"int4\"}}],\"key\":{\"attributes\":[\"id\",\"shard\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"Sharded\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

shardNotLiteral : String
shardNotLiteral = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"args\":[{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"},{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}],\"fn\":\"shard\",\"kind\":\"compute\"}},\"name\":\"shard\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"shard\",\"type\":{\"kind\":\"int4\"}}],\"key\":{\"attributes\":[\"id\",\"shard\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"Sharded\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

shardNothing : String
shardNothing = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"args\":[{\"kind\":\"literal\",\"value\":{\"integer\":\"4\",\"kind\":\"integer\"}}],\"fn\":\"shard\",\"kind\":\"compute\"}},\"name\":\"shard\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"shard\",\"type\":{\"kind\":\"int4\"}}],\"key\":{\"attributes\":[\"id\",\"shard\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"Sharded\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

computeAtTypes : String
<<<<<<< 49a0d51f6d32621556b9c98d61c500f0484e301a:.jjconflict-base-0/compiler/ir/test/src/ElabRun.idr
computeAtTypes = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"args\":[{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"},{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}],\"fn\":\"plusMillis\",\"kind\":\"compute\"}},\"name\":\"shard\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"shard\",\"type\":{\"kind\":\"int4\"}}],\"key\":{\"attributes\":[\"id\",\"shard\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"Sharded\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":43}"
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
computeAtTypes = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"args\":[{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"},{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}],\"fn\":\"plusMillis\",\"kind\":\"compute\"}},\"name\":\"shard\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"shard\",\"type\":{\"kind\":\"int4\"}}],\"key\":{\"attributes\":[\"id\",\"shard\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"Sharded\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
>>>>>>> 8938cedc8e5291555071084add3a0e144a9970b3:compiler/ir/test/src/ElabRun.idr
========
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
derivedEnumHead = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[{\"name\":\"Mode\",\"values\":{\"kind\":\"ordered\",\"values\":[\"draft\",\"live\"]}}],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"literal\",\"value\":{\"kind\":\"text\",\"text\":\"draft\"}}},\"name\":\"mode\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"mode\",\"type\":{\"kind\":\"enum\",\"name\":\"Mode\",\"only\":{\"kind\":\"every\"}}}],\"key\":{\"attributes\":[\"id\",\"mode\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"Drafts\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

principalReadsEnum : String
principalReadsEnum = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[{\"name\":\"Mode\",\"values\":{\"kind\":\"ordered\",\"values\":[\"draft\",\"live\"]}}],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"reader\",\"opens\":[],\"reads\":[\"Item\",\"Mode\"],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"literal\",\"value\":{\"kind\":\"text\",\"text\":\"draft\"}}},\"name\":\"mode\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"mode\",\"type\":{\"kind\":\"enum\",\"name\":\"Mode\",\"only\":{\"kind\":\"every\"}}}],\"key\":{\"attributes\":[\"id\",\"mode\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"Drafts\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

-- A derived relation Sharded projecting `shard(count, id)` (or another compute) into its int4 attribute shard.
shardTyped : String
shardTyped = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"args\":[{\"kind\":\"literal\",\"value\":{\"kind\":\"typed\",\"text\":\"16\",\"type\":{\"kind\":\"int4\"}}},{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}],\"fn\":\"shard\",\"kind\":\"compute\"}},\"name\":\"shard\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"shard\",\"type\":{\"kind\":\"int4\"}}],\"key\":{\"attributes\":[\"id\",\"shard\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"Sharded\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

shardBare : String
shardBare = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"args\":[{\"kind\":\"literal\",\"value\":{\"integer\":\"16\",\"kind\":\"integer\"}},{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}],\"fn\":\"shard\",\"kind\":\"compute\"}},\"name\":\"shard\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"shard\",\"type\":{\"kind\":\"int4\"}}],\"key\":{\"attributes\":[\"id\",\"shard\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"Sharded\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

shardZero : String
shardZero = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"args\":[{\"kind\":\"literal\",\"value\":{\"integer\":\"0\",\"kind\":\"integer\"}},{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}],\"fn\":\"shard\",\"kind\":\"compute\"}},\"name\":\"shard\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"shard\",\"type\":{\"kind\":\"int4\"}}],\"key\":{\"attributes\":[\"id\",\"shard\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"Sharded\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

shardNotLiteral : String
shardNotLiteral = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"args\":[{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"},{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}],\"fn\":\"shard\",\"kind\":\"compute\"}},\"name\":\"shard\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"shard\",\"type\":{\"kind\":\"int4\"}}],\"key\":{\"attributes\":[\"id\",\"shard\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"Sharded\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

shardNothing : String
shardNothing = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"args\":[{\"kind\":\"literal\",\"value\":{\"integer\":\"4\",\"kind\":\"integer\"}}],\"fn\":\"shard\",\"kind\":\"compute\"}},\"name\":\"shard\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"shard\",\"type\":{\"kind\":\"int4\"}}],\"key\":{\"attributes\":[\"id\",\"shard\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"Sharded\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

computeAtTypes : String
computeAtTypes = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"args\":[{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"},{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}],\"fn\":\"plusMillis\",\"kind\":\"compute\"}},\"name\":\"shard\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"shard\",\"type\":{\"kind\":\"int4\"}}],\"key\":{\"attributes\":[\"id\",\"shard\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"Sharded\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162:compiler/ir/test/src/ElabRun.idr
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- computeAtTypes's derived relation projecting add(id, x) for a typed literal x, its `shard` attribute int8.
addOf : String -> String
addOf x = replaceFirst "\"fn\":\"plusMillis\"" "\"fn\":\"add\""
  (replaceFirst "{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}],\"fn\"" (x ++ "],\"fn\"")
    (replaceFirst "{\"name\":\"shard\",\"type\":{\"kind\":\"int4\"}}" "{\"name\":\"shard\",\"type\":{\"kind\":\"int8\"}}" computeAtTypes))

typedLit : String -> String
typedLit k = "{\"kind\":\"literal\",\"value\":{\"kind\":\"typed\",\"text\":\"5\",\"type\":{\"kind\":\"" ++ k ++ "\"}}}"

shardHead : JsonPath
shardHead = [AtKey "schemas", AtIndex 0, AtKey "relations", AtIndex 1, AtKey "definition", AtKey "body", AtKey "arms", AtIndex 0,
             AtKey "projection", AtIndex 0, AtKey "head", AtKey "value"]

-- An author's name of `n` bytes: `<first>` then x's.
nameOf : Nat -> Char -> String
nameOf n c = pack (c :: replicate (minus n 1) 'x')

-- A derived relation Totals over Item grouping by its id and taking its max, each under a head of `n` bytes: the
-- aggregation's inner relation names each by its head (its prefixed names, k_ and a_, are gone).
groupedAt : Nat -> String
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa:.jjconflict-base-0/compiler/ir/test/src/ElabRun.idr
<<<<<<< 49a0d51f6d32621556b9c98d61c500f0484e301a:.jjconflict-base-0/compiler/ir/test/src/ElabRun.idr
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
groupedAt n = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"arg\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"},\"fn\":\"max\",\"kind\":\"aggregate\"},\"name\":\"" ++ nameOf n 'm' ++ "\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"" ++ nameOf n 'g' ++ "\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"" ++ nameOf n 'g' ++ "\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"" ++ nameOf n 'm' ++ "\",\"type\":{\"kind\":\"int4\"}}],\"key\":{\"attributes\":[\"" ++ nameOf n 'g' ++ "\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"Totals\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":42}"
=======
groupedAt n = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"arg\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"},\"fn\":\"max\",\"kind\":\"aggregate\"},\"name\":\"" ++ nameOf n 'm' ++ "\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"" ++ nameOf n 'g' ++ "\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"" ++ nameOf n 'g' ++ "\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"" ++ nameOf n 'm' ++ "\",\"type\":{\"kind\":\"int4\"}}],\"key\":{\"attributes\":[\"" ++ nameOf n 'g' ++ "\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"Totals\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":43}"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
groupedAt n = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"arg\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"},\"fn\":\"max\",\"kind\":\"aggregate\"},\"name\":\"" ++ nameOf n 'm' ++ "\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"" ++ nameOf n 'g' ++ "\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"" ++ nameOf n 'g' ++ "\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"" ++ nameOf n 'm' ++ "\",\"type\":{\"kind\":\"int4\"}}],\"key\":{\"attributes\":[\"" ++ nameOf n 'g' ++ "\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"Totals\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":43}"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
groupedAt n = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"arg\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"},\"fn\":\"max\",\"kind\":\"aggregate\"},\"name\":\"" ++ nameOf n 'm' ++ "\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"" ++ nameOf n 'g' ++ "\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"" ++ nameOf n 'g' ++ "\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"" ++ nameOf n 'm' ++ "\",\"type\":{\"kind\":\"int4\"}}],\"key\":{\"attributes\":[\"" ++ nameOf n 'g' ++ "\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"Totals\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
>>>>>>> 8938cedc8e5291555071084add3a0e144a9970b3:compiler/ir/test/src/ElabRun.idr
========
groupedAt n = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"arg\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"},\"fn\":\"max\",\"kind\":\"aggregate\"},\"name\":\"" ++ nameOf n 'm' ++ "\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"" ++ nameOf n 'g' ++ "\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"" ++ nameOf n 'g' ++ "\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"" ++ nameOf n 'm' ++ "\",\"type\":{\"kind\":\"int4\"}}],\"key\":{\"attributes\":[\"" ++ nameOf n 'g' ++ "\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"Totals\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
>>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162:compiler/ir/test/src/ElabRun.idr
=======
groupedAt n = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"arg\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"},\"fn\":\"max\",\"kind\":\"aggregate\"},\"name\":\"" ++ nameOf n 'm' ++ "\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"" ++ nameOf n 'g' ++ "\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"" ++ nameOf n 'g' ++ "\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"" ++ nameOf n 'm' ++ "\",\"type\":{\"kind\":\"int4\"}}],\"key\":{\"attributes\":[\"" ++ nameOf n 'g' ++ "\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"Totals\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- The fixture's query reading a third atom, its relation parameter `rows` of one int4 attribute of `n` bytes, its
-- selection a semijoin over Item: a correlated rule, whose binding row holds every attribute of every atom.
correlatedOverParam : Nat -> String -> String
correlatedOverParam n =
  replaceFirst conjunct (semijoinOn "id")
  . replaceFirst "\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\""
      "\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}},{\"bindings\":[],\"source\":{\"kind\":\"relationParam\",\"name\":\"rows\"}}],\"projection\""
  . replaceFirst "\"params\":[{\"name\":\"tag\",\"type\""
      ("\"params\":[{\"name\":\"rows\",\"type\":{\"heading\":[{\"name\":\"" ++ nameOf n 'r' ++ "\",\"type\":{\"kind\":\"int4\"}}],\"kind\":\"relation\"}},{\"name\":\"tag\",\"type\"")

-- Bug B23's program, run: the correlated rule above, its scalar parameter named `a0_1` and its relation parameter's
-- attribute `a2_0`, the texts the binding row once gave atom 0's column 1 and atom 2's column 0 (a parameter `a0_1`
-- beside them in one heading reached headingNamed's internal error). A binding row's columns are places, never
-- authors' names, so the rule is admitted.
correlatedNamedLikeBinding : String -> String
correlatedNamedLikeBinding =
  replaceFirst ("\"params\":[" ++ rowsParam (nameOf 1 'r') ++ "," ++ tagParam "tag") ("\"params\":[" ++ tagParam "a0_1" ++ "," ++ rowsParam "a2_0")
  . correlatedOverParam 1
  where
    -- The relation parameter `rows` of one int4 attribute `a`, and the fixture's text parameter named `n`: renamed,
    -- the parameters stay a set in its one order (a0_1 before rows).
    rowsParam : String -> String
    rowsParam a = "{\"name\":\"rows\",\"type\":{\"heading\":[{\"name\":\"" ++ a ++ "\",\"type\":{\"kind\":\"int4\"}}],\"kind\":\"relation\"}}"
    tagParam : String -> String
    tagParam n = "{\"name\":\"" ++ n ++ "\",\"type\":{\"kind\":\"scalar\",\"type\":{\"bytes\":{\"bytes\":32,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}}}"

-- A derived relation Lowered projecting lowerAscii(slug), slug of the refinement Slug over text: lowerAscii takes a
-- text, and a refinement only narrows its base, so it applies at the base.
refinedTextFn : String
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa:.jjconflict-base-0/compiler/ir/test/src/ElabRun.idr
<<<<<<< 49a0d51f6d32621556b9c98d61c500f0484e301a:.jjconflict-base-0/compiler/ir/test/src/ElabRun.idr
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
refinedTextFn = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[{\"base\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"check\":{\"kind\":\"none\"},\"name\":\"Slug\"}],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"slug\",\"type\":{\"kind\":\"refinement\",\"name\":\"Slug\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"args\":[{\"atom\":0,\"attribute\":\"slug\",\"kind\":\"attribute\"}],\"fn\":\"lowerAscii\",\"kind\":\"compute\"}},\"name\":\"low\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"low\",\"type\":{\"bytes\":{\"kind\":\"unbounded\"},\"kind\":\"text\",\"patterns\":[]}}],\"key\":{\"attributes\":[\"id\",\"low\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"Lowered\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":42}"
=======
refinedTextFn = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[{\"base\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"check\":{\"kind\":\"none\"},\"name\":\"Slug\"}],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"slug\",\"type\":{\"kind\":\"refinement\",\"name\":\"Slug\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"args\":[{\"atom\":0,\"attribute\":\"slug\",\"kind\":\"attribute\"}],\"fn\":\"lowerAscii\",\"kind\":\"compute\"}},\"name\":\"low\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"low\",\"type\":{\"bytes\":{\"kind\":\"unbounded\"},\"kind\":\"text\",\"patterns\":[]}}],\"key\":{\"attributes\":[\"id\",\"low\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"Lowered\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":43}"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
refinedTextFn = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[{\"base\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"check\":{\"kind\":\"none\"},\"name\":\"Slug\"}],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"slug\",\"type\":{\"kind\":\"refinement\",\"name\":\"Slug\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"args\":[{\"atom\":0,\"attribute\":\"slug\",\"kind\":\"attribute\"}],\"fn\":\"lowerAscii\",\"kind\":\"compute\"}},\"name\":\"low\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"low\",\"type\":{\"bytes\":{\"kind\":\"unbounded\"},\"kind\":\"text\",\"patterns\":[]}}],\"key\":{\"attributes\":[\"id\",\"low\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"Lowered\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":43}"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
refinedTextFn = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[{\"base\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"check\":{\"kind\":\"none\"},\"name\":\"Slug\"}],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"slug\",\"type\":{\"kind\":\"refinement\",\"name\":\"Slug\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"args\":[{\"atom\":0,\"attribute\":\"slug\",\"kind\":\"attribute\"}],\"fn\":\"lowerAscii\",\"kind\":\"compute\"}},\"name\":\"low\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"low\",\"type\":{\"bytes\":{\"kind\":\"unbounded\"},\"kind\":\"text\",\"patterns\":[]}}],\"key\":{\"attributes\":[\"id\",\"low\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"Lowered\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
>>>>>>> 8938cedc8e5291555071084add3a0e144a9970b3:compiler/ir/test/src/ElabRun.idr
========
refinedTextFn = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[{\"base\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"check\":{\"kind\":\"none\"},\"name\":\"Slug\"}],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"slug\",\"type\":{\"kind\":\"refinement\",\"name\":\"Slug\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"args\":[{\"atom\":0,\"attribute\":\"slug\",\"kind\":\"attribute\"}],\"fn\":\"lowerAscii\",\"kind\":\"compute\"}},\"name\":\"low\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"low\",\"type\":{\"bytes\":{\"kind\":\"unbounded\"},\"kind\":\"text\",\"patterns\":[]}}],\"key\":{\"attributes\":[\"id\",\"low\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"Lowered\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
>>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162:compiler/ir/test/src/ElabRun.idr
=======
refinedTextFn = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[{\"base\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"check\":{\"kind\":\"none\"},\"name\":\"Slug\"}],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"slug\",\"type\":{\"kind\":\"refinement\",\"name\":\"Slug\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"args\":[{\"atom\":0,\"attribute\":\"slug\",\"kind\":\"attribute\"}],\"fn\":\"lowerAscii\",\"kind\":\"compute\"}},\"name\":\"low\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"low\",\"type\":{\"bytes\":{\"kind\":\"unbounded\"},\"kind\":\"text\",\"patterns\":[]}}],\"key\":{\"attributes\":[\"id\",\"low\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"Lowered\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- A derived relation Union over two rules projecting one attribute: an enumeration's handles (a set union, its
-- equality value identity), and float8s (whose `=` is not value identity, so no set union of them is sound).
unionEnum : String
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa:.jjconflict-base-0/compiler/ir/test/src/ElabRun.idr
<<<<<<< 49a0d51f6d32621556b9c98d61c500f0484e301a:.jjconflict-base-0/compiler/ir/test/src/ElabRun.idr
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
unionEnum = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[{\"name\":\"Mode\",\"values\":{\"kind\":\"ordered\",\"values\":[\"draft\",\"live\"]}}],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"literal\",\"value\":{\"kind\":\"text\",\"text\":\"draft\"}}},\"name\":\"v\"}],\"selection\":[]},{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"literal\",\"value\":{\"kind\":\"text\",\"text\":\"live\"}}},\"name\":\"v\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"v\",\"type\":{\"kind\":\"enum\",\"name\":\"Mode\",\"only\":{\"kind\":\"every\"}}}],\"key\":{\"attributes\":[\"v\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"Union\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":42}"

unionFloat : String
unionFloat = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[{\"name\":\"Mode\",\"values\":{\"kind\":\"ordered\",\"values\":[\"draft\",\"live\"]}}],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"f\",\"type\":{\"kind\":\"float8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"f\",\"kind\":\"attribute\"}},\"name\":\"v\"}],\"selection\":[]},{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"literal\",\"value\":{\"decimal\":\"1.5\",\"kind\":\"decimal\"}}},\"name\":\"v\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"v\",\"type\":{\"kind\":\"float8\"}}],\"key\":{\"attributes\":[\"v\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"Union\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":42}"
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
unionEnum = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[{\"name\":\"Mode\",\"values\":{\"kind\":\"ordered\",\"values\":[\"draft\",\"live\"]}}],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"literal\",\"value\":{\"kind\":\"text\",\"text\":\"draft\"}}},\"name\":\"v\"}],\"selection\":[]},{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"literal\",\"value\":{\"kind\":\"text\",\"text\":\"live\"}}},\"name\":\"v\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"v\",\"type\":{\"kind\":\"enum\",\"name\":\"Mode\",\"only\":{\"kind\":\"every\"}}}],\"key\":{\"attributes\":[\"v\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"Union\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":43}"

unionFloat : String
unionFloat = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[{\"name\":\"Mode\",\"values\":{\"kind\":\"ordered\",\"values\":[\"draft\",\"live\"]}}],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"f\",\"type\":{\"kind\":\"float8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"f\",\"kind\":\"attribute\"}},\"name\":\"v\"}],\"selection\":[]},{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"literal\",\"value\":{\"decimal\":\"1.5\",\"kind\":\"decimal\"}}},\"name\":\"v\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"v\",\"type\":{\"kind\":\"float8\"}}],\"key\":{\"attributes\":[\"v\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"Union\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":43}"
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
unionEnum = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[{\"name\":\"Mode\",\"values\":{\"kind\":\"ordered\",\"values\":[\"draft\",\"live\"]}}],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"literal\",\"value\":{\"kind\":\"text\",\"text\":\"draft\"}}},\"name\":\"v\"}],\"selection\":[]},{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"literal\",\"value\":{\"kind\":\"text\",\"text\":\"live\"}}},\"name\":\"v\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"v\",\"type\":{\"kind\":\"enum\",\"name\":\"Mode\",\"only\":{\"kind\":\"every\"}}}],\"key\":{\"attributes\":[\"v\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"Union\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

unionFloat : String
unionFloat = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[{\"name\":\"Mode\",\"values\":{\"kind\":\"ordered\",\"values\":[\"draft\",\"live\"]}}],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"f\",\"type\":{\"kind\":\"float8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"f\",\"kind\":\"attribute\"}},\"name\":\"v\"}],\"selection\":[]},{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"literal\",\"value\":{\"decimal\":\"1.5\",\"kind\":\"decimal\"}}},\"name\":\"v\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"v\",\"type\":{\"kind\":\"float8\"}}],\"key\":{\"attributes\":[\"v\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"Union\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 8938cedc8e5291555071084add3a0e144a9970b3:compiler/ir/test/src/ElabRun.idr
========
unionEnum = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[{\"name\":\"Mode\",\"values\":{\"kind\":\"ordered\",\"values\":[\"draft\",\"live\"]}}],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"literal\",\"value\":{\"kind\":\"text\",\"text\":\"draft\"}}},\"name\":\"v\"}],\"selection\":[]},{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"literal\",\"value\":{\"kind\":\"text\",\"text\":\"live\"}}},\"name\":\"v\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"v\",\"type\":{\"kind\":\"enum\",\"name\":\"Mode\",\"only\":{\"kind\":\"every\"}}}],\"key\":{\"attributes\":[\"v\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"Union\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

unionFloat : String
unionFloat = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[{\"name\":\"Mode\",\"values\":{\"kind\":\"ordered\",\"values\":[\"draft\",\"live\"]}}],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"f\",\"type\":{\"kind\":\"float8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"f\",\"kind\":\"attribute\"}},\"name\":\"v\"}],\"selection\":[]},{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"literal\",\"value\":{\"decimal\":\"1.5\",\"kind\":\"decimal\"}}},\"name\":\"v\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"v\",\"type\":{\"kind\":\"float8\"}}],\"key\":{\"attributes\":[\"v\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"Union\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
>>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162:compiler/ir/test/src/ElabRun.idr
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

wholeCases : List (String, String, Lookup (JsonPath, String))
wholeCases =
  [ ("a derived head's text literal at its heading's enumeration is that enumeration's handle", derivedEnumHead, Missing)
  , ("a derived body reading a relation the schema lacks is refused at the atom's source, never an ICE",
      replaceFirst "{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\"" "{\"kind\":\"relation\",\"name\":\"Nope\"}}],\"projection\"" derivedEnumHead,
      Found ([AtKey "schemas", AtIndex 0, AtKey "relations", AtIndex 1, AtKey "definition", AtKey "body", AtKey "arms", AtIndex 0,
              AtKey "atoms", AtIndex 0, AtKey "source"], "no relation is named `Nope`"))
  , ("a compute at argument types no function of its name takes is refused at its node, never an ICE", computeAtTypes,
      Found ([AtKey "schemas", AtIndex 0, AtKey "relations", AtIndex 1, AtKey "definition", AtKey "body", AtKey "arms", AtIndex 0,
              AtKey "projection", AtIndex 0, AtKey "head", AtKey "value"], "no plusMillis takes (int4, int4)"))
  , ("add of an int4 and an int8 is int8's, the int4 widened (PostgreSQL's int48pl)", addOf (typedLit "int8"), Missing)
  , ("add of an int4 and a money is refused: no total widening joins them", addOf (typedLit "money"),
      Found ([AtKey "schemas", AtIndex 0, AtKey "relations", AtIndex 1, AtKey "definition", AtKey "body", AtKey "arms", AtIndex 0,
              AtKey "projection", AtIndex 0, AtKey "head", AtKey "value"], "no add takes (int4, money)"))
  , ("a principal reading an enumeration is refused at that read", principalReadsEnum,
      Found ([AtKey "schemas", AtIndex 0, AtKey "principals", AtIndex 0, AtKey "reads", AtIndex 1], "no query is named `Mode`"))
  , ("a text function over a refinement over text applies at the refinement's base", refinedTextFn, Missing)
  , ("a union of rules over an enumeration's handles is a set union", unionEnum, Missing)
  , ("a union of rules over float8s is refused: its equality is not value identity", unionFloat,
      Found ([AtKey "schemas", AtIndex 0, AtKey "relations", AtIndex 1, AtKey "definition", AtKey "body", AtKey "arms"],
             "not value identity"))
  , ("an aggregation under 53-byte heads, the longest a derived relation holds (its NOT NULL names add 10), is admitted, its inner relation named by its heads", groupedAt 53, Missing)
  , ("shard over a typed int4 count is admitted, its count the function's own", shardTyped, Missing)
  , ("shard over a bare integer count is admitted", shardBare, Missing)
  , ("a shard count of 0 is refused at the count", shardZero, Found (shardHead ++ [AtKey "args", AtIndex 0], "not 0"))
  , ("a shard count that is no literal is refused at the count", shardNotLiteral,
      Found (shardHead ++ [AtKey "args", AtIndex 0], "an int4 literal"))
  , ("a shard with nothing after its count is refused at its arguments", shardNothing,
      Found (shardHead ++ [AtKey "args"], "nothing to shard by"))
 ]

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
holds : Answer -> Lookup (JsonPath, String) -> Bool
holds Admitted Missing = True
holds (RefusedWith [(p, m)]) (Found (q, t)) = p == q && isInfixOf t m
holds _ _ = False

describe : Answer -> String
describe Admitted = "admitted"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
describe (RefusedWith rs) = "refused: " ++ joinBy "; " (map snd rs)
describe (Failed m) = "failed: " ++ m

=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
describe (RefusedWith rs) = "refused: " ++ joinBy "; " (map (\(p, m) => m ++ " at " ++ printJsonPath p) rs)
describe (Failed m) = "failed: " ++ m

-- The fixture importing `Zone` (Item's heading, keyed by id) from Qti's publication Qti.items.
withZone : String -> String
withZone = replaceFirst "\"name\":\"Tag\"}],\"snapshots\":[],\"sums\":"
  ("\"name\":\"Tag\"},{\"definition\":{\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"refinement\",\"name\":\"ItemId\"}},{\"name\":\"title\",\"type\":{\"bytes\":{\"bytes\":200,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}}],\"key\":[\"id\"],\"kind\":\"imported\","
    ++ "\"source\":{\"definition\":{\"digest\":\"62bf8397d69e5277b89dc54e976d0819aca1ee7695197733088bc1b651e1c26b\",\"kind\":\"pinnedDigest\"},\"installation\":\"Qti\",\"publication\":\"items\",\"publicationSchema\":\"Qti\"}},"
    ++ "\"name\":\"Zone\"}],\"snapshots\":[],\"sums\":")

-- Edits of the fixture, each answered as `holds` reads it.
editCases : List (String, String -> String, Lookup (JsonPath, String))
editCases =
  [ ("an insert into an imported relation is refused for good at its relation",
      replaceFirst "\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"Tag\"}}" "\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"Zone\"}}" . withZone,
      Found ([AtKey "schemas", AtIndex 0, AtKey "updatePrograms", AtIndex 0, AtKey "strata", AtIndex 0, AtKey "changes", AtIndex 0, AtKey "target", AtKey "name"],
             "is imported: its rows are its publisher's"))
  , ("a query may read an imported relation at its declared heading",
      replaceFirst "\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}" "\"source\":{\"kind\":\"relation\",\"name\":\"Zone\"}" . withZone,
      Missing)
  , ("a correlated rule over a relation parameter with a 62-byte attribute is admitted (its binding row names positions, never an ICE)",
      correlatedOverParam 62, Missing)
  , ("control: the same rule over a 1-byte attribute is admitted", correlatedOverParam 1, Missing)
  , ("a correlated rule whose parameter is named a0_1 and whose relation parameter's attribute is named a2_0 is admitted (binding columns are places, never authors' names; B23)",
      correlatedNamedLikeBinding, Missing) ]

||| The rows a bound query's relation parameter is bound to (`rows: [{ name, value }]`), each fixture (rows/*.desc, the
||| e2e fixture with Web's queries `tagged`, whose where tests its relation parameter `want`, and its reader
||| `taggedItems`) answered as `holds` reads it.
rowsCases : List (String, String, Lookup (JsonPath, String))
rowsCases =
  [ ("rows over a relation at the reader's parameter (den's task read over its input's sequence, metis G2), bound at an atom, are a let the callee's where tests",
      "rows/stored-rows-atom.desc", Missing)
  , ("the reader's own relation parameter, the one-atom rule over it, bound at an atom, is renamed into the callee",
      "rows/own-rows-atom.desc", Missing)
  , ("rows over the reader's relation parameter joined with itself (QTI's filterFacet matchAll), bound in a test, are a let",
      "rows/self-joined-test.desc", Missing)
  , ("rows a tested callee states in its own test, over its relation parameter (TimebackLists' filterFacetCountOf_42: QTI's matchAll inside a nested test), are lets at the read's binding (liftedStated)",
      "rows/tested-callee-stated.desc", Missing)
  , ("rows a callee states over its relation parameter are a let at the binding of the read reaching it (a reader binding the callee's p to its own q beside its own p; test/pg/cli/rows-binding.test.ts answers q's rows)",
      "rows/wrong-binding.desc", Missing)
  , ("rows of another heading than the parameter's are refused at the bound query's source",
      "rows/another-heading.desc",
      Found ([AtKey "schemas", AtIndex 0, AtKey "queries", AtIndex 0, AtKey "body", AtKey "arms", AtIndex 0,
              AtKey "atoms", AtIndex 1, AtKey "source"], "bound to rows whose heading is not the one it declares"))
    -- B23 (QTI's TimebackLists GZ0920 at `arms[0][0]`): a stated value's arms were built under the reader's arm and
    -- indexed again; its own node comes from the walk that found it (ruleTermsAt, statedOfAt)
  , ("a refusal inside the rows a reader states stands at that value's own node, never under the reader's arm indexed twice",
      "rows/stated-value-refused.desc",
      Found ([AtKey "schemas", AtIndex 0, AtKey "queries", AtIndex 0, AtKey "body", AtKey "arms", AtIndex 0,
              AtKey "atoms", AtIndex 1, AtKey "source", AtKey "rows", AtIndex 0, AtKey "value", AtKey "arms", AtIndex 0,
              AtKey "projection", AtIndex 0, AtKey "head", AtKey "value"], "nope"))
    -- a union whose later arm projects other attributes than its first was an internal error ("no term of the
    -- installation", projFrom); its head is refused at its projection (declaredHead)
  , ("a union's arm projecting other attributes than its first arm is refused at its projection, never an internal error",
      "rows/arms-of-two-headings.desc",
      Found ([AtKey "schemas", AtIndex 0, AtKey "queries", AtIndex 1, AtKey "body", AtKey "arms", AtIndex 1,
              AtKey "projection"], "rules with different result headings")) ]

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
||| Each case's answer checked against its expectation; True when every one holds.
export covering
elabChecks : IO Bool
elabChecks = do
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  Right text <- readFile "../../core/test/desc-corpus/e2e-v1-0.desc"
    | Left e => do putStrLn ("FAIL the e2e fixture is unreadable: " ++ show e); pure False
  results <- traverse (\c => do
      let a = answer (replaceFirst c.replaced c.replacement text)
          ok = holds a c.expected
      putStrLn ((if ok then "ok   " else "FAIL ") ++ c.label ++ " (" ++ describe a ++ ")")
      pure ok) cases
  pure (all id results)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  pg <- assumePg19
  Right text <- readFile "../../core/test/desc-corpus/e2e-v1-0.desc"
    | Left e => do putStrLn ("FAIL the e2e fixture is unreadable: " ++ show e); pure False
  results <- traverse (\c => do
      let a = (answer pg) (replaceFirst c.replaced c.replacement text)
          ok = holds a c.expected
      putStrLn ((if ok then "ok   " else "FAIL ") ++ c.label ++ " (" ++ describe a ++ ")")
      pure ok) cases
  wholes <- traverse (\(label, text, expected) => do
      let a = (answer pg) text
          ok = holds a expected
      putStrLn ((if ok then "ok   " else "FAIL ") ++ label ++ " (" ++ describe a ++ ")")
      pure ok) wholeCases
  edits <- traverse (\(label, edit, expected) => do
      let a = (answer pg) (edit text)
          ok = holds a expected
      putStrLn ((if ok then "ok   " else "FAIL ") ++ label ++ " (" ++ describe a ++ ")")
      pure ok) editCases
  rows <- traverse (\(label, file, expected) => do
      Right fixture <- readFile file
        | Left e => do putStrLn ("FAIL " ++ file ++ " is unreadable: " ++ show e); pure False
      let a = (answer pg) fixture
          ok = holds a expected
      putStrLn ((if ok then "ok   " else "FAIL ") ++ label ++ " (" ++ describe a ++ ")")
      pure ok) rowsCases
  pure (all id (results ++ wholes ++ edits ++ rows))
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
