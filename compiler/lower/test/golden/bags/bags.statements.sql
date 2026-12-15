SET pg_plan_advice.advice = E'INDEX_SCAN(g__0 "Bags"."Bag__pkey") NO_GATHER(g__0)'; PREPARE s__72xxjfzdyk2zk6jdlopwpgwzkmudvlpvdhxfgzyawfwrsthvkjta(int8) AS SELECT g__0."heaviest" AS "heaviest", g__0."n" AS "n", g__0."total" AS "total" FROM "Bags"."Bag" AS g__0 WHERE g__0."bag" = $1::int8;
<<<<<<< b2786255986217be40918c801099ad0c28f91159
<<<<<<< 52f349db3dd425ebe5af6aeddfcc1957f4c15174
SET pg_plan_advice.advice = E''; PREPARE s__a4jwhexo2qj2qxagzpga73ydvxvb4w5tjam7fqktni7hzd3yedzq("__grizzle__Bags"."t__jq6pop5grpjio5l54itxrb6hpjgc43m7lzuc5f7lfm2we55ccbaq"[]) AS SELECT * FROM "__grizzle__Bags".w__ewiyd2vznfh6u5y3ybantai2ocb32cvqjgxivmlx7l2f3bidekkq($1::"__grizzle__Bags".t__jq6pop5grpjio5l54itxrb6hpjgc43m7lzuc5f7lfm2we55ccbaq[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__4anoqz47v6x7j5l44ac2mrdcqjlkkw57fx3mkig2vy5kztyct5sq("__grizzle__Bags"."t__ntbo3joic46bgyg27lo5jces6gke4qxg45aau7mnffqn4ervs3sa"[]) AS SELECT * FROM "__grizzle__Bags".w__emgfyr2wcrnomm5iaczuz4h2vca5p5q7csbwsnza6q7tgnsqoiuq($1::"__grizzle__Bags".t__ntbo3joic46bgyg27lo5jces6gke4qxg45aau7mnffqn4ervs3sa[]) AS __c;
=======
SET pg_plan_advice.advice = E''; PREPARE s__uhuypqujpdnztrbrvwzi5yugfg7hgw7jkkv7tnvbe2bqqtm6lwia(int8[], int8[], int4[]) AS SELECT * FROM "__grizzle__Bags".w__mpo2idng6ksynllyql63v5bjd7lyrrc73lz464zda7v5m4grblta($1::int8[], $2::int8[], $3::int4[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__novldrjcagvwyqt7ofelu7vq5jlmqcl3hlpm7m4pfkxh76ic7a6a(int8[]) AS SELECT * FROM "__grizzle__Bags".w__m4jfr3m43xhcr7npbfmzv76oqcw7vjkrsrfiu5pjqg27u6lf7i6a($1::int8[]) AS __c;
>>>>>>> 68786c0ce7d1f583a09824a8bbc754e0b4f85675
=======
SET pg_plan_advice.advice = E''; PREPARE s__te44imk7fbyx4qmmoq7repg3thuiyl4xckmregcpqgjutk6kj3lq("__grizzle__Bags"."t__jq6pop5grpjio5l54itxrb6hpjgc43m7lzuc5f7lfm2we55ccbaq"[]) AS SELECT * FROM "__grizzle__Bags".w__ikj7js3llzmxwxr2wlpxjev52h64onajnktztmjfrtgs7s7ycmda($1::"__grizzle__Bags".t__jq6pop5grpjio5l54itxrb6hpjgc43m7lzuc5f7lfm2we55ccbaq[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__mlv3xbck7dfyra2hvvk6qtldwaxlgsdejrghmyugsin3nzyvjiiq("__grizzle__Bags"."t__ntbo3joic46bgyg27lo5jces6gke4qxg45aau7mnffqn4ervs3sa"[]) AS SELECT * FROM "__grizzle__Bags".w__rjjepzq7fojfpjzkeq5p42lycilkloqtgvzxrkpmz4bagwro72qq($1::"__grizzle__Bags".t__ntbo3joic46bgyg27lo5jces6gke4qxg45aau7mnffqn4ervs3sa[]) AS __c;
>>>>>>> 2ef411545a0ae1f33b9dbb2e937f4e5bfa48be86
