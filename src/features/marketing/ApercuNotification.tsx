import { SITE } from '@/config/site'

/**
 * Aperçu d'une notification telle qu'elle s'affiche sur un téléphone (écran verrouillé).
 * Indicatif : chaque système (Android, iOS, ordinateur) la dessine à sa façon et peut
 * couper le texte plus tôt. Les textes sont affichés tels que saisis, sans rien inventer.
 */
export function ApercuNotification({
  titre,
  message,
  image,
  destination,
}: {
  titre: string
  message: string
  image: string | null
  destination: string
}) {
  return (
    <figure className="flex flex-col gap-2" aria-label="Aperçu sur téléphone">
      <div className="rounded-[34px] bg-encre p-3 shadow-panneau">
        <div className="flex min-h-56 flex-col justify-start gap-3 rounded-[26px] bg-gradient-to-b from-encre-2 to-encre px-3 pt-6 pb-4">
          <p className="text-center text-[34px] leading-none font-semibold text-carte/90 tabular-nums">
            9:41
          </p>
          <div className="mt-3 rounded-[18px] bg-carte/92 p-3 text-encre">
            <div className="flex items-center gap-2 text-[11px] text-encre-3">
              <img
                src={`${import.meta.env.BASE_URL}icones/icone-192.png`}
                alt=""
                className="size-4 rounded-[4px]"
              />
              <span className="font-semibold tracking-wide uppercase">{SITE.nom}</span>
              <span className="ml-auto">maintenant</span>
            </div>
            <p className="mt-1.5 line-clamp-1 text-[14px] font-semibold">
              {titre.trim() || 'Titre de la notification'}
            </p>
            <p className="line-clamp-3 text-[13px] leading-snug text-encre-2">
              {message.trim() || 'Le message apparaît ici.'}
            </p>
            {image && (
              <img
                src={image}
                alt=""
                className="mt-2 aspect-[2/1] w-full rounded-[12px] object-cover"
              />
            )}
          </div>
        </div>
      </div>
      <figcaption className="text-[12px] leading-relaxed text-encre-3">
        Aperçu indicatif : chaque téléphone affiche la notification à sa manière. Un appui ouvre{' '}
        <span className="font-semibold text-encre-2">{destination}</span>.
      </figcaption>
    </figure>
  )
}
