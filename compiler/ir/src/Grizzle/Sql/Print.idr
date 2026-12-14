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
-- Each printer is structurally recursive on its node: expressions, FROM items, SELECTs and WITH lists hold one
-- another, so their printers are one mutual block.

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
-- pgvector's type and operator, qualified by the schema it is installed in, so they resolve under any search_path
printType (TyVector d) = printIdent (spell (Fixed ExtensionsSchema)) ++ ".vector(" ++ show d ++ ")"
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
opSym OpCosineDistance = "OPERATOR(" ++ printIdent (spell (Fixed ExtensionsSchema)) ++ ".<=>)"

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
-- Qualified, so a session's search_path (or an author's function of the same name and argument types) never
-- resolves it to another function; LEAST and GREATEST are grammar forms, not functions in pg_catalog.
fnRefText (Catalog FnLeast) = "LEAST"
fnRefText (Catalog FnGreatest) = "GREATEST"
fnRefText (Catalog f) = "pg_catalog." ++ catalogFnName f
fnRefText (Installed q) = printQual q

rowFnText : RowFn -> String
rowFnText SrfUnnest = "unnest"
rowFnText SrfPgSnapshotXip = "pg_catalog.pg_snapshot_xip"
rowFnText (InstalledRows q) = printQual q

windowFnText : WindowFn -> String
windowFnText WinRowNumber = "row_number()"

-- `WITH ORDINALITY`, when a FROM function's rows carry their ordinal.
ordinalityText : FnColumns -> String
ordinalityText (FnCols _) = ""
ordinalityText (FnColsOrdinal _ _) = " WITH ORDINALITY"

-- A FROM function's column aliases, the ordinal's last.
fnAliases : FnColumns -> List SqlIdent
fnAliases (FnCols cs) = cs
fnAliases (FnColsOrdinal cs o) = forget cs ++ [o]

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
-- The printers, one mutual block: an expression holds SELECTs (ARRAY, EXISTS, a FROM subquery), a SELECT holds
-- expressions, and a WITH list holds data-changing statements, each printed by structural recursion on its node.

