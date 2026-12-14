module InstantDdl

-- Stamped instants (Desc WritingInstant), checked and installed. With no argument, the checker's decisions: an
-- instant over a lock group whose key its relation's key leads with, in the key after it, of type instant, is
-- admitted; each other shape is refused at its attribute; an instant compared with a clocked int8 or with the
-- transaction time is refused as a type mismatch. With `sql`, the installation the PostgreSQL 19 property
-- (instant/instant.sh) runs: the schemas, the relations' tables and foreign keys, and each lock group's head, its grants
-- and its stamp function, one statement a line.

import Data.List
import Data.List1
import Data.String
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Desc.Ast
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Check.Schema
import Grizzle.Check.Program
import Grizzle.Check.Access
import Grizzle.Logical.Build
import Grizzle.Analysis.Index
import Grizzle.Analysis.Storage
import Grizzle.Analysis.Storage.Decide
import Grizzle.Ddl.Role
import Grizzle.Ddl.Object
import Grizzle.Ddl.Objects
import Grizzle.Ddl.Instant
import Grizzle.Ddl.Print
import Grizzle.Ddl.TupleCheck
import Grizzle.Sql.PlPgSql
import Grizzle.Json
import System

%default total

nm : String -> Name
nm s = case mkName s of
  IsName n => n
  EmptyName => MkName "empty" Refl

int4 : TypeDesc
int4 = TypeScalar ScalarInt4

instant : TypeDesc
instant = TypeScalar ScalarInstant

caller : String -> TypeDesc -> BaseAttributeDesc
caller n t = MkBaseAttribute (nm n) t WritingCaller

stamped : String -> String -> BaseAttributeDesc
stamped n g = MkBaseAttribute (nm n) instant (WritingInstant (nm g))

base : String -> List String -> BaseAttributeDesc -> List BaseAttributeDesc -> RelationDesc
base r key a as = MkRelation (nm r) (MkNonEmpty (nm "account") (map nm key)) (DefinitionBase WriteInsertOnly (MkNonEmpty a as))

-- Unit is keyed by an account, Child by an account and a device: two lock groups, one inside the other's key.
groups : List LockGroupDesc
groups =
  [ MkLockGroup (nm "Unit") (MkNonEmpty (MkAttribute (nm "account") int4) []) FirstInsertAny LockingKeyed
  , MkLockGroup (nm "Child") (MkNonEmpty (MkAttribute (nm "account") int4) [MkAttribute (nm "device") int4]) FirstInsertAny LockingKeyed ]

device : String -> String -> RelationDesc
device r g = base r ["device", "at"] (caller "account" int4) [caller "device" int4, stamped "at" g]

-- SignIn and SignOut stamp in Unit, Note in Child; Visit holds a stored instant (caller-written) that names a SignIn.
relations : List RelationDesc
relations =
  [ device "SignIn" "Unit", device "SignOut" "Unit", device "Note" "Child"
  , MkRelation (nm "Visit") (MkNonEmpty (nm "token") [])
      (DefinitionBase WriteInsertOnly (MkNonEmpty (caller "token" int4) [caller "account" int4, caller "device" int4, caller "at" instant])) ]

visited : ConstraintDesc
visited = MkConstraint (nm "VisitedSignIn") Hidden (RuleInclusion (side "Visit") (side "SignIn"))
  where
    side : String -> SideDesc
    side r = MkSide (nm r) (MkNonEmpty (TermAttribute (nm "account")) [TermAttribute (nm "device"), TermAttribute (nm "at")]) []

schemaOf : List RelationDesc -> List ConstraintDesc -> CompileInput
schemaOf rs cs =
  let layer = MkSchema (nm "Clock") [] [] [] [] rs cs groups [] [] [] [] [] [] [] [] []
  in MkCompileInput (MkSemanticDesc (nm "Clock") (MkNonEmpty layer [])) (MkSpanTable [] []) (MkEmitMap [])

clock : CompileInput
clock = schemaOf relations [visited]

-- The refusals of one schema, by code and path, or its admission (Nothing to report).
codesOf : Outcome a -> List (Bits32, String)
codesOf (Refused rs) = map (\r => (codeNumber r, place r.at)) (neToList rs)
  where
    codeNumber : Refusal -> Bits32
    codeNumber r = case refusalCodeNumber r.kind of MkBelow32 n _ => n
    place : RefusalAt -> String
    place (InDescription p) = printJsonPath p
    place _ = "?"
codesOf (Done _) = []
codesOf (Internal _) = [(0, "ICE")]

checked : List RelationDesc -> List ConstraintDesc -> List (Bits32, String)
checked rs cs = codesOf (checkSchema (schemaOf rs cs).description)

