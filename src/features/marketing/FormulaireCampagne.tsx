import { useState } from 'react'
import { useNotifications } from '@/components/feedback/notifications/useNotifications'
import { Alerte } from '@/components/ui/Alerte'
import { Bouton } from '@/components/ui/Bouton'
import { CaseACocher, Champ, Saisie, Selection, ZoneTexte } from '@/components/ui/Champs'
import { Modale } from '@/components/ui/Modale'
import {
  AIDE_AUDIENCE,
  AUDIENCES,
  CATEGORIES_MARKETING,
  DESTINATIONS_FIXES,
  LIBELLE_AUDIENCE,
  LIBELLE_CATEGORIE,
  SAISIE_VIDE,
  schemaSaisieCampagne,
  versSaisie,
  type Audience,
  type Campagne,
  type CategorieMarketing,
  type SaisieCampagne,
} from '@/domain/marketing'
import { LIBELLES_ROLES, ROLES, type Role } from '@/domain/roles'
import { lienProduit } from '@/features/catalogue/liens'
import { urlContenu } from '@/services/contenus.service'
import { messageErreurMarketing } from '@/services/marketing.service'
import { ApercuNotification } from './ApercuNotification'
import {
  useAudience,
  useEnregistrerCampagne,
  useImagesPubliees,
  useProduitsPublies,
} from './requetes'

type Erreurs = Partial<Record<keyof SaisieCampagne, string>>

const compteur = (valeur: string, max: number) =>
  `${String(valeur.trim().length)} / ${String(max)} caractères`

/** Nombre réel d'appareils consentants pour ce ciblage ; rien d'affiché si la base ne répond pas. */
function NombreDestinataires({
  categorie,
  audience,
  roles,
}: {
  categorie: CategorieMarketing
  audience: Audience
  roles: Role[]
}) {
  const q = useAudience(categorie, audience, roles)
  if (q.isPending) return <span className="text-encre-3">Calcul de l’audience…</span>
  if (q.isError)
    return (
      <span className="text-encre-3">
        Audience indisponible : {messageErreurMarketing(q.error)}
      </span>
    )
  return (
    <span>
      <strong className="text-encre tabular-nums">{q.data}</strong>{' '}
      {q.data > 1 ? 'appareils ont' : 'appareil a'} accepté ces notifications aujourd’hui.
    </span>
  )
}

