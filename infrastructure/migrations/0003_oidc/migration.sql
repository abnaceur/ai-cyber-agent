CREATE TABLE federated_identity(issuer text NOT NULL,subject text NOT NULL,actor uuid NOT NULL REFERENCES account,PRIMARY KEY(issuer,subject),UNIQUE(issuer,actor));
GRANT SELECT,INSERT ON federated_identity TO aegis_app;
CREATE TABLE login_challenge(state_hash text PRIMARY KEY,browser_hash text NOT NULL,nonce text NOT NULL,verifier text NOT NULL,expires timestamptz NOT NULL);
GRANT SELECT,INSERT,DELETE ON login_challenge TO aegis_app;
