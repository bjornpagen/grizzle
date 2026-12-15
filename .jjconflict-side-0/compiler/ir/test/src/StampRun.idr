module StampRun

import Grizzle.UserName.Literal
import Grizzle.PgAxiom
import Data.List
import Data.List.Elem
import Data.String
import System
import System.File
import Grizzle.Desc.History
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Types
import Grizzle.TypeSpelling
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Desc.Ast
import Grizzle.Desc.Decode
import Grizzle.Json
import Grizzle.Check.Catalogue
import Grizzle.Check.Resolve
import Grizzle.Schema.Env
import Grizzle.Check.Schema.Stamp
import Grizzle.Base.Collections
import Grizzle.Check.Program
import Grizzle.Logical.Build
import Grizzle.Logical.Write
import Grizzle.Check.Installation

%default total

--------------------------------------------------------------------------------
-- Negative controls: each must fail to elaborate
--------------------------------------------------------------------------------

-- An int8 column its author did not declare a stamp: no proof that its role is a stamp exists to hand a Stamped.
failing "Can't solve constraint between: ClockStamp d and columnRole s c"
  forgeDeclared : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> (c : Column s r) -> (d : StampDomain s (columnType s c)) -> columnRole s c = ClockStamp d
  forgeDeclared s r c d = Refl

-- Two same-typed child columns a and b: an inclusion carrying a is no source of b.
failing "Mismatch between: a and b"
  swappedSource : (k : ResolvedInclusion s) -> (a, b : Column s (incChild k)) -> (pc : Column s (incParent k))
               -> {0 ckey : NonEmpty (Column s (incChild k))} -> {0 pkey : NonEmpty (Column s (incParent k))}
               -> StampSource s (incParent k) pc sc pkey -> CarriesClockKey k a pc ckey pkey
               -> StampSource s (incChild k) b sc ckey
  swappedSource k a b pc src carries = Reference k pc src carries

-- A pair of a with pc is no pair of b with pc, however alike their types.
failing "Mismatch between: a and b"
  swappedPair : (k : ResolvedInclusion s) -> (a, b : Column s (incChild k)) -> (pc : Column s (incParent k))
             -> Pairs k a pc -> Pairs k b pc
  swappedPair k a b pc p = p

-- A key carried as (x, y) is not carried as (y, x).
failing "Mismatch between: y and x"
  swappedKey : (k : ResolvedInclusion s) -> (x, y : Column s (incChild k)) -> (px, py : Column s (incParent k))
            -> PairsAll k [x, y] [px, py] -> PairsAll k [y, x] [px, py]
  swappedKey k x y px py p = p

-- A column after the primary key's first is not the key's leading prefix.
failing "Mismatch between: a and b"
  notLeading : (a, b : Column s r) -> Prefix [b] [a, b]
  notLeading a b = PrefixNext PrefixDone

-- No ClockHead is built outside checkStamps.
failing "MkClockHead is private"
  freeHead : (sc : Clock s) -> ClockHead s sc
  freeHead sc = MkClockHead (MkNonEmpty TyInt8 []) TyInt8 MicrosInt8

-- No Stamped is built outside checkStamps.
failing "MkStamped is private"
  freeStamped : (r : Decl (envOf s) KRelation) -> (c : Column s r) -> (d : StampDomain s (columnType s c))
             -> (0 eq : columnRole s c = ClockStamp d) -> (sc : Clock s) -> (k : NonEmpty (Column s r))
             -> StampSource s r c sc k -> Stamped s
  freeStamped r c d eq sc k src = MkStamped r c d eq sc k src

||| The control of the controls: with its own pair, a reference extends its parent's source.
carried : (k : ResolvedInclusion s) -> (c : Column s (incChild k)) -> (pc : Column s (incParent k))
       -> {0 ckey : NonEmpty (Column s (incChild k))} -> {0 pkey : NonEmpty (Column s (incParent k))}
       -> StampSource s (incParent k) pc sc pkey -> CarriesClockKey k c pc ckey pkey
       -> StampSource s (incChild k) c sc ckey
carried k c pc src carries = Reference k pc src carries

--------------------------------------------------------------------------------
-- Cases, on the e2e fixture's Item(id, title) keyed (id) and Tag(item, tag) keyed (item, tag), Tag.item in Item.id
--------------------------------------------------------------------------------

