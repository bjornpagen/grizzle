||| A migration's data steps (Migrate.Auth.DataStep), resolved against the installation a draft installs: each step's
||| call of the write function of its program that its principal calls, on its arguments read by the function's own
||| parameter types (Ddl.Alter CallProgram), its lock subjects the tables its program writes and reads by the catalogue.
||| A step names no SQL: what it may change is what its program may, under the program's keyed locks and checks.
module Grizzle.Migrate.Steps

import Data.List
import Data.Vect
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Name
import Grizzle.UserName
import Grizzle.Desc.Ast
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Ddl.Object
import Grizzle.Ddl.Function
import Grizzle.Ddl.Objects
import Grizzle.Ddl.Alter
import Grizzle.Ddl.Outcomes
import Grizzle.Analysis.Catalogue
import Grizzle.Migrate.Auth

%default total

-- A refusal of a data step, at the installation (the step's flag is the command line's, which names it).
stepRefusal : RefusalKind -> Outcome a
stepRefusal k = Refused (MkNonEmpty (MkRefusal (InDescription []) k) [])

-- The texts as exactly n arguments, or none when they are not n.
argsOf : (n : Nat) -> List PgText -> Lookup (Vect n PgText)
argsOf Z [] = Found []
argsOf (S n) (t :: ts) = mapLookup (t ::) (argsOf n ts)
argsOf _ _ = Missing

-- Whether every argument is an empty array: a call of no row (a call of no parameter is not one).
ofNoRow : Vect n FnParam -> Vect n PgText -> Bool
ofNoRow [] [] = False
ofNoRow ps ts = all (\(p, t) => isArray p.type && t.raw == "{}") (toList (zip ps ts))
  where
    isArray : SqlType -> Bool
    isArray (TyArray _) = True
    isArray _ = False

-- The tables a program's statements write or lock, and the ones it only reads, by its catalogue facts.
stepTables : Catalogue -> DeclPath -> Outcome (List QualIdent, List QualIdent)
stepTables cat path =
  let accesses = concatMap (\p => if p.path == path then concatMap (\s => neToList s.accesses) (neToList (programStatements p)) else [])
                           cat.programs
      written = nub (map (.rel.relName) (filter (\a => opWrites a.op) accesses))
      read = filter (\r => not (elem r written)) (nub (map (.rel.relName) accesses)) in
  andThen (traverseO tableIdentOf written) (\ws => mapOutcome (\rs => (ws, rs)) (traverseO tableIdentOf read))

||| A step's call: the installed write function of the step's program that its principal calls (its read role the
||| function's one caller), on its arguments, refused when no such function is installed (GZ1019), when the arguments are
||| not its parameters in number (GZ1020), or when they are rows of no row (GZ1021).
export
stepCall : (root : RootName) -> (objects : List (DbObject ev)) -> Catalogue -> DataStep -> Outcome (DdlChange ev)
stepCall root objects cat s =
    let caller = spell (Grizzle.Name.ReadRole root s.principal) in
    case concatMap (calledBy caller) objects of
      [w] => case argsOf (writeSpec w).arity s.args of
        Missing => stepRefusal (StepArity s.program (writeSpec w).arity (length s.args))
        Found args =>
          if ofNoRow (writeSpec w).params args then stepRefusal (StepEmpty s.program) else
          mapOutcome (\(ws, rs) => CallProgram w s.claims args ws rs) (stepTables cat (writeSpec w).path)
      [] => stepRefusal (StepUnserved s.program s.principal)
      _ => Internal (MkIce InMigrateDraft (TwoWhereOne TwiceObject WholeInstallation))
  where
    calledBy : SqlIdent -> DbObject ev -> List (WriteFunctionObj ev)
    calledBy caller (DbWriteFunction w) =
      case (writeSpec w).kind of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
        WriteFunction => if (writeSpec w).path.declName.name.userNameText == s.program.text && writeCaller w == caller then [w] else []
=======
        WriteFunction => if (writeSpec w).path.declName.name == s.program.text && writeCaller w == caller then [w] else []
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
        WriteFunction => if (writeSpec w).path.declName.name == s.program.text && writeCaller w == caller then [w] else []
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        ApplyFunction => []
    calledBy _ _ = []

