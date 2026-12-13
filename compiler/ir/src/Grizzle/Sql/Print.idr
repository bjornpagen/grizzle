module Grizzle.Sql.Print

import Data.List
import Data.List1
import Data.String
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Types
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Sql.PlPgSql
import Grizzle.Scalar.Sql

%default total

-- The only producer of statement text. Precedence is tracked by PostgreSQL 19's gram.y classes, so the printer
-- writes the fewest parentheses that keep each AST's meaning (the goldens hold it). Literals are E'' strings, whose
-- meaning does not depend on standard_conforming_strings; every name is Name's spelling, quoted where it holds an
-- author's name.
--
-- Each printer is structurally recursive on its own node type: an expression's printers on expressions, a FROM
-- list's on FROM items, a WITH list's on CTEs. A nested SELECT (a subquery in an expression, a FROM item, a CTE, an
-- INSERT's source) is printed by the function each printer is given, one nesting deeper: `printSelect` ties the knot
-- by the SELECT's own nesting depth (Sql.Ast's selectDepth), so the totality check meets small, separate recursions
-- instead of one block over every statement type.

------------------------------------------------------------------------------------------------------------------------
-- Names, types, literals

export
printIdent : SqlIdent -> String
printIdent i = case identQuoting i of
  Bare => identText i
  Quoted => "\"" ++ pack (concatMap (\c => if c == '"' then ['"', '"'] else [c]) (unpack (identText i))) ++ "\""

export
printQual : QualIdent -> String
printQual (MkQualIdent s n) = printIdent s ++ "." ++ printIdent n

commaSep : List String -> String
commaSep = joinBy ", "

identList : List SqlIdent -> String
identList is = commaSep (map printIdent is)

export
printType : SqlType -> String
printType (TyBuiltin b) = builtinTypeName b
printType (TyNumeric p s) = "numeric(" ++ show p ++ ", " ++ show s ++ ")"
printType (TyVector d) = "vector(" ++ show d ++ ")"
printType (TyNamed q) = printQual q
printType (TyArray t) = printType t ++ "[]"

||| A string constant whose meaning does not depend on standard_conforming_strings: E'…' with `\` escaped and `'`
||| doubled (never `\'`, which backslash_quote = off refuses).
export
printTextLiteral : String -> String
printTextLiteral s = "E'" ++ pack (concatMap esc (unpack s)) ++ "'"
  where
    esc : Char -> List Char
    esc '\\' = ['\\', '\\']
    esc '\'' = ['\'', '\'']
    esc '\n' = ['\\', 'n']
    esc '\r' = ['\\', 'r']
    esc '\t' = ['\\', 't']
    esc c = [c]

hexDigit : Int -> Char
hexDigit n = if n < 10 then chr (ord '0' + n) else chr (ord 'a' + n - 10)

hexByte : Bits8 -> String
hexByte b = pack [hexDigit (cast b `div` 16), hexDigit (cast b `mod` 16)]

-- An exact decimal's digits with its point: the unscaled number padded to more digits than the scale.
decimalText : Nat -> Nat -> String
decimalText u Z = show u
decimalText u sc =
  let ds = unpack (show u)
      padded = replicate (minus (S sc) (length ds)) '0' ++ ds
      whole = take (minus (length padded) sc) padded
      frac = drop (minus (length padded) sc) padded in
  pack whole ++ "." ++ pack frac

export
printLit : SqlLit -> String
printLit (LitBool True) = "true"
printLit (LitBool False) = "false"
printLit (LitInt n) = if n < 0 then "(" ++ show n ++ ")" else show n
-- A numeric without a point would read as an integer (5 / 2 = 2), so a scale of 0 is cast.
printLit (LitNumeric True u Z) = "(-" ++ show u ++ ")::numeric"
printLit (LitNumeric False u Z) = show u ++ "::numeric"
printLit (LitNumeric True u sc) = "(-" ++ decimalText u sc ++ ")"
printLit (LitNumeric False u sc) = decimalText u sc
printLit (LitText s _) = printTextLiteral s
printLit (LitBytes b) = printTextLiteral ("\\x" ++ concatMap hexByte (bytesToList b)) ++ "::bytea"
printLit (LitTyped t s _) = printTextLiteral s ++ "::" ++ printType t
printLit (LitEmptyArray t) = "'{}'::" ++ printType (TyArray t)

------------------------------------------------------------------------------------------------------------------------
-- Precedence (PostgreSQL 19 gram.y, loosest first): OR 1, AND 2, NOT 3, IS 4, comparison 5, BETWEEN/IN 6,
-- any other operator 8, + - 9, * / % 10, ^ 11, unary minus 14, :: 15, atoms 16.

