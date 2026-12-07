-- Retour arrière de 20261220090000_marketing_campagnes.sql (tables vides tant que rien n'est envoyé).
drop function if exists public.noter_envoi_campagne(uuid, uuid, integer);
drop function if exists public.preparer_envois_campagne(uuid);
drop function if exists public.audience_push_publique();
drop function if exists public.campagnes_marketing_liste();
drop function if exists public.annuler_campagne(uuid);
drop function if exists public.deprogrammer_campagne(uuid);
drop function if exists public.programmer_campagne(uuid, timestamptz);
drop function if exists public.enregistrer_campagne(uuid, text, text, text);
drop function if exists private.exiger_marketing();
drop function if exists public.desabonner_push_public(text);
drop function if exists public.abonner_push_public(text, text, text, boolean);
drop table if exists public.envois_campagne;
drop table if exists public.campagnes_marketing;
drop table if exists public.abonnements_push_publics;
