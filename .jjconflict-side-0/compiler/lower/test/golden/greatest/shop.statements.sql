SET pg_plan_advice.advice = E'INDEX_SCAN(g__0@q__2 "Shop"."Version__pkey") NO_GATHER(g__0@q__2) NO_GATHER(q__2)'; PREPARE s__32d7pg5qtpigur6v7g7nh7jsdyiimrjsdhkig2oxzctckfxnlyoq("Shop"."Sku") AS WITH q__2(c__0) AS MATERIALIZED (SELECT g__0."number" AS "number" FROM "Shop"."Version" AS g__0 WHERE g__0."identifier" = $1::"Shop"."Sku" ORDER BY g__0."number" DESC LIMIT 1::int8) SELECT DISTINCT $1::"Shop"."Sku" AS "identifier", q__2.c__0 + 1::int8 AS "number" FROM q__2 AS q__2;
SET pg_plan_advice.advice = E'INDEX_SCAN(g__0 "Shop"."Version__pkey") NO_GATHER(g__0)'; PREPARE s__fnv625mcsqjfcowqezgixbhpsxt5g667ouiasosextqqp552ro5q("Shop"."Sku") AS SELECT g__0."number" AS "number" FROM "Shop"."Version" AS g__0 WHERE g__0."identifier" = $1::"Shop"."Sku" ORDER BY g__0."number" DESC LIMIT 1::int8;
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
SET pg_plan_advice.advice = E''; PREPARE s__ffjq4nuktxt2mgul223dw4efs75wguvtzy7altb26sl77ogyib6a("Shop"."Sku") AS SELECT * FROM "__grizzle__Shop".w__74ompgh4iyzhdmh5siccpbyag5meyhpl4ippmkxpeyfpd22wi5oa($1::"Shop"."Sku") AS __c;
=======
SET pg_plan_advice.advice = E''; PREPARE s__d2zwtajqloecpemnmzp5iq25wkun37hyumw2hsza4nfqxnweq5aa("Shop"."Sku") AS SELECT * FROM "__grizzle__Shop".w__ngw5mokg7pqt7d4mic3licfzfekehkm62vcswqimpmwlm5s5dvkq($1::"Shop"."Sku") AS __c;
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
SET pg_plan_advice.advice = E''; PREPARE s__d2zwtajqloecpemnmzp5iq25wkun37hyumw2hsza4nfqxnweq5aa("Shop"."Sku") AS SELECT * FROM "__grizzle__Shop".w__ngw5mokg7pqt7d4mic3licfzfekehkm62vcswqimpmwlm5s5dvkq($1::"Shop"."Sku") AS __c;
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
