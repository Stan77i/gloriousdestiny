import { useState } from 'react'
import { Copy, MessageCircle, Printer } from 'lucide-react'
import { Alerte } from '@/components/ui/Alerte'
import { Badge } from '@/components/ui/Badge'
import { Bouton } from '@/components/ui/Bouton'
import { SITE } from '@/config/site'
import { lienWhatsAppCliente } from '@/features/whatsapp/lienWhatsApp'
import { cx } from '@/lib/cx'
import { formaterDateHeure } from '@/lib/format/date'
import { formaterFcfa } from '@/lib/format/montant'
import type { Vente } from '@/services/ventes.service'
import { clienteDuRecu, situationVente } from './recu'
import { useTexteRecu } from './requetes'

function Ligne({
  libelle,
  valeur,
  fort = false,
  className,
}: {
  libelle: string
  valeur: string
  fort?: boolean
  className?: string | undefined
}) {
  return (
    <div
      className={cx(
        'flex items-baseline justify-between gap-3',
        fort ? 'text-[16px] font-semibold' : 'text-[14px]',
        className ?? (fort ? 'text-encre' : undefined),
      )}
    >
      <dt>{libelle}</dt>
      <dd className="chiffres shrink-0">{valeur}</dd>
    </div>
  )
}

/**
 * Reçu d'une vente, dessiné uniquement avec ce que renvoie la base (obtenir_vente) : lignes,
 * prix, remise, retours, total dû, paiements valides, encaissé, reste et statut. Aucun montant
 * n'est recalculé. Classe `recu-imprimable` : seule partie de la page gardée à l'impression.
 */
export function RecuVente({ vente }: { vente: Vente }) {
  const situation = situationVente(vente)
  const cliente = clienteDuRecu(vente)
  const paiements = vente.paiements.filter((p) => !p.annule)

  return (
    <article
      aria-label={`Reçu ${vente.reference}`}
      className="recu-imprimable rounded-[20px] bg-carte-2 p-5 text-encre-2 shadow-[inset_0_0_0_1px_var(--color-filet)]"
    >
      <header className="flex flex-col items-center gap-1 border-b border-dashed border-filet-fort pb-4 text-center">
        <p className="text-[17px] font-semibold tracking-[0.12em] text-encre uppercase">
          {SITE.nom}
        </p>
        <p className="text-[14px]">Reçu {vente.reference}</p>
        <p className="text-[13px] text-encre-3">{formaterDateHeure(vente.date)}</p>
        {cliente && <p className="text-[14px]">Cliente : {cliente}</p>}
        <Badge ton={situation.ton} className="mt-1">
          {situation.libelle}
        </Badge>
      </header>

      <ul
        aria-label="Articles"
        className="flex flex-col gap-2 border-b border-dashed border-filet-fort py-4"
      >
        {vente.lignes.map((l) => (
          <li key={l.id} className="flex flex-col">
            <div className="flex items-baseline justify-between gap-3 text-[14px]">
              <span className="min-w-0 font-medium break-words text-encre">{l.nom}</span>
              <span className="chiffres shrink-0">{formaterFcfa(l.totalLigne)}</span>
            </div>
            <span className="chiffres text-[13px] text-encre-3">
              {l.quantite} × {formaterFcfa(l.prixUnitaire)}
              {l.prixCatalogue > l.prixUnitaire && (
                <>
                  {' '}
                  <span className="line-through">{formaterFcfa(l.prixCatalogue)}</span>
                </>
              )}
              {l.quantiteRetournee > 0 && ` · retourné : ${String(l.quantiteRetournee)}`}
            </span>
          </li>
        ))}
      </ul>

      <dl className="flex flex-col gap-1.5 border-b border-dashed border-filet-fort py-4">
        {(vente.remise > 0 || vente.retourne > 0) && (
          <Ligne libelle="Sous-total" valeur={formaterFcfa(vente.sousTotal)} />
        )}
        {vente.remise > 0 && <Ligne libelle="Remise" valeur={`− ${formaterFcfa(vente.remise)}`} />}
        {vente.retourne > 0 && (
          <Ligne libelle="Retours" valeur={`− ${formaterFcfa(vente.retourne)}`} />
        )}
        <Ligne libelle="Total" valeur={formaterFcfa(vente.du)} fort />
      </dl>

      <dl className="flex flex-col gap-1.5 pt-4">
        {paiements.length === 0 ? (
          <p className="text-[14px]">Aucun paiement reçu.</p>
        ) : (
          paiements.map((p) => (
            <Ligne
              key={p.id}
              libelle={`${p.sens === 'encaissement' ? 'Payé' : 'Remboursé'} (${p.modeLibelle})${
                p.reference ? ` · ${p.reference}` : ''
              }`}
              valeur={formaterFcfa(p.montant)}
            />
          ))
        )}
        <Ligne libelle="Encaissé" valeur={formaterFcfa(vente.encaisse)} />
        <Ligne
          libelle="Reste à payer"
          valeur={formaterFcfa(vente.reste)}
          fort
          className={vente.reste > 0 ? 'text-alerte' : undefined}
        />
      </dl>

      <p className="mt-5 text-center text-[13px] text-encre-3">Merci pour votre confiance !</p>
    </article>
  )
}