opSym : BinOp -> String
opSym OpAnd = "AND"
opSym OpOr = "OR"
opSym OpEq = "="
opSym OpNeq = "<>"
opSym OpLt = "<"
opSym OpLte = "<="
opSym OpGt = ">"
opSym OpGte = ">="
opSym OpAdd = "+"
opSym OpSub = "-"
opSym OpMul = "*"
opSym OpDiv = "/"
opSym OpMod = "%"
opSym OpPow = "^"
opSym OpConcat = "||"
opSym OpRegexMatch = "~"
opSym OpContains = "@>"
opSym OpContainedBy = "<@"
opSym OpOverlaps = "&&"
opSym OpStrictLeft = "<<"
opSym OpStrictRight = ">>"
opSym OpNotExtendRight = "&<"
opSym OpNotExtendLeft = "&>"
opSym OpAdjacent = "-|-"
opSym OpInetSubEq = "<<="
opSym OpInetSupEq = ">>="
opSym OpTsMatch = "@@"
opSym OpCosineDistance = "<=>"

opPrecedence : BinOp -> Nat
opPrecedence OpOr = 1
opPrecedence OpAnd = 2
opPrecedence OpEq = 5
opPrecedence OpNeq = 5
opPrecedence OpLt = 5
opPrecedence OpLte = 5
opPrecedence OpGt = 5
opPrecedence OpGte = 5
opPrecedence OpAdd = 9
opPrecedence OpSub = 9
opPrecedence OpMul = 10
opPrecedence OpDiv = 10
opPrecedence OpMod = 10
opPrecedence OpPow = 11
opPrecedence _ = 8

-- A comparison's operands bind tighter than it (comparisons do not associate); the other operators are
-- left-associative, so their left operand may bind as tight.
leftNeed : BinOp -> Nat
leftNeed op = if opPrecedence op == 5 then 6 else opPrecedence op

paren : Bool -> String -> String
paren True s = "(" ++ s ++ ")"
paren False s = s

parenBelow : Nat -> (String, Nat) -> String
parenBelow need (s, lvl) = paren (lvl < need) s

aggName : AggOp -> String
aggName AggSum = "sum"
aggName AggMin = "min"
aggName AggMax = "max"
aggName AggBoolAnd = "bool_and"
aggName AggBoolOr = "bool_or"
aggName AggArray = "array_agg"

fnRefText : FnRef -> String
fnRefText (Catalog f) = catalogFnName f
fnRefText (Installed q) = printQual q

rowFnText : RowFn -> String
rowFnText SrfUnnest = "unnest"
rowFnText (InstalledRows q) = printQual q

dirText : SortDir -> String
dirText SortAsc = ""
dirText SortDesc = " DESC"

rowLockText : RowLockClause -> String
rowLockText NoRowLock = ""
rowLockText RowLockKeyShare = " FOR KEY SHARE"
rowLockText RowLockShare = " FOR SHARE"
rowLockText RowLockNoKeyUpdate = " FOR NO KEY UPDATE"

doSelectText : DoSelectLock -> String
doSelectText DoSelectNoLock = " DO SELECT"
doSelectText DoSelectKeyShare = " DO SELECT FOR KEY SHARE"

distinctWord : Bool -> String
distinctWord True = "DISTINCT "
distinctWord False = ""

recursiveWord : Bool -> String
recursiveWord True = "RECURSIVE "
recursiveWord False = ""

matWord : CteMat -> String
matWord CteMaterialized = "MATERIALIZED "
matWord CteDefault = ""

lateral : Bool -> String
lateral True = "LATERAL "
lateral False = ""

colAliases : List SqlIdent -> String
colAliases [] = ""
colAliases cs = "(" ++ identList cs ++ ")"

conflictTarget : ConflictTarget -> String
conflictTarget (ConflictCols cs) = "(" ++ identList (forget cs) ++ ")"
conflictTarget (ConflictConstraint n) = "ON CONSTRAINT " ++ printIdent n

offsetText : OffsetClause -> String
offsetText NoOffset = ""
offsetText OffsetFence = " OFFSET 0"

settingLit : Setting -> String
settingLit s = printTextLiteral (settingName s)

------------------------------------------------------------------------------------------------------------------------
-- Expressions, given the printer of a nested SELECT

