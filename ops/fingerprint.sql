select 'users', count(*), md5(string_agg(t::text, '|' order by id)) from users t
union all
select 'notes', count(*), md5(string_agg(t::text, '|' order by id)) from notes t
union all
select 'model_usage', count(*), md5(string_agg(t::text, '|' order by owner_id, day)) from model_usage t
order by 1;
