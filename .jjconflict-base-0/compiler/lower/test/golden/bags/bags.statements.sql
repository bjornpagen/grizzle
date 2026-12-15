SET pg_plan_advice.advice = E'INDEX_SCAN(g__0 "Bags"."Bag__pkey") NO_GATHER(g__0)'; PREPARE s__72xxjfzdyk2zk6jdlopwpgwzkmudvlpvdhxfgzyawfwrsthvkjta(int8) AS SELECT g__0."heaviest" AS "heaviest", g__0."n" AS "n", g__0."total" AS "total" FROM "Bags"."Bag" AS g__0 WHERE g__0."bag" = $1::int8;
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 63474151a5d491fc86114bf0b3b03f338fed91a6:.jjconflict-base-0/compiler/lower/test/golden/bags/bags.statements.sql
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
SET pg_plan_advice.advice = E''; PREPARE s__ucvt5oxg4pezm2z6aidq6snim2qop5oijzpsosjrqu72clgsthja(int8[], int8[], int4[]) AS SELECT * FROM "__grizzle__Bags".w__jzc77lkderr2z247sd62yzsqq2wye4v55uxvs77l2tj4me6ylwkq($1::int8[], $2::int8[], $3::int4[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__6iwu6jrsuf5ehk6c3cvjna6bvc6fie3h6ayfnjxlcqplfupf24qq(int8[]) AS SELECT * FROM "__grizzle__Bags".w__skxz3lnk2uhttnmrue76ghfa2k4hjuulw62ph23tel7iokcdtv2a($1::int8[]) AS __c;
=======
SET pg_plan_advice.advice = E''; PREPARE s__xdom6r7egf6bh2nsu2f4flp3akw3oydjgpd7mlp7byzbzmhrcs7q(int8[], int8[], int4[]) AS SELECT * FROM "__grizzle__Bags".w__ar5jpuzahvtz2d72cjyvf4l4magaunxdgn6pnwrujsvkgmrfl6ja($1::int8[], $2::int8[], $3::int4[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__gwjpbjp5caqpiv26jvdtwpgte6asi7ei7rxdlsi2xouuk746b6ja(int8[]) AS SELECT * FROM "__grizzle__Bags".w__gqn6d7czi45ojarfawv7r6medgejjb4tsdzqapgyn7bxymehh6da($1::int8[]) AS __c;
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
SET pg_plan_advice.advice = E''; PREPARE s__a4jwhexo2qj2qxagzpga73ydvxvb4w5tjam7fqktni7hzd3yedzq("__grizzle__Bags"."t__jq6pop5grpjio5l54itxrb6hpjgc43m7lzuc5f7lfm2we55ccbaq"[]) AS SELECT * FROM "__grizzle__Bags".w__ewiyd2vznfh6u5y3ybantai2ocb32cvqjgxivmlx7l2f3bidekkq($1::"__grizzle__Bags".t__jq6pop5grpjio5l54itxrb6hpjgc43m7lzuc5f7lfm2we55ccbaq[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__4anoqz47v6x7j5l44ac2mrdcqjlkkw57fx3mkig2vy5kztyct5sq("__grizzle__Bags"."t__ntbo3joic46bgyg27lo5jces6gke4qxg45aau7mnffqn4ervs3sa"[]) AS SELECT * FROM "__grizzle__Bags".w__emgfyr2wcrnomm5iaczuz4h2vca5p5q7csbwsnza6q7tgnsqoiuq($1::"__grizzle__Bags".t__ntbo3joic46bgyg27lo5jces6gke4qxg45aau7mnffqn4ervs3sa[]) AS __c;
>>>>>>> 0648abf12f0c3ef66a6a3a6e0b6a0cb31b671e00:compiler/lower/test/golden/bags/bags.statements.sql
=======
SET pg_plan_advice.advice = E''; PREPARE s__a4jwhexo2qj2qxagzpga73ydvxvb4w5tjam7fqktni7hzd3yedzq("__grizzle__Bags"."t__jq6pop5grpjio5l54itxrb6hpjgc43m7lzuc5f7lfm2we55ccbaq"[]) AS SELECT * FROM "__grizzle__Bags".w__ewiyd2vznfh6u5y3ybantai2ocb32cvqjgxivmlx7l2f3bidekkq($1::"__grizzle__Bags".t__jq6pop5grpjio5l54itxrb6hpjgc43m7lzuc5f7lfm2we55ccbaq[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__4anoqz47v6x7j5l44ac2mrdcqjlkkw57fx3mkig2vy5kztyct5sq("__grizzle__Bags"."t__ntbo3joic46bgyg27lo5jces6gke4qxg45aau7mnffqn4ervs3sa"[]) AS SELECT * FROM "__grizzle__Bags".w__emgfyr2wcrnomm5iaczuz4h2vca5p5q7csbwsnza6q7tgnsqoiuq($1::"__grizzle__Bags".t__ntbo3joic46bgyg27lo5jces6gke4qxg45aau7mnffqn4ervs3sa[]) AS __c;
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
SET pg_plan_advice.advice = E''; PREPARE s__a4jwhexo2qj2qxagzpga73ydvxvb4w5tjam7fqktni7hzd3yedzq("__grizzle__Bags"."t__jq6pop5grpjio5l54itxrb6hpjgc43m7lzuc5f7lfm2we55ccbaq"[]) AS SELECT * FROM "__grizzle__Bags".w__ewiyd2vznfh6u5y3ybantai2ocb32cvqjgxivmlx7l2f3bidekkq($1::"__grizzle__Bags".t__jq6pop5grpjio5l54itxrb6hpjgc43m7lzuc5f7lfm2we55ccbaq[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__4anoqz47v6x7j5l44ac2mrdcqjlkkw57fx3mkig2vy5kztyct5sq("__grizzle__Bags"."t__ntbo3joic46bgyg27lo5jces6gke4qxg45aau7mnffqn4ervs3sa"[]) AS SELECT * FROM "__grizzle__Bags".w__emgfyr2wcrnomm5iaczuz4h2vca5p5q7csbwsnza6q7tgnsqoiuq($1::"__grizzle__Bags".t__ntbo3joic46bgyg27lo5jces6gke4qxg45aau7mnffqn4ervs3sa[]) AS __c;
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
