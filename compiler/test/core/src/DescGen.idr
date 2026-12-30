||| packages/schema/src/desc.ts and shape.ts, written from Grizzle.Desc.Spec: the TypeScript statement of the schema
||| description has no hand-written copy. Every node is read off the spec (its members, arm tags, sets and sequences,
||| NonEmpty arrays, vocabularies) and its TypeScript name and prose off the declarations the spec carries
||| (Obj's `objTs`, Grizzle.Desc.Spec.knotTs, Words' `vocabTs` and `vocabPlural`, each member's and arm's prose).
|||
||| `grizzle-core-desc-gen` (run from compiler/test/core, no argument) compares the committed files with what the spec
||| writes and fails on any difference; `grizzle-core-desc-gen write <dir>` writes both into `<dir>`.
module DescGen

import Data.List
import Data.String
import System
import System.File
import Grizzle.Base.Prelude
import Grizzle.Json
import Grizzle.Desc.Ast
import Grizzle.Desc.Wire.Knot
import Grizzle.Desc.Wire.Spec
import Grizzle.Desc.Spec
import Grizzle.Desc.Decode
import Grizzle.Encoding.Sha256

%default total

------------------------------------------------------------------------------------------------------------------------
-- What a declaration names
------------------------------------------------------------------------------------------------------------------------

||| A declaration a written type names, to be written once: an object's, a knot's, a vocabulary's, the pattern flags',
||| a tag group's (its tags), or a union group's, written in place.
data Dep : Type where
  DObj : {0 a : Type} -> Obj a -> Dep
  DKnot : Knot -> Dep
  DWords : {0 a : Type} -> Words a -> Dep
  DPatternFlags : Dep
  DTags : DescTsDecl -> DescTsName -> List String -> Dep
  DReady : String -> String -> List Dep -> Dep

||| A failure of the generator: a spec the TypeScript statement cannot state as written.
Gen : Type -> Type
Gen = Either String

------------------------------------------------------------------------------------------------------------------------
-- Text
------------------------------------------------------------------------------------------------------------------------

lowerFirst : String -> String
lowerFirst s = case unpack s of
  [] => ""
  (c :: cs) => pack (toLower c :: cs)

lines' : List String -> String
lines' ls = fastConcat (map (++ "\n") ls)

||| Prose as a doc comment at an indentation: none for no line, one line for one, a block for more.
docLines : String -> DescTsDoc -> List String
docLines _ (MkDescTsDoc []) = []
docLines ind (MkDescTsDoc [l]) = [ind ++ "/** " ++ l ++ " */"]
docLines ind (MkDescTsDoc ls) = (ind ++ "/**") :: map line ls ++ [ind ++ " */"]
  where
    line : String -> String
    line "" = ind ++ " *"
    line l = ind ++ " * " ++ l

||| A vocabulary's array and type.
wordsTs : DescTsDoc -> String -> String -> List String -> String
wordsTs doc name plural ws =
  let one = "[" ++ joinBy ", " (map quoteJson ws) ++ "]"
      arr = if length one + length plural + 23 <= 120 then one
            else "[\n" ++ joinBy ",\n" (map (\w => "\t" ++ quoteJson w) ws) ++ "\n]"
  in lines' (docLines "" doc ++ ["export const " ++ plural ++ " = " ++ arr ++ " as const"
                                , "export type " ++ name ++ " = (typeof " ++ plural ++ ")[number]"])

------------------------------------------------------------------------------------------------------------------------
-- desc.ts: types
------------------------------------------------------------------------------------------------------------------------

leafTs : Leaf a -> (String, List Dep)
leafTs LText = ("string", [])
leafTs LName = ("string", [])
leafTs LSafeInt = ("number", [])
leafTs LPositive = ("number", [])
leafTs LSafeNat = ("number", [])
leafTs LBool = ("boolean", [])
leafTs (LWord w) = (w.vocabTs.name.text, [DWords w])
leafTs LIntegerText = ("string", [])
leafTs LDecimalText = ("string", [])
leafTs LProjectPath = ("string", [])
leafTs LDigest = ("string", [])
leafTs LDocument = ("string", [])
leafTs LPatternFlags = ("ReadonlyArray<" ++ patternFlagsTs.name.text ++ ">", [DPatternFlags])
leafTs LSeparator = ("string", [])
leafTs LNameSet = ("ReadonlyArray<string>", [])
leafTs LPgText = ("string", [])
leafTs LWording = ("string", [])
leafTs LPatternSource = ("string", [])

