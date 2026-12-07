import { useEffect, useState } from 'react'
import { ShoppingBag } from 'lucide-react'
import { Link, NavLink, Outlet, ScrollRestoration } from 'react-router'
import { CHEMINS, NAVIGATION_PUBLIQUE } from '@/app/router/chemins'
import { BandeauHorsLigne } from '@/components/feedback/BandeauHorsLigne'
import { BandeauInventaire } from '@/components/feedback/BandeauInventaire'
import { Signature } from '@/components/marque/Signature'
import { VeineOr } from '@/components/marque/VeineOr'
import { Modale } from '@/components/ui/Modale'
import { SITE } from '@/config/site'
import { useAuth } from '@/features/auth/useAuth'
import { useParametresPublics } from '@/features/catalogue/requetes'
import { usePanier } from '@/features/panier/usePanier'
import { CentreCliente } from '@/features/notifications/cliente/CentreCliente'
import { SelecteurTheme } from '@/features/theme/SelecteurTheme'
import { BoutonWhatsApp } from '@/features/whatsapp/BoutonWhatsApp'
import { cx } from '@/lib/cx'
import { BarreOnglets } from './BarreOnglets'
import { BullesConversation } from '@/features/conversation/BullesConversation'
import { ReglagesSite } from '@/features/sons/ReglagesSite'
import { useSonsDuSite } from '@/features/sons/useSonsDuSite'
import { affichageDetecte, basculerAffichage } from '@/features/app/mode'

function LienPanier() {
  const { nombreArticles } = usePanier()
  // Chaque ajout relance l'animation (clé), jamais au chargement de la page.
  const [ajouts, setAjouts] = useState(0)
  useEffect(() => {
    const f = () => {
      setAjouts((n) => n + 1)
    }
    window.addEventListener('panier:ajout', f)
    return () => {
      window.removeEventListener('panier:ajout', f)
    }
  }, [])
  return (
    <Link
      to={CHEMINS.panier}
      className="relative inline-flex size-11 items-center justify-center rounded-full bg-encre text-fond no-underline transition-colors duration-300 hover:bg-encre-2 [&_svg]:size-[18px]"
      aria-label={
        nombreArticles > 0
          ? `Panier, ${String(nombreArticles)} article${nombreArticles > 1 ? 's' : ''}`
          : 'Panier, vide'
      }
    >
      <ShoppingBag
        key={`sac-${String(ajouts)}`}
        aria-hidden="true"
        className={ajouts > 0 ? 'icone-rebond' : undefined}
      />
      {nombreArticles > 0 && (
        <span
          key={`pastille-${String(ajouts)}`}
          aria-hidden="true"
          className={cx(
            'chiffres absolute -top-1 -right-1 grid h-5 min-w-5 place-items-center rounded-full bg-or px-1 text-[11px] font-bold text-sur-or',
            ajouts > 0 && 'pastille-rebond',
          )}
        >
          {nombreArticles}
        </span>
      )}
    </Link>
  )
}

function classesLien({ isActive }: { isActive: boolean }) {
  return cx(
    'inline-flex min-h-10 items-center rounded-full px-4 text-[15px] whitespace-nowrap no-underline transition-colors duration-300',
    isActive ? 'bg-encre text-fond' : 'text-encre-2 hover:bg-carte-2 hover:text-encre',
  )
}

function PiedDePage() {
  const parametres = useParametresPublics()
  return (
    <footer className="mt-12 bg-carte">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-[1.3fr_1fr_1fr] lg:px-10">
        <div className="flex flex-col gap-4">
          <Signature />
          <VeineOr className="max-w-[220px]" animee={false} />
          <p className="max-w-xs text-sm leading-relaxed text-encre-3">
            Perruques, cils, prestations capillaires et produits professionnels.
          </p>
          <BoutonWhatsApp taille="petit" className="self-start" />
        </div>
        <div className="text-sm">
          <h2 className="font-semibold text-encre">Le salon</h2>
          <dl className="mt-3 flex flex-col gap-1 text-encre-3">
            {parametres.data?.ville_salon && <dd>{parametres.data.ville_salon}</dd>}
            {parametres.data?.horaires_salon && <dd>{parametres.data.horaires_salon}</dd>}
          </dl>
          <Link to={CHEMINS.prestations} className="mt-3 inline-block text-or-texte hover:text-or">
            Nos prestations
          </Link>
        </div>
        <div className="text-sm">
          <h2 className="font-semibold text-encre">Livraison</h2>
          <p className="mt-3 leading-relaxed text-encre-3">
            {SITE.zonesLivraison}. Paiement à la livraison ; les modalités pour votre pays sont
            confirmées sur WhatsApp.
          </p>
          <Link to={CHEMINS.presence} className="mt-3 inline-block text-or-texte hover:text-or">
            Notre présence dans le monde
          </Link>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 border-t border-filet px-4 py-6 text-[13px] text-encre-3">
        <span>
          © {new Date().getFullYear()} {SITE.nom}
        </span>
        <Link to={CHEMINS.connexion} className="text-encre-3 hover:text-encre">
          Espace équipe
        </Link>
        {/* Téléphone passé en version ordinateur : le geste inverse, au même endroit. */}
        {affichageDetecte() === 'app' && (
          <button
            type="button"
            onClick={basculerAffichage}
            className="min-h-11 font-semibold text-or-texte hover:text-or"
          >
            Version application
          </button>
        )}
        <SelecteurTheme />
      </div>
      <div className="flex justify-center px-4 pb-8">
        <ReglagesSite className="flex-row flex-wrap items-center gap-x-6 [&>legend]:sr-only" />
      </div>
    </footer>
  )
}

