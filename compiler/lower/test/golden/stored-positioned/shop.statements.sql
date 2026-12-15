SET pg_plan_advice.advice = E'SEQ_SCAN(g__0) NO_GATHER(g__0)'; PREPARE s__ezlgrk6zqxsgpxlpjesq7mett3gve655wju4itrlkhdfje24vava AS SELECT g__0."name" AS "name", g__0."sku" AS "sku" FROM "Shop"."Product" AS g__0 ORDER BY g__0."name", g__0."sku";
SET pg_plan_advice.advice = E'INDEX_SCAN(g__0 "Shop"."Review__pkey") NO_GATHER(g__0)'; PREPARE s__wz5yks4t7lmjt2ts2rv6kfv7inqligpdwjhrkudg7d2mxih7nssa("Shop"."Sku") AS SELECT g__0."author" AS "author", g__0."body" AS "body" FROM "Shop"."Review" AS g__0 WHERE g__0."sku" = $1::"Shop"."Sku" ORDER BY g__0."author";
<<<<<<< b2786255986217be40918c801099ad0c28f91159
<<<<<<< 52f349db3dd425ebe5af6aeddfcc1957f4c15174
<<<<<<< 097864d43d7c3f62f776c0e0cf5b1ed51a73a339
<<<<<<< 63474151a5d491fc86114bf0b3b03f338fed91a6
<<<<<<< 09355407071a28045a71bb39d308fdd8d1024fce
<<<<<<< bb0bcb8524277672f36e1f8636d17585651abd27
<<<<<<< 080817ee0e3bf3f1e1ca70d78158793a4d4a0ff3
SET pg_plan_advice.advice = E''; PREPARE s__leqr35mjcw5ongn2vhpcfnsk7nkouaueelbh2eegesqm3jlm6hqq(text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__bhxqgqxoj5x75nv3ffdfiwzdltvutnrgjlw5ucx2ei2w54yrzmxq($1::text[], $2::"Shop"."Sku"[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__frf7b5akvvso6ikyisfxnsb2fge23hnrbs3jto6xdik2qmc3jtlq(text[], text[], text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__p2tlzpl7j3sh6ajatkgdzcwagi7imwmfembleiloljwyy4z64mha($1::text[], $2::text[], $3::text[], $4::"Shop"."Sku"[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__5yyqluxhjijmd3lewe6mbmnimquwvgg7xujmrcvcj3ea4dldd7kq("Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__nrpahbjjmcegoy7nq5cvqfqw6jnzhpqpab6m3klhly4l6q22ioda($1::"Shop"."Sku"[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__i7xix7hvblfkiso4o5dyuoe6nzxkawmyivmyjsabqpltigva6lia(text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__mjfxfmasrbrdui4oxb4hmwgqz2aork7ydxfwvm44m7p7z2emt6rq($1::text[], $2::"Shop"."Sku"[]) AS __c;
=======
=======
>>>>>>> 9497676b47d67895ac5e47e101c52a1ffc03faf3
=======
>>>>>>> 0648abf12f0c3ef66a6a3a6e0b6a0cb31b671e00
=======
>>>>>>> 04ce3c9999e347c6b9485f1fb5ee133619eee5c7
SET pg_plan_advice.advice = E''; PREPARE s__nrngmqff4susjqqtp5xpvesnxwgj5lpn2x7nbsh4gxo53eenwtrq("__grizzle__Shop"."t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka"[]) AS SELECT * FROM "__grizzle__Shop".w__g574s2vdb5rghmip2srg3ck6sofjzgqtzi56c63atep3ifyo4bna($1::"__grizzle__Shop".t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__qo4uqnv4e7xy7hmug3ife5claahr2cetythsdq2xtpmq2zwmqobq("__grizzle__Shop"."t__omsfkraofhtlwxwh4sbqurkh3tfjwtrzyu67ozw2xua45pmypjba"[]) AS SELECT * FROM "__grizzle__Shop".w__uifrobpuubxwk35245bepvqx5mvprqnupiwwzoq6lwxhi3kqitiq($1::"__grizzle__Shop".t__omsfkraofhtlwxwh4sbqurkh3tfjwtrzyu67ozw2xua45pmypjba[]) AS __c;
=======
SET pg_plan_advice.advice = E''; PREPARE s__6j64pvwzdznujujhkmmxpxcckkhrcdo754w5eldtmkfqjspjnqsq("__grizzle__Shop"."t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka"[]) AS SELECT * FROM "__grizzle__Shop".w__pinupiel6tdw6diuclg7qcqnjvmouepcppqorhvlxlafhuzixnxa($1::"__grizzle__Shop".t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__leelh2ruklvwg7v27fr7kiioa322cjrvhsxksaccnsmhqwhlegsq("__grizzle__Shop"."t__omsfkraofhtlwxwh4sbqurkh3tfjwtrzyu67ozw2xua45pmypjba"[]) AS SELECT * FROM "__grizzle__Shop".w__dnwdx54ehwffeoz3tgmcjjvqjkrajj5r45oxjsts2xgby5zpu36q($1::"__grizzle__Shop".t__omsfkraofhtlwxwh4sbqurkh3tfjwtrzyu67ozw2xua45pmypjba[]) AS __c;
>>>>>>> 2ef411545a0ae1f33b9dbb2e937f4e5bfa48be86
SET pg_plan_advice.advice = E''; PREPARE s__7uwpwwmfk2k6rldnhts7vtymbffgo7cclceqbxw4oyo757kbnita("__grizzle__Shop"."t__ylhgg2x7h7rabkrrpwmvb5vf7vteo4rgjxghvu5tnpksrz5oxvca"[]) AS SELECT * FROM "__grizzle__Shop".w__fv7p2xfsud2n4qv2ls5ckgbitc4yjoty7462m6txft3dxlxymeaa($1::"__grizzle__Shop".t__ylhgg2x7h7rabkrrpwmvb5vf7vteo4rgjxghvu5tnpksrz5oxvca[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__lwvshisyob746j7fslaqltaiapgsevemgna54pw2ez76jcgu5u3q("__grizzle__Shop"."t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka"[]) AS SELECT * FROM "__grizzle__Shop".w__daj22hmvnkx2ykr4qf6qyw64lia7hucbfjpnlcwx7bybcju357ta($1::"__grizzle__Shop".t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka[]) AS __c;
<<<<<<< 097864d43d7c3f62f776c0e0cf5b1ed51a73a339
<<<<<<< 63474151a5d491fc86114bf0b3b03f338fed91a6
<<<<<<< bb0bcb8524277672f36e1f8636d17585651abd27
>>>>>>> 2704090b39281813e613957ec388bf65ccd99f35
=======
>>>>>>> 9497676b47d67895ac5e47e101c52a1ffc03faf3
=======
SET pg_plan_advice.advice = E''; PREPARE s__jtmlv7juiudxy7p4ithbv5olqnibwdcrv726zhz4ugwkbfviapdq(text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__pxpr2s7wxiq6bwo7oxtv2pbnta5xllperdencoxpqh6hxth5twtq($1::text[], $2::"Shop"."Sku"[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__fu27i6vnlhryjah65g72y5blzh3vr7v7w6cylmqsjns2r3psif5a(text[], text[], text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__rumcbl43rm67d3rplz473iqowpkwzkns5pkx53v7poixzt6js2ra($1::text[], $2::text[], $3::text[], $4::"Shop"."Sku"[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__4wnymizm3dm3wdgxjwcputxy5apjwx4mrelfqgbkbykqhyq2nfva("Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__445w6t2lbo2aoqmziv6ujf2al5hwptfo65ewwryhczu6nc2t2cwa($1::"Shop"."Sku"[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__dctgq6qcuqwevbxg4jhxnmt5qu45ma2ztbjbc3hefalwoelmjxuq(text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__bqessqsaapwnyrrrhfpa6kp4q77by5cu6nbh7n77vvxsd5gncl4q($1::text[], $2::"Shop"."Sku"[]) AS __c;
>>>>>>> 323d7c62b02ea3cfb8331af54debb66b2f0d2d32
=======
>>>>>>> 0648abf12f0c3ef66a6a3a6e0b6a0cb31b671e00
=======
>>>>>>> 04ce3c9999e347c6b9485f1fb5ee133619eee5c7
=======
SET pg_plan_advice.advice = E''; PREPARE s__c7r2xpiunzo2t46px5bobaffk24guatwcmrmjepmchoq5anrrk5a(text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__sdd6kxi3tuk46i5ok5dewcm7vwzvvxhiwqjirq2yifd5s5zdlwpa($1::text[], $2::"Shop"."Sku"[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__ws7baqjrdoevlf53zqlrszveh3bswlial344sj7wsv3dgbal27oq(text[], text[], text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__ws3ilsy2u4latyvbx7xreog3e23urle2ksayzs5wcn7tne4oer4q($1::text[], $2::text[], $3::text[], $4::"Shop"."Sku"[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__7kbs2ncnc3ryloeq4l2twfend65pghzm2nwpdg65f2ftbpmjfyqq("Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__7ao72sdaiftiuitlv6qlgcobdti7xysm3cbh3ajznd4mua7hntda($1::"Shop"."Sku"[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__qlpndliqc2oe2ngpl2b7rt3ufzephikcaacpuewt23ahje5e3raq(text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__skn7k5oxsdj6jsloty5rghpryahzuf4qdie6icbscarxbpgvuy3q($1::text[], $2::"Shop"."Sku"[]) AS __c;
>>>>>>> 68786c0ce7d1f583a09824a8bbc754e0b4f85675