-- `param i` is the text of `$<i+1>`: bare, or cast to its declared type in a statement sent unprepared by type
-- (printTypedBody).
parameters (param : Nat -> String)
  mutual

    -- An expression at its own precedence, with the precedence it binds at.
    expr : SqlExpr n -> (String, Nat)
    expr (ELit l@(LitTyped _ _ _)) = (printLit l, 15)
    expr (ELit l@(LitBytes _)) = (printLit l, 15)
    expr (ELit l@(LitEmptyArray _)) = (printLit l, 15)
    expr (ELit l@(LitNumeric _ _ Z)) = (printLit l, 15)
    expr (ELit l) = (printLit l, 16)
    expr (EParam i) = (param i, 16)
    expr (ECol a c) = (printIdent a ++ "." ++ printIdent c, 16)
    expr (EUnqualCol c) = (printIdent c, 16)
    expr (EVar v) = (printIdent v, 16)
    expr EDomainValue = ("VALUE", 16)
    expr (EExcluded c) = ("excluded." ++ printIdent c, 16)
    expr (EFieldAccess e f) = ("(" ++ fst (expr e) ++ ")." ++ printIdent f, 16)
    expr (EUnOp OpNot e) = ("NOT " ++ at 3 e, 3)
    expr (EUnOp OpNeg e) = ("-" ++ at 15 e, 14)
    expr (EBinOp op a b) = (at (leftNeed op) a ++ " " ++ opSym op ++ " " ++ at (S (opPrecedence op)) b, opPrecedence op)
    expr (ECast e t) = (at 16 e ++ "::" ++ printType t, 15)
    expr (EFnCall f as) = (fnRefText f ++ "(" ++ commaSep (args as) ++ ")", 16)
    expr (ESetConfig s _ v) = ("set_config(" ++ settingLit s ++ ", " ++ fst (expr v) ++ ", true)", 16)
    expr (ECurrentSetting s) = ("current_setting(" ++ settingLit s ++ ")", 16)
    expr (ECurrentSettingMissingOk s) = ("current_setting(" ++ settingLit s ++ ", true)", 16)
    expr EAggCountStar = ("count(*)", 16)
    expr ESessionUser = ("session_user", 16)
    expr (EAggCount d e) = ("count(" ++ distinctWord d ++ fst (expr e) ++ ")", 16)
    expr (EAggGrouped c) = (aggCall c, 16)
    expr (EAggNullable c) = (aggCall c, 16)
    expr (ECoalesce a b) = ("coalesce(" ++ fst (expr a) ++ ", " ++ fst (expr b) ++ ")", 16)
    expr (ECase ((c, v) ::: ws) e) =
      ("CASE WHEN " ++ fst (expr c) ++ " THEN " ++ fst (expr v) ++ whens ws ++ " ELSE " ++ fst (expr e)
        ++ " END", 16)
    expr (ECaseSimple x ((c, v) ::: ws) e) =
      ("CASE " ++ fst (expr x) ++ " WHEN " ++ fst (expr c) ++ " THEN " ++ fst (expr v) ++ whens ws
        ++ " ELSE " ++ fst (expr e) ++ " END", 16)
    expr (EArray t []) = (printLit (LitEmptyArray t), 15)
    expr (EArray t (e :: es)) = ("ARRAY[" ++ commaSep (fst (expr e) :: args es) ++ "]::" ++ printType (TyArray t), 15)
    expr (ERow (f ::: fs)) = ("ROW(" ++ commaSep (fst (expr f) :: args fs) ++ ")", 16)
    expr (EArraySubquery q) = ("ARRAY(" ++ selectWith q ++ ")", 16)
    expr (EExists q) = ("EXISTS (" ++ selectWith q ++ ")", 16)
    expr (ENotExists q) = ("NOT EXISTS (" ++ selectWith q ++ ")", 3)
    expr (EEqAny a b) = (at 6 a ++ " = ANY (" ++ fst (expr b) ++ ")", 5)
    expr (EInList a (b ::: bs)) = (at 8 a ++ " IN (" ++ commaSep (fst (expr b) :: args bs) ++ ")", 6)
    expr (EBetween a lo hi) = (at 8 a ++ " BETWEEN " ++ at 8 lo ++ " AND " ++ at 8 hi, 6)
    expr (EIsNfc e) = (at 6 e ++ " IS NFC NORMALIZED", 4)
    expr (EWindow f ps (o ::: os)) =
      (windowFnText f ++ " OVER (" ++ partitionText ps ++ "ORDER BY " ++ commaSep (orderItem o :: orderItems os) ++ ")",
       16)

    partitionText : List (SqlExpr NotNull) -> String
    partitionText [] = ""
    partitionText ps = "PARTITION BY " ++ commaSep (sortKeys ps) ++ " "

    -- An operand that must bind at least as tightly as `need`.
    at : Nat -> SqlExpr n -> String
    at need e = parenBelow need (expr e)

    args : List (SqlExpr NotNull) -> List String
    args [] = []
    args (e :: es) = fst (expr e) :: args es

    whens : List (SqlExpr NotNull, SqlExpr NotNull) -> String
    whens [] = ""
    whens ((c, v) :: rest) = " WHEN " ++ fst (expr c) ++ " THEN " ++ fst (expr v) ++ whens rest

    orderItem : OrderItem -> String
    orderItem (MkOrderItem e d) = sortKey e ++ dirText d

    -- An integer constant in ORDER BY or GROUP BY is a column ordinal; written as a cast it is the constant.
    sortKey : SqlExpr NotNull -> String
    sortKey (ELit (LitInt n)) = "CAST(" ++ show n ++ " AS int8)"
    sortKey e = fst (expr e)

    sortKeys : List (SqlExpr NotNull) -> List String
    sortKeys [] = []
    sortKeys (e :: es) = sortKey e :: sortKeys es

    orderItems : List OrderItem -> List String
    orderItems [] = []
    orderItems (o :: rest) = orderItem o :: orderItems rest

    orderBy : List OrderItem -> String
    orderBy [] = ""
    orderBy (o :: os) = " ORDER BY " ++ commaSep (orderItem o :: orderItems os)

    aggCall : AggCall -> String
    aggCall (AggUnary op d a os) = aggName op ++ "(" ++ distinctWord d ++ fst (expr a) ++ orderBy os ++ ")"
    aggCall (AggStringCall d v sep os) =
      "string_agg(" ++ distinctWord d ++ fst (expr v) ++ ", " ++ fst (expr sep) ++ orderBy os ++ ")"

    exprText : SqlExpr NotNull -> String
    exprText e = fst (expr e)

    args1 : List1 (SqlExpr NotNull) -> List String
    args1 (e ::: es) = exprText e :: args es

    item : SelectItem -> String
    item (SelectExpr e (Labelled l)) = exprText e ++ " AS " ++ printIdent l
    item (SelectExpr e DerivedLabel) = exprText e
    item SelectStar = "*"
    item (SelectStarOf a) = printIdent a ++ ".*"

    items1 : List1 SelectItem -> List String
    items1 (i ::: is) = item i :: items is

    items : List SelectItem -> List String
    items [] = []
    items (i :: is) = item i :: items is

    whereText : WhereClause -> String
    whereText NoWhere = ""
    whereText (WhereExpr e) = " WHERE " ++ exprText e

    valuesRows1 : List1 (List1 (SqlExpr NotNull)) -> List String
    valuesRows1 (r ::: rs) = valuesRow r :: valuesRows rs

    valuesRow : List1 (SqlExpr NotNull) -> String
    valuesRow r = "(" ++ commaSep (args1 r) ++ ")"

    valuesRows : List (List1 (SqlExpr NotNull)) -> List String
    valuesRows [] = []
    valuesRows (r :: rs) = valuesRow r :: valuesRows rs

    ------------------------------------------------------------------------------------------------------------------------
    -- FROM lists and SELECT blocks

    fromItem : FromItem -> String
    fromItem (FromTable t a) = printQual t ++ " AS " ++ printIdent a
    fromItem (FromCte c a) = printIdent c ++ " AS " ++ printIdent a
    fromItem (FromSubquery l q a) = lateral l ++ "(" ++ selectWith q ++ ") AS " ++ printIdent a
    fromItem (FromFn l f as a cs) =
      lateral l ++ rowFnText f ++ "(" ++ commaSep (args as) ++ ")" ++ ordinalityText cs ++ " AS " ++ printIdent a
        ++ colAliases (fnAliases cs)
    fromItem (FromValues rs a cs) =
      "(VALUES " ++ commaSep (valuesRows1 rs) ++ ") AS " ++ printIdent a ++ "(" ++ identList (forget cs) ++ ")"
    fromItem (FromJoin k l r) = fromItem l ++ joinText k (joinRight r)

    -- A join's right side is parenthesized when it is itself a join, so joins associate as the AST states.
    joinRight : FromItem -> String
    joinRight (FromJoin k l r) = "(" ++ fromItem l ++ joinText k (joinRight r) ++ ")"
    joinRight r = fromItem r

    joinText : JoinKind -> String -> String
    joinText (InnerJoin on) r = " JOIN " ++ r ++ " ON " ++ exprText on
    joinText CrossJoin r = " CROSS JOIN " ++ r

    fromText : String -> List FromItem -> String
    fromText _ [] = ""
    fromText kw fs = kw ++ commaSep (fromItems fs)

    fromItems : List FromItem -> List String
    fromItems [] = []
    fromItems (f :: fs) = fromItem f :: fromItems fs

    distinctText : SelectDistinct -> String
    distinctText SelectAll = ""
    distinctText SelectDistinctAll = "DISTINCT "
    distinctText (SelectDistinctOn es) = "DISTINCT ON (" ++ commaSep (args1 es) ++ ") "

    groupText : List (SqlExpr NotNull) -> String
    groupText [] = ""
    groupText es = " GROUP BY " ++ commaSep (sortKeys es)

    havingText : HavingClause -> String
    havingText NoHaving = ""
    havingText (HavingExpr e) = " HAVING " ++ exprText e

    core : SelectCore -> String
    core (MkSelectCore d is fr wh gb hv) =
      "SELECT " ++ distinctText d ++ commaSep (items1 is) ++ fromText " FROM " fr ++ whereText wh
        ++ groupText gb ++ havingText hv

    selectBody : SelectBody -> String
    selectBody (BodySingle c) = core c
    selectBody (BodyUnion kind c (d ::: ds)) =
      joinBy (case kind of { UnionDistinct => " UNION "; UnionAll => " UNION ALL " }) (core c :: core d :: cores ds)

    cores : List SelectCore -> List String
    cores [] = []
    cores (c :: cs) = core c :: cores cs

    limitText : LimitClause -> String
    limitText NoLimit = ""
    limitText (LimitExpr e) = " LIMIT " ++ exprText e

    ------------------------------------------------------------------------------------------------------------------------
    -- WITH lists and data-changing statements (recursive through CTE bodies, which may hold their own WITH)

    returning : ReturningClause -> String
    returning NoReturning = ""
    returning (ReturningItems DefaultReturningAliases is) = " RETURNING " ++ commaSep (items1 is)
    returning (ReturningItems (CustomReturningAliases o n) is) =
      " RETURNING WITH (OLD AS " ++ printIdent o ++ ", NEW AS " ++ printIdent n ++ ") " ++ commaSep (items1 is)

    rowsReturning : RowsReturning -> String
    rowsReturning NoRowsReturned = ""
    rowsReturning (ReturningRows is) = " RETURNING " ++ commaSep (items1 is)

    setText : SetAssign -> String
    setText (MkSetAssign c e) = printIdent c ++ " = " ++ exprText e

    sets1 : List1 SetAssign -> List String
    sets1 (x ::: xs) = setText x :: setTexts xs

    setTexts : List SetAssign -> List String
    setTexts [] = []
    setTexts (x :: xs) = setText x :: setTexts xs

    onConflict : OnConflict -> String
    onConflict NoConflict = ""
    onConflict (ConflictNothing t) = " ON CONFLICT " ++ conflictTarget t ++ " DO NOTHING"
    onConflict (ConflictUpdate t ss wh) =
      " ON CONFLICT " ++ conflictTarget t ++ " DO UPDATE SET " ++ commaSep (sets1 ss) ++ whereText wh
    onConflict (ConflictDoSelect t k) = " ON CONFLICT " ++ conflictTarget t ++ doSelectText k

    source : InsertSource -> String
    source (InsertValues rs) = "VALUES " ++ commaSep (valuesRows1 rs)
    source (InsertSelect q) = selectWith q

    dmlWhere : DmlWhere -> String
    dmlWhere DmlNoWhere = ""
    dmlWhere (DmlWhereExpr e) = " WHERE " ++ exprText e
    dmlWhere (DmlWhereCurrentOf c) = " WHERE CURRENT OF " ++ printIdent c

    bodyWith : SqlBody -> String
    bodyWith (BodySelect q) = selectWith q
    bodyWith (BodyInsert q) = insertWith q
    bodyWith (BodyUpdate q) = updateWith q
    bodyWith (BodyDelete q) = deleteWith q

    cte : Cte -> String
    cte (MkCte n cs m b) = printIdent n ++ colAliases cs ++ " AS " ++ matWord m ++ "(" ++ bodyWith b ++ ")"

    ctes : List Cte -> List String
    ctes [] = []
    ctes (c :: cs) = cte c :: ctes cs

    withText : Bool -> List Cte -> String
    withText _ [] = ""
    withText r (c :: cs) = "WITH " ++ recursiveWord r ++ commaSep (cte c :: ctes cs) ++ " "

    insertWith : InsertStmt -> String
    insertWith (MkInsertStmt cs t a cols src oc ret) =
      withText False cs ++ "INSERT INTO " ++ printQual t ++ " AS " ++ printIdent a ++ " (" ++ identList (forget cols)
        ++ ") " ++ source src ++ onConflict oc ++ rowsReturning ret

    updateWith : UpdateStmt -> String
    updateWith (MkUpdateStmt cs t a ss fr wh ret) =
      withText False cs ++ "UPDATE " ++ printQual t ++ " AS " ++ printIdent a ++ " SET "
        ++ commaSep (sets1 ss) ++ fromText " FROM " fr ++ dmlWhere wh ++ returning ret

    deleteWith : DeleteStmt -> String
    deleteWith (MkDeleteStmt cs t a us wh ret) =
      withText False cs ++ "DELETE FROM " ++ printQual t ++ " AS " ++ printIdent a ++ fromText " USING " us
        ++ dmlWhere wh ++ rowsReturning ret

    selectWith : SelectStmt -> String
    selectWith (MkSelectStmt r cs b os l o k) =
      withText r cs ++ selectBody b ++ orderBy os ++ limitText l ++ offsetText o ++ rowLockText k

