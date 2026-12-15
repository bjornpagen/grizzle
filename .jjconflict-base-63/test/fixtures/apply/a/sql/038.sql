ALTER TABLE "TimebackStored"."ModulePath" ADD CONSTRAINT "TimebackStored_in_ModulePath_112" FOREIGN KEY ("configDigest") REFERENCES "TimebackStored"."MediaFile" ("mediaDigest");
