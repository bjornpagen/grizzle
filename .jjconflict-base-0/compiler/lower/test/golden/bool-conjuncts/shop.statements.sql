SET pg_plan_advice.advice = E'SEQ_SCAN(g__0) NO_GATHER(g__0)'; PREPARE s__ezlgrk6zqxsgpxlpjesq7mett3gve655wju4itrlkhdfje24vava AS SELECT g__0."name" AS "name", g__0."sku" AS "sku" FROM "Shop"."Product" AS g__0 ORDER BY g__0."name", g__0."sku";
SET pg_plan_advice.advice = E'INDEX_SCAN(g__0 "Shop"."Product__pkey") NO_GATHER(g__0)'; PREPARE s__wmnc3hrnihnmrwwpopzvap5ri3cuqoq76rm6sbbfq4j5oncty2wa("Shop"."Sku") AS SELECT g__0."name" AS "name", g__0."sku" AS "sku" FROM "Shop"."Product" AS g__0 WHERE NOT g__0."onSale" AND g__0."sku" = $1::"Shop"."Sku";
SET pg_plan_advice.advice = E'INDEX_SCAN(g__0 "Shop"."Product__pkey") NO_GATHER(g__0)'; PREPARE s__g66u7kgtejdbretidozpowlf2mxfg2oq6fousrf3gd3hyvndm4oa(bool, "Shop"."Sku") AS SELECT g__0."name" AS "name", g__0."sku" AS "sku" FROM "Shop"."Product" AS g__0 WHERE g__0."sku" = $2::"Shop"."Sku" AND NOT $1::bool;
SET pg_plan_advice.advice = E'INDEX_SCAN(g__0 "Shop"."Product__pkey") NO_GATHER(g__0)'; PREPARE s__smvvpzejap63r6weiozokmujp3aujwxw7vq5z7am6fkjpae7ctra("Shop"."Sku") AS SELECT g__0."name" AS "name", g__0."sku" AS "sku" FROM "Shop"."Product" AS g__0 WHERE g__0."onSale" AND g__0."sku" = $1::"Shop"."Sku";
SET pg_plan_advice.advice = E'INDEX_SCAN(g__0 "Shop"."Product__pkey") NO_GATHER(g__0)'; PREPARE s__gc4jd75vzin2suxxkehdklva3hzc6h455zhbiacyhxplkshgm4iq(bool, "Shop"."Sku") AS SELECT g__0."name" AS "name", g__0."sku" AS "sku" FROM "Shop"."Product" AS g__0 WHERE g__0."sku" = $2::"Shop"."Sku" AND $1::bool;
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 63474151a5d491fc86114bf0b3b03f338fed91a6:.jjconflict-base-0/compiler/lower/test/golden/bool-conjuncts/shop.statements.sql
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
SET pg_plan_advice.advice = E''; PREPARE s__qfnglvzwbzekcx5vg47sns54qghgzow24zyybxa6lw3rw5y5dtjq(text[], bool[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__62qw7hmebt2ynox6mjc25go3ptbjol2k3ch2yy6a3hpji6mwtc6a($1::text[], $2::bool[], $3::"Shop"."Sku"[]) AS __c;
=======
SET pg_plan_advice.advice = E''; PREPARE s__2dgkdg6fzn25nu63jwz7h73ur2ludrigkk7kxqu7i4y6wq2zlyda(text[], bool[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__4nh62zvmdklglqcbrfpxeo5edxip73bmbvaqerjwcsbd2ah5ydja($1::text[], $2::bool[], $3::"Shop"."Sku"[]) AS __c;
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
SET pg_plan_advice.advice = E''; PREPARE s__4ugeaviwox5l4zmocsidgz2jfrnzzsrkn4x3anill6jityjgixkq("__grizzle__Shop"."t__5gvbp3jbuqcqjyjnlb3xuzajbu6keqb4xuocuqbhnhb26berhyja"[]) AS SELECT * FROM "__grizzle__Shop".w__k623kotc2w3ey4g7qe7ewqzufoah2o3fms3zemkrkk65m7jhkdlq($1::"__grizzle__Shop".t__5gvbp3jbuqcqjyjnlb3xuzajbu6keqb4xuocuqbhnhb26berhyja[]) AS __c;
>>>>>>> 0648abf12f0c3ef66a6a3a6e0b6a0cb31b671e00:compiler/lower/test/golden/bool-conjuncts/shop.statements.sql
=======
SET pg_plan_advice.advice = E''; PREPARE s__4ugeaviwox5l4zmocsidgz2jfrnzzsrkn4x3anill6jityjgixkq("__grizzle__Shop"."t__5gvbp3jbuqcqjyjnlb3xuzajbu6keqb4xuocuqbhnhb26berhyja"[]) AS SELECT * FROM "__grizzle__Shop".w__k623kotc2w3ey4g7qe7ewqzufoah2o3fms3zemkrkk65m7jhkdlq($1::"__grizzle__Shop".t__5gvbp3jbuqcqjyjnlb3xuzajbu6keqb4xuocuqbhnhb26berhyja[]) AS __c;
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
SET pg_plan_advice.advice = E''; PREPARE s__4ugeaviwox5l4zmocsidgz2jfrnzzsrkn4x3anill6jityjgixkq("__grizzle__Shop"."t__5gvbp3jbuqcqjyjnlb3xuzajbu6keqb4xuocuqbhnhb26berhyja"[]) AS SELECT * FROM "__grizzle__Shop".w__k623kotc2w3ey4g7qe7ewqzufoah2o3fms3zemkrkk65m7jhkdlq($1::"__grizzle__Shop".t__5gvbp3jbuqcqjyjnlb3xuzajbu6keqb4xuocuqbhnhb26berhyja[]) AS __c;
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
