import { QueryClient } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import { suivreEnregistrements } from '@/app/providers/suiviEnregistrements'
import {
  abonnerOperations,
  ajouterSource,
  debuterOperation,
  operationEnCours,
  reinitialiserOperations,
  useOperation,
} from './operations'
import { suivreSaisies } from './saisies'

afterEach(() => {
  reinitialiserOperations()
  document.body.innerHTML = ''
})

describe('opérations en cours (lot 2.2)', () => {
  it('compte les opérations déclarées ; terminer deux fois ne fausse rien', () => {
    expect(operationEnCours()).toBe(false)
    const fin1 = debuterOperation()
    const fin2 = debuterOperation()
    fin1()
    fin1()
    expect(operationEnCours()).toBe(true)
    fin2()
    expect(operationEnCours()).toBe(false)
  })

  it('interroge les sources ; une source en erreur compte comme « en cours » (prudence)', () => {
    let actif = false
    const retirer = ajouterSource(() => actif)
    expect(operationEnCours()).toBe(false)
    actif = true
    expect(operationEnCours()).toBe(true)
    retirer()
    expect(operationEnCours()).toBe(false)
    ajouterSource(() => {
      throw new Error('illisible')
    })
    expect(operationEnCours()).toBe(true)
  })

  it('prévient les abonnés à chaque changement', () => {
    const f = vi.fn()
    abonnerOperations(f)
    const fin = debuterOperation()
    fin()
    expect(f).toHaveBeenCalledTimes(2)
  })

  it('useOperation : actif tant que le composant le demande et qu’il est affiché', () => {
    function Caisse({ actif }: { actif: boolean }) {
      useOperation(actif)
      return null
    }
    const { rerender, unmount } = render(<Caisse actif={false} />)
    expect(operationEnCours()).toBe(false)
    rerender(<Caisse actif />)
    expect(operationEnCours()).toBe(true)
    unmount()
    expect(operationEnCours()).toBe(false)
  })

  it('enregistrement en cours (useMutation) : opération en cours jusqu’à la réponse', async () => {
    const client = new QueryClient()
    const arreter = suivreEnregistrements(client)
    let repondre: () => void = () => undefined
    const reponse = new Promise<void>((r) => {
      repondre = r
    })
    const envoi = client
      .getMutationCache()
      .build(client, { mutationFn: () => reponse })
      .execute(undefined)
    expect(operationEnCours()).toBe(true)
    repondre()
    await envoi
    expect(operationEnCours()).toBe(false)
    arreter()
  })
})

describe('saisies en cours', () => {
  function saisir(champ: HTMLInputElement | HTMLTextAreaElement, valeur: string) {
    champ.value = valeur
    champ.dispatchEvent(new Event('input', { bubbles: true }))
  }

  it('un champ rempli par l’utilisatrice et encore affiché est une saisie en cours', () => {
    const suivi = suivreSaisies(document)
    document.body.innerHTML = '<form><input name="quantite" /><textarea></textarea></form>'
    const champ = document.querySelector('input')!
    expect(suivi.saisieEnCours()).toBe(false)
    saisir(champ, '12')
    expect(suivi.saisieEnCours()).toBe(true)
    suivi.arreter()
  })

  it('champ vidé, ou formulaire fermé (modale refermée, autre écran) : plus rien à perdre', () => {
    const suivi = suivreSaisies(document)
    document.body.innerHTML = '<div id="modale"><input /></div>'
    const champ = document.querySelector('input')!
    saisir(champ, 'Lace Glue')
    saisir(champ, '  ')
    expect(suivi.saisieEnCours()).toBe(false)
    saisir(champ, 'Lace Glue')
    document.getElementById('modale')!.remove()
    expect(suivi.saisieEnCours()).toBe(false)
    suivi.arreter()
  })

  it('cases, listes et zones de texte comptent ; recherche et zones marquées ne comptent pas', () => {
    const suivi = suivreSaisies(document)
    document.body.innerHTML = `
      <input type="search" id="recherche" />
      <div data-sans-operation><input id="libre" /></div>
      <select id="liste"><option>a</option><option>b</option></select>`
    saisir(document.querySelector<HTMLInputElement>('#recherche')!, 'cils')
    saisir(document.querySelector<HTMLInputElement>('#libre')!, 'x')
    expect(suivi.saisieEnCours()).toBe(false)
    document.querySelector('select')!.dispatchEvent(new Event('change', { bubbles: true }))
    expect(suivi.saisieEnCours()).toBe(true)
    suivi.arreter()
  })

  it('branché au registre : la saisie bloque la mise à jour et prévient les abonnés', () => {
    const f = vi.fn()
    abonnerOperations(f)
    const suivi = suivreSaisies(document, f)
    ajouterSource(suivi.saisieEnCours)
    document.body.innerHTML = '<input />'
    saisir(document.querySelector('input')!, '3')
    expect(f).toHaveBeenCalled()
    expect(operationEnCours()).toBe(true)
    suivi.arreter()
  })
})