/** Gabarit du site public : en-tête, menu mobile, pied de page. */
export function LayoutPublic() {
  const [menu, setMenu] = useState(false)
  const auth = useAuth()
  useSonsDuSite()
  const membreEquipe = auth.statut === 'connecte' && auth.profil !== null

  return (
    <div className="flex min-h-dvh flex-col pb-(--barre-onglets)">
      <ScrollRestoration />
      <a
        href="#contenu"
        className="sr-only rounded-full focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-50 focus:bg-or focus:px-4 focus:py-2 focus:text-sur-or"
      >
        Aller au contenu
      </a>
      <BandeauHorsLigne />
      <BandeauInventaire />
      <header className="sticky top-0 z-40 bg-fond/85 backdrop-blur-md">
        <div className="mx-auto flex h-20 max-w-7xl items-center gap-6 px-4 sm:px-6 lg:px-10">
          <Link to={CHEMINS.accueil} className="no-underline" aria-label={`${SITE.nom}, accueil`}>
            <Signature vivante />
          </Link>
          <nav aria-label="Navigation principale" className="ml-auto hidden lg:block">
            <ul className="flex items-center gap-1 rounded-full bg-carte p-1 shadow-panneau">
              {NAVIGATION_PUBLIQUE.map((l) => (
                <li key={l.vers}>
                  <NavLink to={l.vers} className={classesLien}>
                    {l.libelle}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
          <div className="ml-auto flex items-center gap-2 lg:ml-4">
            <Link
              to={CHEMINS.prestations}
              className="hidden min-h-11 items-center rounded-full bg-carte px-5 text-sm font-semibold text-encre no-underline shadow-panneau transition-colors duration-300 hover:bg-carte-2 md:inline-flex"
            >
              Réserver
            </Link>
            {membreEquipe && (
              <Link
                to={CHEMINS.admin}
                className="inline-flex min-h-11 items-center rounded-full bg-or px-4 text-sm font-semibold text-sur-or no-underline transition-colors duration-300 hover:bg-or-fonce"
              >
                Administration
              </Link>
            )}
            <div className="hidden xl:block">
              <SelecteurTheme />
            </div>
            <CentreCliente />
            {/* Téléphone : panier et menu sont dans la barre d'onglets du bas. */}
            <div className="hidden lg:block">
              <LienPanier />
            </div>
          </div>
        </div>
      </header>

      <Modale
        forme="tiroir"
        ouverte={menu}
        onFermer={() => {
          setMenu(false)
        }}
        titre="Menu"
      >
        <nav aria-label="Navigation mobile">
          <ul className="flex flex-col">
            {NAVIGATION_PUBLIQUE.map((l, i) => (
              <li
                key={l.vers}
                className="menu-entre border-b border-filet"
                style={{ ['--i' as string]: String(i) }}
              >
                <NavLink
                  to={l.vers}
                  onClick={() => {
                    setMenu(false)
                  }}
                  className={({ isActive }) =>
                    cx(
                      'flex min-h-14 items-center text-[26px] font-semibold tracking-[-0.02em] no-underline',
                      isActive ? 'text-or-texte' : 'text-encre',
                    )
                  }
                >
                  {l.libelle}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <div className="mt-8 flex items-center gap-3">
          <BoutonWhatsApp />
          <SelecteurTheme />
        </div>
        <ReglagesSite className="mt-8" />
      </Modale>

      <BullesConversation />

      <main id="contenu" className="flex-1">
        <Outlet />
      </main>
      <PiedDePage />
      <BarreOnglets
        menuOuvert={menu}
        onMenu={() => {
          setMenu((m) => !m)
        }}
      />
    </div>
  )
}