replaceFirst : String -> String -> String -> String
replaceFirst old new s = pack (go (unpack s))
  where
    pre : List Char
    pre = unpack old
    go : List Char -> List Char
    go [] = []
    go cs@(c :: rest) = if isPrefixOf pre cs then unpack new ++ drop (length pre) cs else c :: go rest

edits : List (String, String) -> String -> String
edits es text = foldl (\t, (old, new) => replaceFirst old new t) text es

stampAt : String
stampAt = "{\"name\":\"at\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"stamp\"}},"

-- Item gains a stamp `at`, first (it sorts before `id`).
itemAt : (String, String)
itemAt = ("\"definition\":{\"attributes\":[{\"name\":\"id\"", "\"definition\":{\"attributes\":[" ++ stampAt ++ "{\"name\":\"id\"")

itemKey : String -> (String, String)
itemKey k = ("\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"",
              "\"key\":" ++ k ++ ",\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"")

-- Tag gains a stamp `when`, last (it sorts after `tag`), and the key k.
tagWhen : String -> (String, String)
tagWhen k =
  ( "\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"item\",\"tag\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Tag\""
  , "\"writing\":{\"kind\":\"caller\"}},{\"name\":\"when\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"stamp\"}}],\"key\":" ++ k ++ ",\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Tag\"" )

-- The lock group Items, keyed by an ItemId `item`.
itemsGroup : (String, String)
itemsGroup =
  ( "\"lockGroups\":[]"
  , "\"lockGroups\":[{\"firstInsert\":\"any\",\"key\":[{\"name\":\"item\",\"type\":{\"kind\":\"refinement\",\"name\":\"ItemId\"}}],\"locking\":{\"kind\":\"keyed\"},\"name\":\"Items\",\"retention\":{\"kind\":\"kept\"}}]" )

-- Tag, mutable under Items (its item leads its key), with the stamps `when` of int8 and, given its type, `zwhen`, and
-- the key k.
tagInGroup : String -> String -> (String, String)
tagInGroup zwhen k =
  ( "\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"item\",\"tag\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Tag\""
  , "\"writing\":{\"kind\":\"caller\"}},{\"name\":\"when\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"stamp\"}}"
    ++ zwhen ++ "],\"key\":" ++ k ++ ",\"kind\":\"base\",\"writeMode\":{\"kind\":\"mutable\",\"lockGroup\":\"Items\"}},\"name\":\"Tag\"" )

-- A second stamp `zwhen` of the refinement Micros over int8.
zwhenMicros : String
zwhenMicros = ",{\"name\":\"zwhen\",\"type\":{\"kind\":\"refinement\",\"name\":\"Micros\"},\"writing\":{\"kind\":\"stamp\"}}"

-- The refinement Micros, an int8, after ItemId (its base sorts after a text's).
micros : (String, String)
micros =
  ( "\"check\":{\"kind\":\"none\"},\"name\":\"ItemId\"}]"
  , "\"check\":{\"kind\":\"none\"},\"name\":\"ItemId\"},{\"base\":{\"kind\":\"int8\"},\"check\":{\"kind\":\"none\"},\"name\":\"Micros\"}]" )

-- taggedItem carries Tag(item, when) into Item(id, at).
carriesAt : List (String, String)
carriesAt =
  [ ("\"terms\":[{\"attribute\":\"item\",\"kind\":\"attribute\"}]",
     "\"terms\":[{\"attribute\":\"item\",\"kind\":\"attribute\"},{\"attribute\":\"when\",\"kind\":\"attribute\"}]")
  , ("\"terms\":[{\"attribute\":\"id\",\"kind\":\"attribute\"}]",
     "\"terms\":[{\"attribute\":\"id\",\"kind\":\"attribute\"},{\"attribute\":\"at\",\"kind\":\"attribute\"}]") ]

shownRefusals : NonEmpty Refusal -> String
shownRefusals rs = joinBy "; " (map (\r => refusalCode r ++ " " ++ renderDoc (refusalMessage r)) (neToList rs))

clockText : (s : CheckedSchema) -> Clock s -> String
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
clockText s (GroupClock g) = "group " ++ (declName (envOf s) g).name.userNameText
clockText s (ChildClock r c) = "child " ++ (declName (envOf s) r).name.userNameText ++ "." ++ identNameText (columnName s c)

sourceText : (s : CheckedSchema) -> {0 r : Decl (envOf s) KRelation} -> {0 c : Column s r} -> {0 sc : Clock s} -> {0 k : NonEmpty (Column s r)} -> StampSource s r c sc k -> String
sourceText _ (OwnClock _) = "clock"
sourceText s (Reference k pc src _) = "reference to " ++ (declName (envOf s) (incParent k)).name.userNameText ++ "." ++ identNameText (columnName s pc)
                                    ++ " (" ++ sourceText s src ++ ")"

stampText : (s : CheckedSchema) -> Stamped s -> String
stampText s st = (declName (envOf s) (stampRelation st)).name.userNameText ++ "." ++ identNameText (columnName s (stampColumn st)) ++ ": "
               ++ sourceText s (stampSource st) ++ " in " ++ clockText s (stampClock st)
               ++ " at " ++ show (map (identNameText . columnName s) (neToList (stampKey st)))
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
clockText s (GroupClock g) = "group " ++ (declName (envOf s) g).name
clockText s (ChildClock r c) = "child " ++ (declName (envOf s) r).name ++ "." ++ userNameText (columnName s c)

sourceText : (s : CheckedSchema) -> {0 r : Decl (envOf s) KRelation} -> {0 c : Column s r} -> {0 sc : Clock s} -> {0 k : NonEmpty (Column s r)} -> StampSource s r c sc k -> String
sourceText _ (OwnClock _) = "clock"
sourceText s (Reference k pc src _) = "reference to " ++ (declName (envOf s) (incParent k)).name ++ "." ++ userNameText (columnName s pc)
                                    ++ " (" ++ sourceText s src ++ ")"

stampText : (s : CheckedSchema) -> Stamped s -> String
stampText s st = (declName (envOf s) (stampRelation st)).name ++ "." ++ userNameText (columnName s (stampColumn st)) ++ ": "
               ++ sourceText s (stampSource st) ++ " in " ++ clockText s (stampClock st)
               ++ " at " ++ show (map (userNameText . columnName s) (neToList (stampKey st)))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

headText : (s : CheckedSchema) -> (sc : Clock s ** ClockHead s sc) -> String
headText s (sc ** h) = clockText s sc ++ " keyed " ++ show (map (\k => spellingText (spellTy (envOf s) k)) (neToList (headKeyTypes h)))
                     ++ " of " ++ spellingText (spellTy (envOf s) (headDomainTy h))

-- What checkStamps answers on the edited fixture: its stamps and heads, or its refusals' codes.
answer : (0 pg : Pg19Assumed) -> String -> String
answer pg text = case decodeInputBytes (bytesFromUtf8 text) of
  NotDecoded u => "the description does not decode: " ++ u.message ++ " at " ++ show (map (\x => case x of { AtKey k => k; AtIndex i => show i }) u.path)
  Decoded i => case (checkSchema pg) i of
    Refused rs => "the catalogue refused: " ++ shownRefusals rs
    Internal m => "internal: " ++ (renderDoc (iceDoc m))
    Done (s ** _) => case checkStamps s of
      Done cs => joinBy "; " (map (stampText s) (stampedColumns cs)) ++ " | heads: " ++ joinBy "; " (map (headText s) (clockHeads cs))
      Refused rs => "refused " ++ joinBy " " (map refusalCode (neToList rs))
      Internal m => "internal: " ++ (renderDoc (iceDoc m))

-- The checked installation's clock heads, or its refusals' codes.
installed : (0 pg : Pg19Assumed) -> String -> String
installed pg text = case decodeInputBytes (bytesFromUtf8 text) of
  NotDecoded u => "the description does not decode: " ++ u.message
  Decoded i => case (checkInstallation pg) Fresh authorsOnly i of
    Done c => joinBy "; " (map (headText (installationSchema c)) (installationClockHeads c))
    Refused rs => "refused " ++ shownRefusals rs
    Internal m => "internal: " ++ (renderDoc (iceDoc m))

-- How the logical builder writes `column` of `relation`: its fill, or the refusals of the builder's relations.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< a76059a9bd4809c00233b3a36df8e8d6878aec07:.jjconflict-side-0/compiler/ir/test/src/StampRun.idr
<<<<<<< 1ee6c7d4ab3ad0341b433a7808104bc2b69cc3ba:.jjconflict-side-0/compiler/ir/test/src/StampRun.idr
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
written : (0 pg : Pg19Assumed) -> Name -> UserName -> String -> String
=======
written : (0 pg : Pg19Assumed) -> String -> UserName -> String -> String
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
written : (0 pg : Pg19Assumed) -> Name -> IdentName -> String -> String
>>>>>>> 825496a3f9e6726ccd969655f6c5d63584621c80:compiler/ir/test/src/StampRun.idr
=======
written : (0 pg : Pg19Assumed) -> Name -> IdentName -> String -> String
>>>>>>> 80974e9f6c25ef7bfde492b5e5e32d3c6f16d2ed:compiler/ir/test/src/StampRun.idr
=======
written : (0 pg : Pg19Assumed) -> String -> UserName -> String -> String
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
written : (0 pg : Pg19Assumed) -> String -> UserName -> String -> String
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
written pg relation column text = case decodeInputBytes (bytesFromUtf8 text) of
  NotDecoded u => "the description does not decode: " ++ u.message
  Decoded i => case (checkSchema pg) i of
    Refused rs => "the catalogue refused: " ++ shownRefusals rs
    Internal m => "internal: " ++ (renderDoc (iceDoc m))
    Done (s ** adm) => case lookupName (admissionNames adm) KRelation relation of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      Missing => "no " ++ relation.text
      Found r => case columnModes s r of
        Refused rs => "refused " ++ joinBy " " (map refusalCode (neToList rs))
        Internal m => "internal: " ++ (renderDoc (iceDoc m))
        Done modes => case lookupMap (Authored column) modes of
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      Missing => "no " ++ relation
      Found r => case columnModes s r of
        Refused rs => "refused " ++ joinBy " " (map refusalCode (neToList rs))
        Internal m => "internal: " ++ (renderDoc (iceDoc m))
        Done modes => case lookupMap (userNameText column) modes of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
          Found (FilledStamped (MkStampFill sc key)) => "stamped at " ++ clockName sc ++ " by " ++ show (neToList key)
          Found _ => "not stamped"
          Missing => "no " ++ identNameText column
  where
    clockName : ClockName -> String
    clockName (GroupClockName g) = "group " ++ g.schema.schemaText ++ "." ++ g.name.userNameText
    clockName (ChildClockName r c) = "child " ++ r.schema.schemaText ++ "." ++ r.name.userNameText ++ "." ++ c
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
          Found (FilledStamped (MkStampFill sc key)) => "stamped at " ++ clockName sc ++ " by " ++ show (neToList key)
          Found _ => "not stamped"
          Missing => "no " ++ userNameText column
  where
    clockName : ClockName -> String
    clockName (GroupClockName g) = "group " ++ g.schema.schemaText ++ "." ++ g.name
    clockName (ChildClockName r c) = "child " ++ r.schema.schemaText ++ "." ++ r.name ++ "." ++ c
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- The installation's stamps, each as its clock and the columns holding its key, or the refusals' codes.
stampsOf : (0 pg : Pg19Assumed) -> String -> String
stampsOf pg text = case decodeInputBytes (bytesFromUtf8 text) of
  NotDecoded u => "the description does not decode: " ++ u.message
  Decoded i => case (checkInstallation pg) Fresh authorsOnly i of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
    Done c => joinBy "; " (map (\st => clockShown (clockNameOf (stampClock st)) ++ " by " ++ show (map (identNameText . columnName (installationSchema c)) (neToList (stampKey st))))
=======
    Done c => joinBy "; " (map (\st => clockShown (clockNameOf (stampClock st)) ++ " by " ++ show (map (userNameText . columnName (installationSchema c)) (neToList (stampKey st))))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    Done c => joinBy "; " (map (\st => clockShown (clockNameOf (stampClock st)) ++ " by " ++ show (map (userNameText . columnName (installationSchema c)) (neToList (stampKey st))))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                                 (installationStamps c))
    Refused rs => "refused " ++ joinBy " " (map refusalCode (neToList rs))
    Internal m => "internal: " ++ (renderDoc (iceDoc m))
  where
    clockShown : ClockName -> String
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
    clockShown (GroupClockName q) = "group " ++ q.name.userNameText
    clockShown (ChildClockName q c) = "child " ++ q.name.userNameText ++ "." ++ c
=======
    clockShown (GroupClockName q) = "group " ++ q.name
    clockShown (ChildClockName q c) = "child " ++ q.name ++ "." ++ c
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    clockShown (GroupClockName q) = "group " ++ q.name
    clockShown (ChildClockName q c) = "child " ++ q.name ++ "." ++ c
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- QTI's DocumentChange.at under each lock key (fixtures in compiler/ir/test/stamp, from the 07:27 corrections): a lock group's key
-- leads a relation's key only where each of its columns is the relation's, of the same type, and no stamp.
fixtureCases : List (String, String, String)
fixtureCases =
  [ ("qti-stamp", "QTI's stamp of an int8 refinement with a predicate (enforced since next types refinement predicates) is a clock of its own child", "child DocumentChange.at by [\"identifier\", \"kind\"]")
  , ("raw-int8", "an int8 stamp of an insert-only relation is a clock of its own child", "child DocumentChange.at by [\"identifier\", \"kind\"]")
  , ("group-int8", "a lock group whose key the relation leads with at the same types is the stamp's clock", "group TimebackKey by [\"identifier\", \"kind\"]")
  , ("group-bool", "a lock group whose key column is bool where the relation's is an enumeration is refused GZ0403", "refused GZ0403")
  , ("group-scalar", "a lock group whose key column's text type differs from the relation's is refused GZ0403", "refused GZ0403")
  , ("self-key", "a lock group whose key holds the stamp itself (taken before the key it is locked by) is refused GZ0403", "refused GZ0403")
  , ("insert-only-group", "an insert-only relation clocked under a lock group (QTI's DocumentChange under TimebackKey, v1's explicit group) reads the group's clock", "group TimebackKey by [\"identifier\", \"kind\"]")
  , ("insert-only-group-bool", "an insert-only relation clocked under a lock group whose key column's type differs is refused GZ0403, as a mutable one is", "refused GZ0403")
  -- Codex 09:47 clock contracts (proof/variations.mjs): the clock's key is the group's, whatever stands between it and
  -- the stamp; an own clock keys by every column before it; a group whose key the relation's does not lead, and a
  -- natural stamp, are refused.
  , ("insert-only-group-seq", "an insert-only relation under TimebackKey with seq between its key and the stamp keeps one head per TimebackKey", "group TimebackKey by [\"identifier\", \"kind\"]")
  , ("own-seq", "an insert-only relation clocked by its own rows keys its clock by every column before the stamp", "child DocumentChange.at by [\"identifier\", \"kind\", \"seq\"]")
  , ("insert-only-wrong-group", "an insert-only relation clocked under a group its key does not lead (FeedbackKey) is refused GZ0403", "refused GZ0403")
  , ("insert-only-group-natural", "a natural stamp is refused GZ0217", "refused GZ0217")
  , ("insert-only-unknown-group", "an insert-only relation clocked under a lock group the schema does not declare is refused GZ0105", "refused GZ0105")
  -- Codex 09:53 checked heads (results953 checked-heads, captured/author.desc): the v5 TypeScript writer's own bytes of
  -- Accounts, two stamped relations under AccountKey (one group clock), Independent clocked by its
  -- own rows, Supplied under the group with a caller's int8 (no stamp); and the same bytes with the first stamped relation's clock left out.
  , ("checked-heads", "two stamped relations under one lock group read its clock by its key, an own clock keys by every column before its stamp, and a caller's int8 is no stamp", "group AccountKey by [\"tenant\", \"member\"]; group AccountKey by [\"tenant\", \"member\"]; child Independent.at by [\"tenant\", \"member\", \"line\"]")
  , ("checked-heads-no-clock", "a v5 insert-only relation that states no clock does not decode", "the description does not decode: has no member clock") ]

covering
main : IO ()
main = do
  pg <- assumePg19
  Right text <- readFile "../../core/test/desc-corpus/e2e-v1-0.desc"
    | Left e => do putStrLn ("FAIL the e2e fixture is unreadable: " ++ show e); exitFailure
  fixtures <- traverse (\(f, l, want) => do
                  Right t <- readFile ("stamp/" ++ f ++ ".desc")
                    | Left e => pure (l, "unreadable: " ++ show e, want)
                  pure (l, (stampsOf pg) t, want)) fixtureCases
  Right accounts <- readFile "stamp/checked-heads.desc"
    | Left e => do putStrLn ("FAIL the checked-heads fixture is unreadable: " ++ show e); exitFailure
  let cases =
        [ ("no stamp declared: no stamp, no head", (answer pg) (edits [] text), " | heads: ")
        , ("a stamp after the key's columns is a clock ordering its own child",
            (answer pg) (edits [tagWhen "[\"item\",\"tag\",\"when\"]"] text),
            "Tag.when: clock in child Tag.when at [\"item\", \"tag\"] | heads: child Tag.when keyed [\"refinement(3:Web6:ItemId)\", \"text\"] of int8")
        , ("a stamp no inclusion carries, outside the key, is refused GZ0219",
            (answer pg) (edits [tagWhen "[\"item\",\"tag\"]"] text), "refused GZ0219")
        , ("a stamp of a relation under a lock group is a clock of the group, keyed by the group's key",
            (answer pg) (edits [itemsGroup, tagInGroup "" "[\"item\",\"tag\",\"when\"]"] text),
            "Tag.when: clock in group Items at [\"item\"] | heads: group Items keyed [\"refinement(3:Web6:ItemId)\"] of int8")
        , ("two stamps of one clock at two domains are refused GZ0222",
            (answer pg) (edits [micros, itemsGroup, tagInGroup zwhenMicros "[\"item\",\"tag\",\"when\",\"zwhen\"]"] text), "refused GZ0222")
        , ("the checked installation decides its stamps once and holds each clock's one head",
            (installed pg) (edits [itemsGroup, tagInGroup "" "[\"item\",\"tag\",\"when\"]"] text), "group Items keyed [\"refinement(3:Web6:ItemId)\"] of int8")
        , ("a stamp no inclusion carries, first in the key, is refused GZ0220",
            (answer pg) (edits [tagWhen "[\"when\",\"item\",\"tag\"]"] text), "refused GZ0220")
        , ("a stamp an inclusion carries into a parent's clock is a reference at the key it carries",
            (answer pg) (edits ([itemAt, itemKey "[\"id\",\"at\"]", tagWhen "[\"item\",\"tag\"]"] ++ carriesAt) text),
            "Item.at: clock in child Item.at at [\"id\"]; Tag.when: reference to Item.at (clock) in child Item.at at [\"item\"] | heads: child Item.at keyed [\"refinement(3:Web6:ItemId)\"] of int8")
        , ("a stamp carried into a parent stamp that is no clock reaches nothing: both refused",
            (answer pg) (edits ([itemAt, tagWhen "[\"item\",\"tag\"]"] ++ carriesAt) text), "refused GZ0219 GZ0221")
        , ("the builder writes a clock from its own clock's head at the row's child",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
            (written pg) (MkName "Tag" Refl) "when" (edits [tagWhen "[\"item\",\"tag\",\"when\"]"] text), "stamped at child Web.Tag.when by [\"item\", \"tag\"]")
        , ("the builder writes a reference from its parent clock's head at the key its inclusion carries",
            (written pg) (MkName "Tag" Refl) "when" (edits ([itemAt, itemKey "[\"id\",\"at\"]", tagWhen "[\"item\",\"tag\"]"] ++ carriesAt) text),
            "stamped at child Web.Item.at by [\"item\"]")
        , ("the builder refuses a stamp the stamp check refuses, as it refuses it",
            (written pg) (MkName "Tag" Refl) "when" (edits [tagWhen "[\"item\",\"tag\"]"] text), "refused GZ0219")
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
            (written pg) "Tag" "when" (edits [tagWhen "[\"item\",\"tag\",\"when\"]"] text), "stamped at child Web.Tag.when by [\"item\", \"tag\"]")
        , ("the builder writes a reference from its parent clock's head at the key its inclusion carries",
            (written pg) "Tag" "when" (edits ([itemAt, itemKey "[\"id\",\"at\"]", tagWhen "[\"item\",\"tag\"]"] ++ carriesAt) text),
            "stamped at child Web.Item.at by [\"item\"]")
        , ("the builder refuses a stamp the stamp check refuses, as it refuses it",
            (written pg) "Tag" "when" (edits [tagWhen "[\"item\",\"tag\"]"] text), "refused GZ0219")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        , ("Codex 09:53: the installation holds two heads, one per clock (Independent.at's and AccountKey's, which the two stamped relations share)",
            (installed pg) accounts, "child Independent.at keyed [\"int4\", \"int8\", \"int8\"] of int8; group AccountKey keyed [\"int4\", \"int8\"] of int8") ] ++ fixtures
  results <- traverse (\(l, t, want) => do
               let got = t
               let ok = got == want
               putStrLn ((if ok then "ok   " else "FAIL ") ++ l ++ (if ok then "" else "\n     want " ++ want ++ "\n     got  " ++ got))
               pure ok) cases
  if all id results then putStrLn (show (length results) ++ " stamp checks hold") else exitFailure