||| A spec's TypeScript type and the declarations it names.
tsOf : Spec v a -> (String, List Dep)
tsOf (SLeaf l) = leafTs l
tsOf (SList _ s) = let (t, ds) = tsOf s in ("ReadonlyArray<" ++ t ++ ">", ds)
tsOf (SList1 _ s) = let (t, ds) = tsOf s in ("NonEmpty<" ++ t ++ ">", ds)
tsOf (SKnot k) = ((knotTs k).name.text, [DKnot k])
tsOf (SObj o) = (o.objTs.name.text, [DObj o])

||| A member as written: an arm's `kind`, or a member's name, prose and type.
data Mem = MKind | MOne String DescTsDoc String

fieldsTs : Fields v h ts -> (List Mem, List Dep)
fieldsTs FNil = ([], [])
fieldsTs (FMember n d s fs) = let (t, ds) = tsOf s; (ms, es) = fieldsTs fs in (MOne n.text d t :: ms, ds ++ es)
fieldsTs (FKind fs) = let (ms, es) = fieldsTs fs in (MKind :: ms, es)
fieldsTs FValues =
  ( [ MOne "heading" (MkDescTsDoc []) ("NonEmpty<" ++ (knotTs KAttribute).name.text ++ ">"), MKind
    , MOne "tuples" (MkDescTsDoc []) ("ReadonlyArray<ReadonlyArray<" ++ (knotTs KValue).name.text ++ ">>") ]
  , [DKnot KAttribute, DKnot KValue] )

documented : Mem -> Bool
documented (MOne _ (MkDescTsDoc (_ :: _)) _) = True
documented _ = False

memberLines : String -> Mem -> List String
memberLines _ MKind = []
memberLines ind (MOne n d t) = docLines ind d ++ [ind ++ "readonly " ++ n ++ ": " ++ t]

||| An arm's object type, its `kind` typed `kindTy`: on one line, or one member a line where a member has prose or
||| the line is long.
armObject : String -> List Mem -> List String
armObject kindTy ms =
  let one = "\t| { " ++ joinBy "; " (("readonly kind: " ++ kindTy) :: concatMap (memberLines "") ms) ++ " }" in
  if any documented ms || length one > 112
    then ["\t| {", "\t\t\treadonly kind: " ++ kindTy] ++ concatMap (memberLines "\t\t\t") ms ++ ["\t  }"]
    else [one]

||| One arm as read off its spec.
record ArmR where
  constructor MkArmR
  armTag : String
  armWritten : ArmTs
  armMembers : List Mem
  armDeps : List Dep

armsOf : Arms v a tss -> List ArmR
armsOf (ALast a) = let (ms, ds) = fieldsTs a.fields in [MkArmR a.tag.text a.armTs ms ds]
armsOf (ACons a rest) = let (ms, ds) = fieldsTs a.fields in MkArmR a.tag.text a.armTs ms ds :: armsOf rest

groupName : ArmGroup -> String
groupName (TagGroup d _) = d.name.text
groupName (UnionGroup d) = d.name.text

inGroup : String -> ArmR -> Bool
inGroup g r = case r.armWritten of
  InGroup h => groupName h == g
  OwnArm _ => False

||| The members of a tag group's arms, which must be one set of members.
sameMembers : String -> List ArmR -> Gen (List Mem, List Dep)
sameMembers g [] = Left ("the tag group " ++ g ++ " has no arm")
sameMembers g (r :: rs) =
  let one = concatMap (memberLines "") r.armMembers in
  if all (\x => concatMap (memberLines "") x.armMembers == one) rs then Right (r.armMembers, r.armDeps)
  else Left ("the arms of the tag group " ++ g ++ " differ in their members")