------------------------------------------------------------------------------------------------------------------------
-- The exported printers

-- `$<i+1>`, its type the context's (a PL/pgSQL body's named parameters, a PREPARE's stated types).
bare : Nat -> String
bare i = "$" ++ show (S i)

-- `$<i+1>::<type>`, its type its statement's parameter i's.
typed : List SqlType -> Nat -> String
typed ts i = case inBounds i ts of
  Yes ok => "$" ++ show (S i) ++ "::" ++ printType (index i ts)
  No _ => bare i

export
printSelect : SelectStmt -> String
printSelect = selectWith bare

||| A statement's text as the extended protocol sends it, with no parameter types (node-pg's Parse states none): each
||| `$n` cast to its parameter's type, so the server infers nothing (an `unnest($1)` of an untyped array is 42725). A
||| parameter past the list is bare; Emit.Codecs' preparedOf refuses any statement whose parameters and types differ
||| in number, so a program's statement casts every one.
export
printTypedBody : List SqlType -> SqlBody -> String
printTypedBody ts = bodyWith (typed ts)

export
printInsert : InsertStmt -> String
printInsert = insertWith bare

export
printUpdate : UpdateStmt -> String
printUpdate = updateWith bare

export
printDelete : DeleteStmt -> String
printDelete = deleteWith bare