-- The logical build of a schema with one tuple constraint, its predicate `p` over SignIn (and an int8 and a
-- timestamp attribute beside the instant).
built : ExprDesc -> List (Bits32, String)
built p =
  let signIn = base "SignIn" ["device", "at"] (caller "account" int4)
                 [caller "device" int4, stamped "at" "Unit", caller "ms" (TypeScalar ScalarInt8), caller "began" (TypeScalar ScalarTimestamp)]
      i = schemaOf [signIn] [MkConstraint (nm "Compared") Hidden (RuleTuple (nm "SignIn") p)]
  in codesOf (andThen (checkSchema i.description) (\cs =>
       andThen (checkPolicies cs) (\cp => andThen (admitPrograms cs) (\ap => andThen (checkBindings cp ap) (\cb =>
         buildLogical cs cp ap cb)))))

field : String -> ExprDesc
field = ExprField . nm

at : Nat -> String
at j = "$.schemas[0].relations[0].definition.attributes[" ++ show j ++ "]"

check : String -> Bool -> IO Bool
check what ok = do
  putStrLn ((if ok then "ok   " else "FAIL ") ++ what)
  pure ok

-- One statement a line, with its terminator.
lines' : NonEmpty String -> List String
lines' ss = map (++ ";") (neToList ss)

ddl : DbObject (\_, _ => ()) -> List String
ddl o = lines' (printDdl o)

-- The installation, or its refusal.
install : Outcome (List String)
install =
  andThen (checkSchema clock.description) (\cs => case userName "Clock" of
    NotUserName _ _ => Internal (MkIce "Clock is an author's name")
    IsUserName root =>
      let internals = roleRef (MkRoleObj (spell (InternalsRole root)) InternalsRole)
          writer = roleRef (MkRoleObj (spell (WriterRole root root)) WriterRole) in
      andThen (schemaObjects cs emptyMap (MkIndexPlan []) (MkStoragePlan [] [])) (\os =>
      mapOutcome (\is =>
          concatMap ddl (map DbSchema (os.schemas ++ [spell (InternalsSchema root)]))
          ++ concatMap (ddl . DbTable) os.tables ++ concatMap (ddl . DbForeignKey) os.foreignKeys
          ++ concatMap (\o => ddl (DbTable o.head) ++ concatMap (ddl . DbGrant InternalsRole) o.grants ++ ddl (DbFunction o.stamp)) is)
        (instantObjects cs root internals [writer])))

covering
main : IO ()
main = do
  args <- getArgs
  case args of
    [_, "sql"] => case install of
      Done ls => traverse_ putStrLn ls
      Refused rs => do traverse_ (putStrLn . formatRefusal) (neToList rs); exitFailure
      Internal (MkIce m) => do putStrLn ("ICE " ++ m); exitFailure
    _ => do
      a <- check "instants over Unit and Child, a stored instant and its inclusion are admitted" (checked relations [visited] == [])
      b <- check "an instant of type int8 is refused (GZ0212)"
             (checked [base "SignIn" ["device", "at"] (caller "account" int4) [caller "device" int4, MkBaseAttribute (nm "at") (TypeScalar ScalarInt8) (WritingInstant (nm "Unit"))]] []
               == [(212, at 2)])
      c <- check "an instant outside its relation's key is refused (GZ0307)"
             (checked [base "SignIn" ["device"] (caller "account" int4) [caller "device" int4, stamped "at" "Unit"]] [] == [(307, at 2)])
      d <- check "an instant whose key does not lead with its lock group's key is refused (GZ0307)"
             (checked [MkRelation (nm "SignIn") (MkNonEmpty (nm "device") [nm "account", nm "at"])
                         (DefinitionBase WriteInsertOnly (MkNonEmpty (caller "account" int4) [caller "device" int4, stamped "at" "Unit"]))] []
               == [(307, at 2)])
      e <- check "a key attribute of another type than its lock group's is refused (GZ0308)"
             (checked [base "SignIn" ["device", "at"] (caller "account" (TypeScalar ScalarInt8)) [caller "device" int4, stamped "at" "Unit"]] []
               == [(308, at 2)])
      f <- check "an instant over an undeclared lock group is refused at its attribute"
             (map snd (checked [device "SignIn" "Nowhere"] []) == [at 2])
      g <- check "an instant compared with a clocked int8 (milliseconds) is refused"
             (built (ExprCompare CompareGe (field "at") (field "ms")) /= [])
      h <- check "an instant compared with the transaction time is refused"
             (built (ExprCompare CompareGe (field "at") ExprTransactionTime) /= [])
      i <- check "instants compare with instants"
             (built (ExprCompare CompareGe (field "at") (field "at")) == [])
      if all id [a, b, c, d, e, f, g, h, i] then exitSuccess else exitWith (ExitFailure 1)