||| A sum's union lines and the declarations they name, each group written once, at its first arm.
sumLines : List ArmR -> List String -> List ArmR -> Gen (List String, List Dep)
sumLines _ _ [] = Right ([], [])
sumLines every seen (r :: rs) = case r.armWritten of
  OwnArm d => do
    (ls, ds) <- sumLines every seen rs
    Right (armObject (quoteJson r.armTag) r.armMembers ++ ls, r.armDeps ++ ds)
  InGroup g =>
    let n = groupName g in
    if elem n seen then sumLines every seen rs else do
      let members = filter (inGroup n) every
      (ls, ds) <- sumLines every (n :: seen) rs
      case g of
        TagGroup d p => do
          (ms, mds) <- sameMembers n members
          Right (armObject n ms ++ ls, DTags d p (map (.armTag) members) :: mds ++ ds)
        UnionGroup d =>
          let body = concatMap (\x => armObject (quoteJson x.armTag) x.armMembers) members
              text = lines' (docLines "" d.doc ++ ("export type " ++ n ++ " =") :: body)
          in Right (("\t| " ++ n) :: ls, DReady n text (concatMap (.armDeps) members) :: ds)

||| A sum's prose, then each documented arm's, a paragraph each, led by its tag: a union member carries no JSDoc.
withArmDocs : DescTsDoc -> List ArmR -> DescTsDoc
withArmDocs (MkDescTsDoc ls) rs = MkDescTsDoc (ls ++ concatMap paragraph rs)
  where
    paragraph : ArmR -> List String
    paragraph r = case r.armWritten of
      OwnArm (MkDescTsDoc (l :: more)) => (if isNil ls then [] else [""]) ++ (("`" ++ r.armTag ++ "`: " ++ l) :: more)
      _ => []

||| A file's opening prose, then where it is written from.
withOrigin : DescTsDoc -> DescTsDoc
withOrigin (MkDescTsDoc ls) =
  MkDescTsDoc (ls ++ ["", "Written from Grizzle.Desc.Spec by grizzle-core-desc-gen (compiler/test/core): edit the spec and run"
                 , "`grizzle-core-desc-gen write <this directory>`, never this file. The drift test fails when the two differ."])