||| A query's or data-changing statement's text (a CTE's, a PREPARE's, a PL/pgSQL statement's).
export
printBody : SqlBody -> String
printBody = bodyWith bare

||| An expression's text. Only NOT NULL expressions print.
export
printExpr : SqlExpr NotNull -> String
printExpr = exprText bare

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
withLifted (MkLifted r cs _) extra = "WITH " ++ recursiveWord r ++ commaSep (ctes bare cs ++ extra) ++ " "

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

-- A probe's violating keys gathered into __keys, a set (two violating rows of one key name it once), sorted: each its
-- key columns' composite text.
keysInto : List1 SqlIdent -> SelectStmt -> Advice -> String
keysInto ks v a =
  let row = "ROW(" ++ commaSep (map (\i => "__v." ++ printIdent i) (forget ks)) ++ ")::text" in
  adviceLine a
    ++ line ("SELECT coalesce(array_agg(DISTINCT " ++ row ++ " ORDER BY " ++ row ++ "), '{}') INTO " ++ keysVar
      ++ " FROM (" ++ printSelect v ++ ") AS __v;")

-- The call's refusal: the SQLSTATE, the constraint by name, and the gathered keys in DETAIL as one array literal of
-- their texts (packages/run's kit.detailKeys reads exactly that).
raiseKeys : String -> SqlIdent -> String
raiseKeys state c =
  line ("RAISE EXCEPTION USING ERRCODE = '" ++ state ++ "', CONSTRAINT = " ++ printTextLiteral (identText c)
    ++ ", MESSAGE = " ++ printTextLiteral (identText c) ++ ", DETAIL = " ++ keysVar ++ "::text;")

checkText : CheckSpec -> String
checkText (MkCheckSpec st c ks v a) =
  keysInto ks v a
    ++ line ("IF cardinality(" ++ keysVar ++ ") > 0 THEN")
    ++ "\t" ++ raiseKeys (checkSqlstate st) c
    ++ line "END IF;"

lockReadText : LockRead -> String
lockReadText r = adviceLine (advice r) ++ appendInto (into r) (rowType r) (BodySelect (query r))

constraintVar : String
constraintVar = "__constraint"

conditionName : NativeCondition -> String
conditionName ForeignKeyViolation = "foreign_key_violation"
conditionName UniqueViolation = "unique_violation"

isNative : PlStmt -> Bool
isNative (PlNative _ _ _ _) = True
isNative _ = False

-- A natively checked statement's block: the statement, and on one of its refusals' conditions, the refusal naming the
-- raised constraint; any other constraint's error re-raised as it came.
nativeText : String -> List1 NativeRefusal -> String
nativeText run (r ::: rs) =
  line "BEGIN"
    ++ indent run
    ++ line ("EXCEPTION WHEN " ++ joinBy " OR " (map conditionName (nub (map condition (r :: rs)))) ++ " THEN")
    ++ line ("\tGET STACKED DIAGNOSTICS " ++ constraintVar ++ " = CONSTRAINT_NAME;")
    ++ concatMap arm (zip (True :: map (const False) rs) (r :: rs))
    ++ line "\tEND IF;"
    ++ line "\tRAISE;"
    ++ line "END;"
  where
    indent : String -> String
    indent s = concatMap (\l => "\t" ++ l ++ "\n") (lines s)
    arm : (Bool, NativeRefusal) -> String
    arm (first, MkNativeRefusal cond c ks v a) =
      line ("\t" ++ (if first then "IF " else "ELSIF ") ++ constraintVar ++ " = " ++ printTextLiteral (identText c) ++ " THEN")
        ++ indent (indent (keysInto ks v a ++ raiseKeys (conditionSqlstate cond) c))

stmtText : PlStmt -> String
stmtText (PlRun a s c) = adviceLine a ++ runText s c
stmtText (PlUpdateOldNew a u m o p n) =
  let l = lift (BodyUpdate u) in
  adviceLine a
    ++ line (withLifted l ["__c AS (" ++ printBody (core l) ++ ")"] ++ "SELECT " ++ printIdent m ++ " || ARRAY(SELECT __c." ++ printIdent o
      ++ " FROM __c), " ++ printIdent p ++ " || ARRAY(SELECT __c." ++ printIdent n ++ " FROM __c) INTO " ++ printIdent m
      ++ ", " ++ printIdent p ++ ";")
stmtText (PlAssign v e) = line (printIdent v ++ " := " ++ printExpr e ++ ";")
stmtText (PlNative a s c rs) = nativeText (adviceLine a ++ runText s c) rs
stmtText (PlCheck c) = checkText c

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

-- One relation parameter's arrays checked: dimensions first (array_position refuses a multidimensional array with its
-- own error), then each array's cardinality against the first's and its NULLs.
guardText : RowsGuard -> String
guardText (MkRowsGuard (a ::: as)) = concatMap (arrayGuard a) (a :: as)
  where
    raise : String
    raise = "\tRAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'grizzle: a relation parameter''s arrays are not one row each';"

    arrayGuard : SqlIdent -> SqlIdent -> String
    arrayGuard first x =
      line ("IF coalesce(array_ndims(" ++ printIdent x ++ "), 1) <> 1 THEN") ++ line raise ++ line "END IF;"
        -- A NULL element is found by unnesting, never by array_position(x, NULL): that NULL takes the element type, and
        -- an array of a NOT NULL domain refuses it before comparing anything.
        ++ line ("IF cardinality(" ++ printIdent x ++ ") <> cardinality(" ++ printIdent first ++ ") OR EXISTS (SELECT FROM "
             ++ "pg_catalog.unnest(" ++ printIdent x ++ ") AS __e(__v) WHERE __e.__v IS NULL) THEN")
        ++ line raise ++ line "END IF;"

||| A PL/pgSQL body, `DECLARE … BEGIN … END`: the claims entry and the READ COMMITTED guard (SQLSTATE 25Z01) first,
||| then the lock statement, the statements, each under its own advice, the set-wise checks, and the result.
export
printFnBody : FnBody lockEv dp -> String
printFnBody (MkFnBody ds gs rs lk ss cs res) =
  "DECLARE\n" ++ line (keysVar ++ " text[] := '{}';") ++ line "__lock record;" ++ line (discardVar ++ " bigint;")
    ++ (if any isNative ss then line (constraintVar ++ " text;") else "") ++ concatMap declText ds
    ++ "BEGIN\n"
    ++ line "PERFORM set_config('grizzle_w.claims', current_setting('grizzle_r.claims'), true);"
    ++ line "IF current_setting('transaction_isolation') <> 'read committed' THEN"
    ++ line "\tRAISE EXCEPTION USING ERRCODE = '25Z01', MESSAGE = 'grizzle writes run under READ COMMITTED';"
    ++ line "END IF;"
    ++ concatMap guardText gs
    ++ concatMap lockReadText rs
    ++ lockStmtText lk
    ++ concatMap stmtText ss
    ++ concatMap checkText cs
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

raiseText : InternalRaise -> String
raiseText r =
  line ("\tRAISE EXCEPTION USING ERRCODE = " ++ printTextLiteral (raiseSqlstate r) ++ ", CONSTRAINT = "
        ++ printTextLiteral (identText (spell (Fixed (raiseConstraint r)))) ++ ", MESSAGE = "
        ++ printTextLiteral (raiseMessage r) ++ ";")

unlessText : InternalRaise -> SelectStmt -> String
unlessText r q = line ("IF NOT EXISTS (" ++ printSelect q ++ ") THEN") ++ raiseText r ++ line "END IF;"

||| A refusing internals function's PL/pgSQL body, `BEGIN … END`: its statements, each raise `RAISE EXCEPTION USING
||| ERRCODE, CONSTRAINT, MESSAGE` of its InternalRaise, then `RETURN true;`.
export
printRefusing : InternalRaise -> Refusing -> String
printRefusing r how = "BEGIN\n" ++ body how ++ line "RETURN true;" ++ "END"
  where
    body : Refusing -> String
    body (Fenced q) = unlessText r q
    body (WriteFenced w q) = line (printInsert w ++ ";") ++ unlessText r q
    body (Moved u) = line (printUpdate u ++ ";") ++ line "IF NOT FOUND THEN" ++ raiseText r ++ line "END IF;"
