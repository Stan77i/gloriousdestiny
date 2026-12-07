/**
 * Fonction serveur d'envoi des campagnes marketing (Supabase Edge Functions, Deno).
 * PRÉPARÉE LOCALEMENT, NON DÉPLOYÉE. Elle n'envoie rien tant que :
 *   1. la migration 20261210090000_marketing_campagnes.sql n'est pas appliquée ;
 *   2. les secrets ne sont pas posés CÔTÉ SERVEUR (supabase secrets set …) : SUPABASE_URL,
 *      SUPABASE_SERVICE_ROLE_KEY, MARKETING_SECRET_APPEL, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY,
 *      VAPID_SUBJECT, SITE_URL ; la clé VAPID privée ne quitte jamais le serveur ;
 *   3. l'interrupteur MARKETING_ENVOI_ACTIF ne vaut pas « oui ».
 * Appel : POST par la tâche planifiée seulement, en-tête x-gd-secret = MARKETING_SECRET_APPEL
 * (déploiement avec --no-verify-jwt : le secret remplace le jeton, le navigateur ne l'a jamais).
 *
 * Déroulé d'un passage : signaler le passage (l'interface sait alors si l'envoi est en service),
 * puis pour chaque campagne échue : figer les destinataires (consentement vérifié par la base),
 * réserver les envois par lots (jamais deux fois le même), envoyer, noter chaque réponse
 * (201 = reçu par le service push ; 404/410 = abonnement expiré, révoqué), clore la campagne.
 */
import webpush from 'npm:web-push@3.6.7'
import {
  appelAutorise,
  construireMessage,
  endpointAutorise,
  LIMITES,
  lireCodeErreur,
  lireConfig,
  validerCampagne,
  type Config,
} from './logique.ts'

type Envoi = { envoi_id: number; endpoint: string; p256dh: string; auth: string }

function reponse(statut: number, corps: Record<string, unknown>): Response {
  return new Response(JSON.stringify(corps), {
    status: statut,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  })
}

/** Appel d'une fonction SQL avec la clé de service (jamais exposée hors du serveur). */
async function rpc<T>(config: Config, nom: string, args: Record<string, unknown>): Promise<T> {
  const r = await fetch(`${config.supabaseUrl}/rest/v1/rpc/${nom}`, {
    method: 'POST',
    headers: {
      apikey: config.cleService,
      authorization: `Bearer ${config.cleService}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify(args),
  })
  if (!r.ok) throw new Error(`${nom} : HTTP ${String(r.status)}`)
  const texte = await r.text()
  return (texte === '' ? null : JSON.parse(texte)) as T
}

/** Un envoi : code HTTP du service push (null : erreur réseau). */
async function envoyerUn(e: Envoi, charge: string, campagne: string): Promise<number | null> {
  // Adresse hors des services push : jamais appelée, abonnement révoqué (comme un 410).
  if (!endpointAutorise(e.endpoint)) return 410
  try {
    const r = await webpush.sendNotification(
      { endpoint: e.endpoint, keys: { p256dh: e.p256dh, auth: e.auth } },
      charge,
      // topic : le service push remplace un message de la même campagne encore en attente.
      { TTL: LIMITES.ttlSecondes, urgency: 'normal', topic: campagne.replace(/-/g, '') },
    )
    return r.statusCode
  } catch (erreur) {
    return lireCodeErreur(erreur)
  }
}

async function envoyerCampagne(
  config: Config,
  id: string,
  debut: number,
  budget: { reste: number },
) {
  const bilan = {
    campagne: id,
    envoyes: 0,
    echecs: 0,
    expires: 0,
    close: false,
    erreur: null as string | null,
  }
  const campagne = validerCampagne(await rpc<unknown>(config, 'moteur_campagne', { p_id: id }))
  if (!campagne) {
    bilan.erreur = 'campagne invalide ou plus programmée'
    return bilan
  }
  const charge = construireMessage(campagne, config)
  await rpc<number>(config, 'moteur_preparer_envois', { p_id: id })

  while (budget.reste > 0 && Date.now() - debut < LIMITES.dureeMaxMs) {
    const lot = await rpc<Envoi[]>(config, 'moteur_reserver_envois', {
      p_id: id,
      p_limite: Math.min(LIMITES.tailleLot, budget.reste),
    })
    if (lot.length === 0) break
    budget.reste -= lot.length
    for (let i = 0; i < lot.length; i += LIMITES.parallele) {
      await Promise.all(
        lot.slice(i, i + LIMITES.parallele).map(async (e) => {
          const code = await envoyerUn(e, charge, id)
          const statut = await rpc<string | null>(config, 'moteur_noter_envoi', {
            p_envoi_id: e.envoi_id,
            p_code: code,
          })
          if (statut === 'envoye') bilan.envoyes++
          else if (statut === 'expire') bilan.expires++
          else bilan.echecs++
        }),
      )
    }
  }
  bilan.close = await rpc<boolean>(config, 'moteur_terminer_campagne', { p_id: id })
  return bilan
}

Deno.serve(async (requete) => {
  const lu = lireConfig((nom) => Deno.env.get(nom))
  if (!lu.ok) {
    // Les noms manquants vont dans le journal du serveur, jamais dans la réponse publique.
    console.error('Configuration incomplète :', lu.manquants.join(', '))
    return reponse(503, { erreur: 'service non configuré' })
  }
  const config = lu.config
  if (!appelAutorise(requete.method, requete.headers.get('x-gd-secret'), config.secretAppel)) {
    return reponse(401, { erreur: 'appel non autorisé' })
  }

  try {
    await rpc(config, 'moteur_marketing_passage', {
      p_envoi_actif: config.envoiActif,
      p_vapid_publique: config.vapidPublique,
    })
    // Abonnements révoqués depuis 30 jours : supprimés ou effacés (voir la migration).
    const purge = await rpc<unknown>(config, 'moteur_purger_abonnements', {})
    if (!config.envoiActif) {
      return reponse(200, { envoi_actif: false, purge, message: 'Passage noté ; envoi désactivé.' })
    }
    webpush.setVapidDetails(config.vapidSujet, config.vapidPublique, config.vapidPrivee)

    const debut = Date.now()
    const budget: { reste: number } = { reste: LIMITES.envoisParPassage }
    const ids = await rpc<string[]>(config, 'moteur_campagnes_echues', {})
    const bilans = []
    for (const id of ids.slice(0, LIMITES.campagnesParPassage)) {
      if (budget.reste <= 0 || Date.now() - debut >= LIMITES.dureeMaxMs) break
      bilans.push(await envoyerCampagne(config, id, debut, budget))
    }
    return reponse(200, { envoi_actif: true, purge, campagnes: bilans })
  } catch (erreur) {
    console.error('Passage interrompu :', erreur instanceof Error ? erreur.message : 'erreur')
    // Les envois réservés non notés seront repris au prochain passage (après 10 minutes).
    return reponse(500, { erreur: 'passage interrompu' })
  }
})
