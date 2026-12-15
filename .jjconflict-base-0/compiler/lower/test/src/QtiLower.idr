||| Lane N-EMIT: real QTI programs, carved from QTI's own description (fixtures/, by carve.ts, nothing hand-written),
||| through the whole lowering: the checkers, the logical IR, Lower.Program, the emitters and the DDL. Each case's
||| generated module and DDL are goldens under golden/<case>/. The module is its one TypeScript form, `<name>.schema.g.ts`:
||| its `.g.js` and `.g.d.ts` are that form's types stripped and its declarations, which scripts/boundary.ts holds
||| token for token, and as TypeScript under the root tsconfig's golden root it is typechecked and linted like any
||| module. `build/exec/grizzle-lower-qti` checks them (from compiler/lower/test), `… write` rewrites them. A refusal or
||| an ICE anywhere fails the case, printed.
module QtiLower

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.Lower.Locks
import Grizzle.Ddl.Function
import Grizzle.PgAxiom
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.Lower.Locks
import Grizzle.Ddl.Function
import Grizzle.PgAxiom
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Lower.Locks
import Grizzle.Ddl.Function
import Grizzle.PgAxiom
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Lower.Locks
import Grizzle.Ddl.Function
import Grizzle.PgAxiom
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Data.List
import Data.String
import System
import System.File
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Base.Collections
import Grizzle.Types
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.Desc.Located
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.Desc.Located
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Desc.Located
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Desc.Located
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Json
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Desc.Ast
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.Desc.Encode
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.Desc.Encode
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Desc.Encode
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Desc.Encode
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Desc.Decode
import Grizzle.Check.Schema
import Grizzle.Check.Program
import Grizzle.Check.Access
import Grizzle.Check.Installation
import Grizzle.Logical.Build
import Grizzle.Emit.TsAst
import Grizzle.Emit.Codecs
import Grizzle.Emit.Js
import Grizzle.Emit.Dts
import Grizzle.Lower.Program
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
import Grizzle.Lower.Prepared
import Grizzle.Lower.Endpoints
import Grizzle.Emit.Http
import Grizzle.Emit.Mcp
import Grizzle.Emit.OpenApi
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
import Grizzle.Lower.Login
import Grizzle.Ddl.Object
import Grizzle.Sql.PlPgSql
import Grizzle.Analysis.LockId
import Grizzle.Analysis.Robust
import Grizzle.Analysis.Catalogue
import Grizzle.Access.Views
import Grizzle.Ddl.EnumCodes
import Grizzle.Program
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Sql.Print
import Grizzle.Name
import Grizzle.Analysis.Entails
import Grizzle.Analysis.Storage
import Grizzle.Access.Endpoint
import Grizzle.Plan.Catalogue
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.Desc.History
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Data.List1
import Grizzle.Desc.History
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Data.List1
import Grizzle.Desc.History
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Data.List1
import Grizzle.Desc.History
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

%default total

||| A case: its fixture, its golden directory, and the generated module's name.
record Case where
  constructor MkCase
  fixture : String
  golden : String
  moduleName : String

cases : List Case
cases =
  [ MkCase "fixtures/pantry-packageOf.desc" "golden/pantry-packageof/" "pantry"
  , MkCase "fixtures/qti-modulePathsOf.desc" "golden/qti-modulepaths/" "timeback"
  , MkCase "fixtures/shop.desc" "golden/shop/" "shop"
  , MkCase "fixtures/lock-pair.desc" "golden/lock-pair/" "shelves"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
  , MkCase "fixtures/erase.desc" "golden/erase/" "learning"
  , MkCase "fixtures/founded.desc" "golden/founded/" "shelves"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  , MkCase "fixtures/erase.desc" "golden/erase/" "learning"
  , MkCase "fixtures/founded.desc" "golden/founded/" "shelves"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  , MkCase "fixtures/erase.desc" "golden/erase/" "learning"
  , MkCase "fixtures/founded.desc" "golden/founded/" "shelves"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  , MkCase "fixtures/erase.desc" "golden/erase/" "learning"
  , MkCase "fixtures/founded.desc" "golden/founded/" "shelves"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  , MkCase "fixtures/qti-media.desc" "golden/qti-media/" "timeback"
  , MkCase "fixtures/qti-media-whole.desc" "golden/qti-media-whole/" "timeback"
  , MkCase "fixtures/qti-media-given.desc" "golden/qti-media-given/" "timeback"
  , MkCase "fixtures/guard.desc" "golden/guard/" "guard"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  , MkCase "fixtures/put.desc" "golden/put/" "guard" ]

