-- Invented accounts for the demo. The tokens are public: never load this file on a real server.
insert into users (name, token_hash) values
  ('Alice', encode(sha256('alice-demo'), 'hex')),
  ('Bob', encode(sha256('bob-demo'), 'hex'));
insert into notes (owner_id, body) values
  (1, 'Alice: the launch is on Friday'),
  (2, 'Bob: the supplier contract ends in May');
