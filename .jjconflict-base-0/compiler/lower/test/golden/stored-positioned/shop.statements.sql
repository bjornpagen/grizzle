SET pg_plan_advice.advice = E'SEQ_SCAN(g__0) NO_GATHER(g__0)'; PREPARE s__ezlgrk6zqxsgpxlpjesq7mett3gve655wju4itrlkhdfje24vava AS SELECT g__0."name" AS "name", g__0."sku" AS "sku" FROM "Shop"."Product" AS g__0 ORDER BY g__0."name", g__0."sku";
SET pg_plan_advice.advice = E'INDEX_SCAN(g__0 "Shop"."Review__pkey") NO_GATHER(g__0)'; PREPARE s__wz5yks4t7lmjt2ts2rv6kfv7inqligpdwjhrkudg7d2mxih7nssa("Shop"."Sku") AS SELECT g__0."author" AS "author", g__0."body" AS "body" FROM "Shop"."Review" AS g__0 WHERE g__0."sku" = $1::"Shop"."Sku" ORDER BY g__0."author";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 097864d43d7c3f62f776c0e0cf5b1ed51a73a339:.jjconflict-base-0/compiler/lower/test/golden/stored-positioned/shop.statements.sql
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
SET pg_plan_advice.advice = E''; PREPARE s__ahnskakunwnh2chsvxyufy47n6wtu2qtbzwhkkx6idgapy34iuxq(text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__nahhxsi7wbkz4itteigeecktyxrohmwuc7o4g63kulvfmnotg35a($1::text[], $2::"Shop"."Sku"[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__fu27i6vnlhryjah65g72y5blzh3vr7v7w6cylmqsjns2r3psif5a(text[], text[], text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__rumcbl43rm67d3rplz473iqowpkwzkns5pkx53v7poixzt6js2ra($1::text[], $2::text[], $3::text[], $4::"Shop"."Sku"[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__7kbs2ncnc3ryloeq4l2twfend65pghzm2nwpdg65f2ftbpmjfyqq("Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__7ao72sdaiftiuitlv6qlgcobdti7xysm3cbh3ajznd4mua7hntda($1::"Shop"."Sku"[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__qlpndliqc2oe2ngpl2b7rt3ufzephikcaacpuewt23ahje5e3raq(text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__skn7k5oxsdj6jsloty5rghpryahzuf4qdie6icbscarxbpgvuy3q($1::text[], $2::"Shop"."Sku"[]) AS __c;
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
SET pg_plan_advice.advice = E''; PREPARE s__wl3vk6cer74tat4ap4ydj2z4d4x7avd5ng5rpczof3cgoatl6v6q AS SELECT * FROM "__grizzle__Shop".w__ivjawm7fsqg4hho3eu753uava3kq6egdjig7bbsmve7i7qwbo52a() AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__qo4uqnv4e7xy7hmug3ife5claahr2cetythsdq2xtpmq2zwmqobq("__grizzle__Shop"."t__omsfkraofhtlwxwh4sbqurkh3tfjwtrzyu67ozw2xua45pmypjba"[]) AS SELECT * FROM "__grizzle__Shop".w__uifrobpuubxwk35245bepvqx5mvprqnupiwwzoq6lwxhi3kqitiq($1::"__grizzle__Shop".t__omsfkraofhtlwxwh4sbqurkh3tfjwtrzyu67ozw2xua45pmypjba[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__phdfhjnld47updnkzwggrh3op73paf3qktdmorv5vpydyv5f6vnq("__grizzle__Shop"."t__ylhgg2x7h7rabkrrpwmvb5vf7vteo4rgjxghvu5tnpksrz5oxvca"[]) AS SELECT * FROM "__grizzle__Shop".w__g6n4gv6mhvirtbo4drqh675rxijjsa4ypye6sjzyor57iko5hcya($1::"__grizzle__Shop".t__ylhgg2x7h7rabkrrpwmvb5vf7vteo4rgjxghvu5tnpksrz5oxvca[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__o76ttqudrpibgc5drtszzhuwyvqavnnkr6zuhn65r5oq3iapgj6a("__grizzle__Shop"."t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka"[]) AS SELECT * FROM "__grizzle__Shop".w__yrynulnisdfgzfxq4vpnczvuygji2fhzwowkwhpepvtnayb36eva($1::"__grizzle__Shop".t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka[]) AS __c;
>>>>>>> 04ce3c9999e347c6b9485f1fb5ee133619eee5c7:compiler/lower/test/golden/values/shop.statements.sql
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
SET pg_plan_advice.advice = E''; PREPARE s__nrngmqff4susjqqtp5xpvesnxwgj5lpn2x7nbsh4gxo53eenwtrq("__grizzle__Shop"."t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka"[]) AS SELECT * FROM "__grizzle__Shop".w__g574s2vdb5rghmip2srg3ck6sofjzgqtzi56c63atep3ifyo4bna($1::"__grizzle__Shop".t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__qo4uqnv4e7xy7hmug3ife5claahr2cetythsdq2xtpmq2zwmqobq("__grizzle__Shop"."t__omsfkraofhtlwxwh4sbqurkh3tfjwtrzyu67ozw2xua45pmypjba"[]) AS SELECT * FROM "__grizzle__Shop".w__uifrobpuubxwk35245bepvqx5mvprqnupiwwzoq6lwxhi3kqitiq($1::"__grizzle__Shop".t__omsfkraofhtlwxwh4sbqurkh3tfjwtrzyu67ozw2xua45pmypjba[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__7uwpwwmfk2k6rldnhts7vtymbffgo7cclceqbxw4oyo757kbnita("__grizzle__Shop"."t__ylhgg2x7h7rabkrrpwmvb5vf7vteo4rgjxghvu5tnpksrz5oxvca"[]) AS SELECT * FROM "__grizzle__Shop".w__fv7p2xfsud2n4qv2ls5ckgbitc4yjoty7462m6txft3dxlxymeaa($1::"__grizzle__Shop".t__ylhgg2x7h7rabkrrpwmvb5vf7vteo4rgjxghvu5tnpksrz5oxvca[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__lwvshisyob746j7fslaqltaiapgsevemgna54pw2ez76jcgu5u3q("__grizzle__Shop"."t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka"[]) AS SELECT * FROM "__grizzle__Shop".w__daj22hmvnkx2ykr4qf6qyw64lia7hucbfjpnlcwx7bybcju357ta($1::"__grizzle__Shop".t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka[]) AS __c;
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