mutual
  -- An expression at its own precedence, with the precedence it binds at.
  expr : (SelectStmt -> String) -> SqlExpr n -> (String, Nat)
  expr _ (ELit l@(LitTyped _ _ _)) = (printLit l, 15)
  expr _ (ELit l@(LitBytes _)) = (printLit l, 15)
  expr _ (ELit l@(LitEmptyArray _)) = (printLit l, 15)
  expr _ (ELit l@(LitNumeric _ _ Z)) = (printLit l, 15)
  expr _ (ELit l) = (printLit l, 16)
  expr _ (EParam i) = ("$" ++ show (S i), 16)
  expr _ (ECol a c) = (printIdent a ++ "." ++ printIdent c, 16)
  expr _ (EUnqualCol c) = (printIdent c, 16)
  expr _ (EVar v) = (printIdent v, 16)
  expr _ EDomainValue = ("VALUE", 16)
  expr _ (EExcluded c) = ("excluded." ++ printIdent c, 16)
  expr sub (EFieldAccess e f) = ("(" ++ fst (expr sub e) ++ ")." ++ printIdent f, 16)
  expr sub (EUnOp OpNot e) = ("NOT " ++ at sub 3 e, 3)
  expr sub (EUnOp OpNeg e) = ("-" ++ at sub 15 e, 14)
  expr sub (EBinOp op a b) = (at sub (leftNeed op) a ++ " " ++ opSym op ++ " " ++ at sub (S (opPrecedence op)) b, opPrecedence op)
  expr sub (ECast e t) = (at sub 16 e ++ "::" ++ printType t, 15)
  expr sub (EFnCall f as) = (fnRefText f ++ "(" ++ commaSep (args sub as) ++ ")", 16)
  expr sub (ESetConfig s _ v) = ("set_config(" ++ settingLit s ++ ", " ++ fst (expr sub v) ++ ", true)", 16)
  expr _ (ECurrentSetting s) = ("current_setting(" ++ settingLit s ++ ")", 16)
  expr _ (ECurrentSettingMissingOk s) = ("current_setting(" ++ settingLit s ++ ", true)", 16)
  expr _ EAggCountStar = ("count(*)", 16)
  expr sub (EAggCount d e) = ("count(" ++ distinctWord d ++ fst (expr sub e) ++ ")", 16)
  expr sub (EAggGrouped c) = (aggCall sub c, 16)
  expr sub (EAggNullable c) = (aggCall sub c, 16)
  expr sub (ECoalesce a b) = ("coalesce(" ++ fst (expr sub a) ++ ", " ++ fst (expr sub b) ++ ")", 16)
  expr sub (ECase ((c, v) ::: ws) e) =
    ("CASE WHEN " ++ fst (expr sub c) ++ " THEN " ++ fst (expr sub v) ++ whens sub ws ++ " ELSE " ++ fst (expr sub e)
      ++ " END", 16)
  expr sub (ECaseSimple x ((c, v) ::: ws) e) =
    ("CASE " ++ fst (expr sub x) ++ " WHEN " ++ fst (expr sub c) ++ " THEN " ++ fst (expr sub v) ++ whens sub ws
      ++ " ELSE " ++ fst (expr sub e) ++ " END", 16)
  expr _ (EArray t []) = (printLit (LitEmptyArray t), 15)
  expr sub (EArray t (e :: es)) = ("ARRAY[" ++ commaSep (fst (expr sub e) :: args sub es) ++ "]::" ++ printType (TyArray t), 15)
  expr sub (ERow (f ::: fs)) = ("ROW(" ++ commaSep (fst (expr sub f) :: args sub fs) ++ ")", 16)
  expr sub (EArraySubquery q) = ("ARRAY(" ++ sub q ++ ")", 16)
  expr sub (EExists q) = ("EXISTS (" ++ sub q ++ ")", 16)
  expr sub (ENotExists q) = ("NOT EXISTS (" ++ sub q ++ ")", 3)
  expr sub (EEqAny a b) = (at sub 6 a ++ " = ANY (" ++ fst (expr sub b) ++ ")", 5)
  expr sub (EInList a (b ::: bs)) = (at sub 8 a ++ " IN (" ++ commaSep (fst (expr sub b) :: args sub bs) ++ ")", 6)
  expr sub (EBetween a lo hi) = (at sub 8 a ++ " BETWEEN " ++ at sub 8 lo ++ " AND " ++ at sub 8 hi, 6)
  expr sub (EIsNfc e) = (at sub 6 e ++ " IS NFC NORMALIZED", 4)

  -- An operand that must bind at least as tightly as `need`.
  at : (SelectStmt -> String) -> Nat -> SqlExpr n -> String
  at sub need e = parenBelow need (expr sub e)

  args : (SelectStmt -> String) -> List (SqlExpr NotNull) -> List String
  args _ [] = []
  args sub (e :: es) = fst (expr sub e) :: args sub es

  whens : (SelectStmt -> String) -> List (SqlExpr NotNull, SqlExpr NotNull) -> String
  whens _ [] = ""
  whens sub ((c, v) :: rest) = " WHEN " ++ fst (expr sub c) ++ " THEN " ++ fst (expr sub v) ++ whens sub rest

  orderItem : (SelectStmt -> String) -> OrderItem -> String
  orderItem sub (MkOrderItem e d) = fst (expr sub e) ++ dirText d

  orderItems : (SelectStmt -> String) -> List OrderItem -> List String
  orderItems _ [] = []
  orderItems sub (o :: rest) = orderItem sub o :: orderItems sub rest

  orderBy : (SelectStmt -> String) -> List OrderItem -> String
  orderBy _ [] = ""
  orderBy sub (o :: os) = " ORDER BY " ++ commaSep (orderItem sub o :: orderItems sub os)

  aggCall : (SelectStmt -> String) -> AggCall -> String
  aggCall sub (AggUnary op d a os) = aggName op ++ "(" ++ distinctWord d ++ fst (expr sub a) ++ orderBy sub os ++ ")"
  aggCall sub (AggStringCall d v sep os) =
    "string_agg(" ++ distinctWord d ++ fst (expr sub v) ++ ", " ++ fst (expr sub sep) ++ orderBy sub os ++ ")"