||| A node's declaration: a record's interface, or a sum's union.
shapeTs : DescTsDecl -> Shape v a tss -> Gen (String, List Dep)
shapeTs d (Record fs _) =
  let (ms, ds) = fieldsTs fs in
  Right (lines' (docLines "" d.doc ++ ["export interface " ++ d.name.text ++ " {"] ++ concatMap (memberLines "\t") ms ++ ["}"]), ds)
shapeTs d (Sum as) = do
  let rs = armsOf as
  (ls, ds) <- sumLines rs [] rs
  Right (lines' (docLines "" (withArmDocs d.doc rs) ++ ("export type " ++ d.name.text ++ " =") :: ls), ds)

||| A declaration's name, text and the declarations it names.
render : Dep -> Gen (String, String, List Dep)
render (DObj o) = map (\(t, ds) => (o.objTs.name.text, t, ds)) (shapeTs o.objTs o.shape)
render (DKnot k) = map (\(t, ds) => ((knotTs k).name.text, t, ds)) (shapeTs (knotTs k) (knotShape k))
render (DWords w) = Right (w.vocabTs.name.text, wordsTs w.vocabTs.doc w.vocabTs.name.text w.vocabPlural.text (map w.text w.cases), [])
render DPatternFlags = Right (patternFlagsTs.name.text, wordsTs patternFlagsTs.doc patternFlagsTs.name.text patternFlagsPlural.text patternFlagWords, [])
render (DTags d p ts) = Right (d.name.text, wordsTs d.doc d.name.text p.text ts, [])
render (DReady n t ds) = Right (n, t, ds)

findText : String -> List (String, String) -> Lookup String
findText _ [] = Missing
findText n ((m, t) :: rest) = if n == m then Found t else findText n rest

||| Every declaration the stack names, each once, in the order first named (depth first); two of one name that differ
||| are refused.
emitAll : Nat -> List Dep -> List (String, String) -> Gen (List (String, String))
emitAll Z _ _ = Left "the declarations do not end"
emitAll _ [] done = Right done
emitAll (S f) (d :: rest) done = do
  (n, t, ds) <- render d
  case findText n done of
    Found t' => if t == t' then emitAll f rest done else Left ("two declarations are named " ++ n)
    Missing => emitAll f (ds ++ rest) (done ++ [(n, t)])


descFile : Gen String
descFile = do
  let (descTy, _) = tsOf (SObj descriptionObj)
      (emitTy, _) = tsOf (SObj emitMapObj)
      (filesTy, _) = tsOf {v = Outer} (SList Set (SLeaf LProjectPath))
      (spansTy, _) = tsOf (SList Sequence (SObj rawSpanObj))
      (ownMs, ownDs) = case descriptionObj.shape of { Record fs _ => fieldsTs fs; _ => ([], []) }
      (mappedMs, mappedDs) = case mappedDescriptionObj.shape of { Record fs _ => fieldsTs fs; _ => ([], []) }
      semanticDescDecl = DReady descriptionTs.name.text
        (lines' (docLines "" descriptionTs.doc ++
          [ "export type " ++ descriptionTs.name.text ++ " ="
          , "\t| {" ] ++ concatMap (memberLines "\t\t\t") ownMs ++
          [ "\t  }"
          , "\t| {" ] ++ concatMap (memberLines "\t\t\t") mappedMs ++
          [ "\t  }" ]))
        (mappedDs ++ ownDs)
      compileInput = lines' (docLines "" compileInputTs.doc ++
        [ "export interface " ++ compileInputTs.name.text ++ " {", "\treadonly format: typeof descFormat"
        , "\treadonly version: typeof descVersion", "\treadonly description: " ++ descTy
        , "\treadonly spans: " ++ spanTableTs.name.text, "\treadonly emit: " ++ emitTy, "}" ])
      spanTable = lines' (docLines "" spanTableTs.doc ++
        [ "export interface " ++ spanTableTs.name.text ++ " {", "\treadonly files: " ++ filesTy
        , "\treadonly spans: " ++ spansTy, "}" ])
  decls <- emitAll 100000 [DObj rawSpanObj, DObj emitMapObj, semanticDescDecl] []
  let opening = lines' (docLines "" (withOrigin descTsDoc) ++ [""] ++ docLines "" descFormatTsDoc ++
        [ "export const descFormat = " ++ quoteJson formatName, "export const descVersion = " ++ show formatVersion, ""
        , "export type NonEmpty<T> = readonly [T, ...Array<T>]" ])
  Right (joinBy "\n" (opening :: compileInput :: spanTable :: map snd decls))

------------------------------------------------------------------------------------------------------------------------
-- shape.ts
------------------------------------------------------------------------------------------------------------------------

||| What a shape expression needs: an object's constant, or a vocabulary's array imported from desc.ts.
data SDep : Type where
  SObjDep : {0 a : Type} -> Obj a -> SDep
  SImport : String -> SDep

knotShapeName : Knot -> String
knotShapeName k = lowerFirst (knotTs k).name.text

objConst : Obj a -> String
objConst o = lowerFirst o.objTs.name.text ++ "Shape"

leafShape : Leaf a -> (String, List SDep)
leafShape (LWord w) = ("oneOf(" ++ w.vocabPlural.text ++ ")", [SImport w.vocabPlural.text])
leafShape LPatternFlags = ("set(oneOf(" ++ patternFlagsPlural.text ++ "))", [SImport patternFlagsPlural.text])
leafShape LNameSet = ("set(str)", [])
leafShape LBool = ("bool", [])
leafShape LSafeInt = ("int", [])
leafShape LPositive = ("int", [])
leafShape LSafeNat = ("int", [])
leafShape _ = ("str", [])

shOf : Spec v a -> (String, List SDep)
shOf (SLeaf l) = leafShape l
shOf (SList Set s) = let (t, ds) = shOf s in ("set(" ++ t ++ ")", ds)
shOf (SList Sequence s) = let (t, ds) = shOf s in ("seq(" ++ t ++ ")", ds)
shOf (SList1 Set s) = let (t, ds) = shOf s in ("set1(" ++ t ++ ")", ds)
shOf (SList1 Sequence s) = let (t, ds) = shOf s in ("seq1(" ++ t ++ ")", ds)
shOf (SKnot k) = ("ref(" ++ quoteJson (knotShapeName k) ++ ")", [])
shOf (SObj o) = (objConst o, [SObjDep o])

