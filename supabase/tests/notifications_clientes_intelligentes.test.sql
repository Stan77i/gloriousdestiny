-- Noyau notifications clientes : test transactionnel réversible.
-- Il utilise une cliente existante uniquement comme sujet de test et annule toute écriture.
\set ON_ERROR_STOP 1
begin;

do $$
declare
  v_cliente uuid;
  v_telephone text;
  v_id bigint;
  v_lues jsonb;
  v_cle text := 'test-notifications-clientes:' || txid_current()::text;
begin
  select id, telephone into v_cliente, v_telephone
    from public.clientes
   where telephone ~ '^\\+[1-9][0-9]{7,14}$'
   limit 1;
  if v_cliente is null then
    raise exception 'Aucune cliente de test avec téléphone E.164 disponible';
  end if;

  perform private.creer_notification_cliente(
    v_cliente, 'commande', 'transactionnelle', 'haute',
    'Test commande', 'Notification transactionnelle de test.', '/commande/TEST',
    jsonb_build_object('test', true), v_cle || ':dedup'
  );
  perform private.creer_notification_cliente(
    v_cliente, 'commande', 'transactionnelle', 'haute',
    'Test commande dupliquée', 'Ne doit pas être créée.', '/commande/TEST',
    jsonb_build_object('test', true), v_cle || ':dedup'
  );
  assert (select count(*) from public.notifications_clientes where cle_dedup = v_cle || ':dedup') = 1,
    'déduplication par cle_dedup';

  perform private.creer_notification_cliente(
    v_cliente, 'suivi', 'engagement', 'basse',
    'Test engagement', 'Premier engagement de test.', '/suivi', '{}'::jsonb, v_cle || ':frequence-1'
  );
  perform private.creer_notification_cliente(
    v_cliente, 'suivi', 'engagement', 'basse',
    'Test engagement bloqué', 'Ne doit pas être créé dans les 20 heures.', '/suivi', '{}'::jsonb,
    v_cle || ':frequence-2'
  );
  assert (select count(*) from public.notifications_clientes
           where cle_dedup like v_cle || ':frequence-%') = 1,
    'limite de fréquence engagement de 20 heures';

  select id into v_id from public.notifications_clientes where cle_dedup = v_cle || ':dedup' limit 1;
  v_lues := public.notifications_clientes_lire(v_telephone, 100);
  assert v_lues @> jsonb_build_array(jsonb_build_object('id', v_id)),
    'lecture RPC par téléphone';
  perform public.notifications_clientes_marquer_lues(v_telephone, array[v_id]);
  assert (select statut from public.notifications_clientes where id = v_id) = 'lue',
    'marquage RPC comme lue';
end;
$$;

rollback;
