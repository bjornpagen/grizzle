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

-- Whether every array argument is empty: a call of no row (a call of no array parameter is not one).
ofNoRow : Vect n FnParam -> Vect n PgText -> Bool
ofNoRow ps ts =
  let arrays = filter (\(p, _) => isArray p.type) (toList (zip ps ts)) in
  not (null arrays) && all (\(_, t) => t.raw == "{}") arrays
  where
    isArray : SqlType -> Bool
    isArray (TyArray _) = True
    isArray _ = False

-- The tables a program's statements write or lock, and the ones it only reads, by its catalogue facts,
-- routed through the installation's physical PostgreSQL schema mapping.
stepTables : SemanticDesc -> Catalogue -> DeclPath -> Outcome (List QualIdent, List QualIdent)
stepTables desc cat path =
  let accesses = concatMap (\p => if p.path == path then concatMap (\s => neToList s.accesses) (neToList (programStatements p)) else [])
                           cat.programs
      written = nub (map (.rel.relName) (filter (\a => opWrites a.op) accesses))
      read = filter (\r => not (elem r written)) (nub (map (.rel.relName) accesses))
      physTable = tableIdentOfWith (\sc => pgSchemaTextOf desc sc.schemaText) in
  andThen (traverseO physTable written) (\ws => mapOutcome (\rs => (ws, rs)) (traverseO physTable read))

||| A step's call: the installed write function of the step's program that its principal calls (its read role the
||| function's one caller), on its arguments, refused when no such function is installed (GZ1019), when the arguments are
||| not its parameters in number (GZ1020), or when they are rows of no row (GZ1021).
export
stepCall : SemanticDesc -> (root : RootName) -> (objects : List (DbObject ev)) -> Catalogue -> DataStep -> Outcome (DdlChange ev)
stepCall desc root objects cat s =
    let caller = spell (Grizzle.Name.ReadRole root s.principal) in
    case concatMap (calledBy caller) objects of
      [w] => case argsOf (writeSpec w).arity s.args of
        Missing => stepRefusal (StepArity s.program (writeSpec w).arity (length s.args))
        Found args =>
          if ofNoRow (writeSpec w).params args then stepRefusal (StepEmpty s.program) else
          mapOutcome (\(ws, rs) => CallProgram w s.claims args ws rs) (stepTables desc cat (writeSpec w).path)
      [] => stepRefusal (StepUnserved s.program s.principal)
      _ => Internal (MkIce InMigrateDraft (TwoWhereOne TwiceObject WholeInstallation))
  where
    calledBy : SqlIdent -> DbObject ev -> List (WriteFunctionObj ev)
    calledBy caller (DbWriteFunction w) =
      case (writeSpec w).kind of
        WriteFunction => if (writeSpec w).path.declName.name.userNameText == s.program.text && writeCaller w == caller then [w] else []
        ApplyFunction => []
    calledBy _ _ = []

