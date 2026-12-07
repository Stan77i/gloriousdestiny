import { lienWhatsApp, lienWhatsAppCliente } from './lienWhatsApp'

describe('lienWhatsApp', () => {
  it('pré-remplit le message quand le numéro est connu', () => {
    const l = lienWhatsApp(
      { whatsapp_numero: '+237690000001', whatsapp_lien: null },
      'Bonjour & merci',
    )
    expect(l).toEqual({
      url: 'https://wa.me/237690000001?text=Bonjour%20%26%20merci',
      preRempli: true,
    })
  })

  it('se replie sur le lien court, sans message', () => {
    const l = lienWhatsApp(
      { whatsapp_numero: null, whatsapp_lien: 'https://wa.me/message/ABC' },
      'Bonjour',
    )
    expect(l).toEqual({ url: 'https://wa.me/message/ABC', preRempli: false })
  })

  it('ne renvoie rien sans paramètre', () => {
    expect(lienWhatsApp(undefined)).toBeNull()
    expect(lienWhatsApp({ whatsapp_numero: null, whatsapp_lien: null })).toBeNull()
  })
})

describe('lienWhatsAppCliente', () => {
  const recu = 'Reçu GD-V-2026-0001\nTotal : 25 000 FCFA\nMerci & à bientôt !'

  it('ouvre la conversation avec la cliente quand son téléphone est connu', () => {
    expect(lienWhatsAppCliente('+237690000001', 'Bonjour')).toBe(
      'https://wa.me/237690000001?text=Bonjour',
    )
  })

  it('sans téléphone : WhatsApp demande de choisir le contact', () => {
    expect(lienWhatsAppCliente(null, 'Bonjour')).toBe('https://wa.me/?text=Bonjour')
    expect(lienWhatsAppCliente('', 'Bonjour')).toBe('https://wa.me/?text=Bonjour')
    expect(lienWhatsAppCliente('690 00 00 01', 'Bonjour')).toBe('https://wa.me/?text=Bonjour')
  })

  it('encode tout le texte du reçu (retours à la ligne, &, accents)', () => {
    const url = new URL(lienWhatsAppCliente('+225070707070', recu))
    expect(url.hostname).toBe('wa.me')
    expect(url.pathname).toBe('/225070707070')
    expect(url.searchParams.get('text')).toBe(recu)
    expect(url.search.split('&')).toHaveLength(1)
  })
})
