SET pg_plan_advice.advice = E'SEQ_SCAN(g__0) NO_GATHER(g__0)'; PREPARE s__ezlgrk6zqxsgpxlpjesq7mett3gve655wju4itrlkhdfje24vava AS SELECT g__0."name" AS "name", g__0."sku" AS "sku" FROM "Shop"."Product" AS g__0 ORDER BY g__0."name", g__0."sku";
SET pg_plan_advice.advice = E'INDEX_SCAN(g__0 "Shop"."Review__pkey") NO_GATHER(g__0)'; PREPARE s__wz5yks4t7lmjt2ts2rv6kfv7inqligpdwjhrkudg7d2mxih7nssa("Shop"."Sku") AS SELECT g__0."author" AS "author", g__0."body" AS "body" FROM "Shop"."Review" AS g__0 WHERE g__0."sku" = $1::"Shop"."Sku" ORDER BY g__0."author";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
SET pg_plan_advice.advice = E''; PREPARE s__tvosh7t2oq37twfxplxxwxopwddkjxaqclbkgxd2by562l2paihq(text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__hmvo4q6pweypsyadxib7neztdrrykqzst6szu7dvf66mx5w2hmxq($1::text[], $2::"Shop"."Sku"[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__raaapgo3kdkv5kbowq735th4655tbgmel3i2jttoq4dghfjfi7ta(text, text, "Shop"."Sku") AS SELECT * FROM "__grizzle__Shop".w__m5mwfblqag2v3s5zrmnkaxxtsydkyp75yndmegetty3z3vq57n2q($1::text, $2::text, $3::"Shop"."Sku") AS __c;
=======
SET pg_plan_advice.advice = E''; PREPARE s__oacbslzmc7ftcds6nwlsessu7rbn4jx3xmnplvbumua7pbe4dkxa(text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__waymt4igf4tc3dunujfm5vvg3kvhxiksztbkdegvyh4oymgb4mna($1::text[], $2::"Shop"."Sku"[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__6ylkuay4iiigqjx3qkpjni374heod2k3wvuqbysrvw5weoxwa3rq(text, text, "Shop"."Sku") AS SELECT * FROM "__grizzle__Shop".w__vtharbobps2nvqgk77sf4e4ep2p5yfdjr7jcuovk4mtcjgcuwv5a($1::text, $2::text, $3::"Shop"."Sku") AS __c;
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
SET pg_plan_advice.advice = E''; PREPARE s__4tcny5u5f53rz5evndvjne7zcd633hf3as2j62of4uqin6lmc5wq("__grizzle__Shop"."t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka"[]) AS SELECT * FROM "__grizzle__Shop".w__nd4c67nbq3x75cyfcviuiibshj3lbtzoqojsubh43ctgd6dnx7lq($1::"__grizzle__Shop".t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__6ylkuay4iiigqjx3qkpjni374heod2k3wvuqbysrvw5weoxwa3rq(text, text, "Shop"."Sku") AS SELECT * FROM "__grizzle__Shop".w__vtharbobps2nvqgk77sf4e4ep2p5yfdjr7jcuovk4mtcjgcuwv5a($1::text, $2::text, $3::"Shop"."Sku") AS __c;
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
SET pg_plan_advice.advice = E''; PREPARE s__4tcny5u5f53rz5evndvjne7zcd633hf3as2j62of4uqin6lmc5wq("__grizzle__Shop"."t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka"[]) AS SELECT * FROM "__grizzle__Shop".w__nd4c67nbq3x75cyfcviuiibshj3lbtzoqojsubh43ctgd6dnx7lq($1::"__grizzle__Shop".t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__6ylkuay4iiigqjx3qkpjni374heod2k3wvuqbysrvw5weoxwa3rq(text, text, "Shop"."Sku") AS SELECT * FROM "__grizzle__Shop".w__vtharbobps2nvqgk77sf4e4ep2p5yfdjr7jcuovk4mtcjgcuwv5a($1::text, $2::text, $3::"Shop"."Sku") AS __c;
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
