create table users (
  id int generated always as identity primary key,
  name text not null,
  token_hash text not null unique
);
create table notes (
  id int generated always as identity primary key,
  owner_id int not null references users (id),
  body text not null,
  created_at timestamptz not null default now()
);
create index on notes (owner_id);

do $$ begin
  create role app login;
exception when duplicate_object or unique_violation then null;
end $$;
grant select, insert, update, delete on users, notes to app;