exprText : (SelectStmt -> String) -> SqlExpr NotNull -> String
exprText sub e = fst (expr sub e)

args1 : (SelectStmt -> String) -> List1 (SqlExpr NotNull) -> List String
args1 sub (e ::: es) = exprText sub e :: args sub es

item : (SelectStmt -> String) -> SelectItem -> String
item sub (SelectExpr e (Labelled l)) = exprText sub e ++ " AS " ++ printIdent l
item sub (SelectExpr e DerivedLabel) = exprText sub e
item _ SelectStar = "*"
item _ (SelectStarOf a) = printIdent a ++ ".*"

items1 : (SelectStmt -> String) -> List1 SelectItem -> List String
items1 sub is = map (item sub) (forget is)

whereText : (SelectStmt -> String) -> WhereClause -> String
whereText _ NoWhere = ""
whereText sub (WhereExpr e) = " WHERE " ++ exprText sub e

valuesRows1 : (SelectStmt -> String) -> List1 (List1 (SqlExpr NotNull)) -> List String
valuesRows1 sub rs = map (\r => "(" ++ commaSep (args1 sub r) ++ ")") (forget rs)

------------------------------------------------------------------------------------------------------------------------
-- FROM lists and SELECT blocks

mutual
  fromItem : (SelectStmt -> String) -> FromItem -> String
  fromItem _ (FromTable t a) = printQual t ++ " AS " ++ printIdent a
  fromItem _ (FromCte c a) = printIdent c ++ " AS " ++ printIdent a
  fromItem sub (FromSubquery l q a) = lateral l ++ "(" ++ sub q ++ ") AS " ++ printIdent a
  fromItem sub (FromFn l f as a cs) =
    lateral l ++ rowFnText f ++ "(" ++ commaSep (args sub as) ++ ") AS " ++ printIdent a ++ colAliases cs
  fromItem sub (FromValues rs a cs) =
    "(VALUES " ++ commaSep (valuesRows1 sub rs) ++ ") AS " ++ printIdent a ++ "(" ++ identList (forget cs) ++ ")"
  fromItem sub (FromJoin k l r) = fromItem sub l ++ joinText sub k (joinRight sub r)

  -- A join's right side is parenthesized when it is itself a join, so joins associate as the AST states.
  joinRight : (SelectStmt -> String) -> FromItem -> String
  joinRight sub (FromJoin k l r) = "(" ++ fromItem sub l ++ joinText sub k (joinRight sub r) ++ ")"
  joinRight sub r = fromItem sub r

  joinText : (SelectStmt -> String) -> JoinKind -> String -> String
  joinText sub (InnerJoin on) r = " JOIN " ++ r ++ " ON " ++ exprText sub on
  joinText _ CrossJoin r = " CROSS JOIN " ++ r

fromText : (SelectStmt -> String) -> String -> List FromItem -> String
fromText _ _ [] = ""
fromText sub kw fs = kw ++ commaSep (map (fromItem sub) fs)

distinctText : (SelectStmt -> String) -> SelectDistinct -> String
distinctText _ SelectAll = ""
distinctText _ SelectDistinctAll = "DISTINCT "
distinctText sub (SelectDistinctOn es) = "DISTINCT ON (" ++ commaSep (args1 sub es) ++ ") "

groupText : (SelectStmt -> String) -> List (SqlExpr NotNull) -> String
groupText _ [] = ""
groupText sub es = " GROUP BY " ++ commaSep (args sub es)

