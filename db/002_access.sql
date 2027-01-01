-- The app says who is asking with set_config('app.user_id', ...). Without it, no row is visible.
alter table notes enable row level security;
create policy own_notes on notes to app
  using (owner_id = nullif(current_setting('app.user_id', true), '')::int);

-- Tokens per person and day, so one person cannot run up the model bill.
create table model_usage (
  owner_id int not null references users (id),
  day date not null default current_date,
  tokens bigint not null,
  primary key (owner_id, day)
);
alter table model_usage enable row level security;
create policy own_usage on model_usage to app
  using (owner_id = nullif(current_setting('app.user_id', true), '')::int);
grant select, insert, update on model_usage to app;

-- The app can turn one token into one user ID. It cannot read the users table.
revoke all on users from app;
create function user_id_for(hash text) returns int
  language sql stable security definer set search_path = pg_catalog, public
  as $$ select id from public.users where token_hash = hash $$;
revoke all on function user_id_for from public;
grant execute on function user_id_for to app;