fieldsSh : Fields v h ts -> (List String, List SDep)
fieldsSh FNil = ([], [])
fieldsSh (FMember n _ s fs) = let (t, ds) = shOf s; (ms, es) = fieldsSh fs in ((n.text ++ ": " ++ t) :: ms, ds ++ es)
fieldsSh (FKind fs) = fieldsSh fs
fieldsSh FValues =
  ( [ "heading: set1(ref(" ++ quoteJson (knotShapeName KAttribute) ++ "))"
    , "tuples: set(seq(ref(" ++ quoteJson (knotShapeName KValue) ++ ")))" ], [] )

membersSh : List String -> String
membersSh [] = "{}"
membersSh ms = "{ " ++ joinBy ", " ms ++ " }"

armsSh : Arms v a tss -> (List String, List SDep)
armsSh (ALast a) = let (ms, ds) = fieldsSh a.fields in ([a.tag.text ++ ": " ++ membersSh ms], ds)
armsSh (ACons a rest) =
  let (ms, ds) = fieldsSh a.fields; (ls, es) = armsSh rest in ((a.tag.text ++ ": " ++ membersSh ms) :: ls, ds ++ es)

||| A node's shape expression, at an indentation for its arms.
shapeSh : String -> Shape v a tss -> (String, List SDep)
shapeSh _ (Record fs _) = let (ms, ds) = fieldsSh fs in ("rec(" ++ membersSh ms ++ ")", ds)
shapeSh ind (Sum as) =
  let (ls, ds) = armsSh as in
  ("sum({\n" ++ joinBy ",\n" (map (\l => ind ++ "\t" ++ l) ls) ++ "\n" ++ ind ++ "})", ds)

importsOf : List SDep -> List String
importsOf [] = []
importsOf (SImport n :: ds) = n :: importsOf ds
importsOf (SObjDep _ :: ds) = importsOf ds

||| Every object's constant, after the constants it reads (depth first, post-order), and the arrays they import.
objConsts : Nat -> List SDep -> (List String, List String, List String) -> Gen (List String, List String, List String)
objConsts Z _ _ = Left "the objects' shapes do not end"
objConsts _ [] st = Right st
objConsts (S f) (SImport n :: rest) (seen, out, imps) = objConsts f rest (seen, out, n :: imps)
objConsts (S f) (SObjDep o :: rest) (seen, out, imps) =
  let c = objConst o in
  if elem c seen then objConsts f rest (seen, out, imps) else do
    let (e, ds) = shapeSh "" o.shape
    (seen', out', imps') <- objConsts f ds (c :: seen, out, imps)
    objConsts f rest (seen', out' ++ ["const " ++ c ++ ": Shape = " ++ e], imps')

allKnots : List Knot
allKnots =
  [ KType, KNumericPrecision, KByteBound, KByteContent, KEnumSubset, KPattern, KAttribute, KValue
  , KExpr, KBinding, KArgument, KRowsArgument, KCaseArm, KSource
  , KRelation, KRule, KAtom, KProjected, KHead, KOrdering, KCount
  , KSpawn, KArmSpawns ]

||| A knot's place in a list of knots.
data In : Knot -> List Knot -> Type where
  InHere : In k (k :: ks)
  InThere : In k ks -> In k (j :: ks)

||| Every knot listed in allKnots: a knot added to Knot and not here fails to compile.
0 listed : (k : Knot) -> In k DescGen.allKnots
listed KType = InHere
listed KNumericPrecision = InThere InHere
listed KByteBound = InThere (InThere InHere)
listed KByteContent = InThere (InThere (InThere InHere))
listed KEnumSubset = InThere (InThere (InThere (InThere InHere)))
listed KPattern = InThere (InThere (InThere (InThere (InThere InHere))))
listed KAttribute = InThere (InThere (InThere (InThere (InThere (InThere InHere)))))
listed KValue = InThere (InThere (InThere (InThere (InThere (InThere (InThere InHere))))))
listed KExpr = InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere InHere)))))))
listed KBinding = InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere InHere))))))))
listed KArgument = InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere InHere)))))))))
listed KRowsArgument = InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere InHere))))))))))
listed KCaseArm = InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere InHere)))))))))))
listed KSource = InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere InHere))))))))))))
listed KRelation = InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere InHere)))))))))))))
listed KRule = InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere InHere))))))))))))))
listed KAtom = InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere InHere)))))))))))))))
listed KProjected = InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere InHere))))))))))))))))
listed KHead = InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere InHere)))))))))))))))))
listed KOrdering = InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere InHere))))))))))))))))))
listed KCount = InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere InHere)))))))))))))))))))
listed KSpawn = InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere InHere))))))))))))))))))))
listed KArmSpawns = InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere (InThere InHere)))))))))))))))))))))

