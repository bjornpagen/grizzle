module Grizzle.Lower.Write

-- A write program's function: one installed PL/pgSQL function per (program, served principal), owned by the
-- principal's writer role and called by its read role, whose body runs the program's changes (Lower.Change) after the
-- lock statement the robust plan ordered for the program; and the program's call statement per role.

import Data.List
import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
import Grizzle.Scalar.Sql
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Sql.PlPgSql
import Grizzle.Logical.Write
import Grizzle.Logical.Sql
import Grizzle.Analysis.Index
import Grizzle.Lower.Input
import Grizzle.Lower.Change
import Grizzle.Base.Bytes
import Grizzle.Encoding.Sha256
import Grizzle.Sql.Print
import Grizzle.Program
import Grizzle.Ddl.Object
import Grizzle.Ddl.Role
import Grizzle.Ddl.Functions
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Robust
import Grizzle.Analysis.LockId
import Grizzle.Access.Endpoint
import Grizzle.Access.Program
import Grizzle.Access.Views
import Grizzle.Lower.Locks
import Decidable.Equality

import Grizzle.Refusal
import Grizzle.Analysis.Storage
import Grizzle.Analysis.Storage.Decide

%default total

------------------------------------------------------------------------------------------------------------------------
-- The function and its calls

||| What the installation gives every write's lowering (C-MAIN's PlanContext once it lands): the root, the index plan
||| and its seeks, the naming, the storage plan, a refinement type's base and the most bytes a program's input may hold.
public export
record WriteContext where
  constructor MkWriteContext
  root : RootName
  demands : List SeekDemand
  planned : Planned demands
  catalogue : CatalogRender
  indexIdent : Index -> QualIdent
  storage : StoragePlan
  refinedBase : QualName -> Lookup ScalarTy
  inputMaxBytes : List ParamSpec -> Bits64

-- The lock statement's view of the function's inputs. A write's parameters are relation parameters (Lower.Change),
-- whose per-attribute arrays Lower.Locks cannot bind yet (it reads one composite array): a lock key over one is its
-- ICE, never a wrong lock id. The coarse lock plan takes whole relations only.
signatureOf : WriteContext -> Signature
signatureOf ctx = MkSignature [] [] ctx.refinedBase (sqlTypeOf ctx.catalogue.sqlNames) []

-- Length-framed, so a concatenation of parts hashed is injective.
framed : String -> Bytes
framed t = let b = bytesFromUtf8 t in concatBytesList [bytesFromUtf8 (show (byteLen b)), bytesFromList [58], b]

-- What a function's RETURNS states, for its content address.
returnsText : FnReturns -> String
returnsText ReturnsVoid = "void"
returnsText (Returns t) = printType t
returnsText (ReturnsSetOf q) = "setof " ++ printQual q

