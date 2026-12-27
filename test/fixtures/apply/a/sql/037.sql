CREATE DOMAIN "__grizzle__TimebackLists".nfc_ident AS text NOT NULL CONSTRAINT nfc_ident__nfc CHECK (VALUE <> E'' AND VALUE IS NFC NORMALIZED);