havingText : (SelectStmt -> String) -> HavingClause -> String
havingText _ NoHaving = ""
havingText sub (HavingExpr e) = " HAVING " ++ exprText sub e

core : (SelectStmt -> String) -> SelectCore -> String
core sub (MkSelectCore d is fr wh gb hv) =
  "SELECT " ++ distinctText sub d ++ commaSep (items1 sub is) ++ fromText sub " FROM " fr ++ whereText sub wh
    ++ groupText sub gb ++ havingText sub hv

selectBody : (SelectStmt -> String) -> SelectBody -> String
selectBody sub (BodySingle c) = core sub c
selectBody sub (BodyUnionAll c ds) = joinBy " UNION ALL " (core sub c :: map (core sub) (forget ds))

limitText : (SelectStmt -> String) -> LimitClause -> String
limitText _ NoLimit = ""
limitText sub (LimitExpr e) = " LIMIT " ++ exprText sub e

------------------------------------------------------------------------------------------------------------------------
-- WITH lists and data-changing statements (recursive through CTE bodies, which may hold their own WITH)

returning : (SelectStmt -> String) -> ReturningClause -> String
returning _ NoReturning = ""
returning sub (ReturningItems DefaultReturningAliases is) = " RETURNING " ++ commaSep (items1 sub is)
returning sub (ReturningItems (CustomReturningAliases o n) is) =
  " RETURNING WITH (OLD AS " ++ printIdent o ++ ", NEW AS " ++ printIdent n ++ ") " ++ commaSep (items1 sub is)

rowsReturning : (SelectStmt -> String) -> RowsReturning -> String
rowsReturning _ NoRowsReturned = ""
rowsReturning sub (ReturningRows is) = " RETURNING " ++ commaSep (items1 sub is)

setText : (SelectStmt -> String) -> SetAssign -> String
setText sub (MkSetAssign c e) = printIdent c ++ " = " ++ exprText sub e

onConflict : (SelectStmt -> String) -> OnConflict -> String
onConflict _ NoConflict = ""
onConflict _ (ConflictNothing t) = " ON CONFLICT " ++ conflictTarget t ++ " DO NOTHING"
onConflict sub (ConflictUpdate t ss wh) =
  " ON CONFLICT " ++ conflictTarget t ++ " DO UPDATE SET " ++ commaSep (map (setText sub) (forget ss)) ++ whereText sub wh
onConflict _ (ConflictDoSelect t k) = " ON CONFLICT " ++ conflictTarget t ++ doSelectText k

source : (SelectStmt -> String) -> InsertSource -> String
source sub (InsertValues rs) = "VALUES " ++ commaSep (valuesRows1 sub rs)
source sub (InsertSelect q) = sub q

dmlWhere : (SelectStmt -> String) -> DmlWhere -> String
dmlWhere _ DmlNoWhere = ""
dmlWhere sub (DmlWhereExpr e) = " WHERE " ++ exprText sub e
dmlWhere _ (DmlWhereCurrentOf c) = " WHERE CURRENT OF " ++ printIdent c

mutual
  bodyWith : (SelectStmt -> String) -> SqlBody -> String
  bodyWith sub (BodySelect q) = sub q
  bodyWith sub (BodyInsert q) = insertWith sub q
  bodyWith sub (BodyUpdate q) = updateWith sub q
  bodyWith sub (BodyDelete q) = deleteWith sub q

  cte : (SelectStmt -> String) -> Cte -> String
  cte sub (MkCte n cs m b) = printIdent n ++ colAliases cs ++ " AS " ++ matWord m ++ "(" ++ bodyWith sub b ++ ")"

  ctes : (SelectStmt -> String) -> List Cte -> List String
  ctes _ [] = []
  ctes sub (c :: cs) = cte sub c :: ctes sub cs

  withText : (SelectStmt -> String) -> Bool -> List Cte -> String
  withText _ _ [] = ""
  withText sub r (c :: cs) = "WITH " ++ recursiveWord r ++ commaSep (cte sub c :: ctes sub cs) ++ " "

  insertWith : (SelectStmt -> String) -> InsertStmt -> String
  insertWith sub (MkInsertStmt cs t a cols src oc ret) =
    withText sub False cs ++ "INSERT INTO " ++ printQual t ++ " AS " ++ printIdent a ++ " (" ++ identList (forget cols)
      ++ ") " ++ source sub src ++ onConflict sub oc ++ rowsReturning sub ret

  updateWith : (SelectStmt -> String) -> UpdateStmt -> String
  updateWith sub (MkUpdateStmt cs t a ss fr wh ret) =
    withText sub False cs ++ "UPDATE " ++ printQual t ++ " AS " ++ printIdent a ++ " SET "
      ++ commaSep (map (setText sub) (forget ss)) ++ fromText sub " FROM " fr ++ dmlWhere sub wh ++ returning sub ret

  deleteWith : (SelectStmt -> String) -> DeleteStmt -> String
  deleteWith sub (MkDeleteStmt cs t a us wh ret) =
    withText sub False cs ++ "DELETE FROM " ++ printQual t ++ " AS " ++ printIdent a ++ fromText sub " USING " us
      ++ dmlWhere sub wh ++ rowsReturning sub ret