-- A function's content address: SHA-256 of its program's name, its printed body and RETURNS, its owner and caller, and
-- its parameters (each name and type framed), so any change to the installed function is a new object, and two
-- programs of one body (whose lock proofs are each their own program's) are two.
fnIdent : RootName -> FnKind -> DeclPath -> FnBody ev dp -> List FnParam -> SqlIdent -> SqlIdent -> QualIdent
fnIdent root kind path body params owner caller =
  let MkQualName (MkSchemaName sc) n = path.declName
      (content, domain) = the (ContentKind, DigestDomain) (case kind of
        WriteFunction => (WriteFn, digestDomain "grizzle.fn.w.v1" Refl)
        ApplyFunction => (ApplyFn, digestDomain "grizzle.fn.a.v1" Refl)) in
  spellIn (InternalsSchema root) (Content content (contentNameOf (sha256Domain domain
    (concatBytesList (map framed ([sc, n, printFnBody body, returnsText (fnReturns body), identText owner, identText caller]
      ++ concatMap (\p => [identText p.name, printType p.type]) params))))))

positions : Nat -> List a -> List Nat
positions _ [] = []
positions n (_ :: xs) = n :: positions (S n) xs

-- `SELECT * FROM fn($1, .., $n) AS l_0`: one row, the commit mark.
callSelect : QualIdent -> List FnParam -> SelectStmt
callSelect fn ps =
  MkSelectStmt False []
    (BodySingle (MkSelectCore SelectAll (SelectStar ::: [])
      [FromFn False (InstalledRows fn) (map EParam (positions 0 ps)) (spell (LowerAlias 0)) []] NoWhere [] NoHaving))
    [] NoLimit NoOffset NoRowLock

-- One served principal's role call and function: its writer role owns the function, its read role calls it. The
-- body is the program's, the same for every principal; only its owner, caller and name differ.
roleFunction : WriteContext -> FnKind -> (dp : DeclPath) -> (ps : List FnParam) -> (0 fits : (length ps <= 100) = True)
            -> FnBody ev dp -> DdlRoles -> ProvedProgram views -> Either WriteFault (RoleCall, DbObject ev)
roleFunction ctx kind dp ps fits body roles pp = do
  (reader, writer) <- case rolesOf roles pp.principal of
    Found rw => Right rw
    Missing => Left (Broken ("principal " ++ relText pp.principal.declName ++ " has no database roles"))
  role <- case userName pp.principal.declName.name of
    IsUserName u => Right u
    NotUserName why _ => Left (Broken ("principal " ++ why ++ " is not an author's name"))
  let fn = fnIdent (WriteContext.root ctx) kind dp body ps (roleIdent writer) (roleIdent reader)
  Right ( MkRoleCall role (mkStmt (callSelect fn ps) noAdvice (map (.type) ps)
                                  [MkColumn (identText (spell (LowerAlias 0))) (TyBuiltin TXid8)])
        , fnObject (MkFnSpec kind dp fn ps fits body) writer reader )

-- Each principal once (two proofs of one principal would install one function twice).
distinctPrincipals : List (ProvedProgram views) -> Either WriteFault (List (ProvedProgram views))
distinctPrincipals pps = go [] pps
  where
    go : List DeclPath -> List (ProvedProgram views) -> Either WriteFault (List (ProvedProgram views))
    go _ [] = Right pps
    go seen (p :: rest) = if elem p.principal seen
      then Left (Broken ("principal " ++ relText p.principal.declName ++ " proved twice"))
      else go (p.principal :: seen) rest

||| A program's functions, one per principal whose access proof admits it, each of `kind` under this installation's
||| lock proof for the program: the lock statement, then `stmts`. Shared by writes and loads' applies.
export
functionsFor : WriteContext -> FnKind -> {cat : Catalogue} -> (rp : RobustPlan cat) -> AccessProofs -> DdlRoles
            -> (w : WriteIR) -> Laid -> List PlStmt
            -> Either WriteFault (List1 RoleCall, List (DbObject (InstallationLocks rp)))
functionsFor ctx kind rp proofs roles w l stmts = do
  let ps = laidParams l
  Yes fits <- pure (decEq (length ps <= 100) True)
    | No _ => Left (Unsupported "a program of more than 100 function parameters (PostgreSQL's FUNC_MAX_ARGS)")
  pix <- case programIx rp w.path of
    Found pix => Right pix
    Missing => Left (Broken ("program " ++ relText w.path.declName ++ " is not in the robust plan's catalogue"))
  lock <- either (\(MkIce why) => Left (Broken why)) Right (lockStatement rp pix (signatureOf ctx))
  let body = MkFnBody [] (laidGuards l) [] lock stmts [] (ReturnsValue (EFnCall (Catalog FnPgCurrentXactId) []) (TyBuiltin TXid8))
  principals <- case provedFor proofs w.path of
    ProvedFor pps => distinctPrincipals pps
    NoSuchProgram => Left (Broken ("program " ++ relText w.path.declName ++ " has no access proofs"))
  fns <- traverse (roleFunction ctx kind w.path ps fits body roles) principals
  case fns of
    [] => Left (Broken ("no principal's access proof admits " ++ relText w.path.declName))
    (f :: fs) => Right (fst f ::: map fst fs, snd f :: map snd fs)

||| A program's meta: its name, its callers' roles and its input's byte bound.
export
metaOf : WriteContext -> WriteIR -> List1 RoleCall -> ProgramMeta
metaOf ctx w calls = MkProgramMeta (relText w.path.declName) (map (.role) calls) (ctx.inputMaxBytes w.params)

||| A call's write: its functions (functionsFor) and each change's footprint (the writer roles' privileges, Ddl.Plan's
||| grants). Every form this slice does not lower is refused at the program's node, before anything is planned. A
||| constraint needing a set-wise check never reaches here (Check.Schema refuses it in this slice), and a write that
||| maintains a stored relation is refused.
export
lowerWrite : WriteContext -> {cat : Catalogue} -> (rp : RobustPlan cat) -> AccessProofs -> DdlRoles -> (w : WriteIR)
          -> {0 d : Digest} -> Outcome (Program w.path d CapWrite, List (DbObject (InstallationLocks rp)), List Footprint)
lowerWrite ctx rp proofs roles w = either (faultOutcome w.at) Done $ do
  admitWrite w
  l <- layParams ctx.catalogue.sqlNames w.params
  case maintenanceOf ctx.storage w.path of
    [] => Right ()
    _ => Left (Unsupported "a write maintaining a stored relation")
  stmts <- lowerChanges (MkWriteEnv w.path ctx.demands ctx.planned ctx.catalogue l ctx.indexIdent) (writeChanges w)
  (calls, objs) <- functionsFor ctx WriteFunction rp proofs roles w l (map (.statement) stmts)
  Right (WriteProgram (metaOf ctx w calls) calls [], objs, map (.footprint) stmts)