||| The shape.ts helpers: fixed, every shape built from them.
shapeHelpers : List String
shapeHelpers =
  [ "export type Shape ="
  , "\t| { readonly t: \"string\" }"
  , "\t| { readonly t: \"int\" }"
  , "\t| { readonly t: \"bool\" }"
  , "\t| { readonly t: \"enum\"; readonly values: ReadonlyArray<string | number> }"
  , "\t| { readonly t: \"record\"; readonly members: Readonly<Record<string, Shape>> }"
  , "\t| { readonly t: \"sum\"; readonly arms: Readonly<Record<string, Readonly<Record<string, Shape>>>> }"
  , "\t| { readonly t: \"branch\"; readonly key: string; readonly whenPresent: Shape; readonly whenAbsent: Shape }"
  , "\t| { readonly t: \"array\"; readonly order: \"set\" | \"seq\"; readonly nonEmpty: boolean; readonly of: Shape }"
  , "\t| { readonly t: \"ref\"; readonly name: ShapeName }"
  , ""
  , "/** The knots' names: each recursive node of the description (Grizzle.Desc.Wire.Knot), its shape in `shapes`. */"
  , "export type ShapeName = " ++ joinBy " | " (map (quoteJson . knotShapeName) allKnots)
  , ""
  , "const str: Shape = { t: \"string\" }"
  , "const int: Shape = { t: \"int\" }"
  , "const bool: Shape = { t: \"bool\" }"
  , "const oneOf = (values: ReadonlyArray<string | number>): Shape => ({ t: \"enum\", values })"
  , "const rec = (members: Readonly<Record<string, Shape>>): Shape => ({ t: \"record\", members })"
  , "const sum = (arms: Readonly<Record<string, Readonly<Record<string, Shape>>>>): Shape => ({ t: \"sum\", arms })"
  , "const branch = (key: string, whenPresent: Shape, whenAbsent: Shape): Shape => ({ t: \"branch\", key, whenPresent, whenAbsent })"
  , "const set = (of: Shape): Shape => ({ t: \"array\", order: \"set\", nonEmpty: false, of })"
  , "const set1 = (of: Shape): Shape => ({ t: \"array\", order: \"set\", nonEmpty: true, of })"
  , "const seq = (of: Shape): Shape => ({ t: \"array\", order: \"seq\", nonEmpty: false, of })"
  , "const seq1 = (of: Shape): Shape => ({ t: \"array\", order: \"seq\", nonEmpty: true, of })"
  , "const ref = (name: ShapeName): Shape => ({ t: \"ref\", name })" ]

dedupSorted : List String -> List String
dedupSorted xs = go (sort xs)
  where
    go : List String -> List String
    go (a :: b :: rest) = if a == b then go (b :: rest) else a :: go (b :: rest)
    go l = l