selectWith : (SelectStmt -> String) -> SelectStmt -> String
selectWith sub (MkSelectStmt r cs b os l o k) =
  withText sub r cs ++ selectBody sub b ++ orderBy sub os ++ limitText sub l ++ offsetText o ++ rowLockText k

-- A SELECT whose nested SELECTs are at most `fuel - 1` deep. `printSelect` passes the SELECT's own depth, so the
-- empty printer of the last line is never reached.
selectAt : Nat -> SelectStmt -> String
selectAt Z q = selectWith (\_ => "") q
selectAt (S k) q = selectWith (selectAt k) q

------------------------------------------------------------------------------------------------------------------------
-- The exported printers

export
printSelect : SelectStmt -> String
printSelect q = selectAt (selectDepth q) q

-- The printer of SELECTs nested in a query or data-changing statement.
nestedIn : SqlBody -> SelectStmt -> String
nestedIn b = selectAt (bodyDepth b)

export
printInsert : InsertStmt -> String
printInsert q = insertWith (nestedIn (BodyInsert q)) q

export
printUpdate : UpdateStmt -> String
printUpdate q = updateWith (nestedIn (BodyUpdate q)) q

export
printDelete : DeleteStmt -> String
printDelete q = deleteWith (nestedIn (BodyDelete q)) q