/**
 * Actions du reçu : WhatsApp (texte rédigé par la base, recu_vente), copie, impression.
 * Une erreur ici n'empêche jamais de voir la vente.
 */
export function ActionsRecu({ vente }: { vente: Vente }) {
  const texte = useTexteRecu(vente.id)
  const [message, setMessage] = useState<{ ton: 'succes' | 'danger'; texte: string } | null>(null)

  async function copier() {
    if (!texte.data) return
    try {
      await navigator.clipboard.writeText(texte.data)
      setMessage({ ton: 'succes', texte: 'Texte du reçu copié.' })
    } catch {
      setMessage({
        ton: 'danger',
        texte: 'Copie impossible sur cet appareil : utilisez le partage WhatsApp.',
      })
    }
  }

  function imprimer() {
    try {
      window.print()
    } catch {
      setMessage({
        ton: 'danger',
        texte: 'Impression impossible sur cet appareil : partagez le reçu par WhatsApp.',
      })
    }
  }

  return (
    <div className="recu-actions flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        {texte.data ? (
          <a
            href={lienWhatsAppCliente(vente.cliente?.telephone, texte.data)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-encre px-5 text-sm font-semibold text-fond no-underline [&_svg]:size-[1.15em]"
          >
            <MessageCircle aria-hidden="true" />
            Envoyer par WhatsApp
          </a>
        ) : (
          <Bouton enCours={texte.isPending} disabled icone={<MessageCircle aria-hidden="true" />}>
            Envoyer par WhatsApp
          </Bouton>
        )}
        <Bouton variante="secondaire" icone={<Printer aria-hidden="true" />} onClick={imprimer}>
          Imprimer
        </Bouton>
        {texte.data && (
          <Bouton
            variante="fantome"
            icone={<Copy aria-hidden="true" />}
            onClick={() => void copier()}
          >
            Copier le texte
          </Bouton>
        )}
      </div>
      {texte.isError && (
        <Alerte ton="alerte" titre="Texte du reçu indisponible">
          Le partage WhatsApp attend la connexion. La vente et son reçu restent consultables.{' '}
          <button type="button" className="underline" onClick={() => void texte.refetch()}>
            Réessayer
          </button>
        </Alerte>
      )}
      {message && (
        <p
          role={message.ton === 'danger' ? 'alert' : 'status'}
          className={cx('text-[13px]', message.ton === 'danger' ? 'text-danger' : 'text-succes')}
        >
          {message.texte}
        </p>
      )}
    </div>
  )
}
