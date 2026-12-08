-- Corrige la validation PostgreSQL des endpoints Apple Web Push.
-- Les classes [.] évitent toute ambiguïté d'échappement des points.
create or replace function private.endpoint_push_autorise(p_endpoint text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    length(p_endpoint) <= 1000
    and p_endpoint ~ '^https://(fcm[.]googleapis[.]com|updates[.]push[.]services[.]mozilla[.]com|([a-z0-9-]+[.])*push[.]apple[.]com|[a-z0-9-]+[.]notify[.]windows[.]com)/',
    false);
$$;
