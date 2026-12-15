||| scripts/codemod/physical-names.ts, written from Grizzle.Name: the TypeScript statement of how a law's name becomes
||| the physical names PostgreSQL holds it by, so a TypeScript derivation of law names (scripts/codemod/law-names.ts)
||| budgets each physical name, never re-implements the spelling. Each function is Name's `spell` of its object over
||| placeholder names, its text a template the placeholders become the arguments of; NAME_BYTES is PgAxiom's
||| pgMaxIdentifierBytes.
|||
||| `grizzle-ir-names-gen` (run from compiler/ir/test, no argument) compares the committed file with what the spelling
||| writes and fails on any difference; `grizzle-ir-names-gen write <dir>` writes it into `<dir>`.
module NamesGen

import Data.List
import Data.String
import System
import System.File
import Grizzle.Base.Prelude
import Grizzle.PgAxiom
import Grizzle.UserName
import Grizzle.Name

%default total

||| A placeholder, a name the rule admits, and the TypeScript parameter it stands for.
record Placeholder where
  constructor MkPlaceholder
  name : String
  parameter : String

table : Placeholder
table = MkPlaceholder "PlaceholderTable" "table"

declaration : Placeholder
declaration = MkPlaceholder "PlaceholderDeclaration" "declaration"

tag : Placeholder
tag = MkPlaceholder "PlaceholderTag" "tag"

||| `text` with each placeholder's name the template's `${parameter}`, every other character as it is (escaped for a
||| template literal).
template : List Placeholder -> String -> String
template ps s = pack (go (unpack s))
  where
    escaped : Char -> List Char
    escaped c = if c == '`' || c == '\\' || c == '$' then ['\\', c] else [c]
    go : List Char -> List Char
    go [] = []
    go cs@(c :: rest) = case find (\p => isPrefixOf (unpack p.name) cs) ps of
      Just p => unpack ("${" ++ p.parameter ++ "}") ++ go (assert_smaller cs (drop (length (unpack p.name)) cs))
      Nothing => escaped c ++ go rest

||| The declaration of `name`, a function of the placeholders `text` holds, in order, as TypeScript and as oxfmt writes
||| it: `export const name = (table: string, ...): string => \`...\``, the parameter alone where the text is one
||| placeholder, broken after the arrow where the line passes oxfmt's 100 columns.
declare : String -> List Placeholder -> String -> String
declare name ps text =
  let held = filter (\p => isInfixOf p.name text) ps
      body = case held of
        [p] => if text == p.name then p.parameter else "`" ++ template held text ++ "`"
        _ => "`" ++ template held text ++ "`"
      arrow = "export const " ++ name ++ " = (" ++ joinBy ", " (map (\p => p.parameter ++ ": string") held) ++ "): string =>"
      line = arrow ++ " " ++ body
  in if length line > 100 then arrow ++ "\n\t" ++ body else line

||| The placeholder as an author's name, or the generator's failure.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
userOf : Placeholder -> Either String IdentName
userOf p = case identName p.name of
  IsIdentName u => Right u
  NotIdentName _ => Left ("placeholder " ++ p.name ++ " is no author's name")
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
userOf : Placeholder -> Either String UserName
userOf p = case userName p.name of
  IsUserName u => Right u
  NotUserName _ _ => Left ("placeholder " ++ p.name ++ " is no author's name")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| The file's text.
physicalNames : Either String String
physicalNames = do
  t <- userOf table
  d <- userOf declaration
  g <- userOf tag
  let primary = identText (spell (Derived PrimaryKeyName (OnUser t [])))
      domainCheck = identText (spell (TableConstraint t (DomainCheck g)))
      unique = identText (spell (Derived UniqueName (OnUser t [d])))
      declared = identText (spell (TableConstraint t (DeclaredConstraint d)))
  Right (unlines
    [ "/**"
    , " * The physical names PostgreSQL holds a law by, written from compiler/ir/src/Grizzle/Name.idr's `spell` by"
    , " * compiler/ir/test grizzle-ir-names-gen: no hand-written copy. A TypeScript derivation of a law's name budgets"
    , " * every physical name the law yields here (scripts/codemod/law-names.ts)."
    , " */"
    , ""
    , "/** PostgreSQL's longest name in bytes (Grizzle.PgAxiom pgMaxIdentifierBytes, NAMEDATALEN - 1). */"
    , "export const NAME_BYTES = " ++ show (cast {to = Nat} pgMaxIdentifierBytes)
    , ""
    , "/** A table's primary key (and its index), in its schema's namespace (Name's Derived PrimaryKeyName). */"
    , declare "primaryKeyName" [table] primary
    , ""
    , "/**"
    , " * A table's UNIQUE beside its primary key, by the declaration it first stands for (a declared key, else an inclusion"
    , " * referencing it), in its schema's namespace (Name's Derived UniqueName)."
    , " */"
    , declare "uniqueName" [table, declaration] unique
    , ""
    , "/** A declared constraint (a foreign key, a tuple CHECK) in its table's namespace, by its name alone (Name's DeclaredConstraint). */"
    , declare "declaredName" [table, declaration] declared
    , ""
    , "/** A domain's CHECK, by its type's tag, in the domain's namespace (Name's DomainCheck). */"
    , declare "domainCheckName" [tag] domainCheck
    ])

covering
abort : String -> IO ()
abort m = do
  putStrLn ("grizzle-ir-names-gen: " ++ m)
  exitWith (ExitFailure 1)

covering
main : IO ()
main = do
  args <- getArgs
  case physicalNames of
    Left m => abort m
    Right text => case drop 1 args of
      ["write", dir] => do
        Right () <- writeFile (dir ++ "/physical-names.ts") text
          | Left e => abort (dir ++ "/physical-names.ts: " ++ show e)
        putStrLn ("grizzle-ir-names-gen: wrote " ++ dir ++ "/physical-names.ts")
      [] => do
        let file = "../../../scripts/codemod/physical-names.ts"
        Right committed <- readFile file
          | Left e => abort (file ++ ": " ++ show e)
        if committed == text
          then putStrLn "grizzle-ir-names-gen: physical-names.ts is Grizzle.Name's"
          else abort (file ++ " differs from Grizzle.Name's spelling: regenerate it (grizzle-ir-names-gen write <dir>)")
      _ => abort "usage: grizzle-ir-names-gen [write <dir>]"