/** Création ou modification d'une campagne (brouillon uniquement : la base refuse le reste). */
export function FormulaireCampagne({
  initial,
  onFermer,
}: {
  initial: Campagne | null
  onFermer: () => void
}) {
  const { notifier } = useNotifications()
  const enregistrer = useEnregistrerCampagne()
  const images = useImagesPubliees()
  const produits = useProduitsPublies()
  const [s, setS] = useState<SaisieCampagne>(initial ? versSaisie(initial) : SAISIE_VIDE)
  const [erreurs, setErreurs] = useState<Erreurs>({})
  const maj = <K extends keyof SaisieCampagne>(k: K, v: SaisieCampagne[K]) => {
    setS((x) => ({ ...x, [k]: v }))
  }

  const image = images.data?.find((c) => c.id === s.imageContenuId)
  const imageUrl = image?.fichier
    ? urlContenu(image.fichier)
    : initial?.image_contenu_id === s.imageContenuId && initial.image_fichier
      ? urlContenu(initial.image_fichier)
      : null
  const destinationsProduits = (produits.data ?? []).map((p) => ({
    lien: lienProduit(p),
    libelle: p.nom,
  }))
  const toutes = [...DESTINATIONS_FIXES, ...destinationsProduits]
  const libelleDestination = toutes.find((d) => d.lien === s.lien)?.libelle ?? s.lien

  function sauver() {
    const r = schemaSaisieCampagne.safeParse(s)
    if (!r.success) {
      const e: Erreurs = {}
      for (const i of r.error.issues) {
        const k = i.path[0] as keyof SaisieCampagne | undefined
        if (k && !e[k]) e[k] = i.message
      }
      setErreurs(e)
      return
    }
    setErreurs({})
    enregistrer.mutate(
      { id: initial?.id ?? null, saisie: r.data },
      {
        onSuccess: () => {
          notifier(
            'Brouillon enregistré. Rien n’est envoyé tant qu’il n’est pas programmé.',
            'succes',
          )
          onFermer()
        },
      },
    )
  }

  return (
    <Modale
      ouverte
      forme="tiroir"
      onFermer={onFermer}
      titre={initial ? 'Modifier la campagne' : 'Nouvelle campagne'}
      description="Enregistrée en brouillon. La programmation se fait ensuite depuis la liste."
      pied={
        <>
          <Bouton variante="fantome" onClick={onFermer}>
            Fermer sans enregistrer
          </Bouton>
          <Bouton variante="or" enCours={enregistrer.isPending} onClick={sauver}>
            Enregistrer en brouillon
          </Bouton>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        {enregistrer.isError && (
          <Alerte ton="danger" titre={messageErreurMarketing(enregistrer.error)} />
        )}
        <Champ
          libelle="Nom interne"
          aide="Visible seulement par l’équipe, pour retrouver la campagne."
          erreur={erreurs.nom}
          obligatoire
        >
          {(a) => (
            <Saisie
              {...a}
              value={s.nom}
              maxLength={80}
              onChange={(e) => {
                maj('nom', e.target.value)
              }}
            />
          )}
        </Champ>
        <Champ
          libelle="Titre de la notification"
          aide={compteur(s.titre, 60)}
          erreur={erreurs.titre}
          obligatoire
        >
          {(a) => (
            <Saisie
              {...a}
              value={s.titre}
              maxLength={60}
              onChange={(e) => {
                maj('titre', e.target.value)
              }}
            />
          )}
        </Champ>
        <Champ
          libelle="Message"
          aide={compteur(s.message, 180)}
          erreur={erreurs.message}
          obligatoire
        >
          {(a) => (
            <ZoneTexte
              {...a}
              rows={3}
              value={s.message}
              maxLength={180}
              onChange={(e) => {
                maj('message', e.target.value)
              }}
            />
          )}
        </Champ>
        <Champ
          libelle="Image (facultative)"
          aide="Une image déjà publiée dans Contenus. Certains téléphones ne l’affichent pas."
          erreur={erreurs.imageContenuId}
        >
          {(a) => (
            <Selection
              {...a}
              value={s.imageContenuId ?? ''}
              onChange={(e) => {
                maj('imageContenuId', e.target.value || null)
              }}
            >
              <option value="">Sans image</option>
              {initial?.image_contenu_id &&
                !images.data?.some((c) => c.id === initial.image_contenu_id) && (
                  <option value={initial.image_contenu_id}>Image actuelle</option>
                )}
              {images.data?.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.titre}
                </option>
              ))}
            </Selection>
          )}
        </Champ>
        <Champ
          libelle="Page ouverte au toucher"
          aide="Uniquement une page du site public."
          erreur={erreurs.lien}
          obligatoire
        >
          {(a) => (
            <Selection
              {...a}
              value={s.lien}
              onChange={(e) => {
                maj('lien', e.target.value)
              }}
            >
              <optgroup label="Pages du site">
                {DESTINATIONS_FIXES.map((d) => (
                  <option key={d.lien} value={d.lien}>
                    {d.libelle}
                  </option>
                ))}
              </optgroup>
              {destinationsProduits.length > 0 && (
                <optgroup label="Fiches produit">
                  {destinationsProduits.map((d) => (
                    <option key={d.lien} value={d.lien}>
                      {d.libelle}
                    </option>
                  ))}
                </optgroup>
              )}
              {!toutes.some((d) => d.lien === s.lien) && <option value={s.lien}>{s.lien}</option>}
            </Selection>
          )}
        </Champ>
        <Champ
          libelle="Catégorie"
          aide="Une visiteuse n’est visée que si elle a accepté cette catégorie. Pour un nouveau produit, choisissez « Nouveautés » et sa fiche comme page."
          obligatoire
        >
          {(a) => (
            <Selection
              {...a}
              value={s.categorie}
              onChange={(e) => {
                maj('categorie', e.target.value as CategorieMarketing)
              }}
            >
              {CATEGORIES_MARKETING.map((c) => (
                <option key={c} value={c}>
                  {LIBELLE_CATEGORIE[c]}
                </option>
              ))}
            </Selection>
          )}
        </Champ>
        <Champ libelle="Audience" aide={AIDE_AUDIENCE[s.audience]} obligatoire>
          {(a) => (
            <Selection
              {...a}
              value={s.audience}
              onChange={(e) => {
                const v = e.target.value as Audience
                setS((x) => ({
                  ...x,
                  audience: v,
                  rolesCibles: v === 'equipe' ? x.rolesCibles : [],
                }))
              }}
            >
              {AUDIENCES.map((x) => (
                <option key={x} value={x}>
                  {LIBELLE_AUDIENCE[x]}
                </option>
              ))}
            </Selection>
          )}
        </Champ>
        {s.audience === 'equipe' && (
          <fieldset className="flex flex-col gap-1">
            <legend className="mb-1 text-[13px] font-semibold text-encre-2">
              Rôles visés (aucun coché : tout le personnel)
            </legend>
            <div className="flex flex-wrap gap-x-5">
              {ROLES.map((r) => (
                <CaseACocher
                  key={r}
                  libelle={LIBELLES_ROLES[r]}
                  checked={s.rolesCibles.includes(r)}
                  onChange={(e) => {
                    maj(
                      'rolesCibles',
                      e.target.checked
                        ? [...s.rolesCibles, r]
                        : s.rolesCibles.filter((x) => x !== r),
                    )
                  }}
                />
              ))}
            </div>
            {erreurs.rolesCibles && <p className="text-sm text-danger">{erreurs.rolesCibles}</p>}
          </fieldset>
        )}
        <p className="rounded-[18px] bg-carte-2 px-4 py-3 text-sm text-encre-2" aria-live="polite">
          <NombreDestinataires
            categorie={s.categorie}
            audience={s.audience}
            roles={s.rolesCibles}
          />
        </p>
        <ApercuNotification
          titre={s.titre}
          message={s.message}
          image={imageUrl}
          destination={libelleDestination}
        />
      </div>
    </Modale>
  )
}
