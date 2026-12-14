ALTER TABLE "__grizzle__TimebackLists".contract_member ADD CONSTRAINT contract_member__contract__fkey FOREIGN KEY (contract) REFERENCES "__grizzle__TimebackLists".contract (id);
