import type { Role } from '@/domain/roles'
import { ErreurApp } from '@/lib/errors/ErreurApp'
import { ligneTest, venteTest } from '@/test/ventes'
import {
  droitsVente,
  lignesRetournables,
  messageCorrection,
  venteAActualiser,
} from './correctionsVente'
import { ecrireFiltres, lireFiltres, versFiltresService } from './filtresVentes'

const AUJOURDHUI = '2026-12-07'
const DU_JOUR = venteTest({ date: '2026-12-07T10:00:00Z', reste: 5_000 })
const DE_LA_VEILLE = venteTest({ date: '2026-12-06T10:00:00Z', reste: 5_000 })

describe('droits sur une vente (copie de private.peut et controler_correction_vente)', () => {
  const attendu: Record<Role, { jour: string; veille: string }> = {
    // encaisser · annuler · retourner · annuler un paiement · mention « réservée »
    owner: { jour: 'EART-', veille: 'EART-' },
    admin: { jour: 'EART-', veille: 'E--TR' },
    ventes: { jour: 'EAR--', veille: 'E---R' },
    stock: { jour: '-----', veille: '-----' },
    logistique: { jour: 'E----', veille: 'E----' },
  }
  const code = (d: ReturnType<typeof droitsVente>) =>
    [
      d.encaisser ? 'E' : '-',
      d.annuler ? 'A' : '-',
      d.retourner ? 'R' : '-',
      d.annulerPaiement ? 'T' : '-',
      d.correctionReservee ? 'R' : '-',
    ].join('')

  it.each(Object.keys(attendu) as Role[])('rôle %s', (role) => {
    expect(code(droitsVente(role, DU_JOUR, AUJOURDHUI))).toBe(attendu[role].jour)
    expect(code(droitsVente(role, DE_LA_VEILLE, AUJOURDHUI))).toBe(attendu[role].veille)
  })

  it('le jour de la vente suit l’heure du salon (Douala, UTC+1)', () => {
    const a = (date: string) => droitsVente('ventes', venteTest({ date }), AUJOURDHUI).annuler
    expect(a('2026-12-06T23:30:00Z')).toBe(true) // 00 h 30 le 7 au salon
    expect(a('2026-12-07T23:30:00Z')).toBe(false) // déjà le 8 au salon
  })

  it('vente annulée : aucune action ; soldée : rien à encaisser', () => {
    expect(droitsVente('owner', { ...DU_JOUR, annulee: true }, AUJOURDHUI)).toEqual({
      encaisser: false,
      annuler: false,
      retourner: false,
      annulerPaiement: false,
      correctionReservee: false,
    })
    expect(droitsVente('owner', venteTest({ date: DU_JOUR.date }), AUJOURDHUI).encaisser).toBe(
      false,
    )
  })

  it('retour impossible quand tout a déjà été retourné', () => {
    const v = venteTest({
      date: DU_JOUR.date,
      lignes: [ligneTest({ quantite: 2, quantiteRetournee: 2 })],
    })
    expect(lignesRetournables(v)).toEqual([])
    expect(droitsVente('owner', v, AUJOURDHUI).retourner).toBe(false)
  })
})

describe('messages de refus', () => {
  it('traduit les refus de la base', () => {
    expect(
      messageCorrection(
        new ErreurApp('acces_refuse', 'ACCES_REFUSE: après le jour de la vente, …'),
      ),
    ).toMatch(/seule la propriétaire/)
    expect(
      messageCorrection(
        new ErreurApp('validation', 'VALIDATION: mode de remboursement requis (5 000 FCFA reçus)'),
      ),
    ).toMatch(/comment l’argent est rendu/)
    expect(
      messageCorrection(new ErreurApp('validation', 'VALIDATION: quantite retournee')),
    ).toMatch(/dépasse ce qui reste/)
    expect(
      messageCorrection(new ErreurApp('transition', 'TRANSITION_IMPOSSIBLE: vente annulée')),
    ).toMatch(/a changé entre-temps/)
    expect(messageCorrection(new ErreurApp('montant_depasse'))).toMatch(/dépasserait le montant dû/)
  })

  it('relit la vente quand le refus montre qu’elle a changé', () => {
    expect(venteAActualiser(new ErreurApp('transition'))).toBe(true)
    expect(venteAActualiser(new ErreurApp('montant_depasse'))).toBe(true)
    expect(venteAActualiser(new ErreurApp('reseau'))).toBe(false)
  })
})

describe('filtres de la liste', () => {
  it('ventes du jour par défaut, valeurs inconnues ignorées', () => {
    expect(lireFiltres(new URLSearchParams('periode=zzz&statut=x&page=-3'))).toEqual({
      periode: 'jour',
      statut: 'toutes',
      recherche: '',
      page: 1,
    })
    expect(versFiltresService(lireFiltres(new URLSearchParams()), AUJOURDHUI)).toEqual({
      du: AUJOURDHUI,
      au: AUJOURDHUI,
      page: 0,
    })
  })

  it('période, statut, recherche et page', () => {
    const f = lireFiltres(new URLSearchParams('periode=7j&statut=reste&q=Awa&page=3'))
    expect(versFiltresService(f, AUJOURDHUI)).toEqual({
      du: '2026-12-01',
      au: AUJOURDHUI,
      resteAPayer: true,
      recherche: 'Awa',
      page: 2,
    })
    expect(
      versFiltresService({ ...f, periode: 'hier', statut: 'annulees' }, AUJOURDHUI),
    ).toMatchObject({
      du: '2026-12-06',
      au: '2026-12-06',
      statut: 'annulee',
    })
    expect(versFiltresService({ ...f, periode: 'tout' }, AUJOURDHUI)).not.toHaveProperty('du')
    expect(
      ecrireFiltres({ periode: 'jour', statut: 'toutes', recherche: ' ', page: 1 }).toString(),
    ).toBe('')
  })
})