||| A query's or data-changing statement's text (a CTE's, a PREPARE's, a PL/pgSQL statement's).
export
printBody : SqlBody -> String
printBody b = bodyWith (nestedIn b) b

||| An expression's text. Only NOT NULL expressions print.
export
printExpr : SqlExpr NotNull -> String
printExpr e = exprText (nestedIn (BodySelect (MkSelectStmt False [] (BodySingle
  (MkSelectCore SelectAll (SelectExpr e DerivedLabel ::: []) [] NoWhere [] NoHaving)) [] NoLimit NoOffset NoRowLock))) e

lockModeText : TableLockMode -> String
lockModeText AccessShare = "ACCESS SHARE"
lockModeText RowShare = "ROW SHARE"
lockModeText RowExclusive = "ROW EXCLUSIVE"
lockModeText ShareUpdateExclusive = "SHARE UPDATE EXCLUSIVE"
lockModeText Share = "SHARE"
lockModeText ShareRowExclusive = "SHARE ROW EXCLUSIVE"
lockModeText Exclusive = "EXCLUSIVE"
lockModeText AccessExclusive = "ACCESS EXCLUSIVE"

accessText : TxAccessMode -> String
accessText ReadOnly = " READ ONLY"
accessText ReadWrite = ""

||| A top statement's text. A transaction is READ COMMITTED, stated (no other isolation can be written).
export
printSql : SqlStmt -> String
printSql (StmtSelect q) = printSelect q
printSql (StmtInsert q) = printInsert q
printSql (StmtUpdate q) = printUpdate q
printSql (StmtDelete q) = printDelete q
printSql (StmtBegin ReadCommitted a) = "BEGIN ISOLATION LEVEL READ COMMITTED" ++ accessText a
printSql StmtCommit = "COMMIT"
printSql StmtRollback = "ROLLBACK"
printSql (StmtSetLocal s _ v) = "SET LOCAL " ++ settingName s ++ " = " ++ printTextLiteral v
printSql (StmtCopyFromStdin t cs) = "COPY " ++ printQual t ++ " (" ++ identList (forget cs) ++ ") FROM STDIN (FORMAT binary)"
printSql (StmtPrepare n ts b) =
  "PREPARE " ++ printIdent n ++ (case ts of { [] => ""; _ => "(" ++ commaSep (map printType ts) ++ ")" }) ++ " AS "
    ++ printBody b
printSql (StmtExplainExecute a n ls) =
  "EXPLAIN (COSTS OFF, FORMAT JSON" ++ (case a of { ExplainPlain => ""; ExplainWithAdvice => ", PLAN_ADVICE" }) ++ ") EXECUTE "
    ++ printIdent n ++ (case ls of { [] => ""; _ => "(" ++ commaSep (map printLit ls) ++ ")" })
printSql (StmtDeallocate n) = "DEALLOCATE " ++ printIdent n
printSql (StmtLockTable ts m w) =
  "LOCK TABLE " ++ commaSep (map printQual (forget ts)) ++ " IN " ++ lockModeText m ++ " MODE"
    ++ (case w of { Wait => ""; NoWait => " NOWAIT" })

------------------------------------------------------------------------------------------------------------------------
-- PL/pgSQL bodies

-- The fixed local of every body: a set-wise check's violating keys.
keysVar : String
keysVar = "__keys"

||| The count a SELECT run only for its effects leaves behind.
discardVar : String
discardVar = "__n"

line : String -> String
line s = "\t" ++ s ++ "\n"

adviceLine : Advice -> String
adviceLine a = line ("SET LOCAL pg_plan_advice.advice = " ++ printTextLiteral (printAdvice a) ++ ";")

||| A body's own WITH list, lifted to the top of the statement that wraps it, and the body without it. PostgreSQL
||| runs a data-changing WITH entry only in the outermost statement, never inside a FROM item or another WITH, so a
||| body the function wraps keeps its WITH outside the wrapping.
record Lifted where
  constructor MkLifted
  recursive : Bool
  liftedCtes : List Cte
  core : SqlBody

lift : SqlBody -> Lifted
lift (BodySelect (MkSelectStmt r cs b os l o k)) = MkLifted r cs (BodySelect (MkSelectStmt False [] b os l o k))
lift (BodyInsert (MkInsertStmt cs t a cols src oc ret)) = MkLifted False cs (BodyInsert (MkInsertStmt [] t a cols src oc ret))
lift (BodyUpdate (MkUpdateStmt cs t a ss fr wh ret)) = MkLifted False cs (BodyUpdate (MkUpdateStmt [] t a ss fr wh ret))
lift (BodyDelete (MkDeleteStmt cs t a us wh ret)) = MkLifted False cs (BodyDelete (MkDeleteStmt [] t a us wh ret))

||| The lifted WITH list followed by the wrapper's own named bodies.
withLifted : Lifted -> List String -> String
withLifted (MkLifted _ [] _) [] = ""
withLifted (MkLifted r cs _) extra = "WITH " ++ recursiveWord r ++ commaSep (ctes printSelect cs ++ extra) ++ " "

||| Every row of a SELECT, counted into `target`: the whole query runs, as PERFORM would run it.
countInto : String -> SelectStmt -> String
countInto target q =
  let l = lift (BodySelect q) in
  line (withLifted l [] ++ "SELECT count(*) INTO " ++ target ++ " FROM (" ++ printBody (core l) ++ ") AS __c;")

||| The rows a body returns, appended to the array `v` of `t`.
appendInto : SqlIdent -> QualIdent -> SqlBody -> String
appendInto v t s =
  let l = lift s in
  line (withLifted l ["__c AS (" ++ printBody (core l) ++ ")"] ++ "SELECT " ++ printIdent v
    ++ " || ARRAY(SELECT ROW(__c.*)::" ++ printQual t ++ " FROM __c) INTO " ++ printIdent v ++ ";")

runText : SqlBody -> Capture -> String
runText (BodySelect q) NoCapture = countInto discardVar q
runText s NoCapture = line (printBody s ++ ";")
runText s (AppendRows v t) = appendInto v t s
runText s (ExactlyInto vs) = line (printBody s ++ " INTO STRICT " ++ identList (forget vs) ++ ";")
runText (BodySelect q) (RowCountInto v) = countInto (printIdent v) q
runText s (RowCountInto v) = line (printBody s ++ ";") ++ line ("GET DIAGNOSTICS " ++ printIdent v ++ " = ROW_COUNT;")

checkText : CheckSpec -> String
checkText (MkCheckSpec c ks v a) =
  let row = "ROW(" ++ commaSep (map (\i => "__v." ++ printIdent i) (forget ks)) ++ ")::text" in
  adviceLine a
    ++ line ("SELECT coalesce(array_agg(" ++ row ++ " ORDER BY " ++ row ++ "), '{}') INTO " ++ keysVar
      ++ " FROM (" ++ printSelect v ++ ") AS __v;")
    ++ line ("IF cardinality(" ++ keysVar ++ ") > 0 THEN")
    ++ line ("\tRAISE EXCEPTION USING ERRCODE = '23514', CONSTRAINT = " ++ printTextLiteral (identText c)
      ++ ", MESSAGE = " ++ printTextLiteral (identText c) ++ ", DETAIL = array_to_string(" ++ keysVar ++ ", E'\\n');")
    ++ line "END IF;"

lockReadText : LockRead -> String
lockReadText r = adviceLine (advice r) ++ appendInto (into r) (rowType r) (BodySelect (query r))

stmtText : PlStmt -> String
stmtText (PlRun a s c) = adviceLine a ++ runText s c
stmtText (PlUpdateOldNew a u m o p n) =
  let l = lift (BodyUpdate u) in
  adviceLine a
    ++ line (withLifted l ["__c AS (" ++ printBody (core l) ++ ")"] ++ "SELECT " ++ printIdent m ++ " || ARRAY(SELECT __c." ++ printIdent o
      ++ " FROM __c), " ++ printIdent p ++ " || ARRAY(SELECT __c." ++ printIdent n ++ " FROM __c) INTO " ++ printIdent m
      ++ ", " ++ printIdent p ++ ";")
stmtText (PlAssign v e) = line (printIdent v ++ " := " ++ printExpr e ++ ";")

modeFlag : AdvisoryMode -> String
modeFlag LockExclusive = "true"
modeFlag LockShared = "false"

rankArm : LockKey -> String
rankArm (MkLockKey _ m q) = "SELECT __l.id AS id, " ++ modeFlag m ++ " AS x FROM (" ++ printSelect q ++ ") AS __l(id)"

-- Every id once, in its strongest requested mode, in id order alone: one global order whatever the ranks.
lockStmtText : LockStatement lockEv dp -> String
lockStmtText (MkLockStatement [] _ _) = ""
lockStmtText (MkLockStatement (k :: ks) _ a) =
  adviceLine a
    ++ line ("FOR __lock IN SELECT DISTINCT ON (__k.id) __k.id, __k.x FROM ("
      ++ joinBy " UNION ALL " (map rankArm (k :: ks)) ++ ") AS __k ORDER BY __k.id, __k.x DESC LOOP")
    ++ line "\tIF __lock.x THEN PERFORM pg_advisory_xact_lock(__lock.id); ELSE PERFORM pg_advisory_xact_lock_shared(__lock.id); END IF;"
    ++ line "END LOOP;"

declText : (SqlIdent, SqlType) -> String
declText (v, t@(TyArray _)) = line (printIdent v ++ " " ++ printType t ++ " := '{}';")
declText (v, t) = line (printIdent v ++ " " ++ printType t ++ ";")

resultText : PlResult -> String
resultText ReturnsNothing = line "RETURN;"
resultText (ReturnsRow vs t) =
  line ("RETURN ROW(" ++ commaSep (map printIdent vs ++ ["pg_current_xact_id()"]) ++ ")::" ++ printQual t ++ ";")
resultText (ReturnsValue e _) = line ("RETURN " ++ printExpr e ++ ";")
resultText (ReturnsQuery a q _) = adviceLine a ++ line ("RETURN QUERY " ++ printSelect q ++ ";") ++ line "RETURN;"

||| A PL/pgSQL body, `DECLARE … BEGIN … END`: the claims entry and the READ COMMITTED guard (SQLSTATE 25Z01) first,
||| then the lock statement, the statements, each under its own advice, the set-wise checks, `SET CONSTRAINTS ALL
||| IMMEDIATE`, and the result.
export
printFnBody : FnBody lockEv dp -> String
printFnBody (MkFnBody ds rs lk ss cs res) =
  "DECLARE\n" ++ line (keysVar ++ " text[] := '{}';") ++ line "__lock record;" ++ line (discardVar ++ " bigint;") ++ concatMap declText ds
    ++ "BEGIN\n"
    ++ line "PERFORM set_config('grizzle_w.claims', current_setting('grizzle_r.claims'), true);"
    ++ line "IF current_setting('transaction_isolation') <> 'read committed' THEN"
    ++ line "\tRAISE EXCEPTION USING ERRCODE = '25Z01', MESSAGE = 'grizzle writes run under READ COMMITTED';"
    ++ line "END IF;"
    ++ concatMap lockReadText rs
    ++ lockStmtText lk
    ++ concatMap stmtText ss
    ++ concatMap checkText cs
    ++ line "SET CONSTRAINTS ALL IMMEDIATE;"
    ++ resultText res
    ++ "END"

||| A dollar-quote tag not occurring in a body, so the body needs no escaping: `$g$`, else `$g1$`, `$g2$`, ….
export
dollarTag : String -> String
dollarTag b = go (S (length b)) 0
  where
    tagOf : Nat -> String
    tagOf Z = "$g$"
    tagOf n = "$g" ++ show n ++ "$"

    go : Nat -> Nat -> String
    go Z n = tagOf n
    -- The tag may not occur anywhere but at the close: not in the body, and not across the body's end (a body
    -- ending in `$g` would close at `$g$`'s second character).
    go (S k) n = let t = tagOf n in if isInfixOf t (b ++ substr 0 (minus (length t) 1) t) then go k (S n) else t