shapeFile : Gen String
shapeFile = do
  let knotLines = map (\k => let (e, _) = shapeSh "\t" (knotShape k) in "\t" ++ knotShapeName k ++ ": " ++ e) allKnots
      knotImports = concatMap (\k => importsOf (snd (shapeSh "" (knotShape k)))) allKnots
      (spansSh, spansDeps) = shOf (SList Sequence (SObj rawSpanObj))
      (emitSh, emitDeps) = shOf (SObj emitMapObj)
      (descSh, descDeps) = shOf (SObj descriptionObj)
      (mappedDescSh, mappedDescDeps) = shOf (SObj mappedDescriptionObj)
  (_, consts, imps) <- objConsts 100000 (descDeps ++ mappedDescDeps ++ spansDeps ++ emitDeps) ([], [], knotImports)
  let imports = dedupSorted (["descFormat", "descVersion"] ++ imps)
      opening = docLines "" (withOrigin shapeTsDoc) ++
        [ "", "import {" ] ++ map (\i => "\t" ++ i ++ ",") (init' imports) ++ map ("\t" ++) (last' imports) ++
        [ "} from \"#schema/desc.ts\"", "" ]
      compileInput =
        [ "export const compileInputShape: Shape = rec({"
        , "\tformat: oneOf([descFormat]),"
        , "\tversion: oneOf([descVersion]),"
        , "\tdescription: descShape,"
        , "\tspans: rec({ files: set(str), spans: " ++ spansSh ++ " }),"
        , "\temit: " ++ emitSh
        , "})" ]
  Right (lines' (opening ++ shapeHelpers ++ [""] ++ intersperse "" consts ++
    [ "", "/** The knots' shapes, by name: every reference resolves here. */"
    , "export const shapes: Readonly<Record<ShapeName, Shape>> = {" ] ++
    map (++ ",") (init' knotLines) ++ last' knotLines ++
    [ "}", "", "export const descShape: Shape = branch(\"pgSchemas\", " ++ mappedDescSh ++ ", " ++ descSh ++ ")", "" ] ++ compileInput))
  where
    init' : List String -> List String
    init' [] = []
    init' [_] = []
    init' (x :: xs) = x :: init' xs
    last' : List String -> List String
    last' [] = []
    last' [x] = [x]
    last' (_ :: xs) = last' xs

------------------------------------------------------------------------------------------------------------------------
-- Writing and comparing
------------------------------------------------------------------------------------------------------------------------

||| The first line two texts differ at, counted from 1.
firstDifference : Nat -> List String -> List String -> Nat
firstDifference n (a :: as) (b :: bs) = if a == b then firstDifference (S n) as bs else n
firstDifference n _ _ = n

covering
abort : String -> IO ()
abort m = do
  putStrLn ("grizzle-core-desc-gen: " ++ m)
  exitWith (ExitFailure 1)

||| The two files and their texts.
files : Gen (List (String, String))
files = do
  d <- descFile
  s <- shapeFile
  Right [("desc.ts", d), ("shape.ts", s)]

covering
compareOne : String -> (String, String) -> IO Bool
compareOne dir (name, text) = do
  Right committed <- readFile (dir ++ "/" ++ name)
    | Left e => do putStrLn ("grizzle-core-desc-gen: " ++ dir ++ "/" ++ name ++ ": " ++ show e); pure False
  if committed == text then pure True else do
    putStrLn ("grizzle-core-desc-gen: " ++ dir ++ "/" ++ name ++ " differs from Grizzle.Desc.Spec's at line "
              ++ show (firstDifference 1 (lines committed) (lines text))
              ++ ": regenerate it (grizzle-core-desc-gen write <dir>)")
    pure False

covering
writeOne : String -> (String, String) -> IO ()
writeOne dir (name, text) = do
  Right () <- writeFile (dir ++ "/" ++ name) text
    | Left e => abort (dir ++ "/" ++ name ++ ": " ++ show e)
  putStrLn ("grizzle-core-desc-gen: wrote " ++ dir ++ "/" ++ name)

covering
main : IO ()
main = do
  args <- getArgs
  case files of
    Left m => abort m
    Right fs => case drop 1 args of
      ["write", dir] => traverse_ (writeOne dir) fs
      [] => do
        let dir = "../../../packages/schema/src"
        oks <- traverse (compareOne dir) fs
        if all id oks then putStrLn "grizzle-core-desc-gen: desc.ts and shape.ts are Grizzle.Desc.Spec's" else exitWith (ExitFailure 1)
      _ => abort "usage: grizzle-core-desc-gen [write <dir>]"