refusalLine : Refusal -> String
refusalLine r = codeText (refusalCodeNumber r.kind) ++ " " ++ at r.at ++ " " ++ formatRefusal r
  where
    at : RefusalAt -> String
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  , MkCase "fixtures/put.desc" "golden/put/" "guard"
  , MkCase "fixtures/helper.desc" "golden/helper/" "timeback"
  , MkCase "fixtures/keyed.desc" "golden/keyed/" "shop"
  , MkCase "fixtures/bags.desc" "golden/bags/" "bags"
  , MkCase "fixtures/documents.desc" "golden/documents/" "documents"
  , MkCase "fixtures/den-due.desc" "golden/den-due/" "jobs"
  , MkCase "fixtures/parent-derived.desc" "golden/parent-derived/" "shop"
  , MkCase "fixtures/derived-probes.desc" "golden/derived-probes/" "shop"
  , MkCase "fixtures/derived-keys.desc" "golden/derived-keys/" "sittings"
  , MkCase "fixtures/derived-shaped.desc" "golden/derived-shaped/" "shop"
  , MkCase "fixtures/founded-law.desc" "golden/founded-law/" "shop"
  , MkCase "fixtures/pull-tally.desc" "golden/pull-tally/" "checks"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  , MkCase "fixtures/derived-union.desc" "golden/derived-union/" "shop"
  , MkCase "fixtures/child-derived.desc" "golden/child-derived/" "shop"
  , MkCase "fixtures/owner-page.desc" "golden/owner-page/" "owned"
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  , MkCase "fixtures/lamb-laws.desc" "golden/lamb-laws/" "lamb"
  , MkCase "fixtures/derived-union.desc" "golden/derived-union/" "shop"
  , MkCase "fixtures/child-derived.desc" "golden/child-derived/" "shop"
  , MkCase "fixtures/owner-page.desc" "golden/owner-page/" "owned"
  , MkCase "fixtures/owner-positioned.desc" "golden/owner-positioned/" "owned"
  , MkCase "fixtures/owner-positioned-range.desc" "golden/owner-positioned-range/" "owned"
  , MkCase "fixtures/owner-positioned-range-desc.desc" "golden/owner-positioned-range-desc/" "owned"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  , MkCase "fixtures/constant-parent.desc" "golden/constant-parent/" "shop"
  , MkCase "fixtures/gated.desc" "golden/gated/" "web"
  , MkCase "fixtures/sums.desc" "golden/sums/" "sums"
  , MkCase "fixtures/ruled-correlated.desc" "golden/ruled-correlated/" "shop"
  , MkCase "fixtures/scan.desc" "golden/scan/" "shop"
  , MkCase "fixtures/door.desc" "golden/door/" "shop"
  , MkCase "fixtures/owner-whole.desc" "golden/owner-whole/" "owned"
  , MkCase "fixtures/partial-key.desc" "golden/partial-key/" "shop"
  , MkCase "fixtures/values.desc" "golden/values/" "shop"
  , MkCase "fixtures/claims-arms.desc" "golden/claims-arms/" "web"
  , MkCase "fixtures/strata.desc" "golden/strata/" "strata"
  , MkCase "fixtures/load.desc" "golden/load/" "load"
  , MkCase "fixtures/self-joined-test.desc" "golden/self-joined-test/" "web"
  , MkCase "fixtures/nested-antijoin-grouped.desc" "golden/nested-antijoin-grouped/" "checks"
  , MkCase "fixtures/current-counts.desc" "golden/current-counts/" "checks"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
  , MkCase "fixtures/fence-scope.desc" "golden/fence-scope/" "lam"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  , MkCase "fixtures/fence-scope.desc" "golden/fence-scope/" "lam"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  , MkCase "fixtures/fence-scope.desc" "golden/fence-scope/" "lam"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  , MkCase "fixtures/load-sets.desc" "golden/load-sets/" "sets"
  , MkCase "fixtures/derived-query.desc" "golden/derived-query/" "shop"
  , MkCase "fixtures/owned-setwise.desc" "golden/owned-setwise/" "owned"
  , MkCase "fixtures/gapless.desc" "golden/gapless/" "docs"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
  , MkCase "fixtures/dense-sequence.desc" "golden/dense-sequence/" "ledger"
  , MkCase "fixtures/hierarchy.desc" "golden/hierarchy/" "standards"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  , MkCase "fixtures/dense-sequence.desc" "golden/dense-sequence/" "ledger"
  , MkCase "fixtures/hierarchy.desc" "golden/hierarchy/" "standards"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  , MkCase "fixtures/dense-sequence.desc" "golden/dense-sequence/" "ledger"
  , MkCase "fixtures/hierarchy.desc" "golden/hierarchy/" "standards"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  , MkCase "fixtures/bool-conjuncts.desc" "golden/bool-conjuncts/" "shop"
  , MkCase "fixtures/inferred-heads.desc" "golden/inferred-heads/" "shop"
  , MkCase "fixtures/counts.desc" "golden/counts/" "pulls"
  , MkCase "fixtures/mutable-cycle.desc" "golden/mutable-cycle/" "shop"
  -- lane PU's leavers repro (qti-pie, 14 Dec): Unscored = Doc ▷ Score under the write-once ShelfUnit, Claim ⊆ Unscored;
  -- foundShelf inserts Score at the shelves it founds, so it removes no Unscored row stood before the call (leaversNone)
  -- and states no leavers' probe; leavers-positive, Score joined positively, its control
  , MkCase "fixtures/leavers.desc" "golden/leavers/" "lv"
  , MkCase "fixtures/leavers-positive.desc" "golden/leavers-positive/" "lv"
  , MkCase "fixtures/stored-derived.desc" "golden/stored-derived/" "shop"
  , MkCase "fixtures/stored-fill.desc" "golden/stored-fill/" "shop"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
  , MkCase "fixtures/stored-positioned.desc" "golden/stored-positioned/" "shop"
  , MkCase "fixtures/live-entry.desc" "golden/live-entry/" "shop"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  , MkCase "fixtures/stored-positioned.desc" "golden/stored-positioned/" "shop"
  , MkCase "fixtures/live-entry.desc" "golden/live-entry/" "shop"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  , MkCase "fixtures/stored-positioned.desc" "golden/stored-positioned/" "shop"
  , MkCase "fixtures/live-entry.desc" "golden/live-entry/" "shop"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  , MkCase "fixtures/greatest.desc" "golden/greatest/" "shop"
  , MkCase "fixtures/greatest-correlated.desc" "golden/greatest-correlated/" "shop"
  , MkCase "fixtures/derived-write.desc" "golden/derived-write/" "shop"
  , MkCase "fixtures/marks.desc" "golden/marks/" "owned"
  , MkCase "fixtures/lets.desc" "golden/lets/" "lets"
  , MkCase "fixtures/bulk.desc" "golden/bulk/" "bulk"
  , MkCase "fixtures/added.desc" "golden/added/" "shop"
  , MkCase "fixtures/added-strata.desc" "golden/added-strata/" "shop"
  , MkCase "fixtures/branches.desc" "golden/branches/" "branches"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  , MkCase "fixtures/union-literal-first.desc" "golden/union-literal-first/" "shop" ]
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  , MkCase "fixtures/union-literal-first.desc" "golden/union-literal-first/" "shop"
  , MkCase "fixtures/added-param.desc" "golden/added-param/" "shop"
  , MkCase "fixtures/unserved-reads.desc" "golden/unserved-reads/" "shop"
  , MkCase "fixtures/exists-any.desc" "golden/exists-any/" "shop" ]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

