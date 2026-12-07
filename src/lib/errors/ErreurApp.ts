/** Catégories d'erreurs affichables. Le message technique ne sort jamais vers la cliente. */
export type CodeErreur =
  | 'reseau'
  | 'non_connecte'
  | 'acces_refuse'
  | 'introuvable'
  | 'validation'
  | 'conflit'
  | 'stock_insuffisant'
  | 'trop_de_commandes'
  | 'transition'
  | 'validation_admin'
  | 'creneau_indisponible'
  | 'trop_de_rendez_vous'
  | 'annulation_tardive'
  | 'rdv_existants'
  | 'contenu_incomplet'
  | 'consentement_requis'
  | 'trop_de_demandes'
  | 'stock_verrouille'
  | 'stock_negatif'
  | 'sous_reserve'
  | 'confirmation_requise'
  | 'reference_requise'
  | 'reference_deja_utilisee'
  | 'montant_depasse'
  | 'remboursement_depasse'
  | 'inventaire_commandes'
  | 'inventaire_emplacement'
  | 'inventaire_ferme'
  | 'inventaire_incomplet'
  | 'article_en_inventaire'
  | 'mouvements_posterieurs'
  | 'remise_plafond'
  | 'nom_client_requis'
  | 'paiement_superieur'
  | 'configuration'
  | 'inconnue'

export class ErreurApp extends Error {
  override name = 'ErreurApp'
  readonly code: CodeErreur
  /** Détail technique, réservé aux journaux. */
  readonly detail: string | undefined

  constructor(code: CodeErreur, detail?: string, options?: { cause?: unknown }) {
    super(MESSAGES[code], options)
    this.code = code
    this.detail = detail
  }
}

export const MESSAGES: Record<CodeErreur, string> = {
  reseau: 'Connexion impossible. Vérifiez votre réseau puis réessayez.',
  non_connecte: 'Votre session a expiré. Reconnectez-vous.',
  acces_refuse: "Vous n'avez pas l'autorisation d'effectuer cette action.",
  introuvable: "L'élément demandé est introuvable.",
  validation: 'Certaines informations sont invalides. Vérifiez le formulaire.',
  conflit: 'Cette opération a déjà été enregistrée ou entre en conflit avec une autre.',
  stock_insuffisant: "Stock insuffisant pour l'un des articles.",
  trop_de_commandes:
    'Vous avez déjà plusieurs commandes en attente de confirmation. Notre équipe vous contacte : vous pourrez commander à nouveau ensuite.',
  transition:
    "Cette action n'est plus possible : la commande ou le rendez-vous a changé d'état. Actualisez la page.",
  validation_admin:
    'Écart important : un administrateur doit valider ce recomptage (rôle admin ou propriétaire).',
  creneau_indisponible:
    'Ce créneau vient d’être pris ou n’est plus disponible. Choisissez-en un autre.',
  trop_de_rendez_vous:
    'Vous avez déjà deux demandes de rendez-vous en attente. Notre équipe vous recontacte sur WhatsApp.',
  annulation_tardive:
    'Votre rendez-vous est trop proche pour être annulé en ligne. Prévenez-nous sur WhatsApp.',
  rdv_existants:
    'Des rendez-vous sont prévus sur cette période : déplacez-les ou annulez-les (en prévenant les clientes) d’abord.',
  contenu_incomplet:
    'Ce contenu est incomplet pour être publié : vérifiez le fichier, le texte et la description de l’image.',
  consentement_requis:
    'Publication impossible sans l’accord de la cliente : cochez la case une fois son accord obtenu.',
  trop_de_demandes:
    'Vous avez déjà plusieurs demandes en attente pour ce numéro. Nous vous prévenons dès que possible.',
  stock_verrouille:
    'Cet article est verrouillé : sa dernière modification date de plus de 5 minutes. Déverrouillez-le en indiquant le motif.',
  stock_negatif: 'Impossible : le stock deviendrait négatif. Vérifiez la quantité saisie.',
  sous_reserve:
    'Impossible : des unités sont réservées par des commandes en cours. Le stock ne peut pas descendre sous ces réservations.',
  confirmation_requise: 'Baisse importante : confirmez-la avant de l’enregistrer.',
  reference_requise:
    'Indiquez la référence de la transaction (numéro reçu par SMS) : elle est obligatoire pour ce mode.',
  reference_deja_utilisee:
    'Cette référence de transaction est déjà enregistrée sur un autre versement. Vérifiez le numéro reçu par SMS.',
  montant_depasse:
    'Montant impossible : l’argent reçu dépasserait le montant dû par la cliente. Vérifiez le montant.',
  remboursement_depasse: 'Montant impossible : le remboursement dépasserait l’argent reçu.',
  inventaire_commandes:
    'Des commandes sont encore à traiter (ou des unités réservées) : confirmez-les, expédiez-les ou annulez-les avant de démarrer l’inventaire.',
  inventaire_emplacement:
    'Du stock est rangé ailleurs que dans l’emplacement principal : regroupez-le avant de démarrer l’inventaire.',
  inventaire_ferme: 'Aucune séance d’inventaire n’est en cours. Actualisez la page.',
  inventaire_incomplet:
    'Des articles restent à inventorier : comptez-les tous (0 si aucun) avant de clôturer.',
  article_en_inventaire:
    "Article en cours d'inventaire. Effectuez les modifications depuis l'écran Inventaire d'ouverture.",
  mouvements_posterieurs:
    'Le stock de cet article a bougé depuis son comptage (vente, perte, réception…). Corrigez-le depuis l’écran Stock (comptage), où chaque modification est tracée.',
  remise_plafond:
    'Remise trop élevée : au-delà du plafond autorisé, seule la propriétaire ou l’administration peut l’accorder.',
  nom_client_requis:
    'Vente non soldée : indiquez le nom de la cliente qui doit le reste, ou encaissez la totalité.',
  paiement_superieur: 'Le total payé dépasse le montant de la vente. Vérifiez les montants.',
  configuration: "L'application est mal configurée. Contactez l'équipe Glorious Destiny.",
  inconnue: 'Une erreur inattendue est survenue. Réessayez dans un instant.',
}
