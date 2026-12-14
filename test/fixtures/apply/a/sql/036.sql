ALTER TABLE "__grizzle__TimebackLists".accepted_contract ADD CONSTRAINT accepted_contract__contract__fkey FOREIGN KEY (contract) REFERENCES "__grizzle__TimebackLists".contract (id);