refusalLine : Refusal -> String
refusalLine r = codeText (refusalCodeNumber r.kind) ++ " " ++ at r.at ++ " " ++ renderDoc (refusalMessage r)
  where
    at : RefusalAt -> String
    at (InPlace p) = printJsonPath (placedPath p)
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
    at (InDescription p) = printJsonPath p
    at _ = "?"

failure : Outcome a -> List String
failure (Done _) = []
failure (Refused rs) = map refusalLine (neToList rs)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
failure (Internal (MkIce m)) = ["ICE " ++ m]

||| Each read's statement and each write's call (one a role, in role order) as psql prepares it, each once (two programs
||| may run one statement), under its plan advice as the runtime's prologue sets it: `SET pg_plan_advice.advice =
||| <advice>; PREPARE <name>(<params>) AS <text>;`, what the PG19 proof (pg19-qti.sh) runs against the installed DDL, in
||| a session that loaded pg_plan_advice (as the server's preload does for the runtime).
prepares : List ProgramSpec -> List String
prepares ps = nub (concatMap prepare ps)
  where
    -- PostgreSQL refuses an empty parameter list: a statement of none prepares without one.
    types : List SqlType -> String
    types [] = ""
    types ts = "(" ++ joinBy ", " (map wireTypeText ts) ++ ")"
    line : Stmt -> String
    line st = "SET pg_plan_advice.advice = " ++ printTextLiteral (printAdvice (stmtAdvice st)) ++ "; PREPARE "
              ++ identText (stmtName st) ++ types (stmtParams st) ++ " AS " ++ stmtText st ++ ";"
    prepare : ProgramSpec -> List String
    prepare (MkProgramSpec _ _ _ _ _ _ _ (ReadCase _ sp) _) = [line sp.statement]
    prepare (MkProgramSpec _ _ _ _ _ _ _ (WriteCase _) roles) = map (\(_, sp) => line sp.statement) (mapToList roles)
    prepare _ = []

||| Every golden file of a case, or why it has none.
filesOf : Case -> CompileInput -> Either (List String) (List (String, String))
filesOf c i = case checkInstallation i of
  Done ci => case lower ci of
    Done lp =>
      let moduleO = andThen (moduleTypes (loweredPrograms lp) (loweredLogins lp)) (\types =>
                    andThen (moduleValues (loweredPrograms lp) (loweredLogins lp)) (\values => mergeDecls [types, values])) in
      case moduleO of
        Done decls =>
          let m = MkTsModule decls in
          Right [ (c.moduleName ++ ".schema.g.ts", printTs Ts m)
                , (c.moduleName ++ ".ddl.sql", unlines (installationDdl (loweredObjects lp)))
                , (c.moduleName ++ ".statements.sql", unlines (prepares (loweredPrograms lp))) ]
        other => Left (failure other)
    other => Left (failure other)
  other => Left (failure other)

covering
runCase : Bool -> Case -> IO Nat
runCase write c = do
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
failure (Internal m) = ["ICE " ++ (renderDoc (iceDoc m))]

||| Every golden file of a case, or why it has none.
filesOf : (0 pg : Pg19Assumed) -> Case -> CompileInput -> Either (List String) (List (String, String))
filesOf pg c i = case (checkInstallation pg) Fresh authorsOnly i of
  Done ci => case lower BootstrapSuperuser AdviceOff ci noBundleImports of
    Done lp =>
      let eps = loweredEndpoints lp
          moduleO = andThen (moduleTypes (loweredPrograms lp) (loweredLogins lp)) (\types =>
                    andThen (moduleValues (servedBy (loweredLogins lp)) (loweredPrograms lp) (loweredLogins lp)) (\values =>
                    andThen (mapOutcome concat (gatherAll (\e => endpointsOf e.spec e.http e.mcp) eps)) (\endpoints =>
                      mergeDecls [types, values, endpoints])))
          docsO = mapOutcome concat (gatherAll documents eps) in
      case both moduleO docsO of
        Done (decls, docs) =>
          let m = MkTsModule decls in
          Right ([ (c.moduleName ++ ".schema.g.ts", printTs Ts m)
                 , (c.moduleName ++ ".ddl.sql", unlines (installationDdl (loweredObjects lp)))
                 , (c.moduleName ++ ".statements.sql", unlines (prepares (loweredPrograms lp)))
                 , (c.moduleName ++ ".programs.json", printJson (programsJson (loweredPrograms lp)) ++ "\n") ] ++ docs)
        Refused rs => Left (failure (the (Outcome ()) (Refused rs)))
        Internal m => Left (failure (the (Outcome ()) (Internal m)))
    other => Left (failure other)
  other => Left (failure other)
  where
    -- A login's documents as golden files: its OpenAPI document and its MCP catalogue, each where it has one.
    documents : LoginEndpoints -> Outcome (List (String, String))
    documents e =
      let login = loginExport e.spec in
      mapOutcome (\api => map (\d => (login ++ ".openapi.json", printJson d ++ "\n")) api
                          ++ map (\d => (login ++ ".mcp.json", printJson d ++ "\n")) (mcpCatalogue e.spec e.mcp))
        (openApiDocument e.spec e.spec.login.contractId e.http)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The judges' content addressing, held on every case's DDL: a law's judge (`j__…`) is named by the digest of its whole
||| definition, so each name is created once (one definition: two alike share it), and no two identical definitions stand
||| under different names. Each line is a refusal of that law.
judgesAddressed : String -> List String
judgesAddressed ddl =
  let fns = mapMaybe judge (lines ddl) in
  concatMap (\(n, _) => if length (filter (\(n', _) => n' == n) fns) > 1 then ["a judge named " ++ n ++ " is created twice"] else []) fns
    ++ concatMap (\(n, d) => if any (\(n', d') => n' /= n && d' == d) fns then ["judge " ++ n ++ "'s definition stands under another name"] else []) fns
  where
    -- a judge's name (its text up to its parameter list) and its definition (the rest)
    judge : String -> Maybe (String, String)
    judge l =
      let lead = "CREATE FUNCTION " in
      if isPrefixOf lead l && isInfixOf ".j__" (substr 0 120 l)
        then let rest = substr (length lead) (length l) l
                 (n, d) = break (== '(') rest in Just (n, d)
        else Nothing

covering
runCase : (0 pg : Pg19Assumed) -> Bool -> Case -> IO Nat
runCase pg write c = do
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
covering
runCase : (0 pg : Pg19Assumed) -> Bool -> Case -> IO Nat
runCase pg write c = do
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  Right text <- readFile c.fixture
    | Left e => do putStrLn (c.fixture ++ ": " ++ show e); pure 1
  case decodeInputBytes (bytesFromUtf8 (trim text)) of
    NotDecoded u => do putStrLn (c.fixture ++ ": not a compile input: " ++ printJsonPath u.path ++ " " ++ u.message); pure 1
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    Decoded i => case filesOf c i of
=======
    Decoded i => case (filesOf pg) c i of
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    Decoded i => case (filesOf pg) c i of
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    Decoded i => case (filesOf pg) c i of
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      Left lines => do putStrLn (c.fixture ++ ": refused"); traverse_ putStrLn lines; pure 1
      Right fs => case concatMap (\(n, t) => if isSuffixOf ".ddl.sql" n then judgesAddressed t else []) fs of
        [] => if write then do traverse_ (\(n, t) => writeFile (c.golden ++ n) t) fs; putStrLn ("wrote " ++ c.golden); pure 0
              else check fs 0
        bad => do putStrLn (c.fixture ++ ": judges not content-addressed"); traverse_ putStrLn bad; pure 1
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
    Decoded i => case (filesOf pg) c i of
      Left lines => do putStrLn (c.fixture ++ ": refused"); traverse_ putStrLn lines; pure 1
      Right fs => if write then do traverse_ (\(n, t) => writeFile (c.golden ++ n) t) fs; putStrLn ("wrote " ++ c.golden); pure 0
                  else check fs 0
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  where
    check : List (String, String) -> Nat -> IO Nat
    check [] n = pure n
    check ((f, t) :: rest) n = do
      r <- readFile (c.golden ++ f)
      case r of
        Right g => if g == t then check rest n else do putStrLn ("DIFFERS " ++ c.golden ++ f); check rest (S n)
        Left e => do putStrLn ("MISSING " ++ c.golden ++ f); check rest (S n)

||| `survey <file>...`: each carved program's verdict on one line, `<file>\tlowered` or `<file>\t<each refusal>`
||| (tab-separated), for counting what the lowering still refuses across a consumer's programs.
covering
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
survey : String -> IO ()
survey f = do
=======
survey : (0 pg : Pg19Assumed) -> String -> IO ()
survey pg f = do
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
survey : (0 pg : Pg19Assumed) -> String -> IO ()
survey pg f = do
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
survey : (0 pg : Pg19Assumed) -> String -> IO ()
survey pg f = do
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
survey : (0 pg : Pg19Assumed) -> String -> IO ()
survey pg f = do
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  Right text <- readFile f
    | Left e => putStrLn (f ++ "\tunreadable " ++ show e)
  case decodeInputBytes (bytesFromUtf8 (trim text)) of
    NotDecoded u => putStrLn (f ++ "\tnot decoded " ++ printJsonPath u.path ++ " " ++ u.message)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    Decoded i => case filesOf (MkCase f "" "m") i of
      Right _ => putStrLn (f ++ "\tlowered")
      Left lines => putStrLn (f ++ "\t" ++ joinBy "\t" lines)

covering
main : IO ()
main = do
  args <- getArgs
  case drop 1 args of
    ("survey" :: files) => traverse_ survey files
    rest => do
      bad <- traverse (runCase (rest == ["write"])) cases
      if sum bad == 0 then putStrLn "grizzle-lower-qti: every case holds" else die (show (sum bad) ++ " QTI lowering checks failed")
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    Decoded i => case (filesOf pg) (MkCase f "" "m") i of
      Right _ => putStrLn (f ++ "\tlowered")
      Left lines => putStrLn (f ++ "\t" ++ joinBy "\t" lines)

||| Cases the lowering must refuse, each by a word of its refusal's line: a read whose result passes PostgreSQL's
||| 1,664 columns (MaxTupleAttributeNumber) is refused at generate, never left to fail at PREPARE; and a write removing
||| a derived parent's rows (derived-leaver: dropItems deletes the Items Live, Tag[item]'s parent, reads) is refused, the
||| premise of parent-derived's lock-free writers (pg19-qti.sh): when it compiles, its writers take the check's key lock.
||| A derived relation whose body no key reaches is bound whole, a read of every row, so it is refused GZ0307 unless its
||| program declares that scan, never materialized silently: derived-shaped-whole's ReviewsBySku (an order of Review's
||| rows, no take) and derived-shaped-unserved's TopSold (a take of an order over Review ⋈ Product: a read reaches its
||| first rows alone only over one relation, Analysis.Closure's Reach). derived-shaped's goldens hold the bodies a key or
||| a limit reaches, with no scans declared: reviewersOf reads Reviewer (a rules body) by sku, Review sought by its key,
||| and topReview reads TopReview (take 1 of Review ordered by sku desc), its index walked for its limit's rows.
refusedCases : List (String, String)
refusedCases =
  [ ("fixtures/wide.desc", "GZ0091 $.schemas[0].queries[0] a statement of this program takes 1802 columns of a result row")
  , ("fixtures/load-readback.desc", "updatePrograms[0]")
  , ("fixtures/derived-leaver.desc", "GZ0090 $.schemas[0].updatePrograms[1] this engine does not implement planning a probe of the rows a write removes from a derived parent")
  , ("fixtures/derived-shaped-whole.desc", "GZ0307 $.schemas[0].queries[3] `Shop.reviewsBySku` reads `Shop.Review` whole")
  , ("fixtures/derived-shaped-unserved.desc", "GZ0307 $.schemas[0].queries[3] `Shop.topSold` reads `Shop.Review` whole")
  -- a change reading the tuples its own stratum adds: no change before it inserts into the relation (lane N-ADDED)
  , ("fixtures/added-uninserted.desc", "GZ0605 $.schemas[0].updatePrograms[0].strata[0].changes[0].branches[0].tuples.body.arms[0].atoms[0].source")
  -- a read-back of the added tuples joined with a relation the principal may not read: refused as the same read of the
  -- relation itself is, though the function runs it (lane N-ADDED)
  , ("fixtures/added-unreadable.desc", "GZ0702")
  -- N-AGG's rows-binding Web, its tagged without the antijoin over its own p: p is declared and no statement reads it
  -- (an input nothing reads, which no statement types: its call failed 42P18), so it is refused at its node
  , ("fixtures/unread-rows-param.desc", "GZ0090 $.schemas[0].queries[0].params[0] this engine does not implement a relation parameter no statement of its program reads yet")
  -- two branches of one change to Attempt that no selection proves disjoint (the third lacks its antijoin of banned)
  , ("fixtures/branches-overlap.desc", "GZ0606 $.schemas[0].updatePrograms[0].strata[0].changes[0] branches 0 and 1 of this change to `Branches.Attempt` may write one key") ]

covering
runRefused : (0 pg : Pg19Assumed) -> (String, String) -> IO Nat
runRefused pg (fixture, word) = do
  Right text <- readFile fixture
    | Left e => do putStrLn (fixture ++ ": " ++ show e); pure 1
  case decodeInputBytes (bytesFromUtf8 (trim text)) of
    NotDecoded u => do putStrLn (fixture ++ ": not a compile input: " ++ printJsonPath u.path ++ " " ++ u.message); pure 1
    Decoded i => case (filesOf pg) (MkCase fixture "" "m") i of
      Left lines => if any (isInfixOf word) lines then pure 0
                    else do putStrLn (fixture ++ ": refused, but not " ++ word); traverse_ putStrLn lines; pure 1
      Right _ => do putStrLn (fixture ++ ": lowered, but must be refused " ++ word); pure 1


||| Cases the lowering must not refuse for one reason, by a word of that reason's line: qti-pie's content levels at its
||| write-once PackageUnit binding (qti-pie 96e0fb28, held; installation-0 of R4-AGG's content-pu-held repro): its three
||| uploader inserts (insertItemWrite, insertPackageWrite, insertTestWrite) insert DeclarationName and
||| TypedDeclarationName rows at packages they found, which ItemTrait reads under its `unscored` arm's antijoin of
||| ScoredItem, so no ItemTrait row stood there before the call and no leavers' probe is planned (leaversNone).
notRefusedFor : List (String, String)
notRefusedFor =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  [ ("fixtures/qti-content-founded.desc", "removes from a derived parent")
  -- ROW-ABI: a write takes one parameter per relation input (insertPackageWrite: 50, not its 261 fields), and a law's
  -- judge only the parameters its probe reads, so none passes PostgreSQL's 100 arguments
  , ("fixtures/qti-content-founded.desc", "more than 100 parameters") ]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
  [ ("fixtures/qti-content-founded.desc", "removes from a derived parent") ]
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

covering
runNotRefused : (0 pg : Pg19Assumed) -> (String, String) -> IO Nat
runNotRefused pg (fixture, word) = do
  Right text <- readFile fixture
    | Left e => do putStrLn (fixture ++ ": " ++ show e); pure 1
  case decodeInputBytes (bytesFromUtf8 (trim text)) of
    NotDecoded u => do putStrLn (fixture ++ ": not a compile input: " ++ printJsonPath u.path ++ " " ++ u.message); pure 1
    Decoded i => case (filesOf pg) (MkCase fixture "" "m") i of
      Left lines => if any (isInfixOf word) lines
                      then do putStrLn (fixture ++ ": refused " ++ word); traverse_ putStrLn (filter (isInfixOf word) lines); pure 1
                      else pure 0
      Right _ => pure 0

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| ROW-ABI's arity pins on qti-pie's content levels at their write-once binding (qti-content-founded.desc): each upload
||| write lowers, and its call binds one parameter a relation input, whatever its fields (insertPackageWrite: 50 inputs,
||| 261 fields, past PostgreSQL's 100 arguments one a field).
arityPins : List (String, String, Nat)
arityPins =
  [ ("fixtures/qti-content-founded.desc", "insertStimulusWrite", 6)
  , ("fixtures/qti-content-founded.desc", "insertItemWrite", 26)
  , ("fixtures/qti-content-founded.desc", "insertTestWrite", 43)
  , ("fixtures/qti-content-founded.desc", "insertPackageWrite", 50) ]

-- The `$n` count of a program's one prepared call in the generated files: its statement's name read off programs.json,
-- its PREPARE line's parameter types counted (a row type and a scalar type hold no comma).
callArity : List (String, String) -> String -> Maybe Nat
callArity fs program = do
  progs <- map snd (find (\(n, _) => isSuffixOf ".programs.json" n) fs)
  stmts <- map snd (find (\(n, _) => isSuffixOf ".statements.sql" n) fs)
  let key = "\"" ++ program ++ "\":[\""
  rest <- after key progs
  let name = pack (takeWhile (/= '"') (unpack rest))
  line <- find (isInfixOf ("PREPARE " ++ name ++ "(")) (lines stmts)
  types <- after ("PREPARE " ++ name ++ "(") line
  let inner = pack (takeWhile (/= ')') (unpack types))
  pure (if inner == "" then 0 else S (length (filter (== ',') (unpack inner))))
  where
    after : String -> String -> Maybe String
    after k s = case breakOn k s of
      (_, "") => Nothing
      (_, r) => Just (substr (length k) (length r) r)
      where
        breakOn : String -> String -> (String, String)
        breakOn k' s' = go 0
          where
            go : Nat -> (String, String)
            go i = if i > length s' then (s', "")
                   else if isPrefixOf k' (substr i (length s') s') then (substr 0 i s', substr i (length s') s')
                   else assert_total (go (S i))

covering
runArityPin : (0 pg : Pg19Assumed) -> (String, String, Nat) -> IO Nat
runArityPin pg (fixture, program, n) = do
  Right text <- readFile fixture
    | Left e => do putStrLn (fixture ++ ": " ++ show e); pure 1
  case decodeInputBytes (bytesFromUtf8 (trim text)) of
    NotDecoded u => do putStrLn (fixture ++ ": not a compile input: " ++ printJsonPath u.path ++ " " ++ u.message); pure 1
    Decoded i => case (filesOf pg) (MkCase fixture "" "m") i of
      Left lines => do putStrLn (fixture ++ ": refused, so " ++ program ++ "'s arity is unread"); traverse_ putStrLn lines; pure 1
      Right fs => case callArity fs program of
        Just k => if k == n then pure 0 else do putStrLn (fixture ++ ": " ++ program ++ "'s call binds " ++ show k ++ " parameters, not " ++ show n); pure 1
        Nothing => do putStrLn (fixture ++ ": " ++ program ++ "'s call is not in the generated files"); pure 1

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
covering
main : IO ()
main = do
  pg <- assumePg19
  args <- getArgs
  case drop 1 args of
    ("survey" :: files) => traverse_ (survey pg) files
    rest => do
      bad <- traverse ((runCase pg) (rest == ["write"])) cases
      refused <- traverse (runRefused pg) refusedCases
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< bb0bcb8524277672f36e1f8636d17585651abd27:.jjconflict-base-0/compiler/lower/test/src/QtiLower.idr
      if sum bad + sum refused == 0 then putStrLn "grizzle-lower-qti: every case holds" else die (show (sum bad + sum refused) ++ " QTI lowering checks failed")
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
      kept <- traverse (runNotRefused pg) notRefusedFor
      pinned <- traverse (runArityPin pg) arityPins
      if sum bad + sum refused + sum kept + sum pinned == 0 then putStrLn "grizzle-lower-qti: every case holds" else die (show (sum bad + sum refused + sum kept + sum pinned) ++ " QTI lowering checks failed")
>>>>>>> 9497676b47d67895ac5e47e101c52a1ffc03faf3:compiler/lower/test/src/QtiLower.idr
=======
      kept <- traverse (runNotRefused pg) notRefusedFor
      if sum bad + sum refused + sum kept == 0 then putStrLn "grizzle-lower-qti: every case holds" else die (show (sum bad + sum refused + sum kept) ++ " QTI lowering checks failed")
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      kept <- traverse (runNotRefused pg) notRefusedFor
      pinned <- traverse (runArityPin pg) arityPins
      if sum bad + sum refused + sum kept + sum pinned == 0 then putStrLn "grizzle-lower-qti: every case holds" else die (show (sum bad + sum refused + sum kept + sum pinned) ++ " QTI lowering checks failed")
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      kept <- traverse (runNotRefused pg) notRefusedFor
      pinned <- traverse (runArityPin pg) arityPins
      if sum bad + sum refused + sum kept + sum pinned == 0 then putStrLn "grizzle-lower-qti: every case holds" else die (show (sum bad + sum refused + sum kept + sum pinned) ++ " QTI lowering checks failed")
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
