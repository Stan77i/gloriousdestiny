import { useState } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { chiffresMontant, formaterSaisieMontant } from '@/lib/format/saisieMontant'
import { lireMontant } from '@/domain/versements'
import { ChampMontant } from './ChampMontant'

describe('saisie d’un montant', () => {
  it('chiffres seuls, sans zéro en tête, 10 au plus', () => {
    expect(chiffresMontant('20 000 FCFA')).toBe('20000')
    expect(chiffresMontant('007')).toBe('7')
    expect(chiffresMontant('0')).toBe('0')
    expect(chiffresMontant('12,5')).toBe('125')
    expect(chiffresMontant('123456789012')).toBe('1234567890')
  })

  it('séparateur de milliers relu par lireMontant', () => {
    expect(formaterSaisieMontant('1250000')).toBe('1 250 000')
    expect(formaterSaisieMontant('')).toBe('')
    expect(lireMontant(formaterSaisieMontant('1250000'))).toBe(1_250_000)
  })
})

function Essai({ depart = null }: { depart?: number | null }) {
  const [v, setV] = useState<number | null>(depart)
  return (
    <>
      <ChampMontant libelle="Montant reçu" valeur={v} surChangement={setV} aide="Espèces" />
      <output>{v === null ? 'vide' : String(v)}</output>
    </>
  )
}

describe('ChampMontant', () => {
  it('clavier numérique, libellé relié, unité affichée', () => {
    render(<Essai />)
    const champ = screen.getByLabelText('Montant reçu')
    expect(champ).toHaveAttribute('inputmode', 'numeric')
    expect(champ).toHaveAccessibleDescription('Espèces')
    expect(screen.getByText('FCFA')).toBeInTheDocument()
  })

  it('formate pendant la saisie et rend un entier', () => {
    render(<Essai />)
    const champ = screen.getByLabelText('Montant reçu')
    fireEvent.change(champ, { target: { value: '25000' } })
    expect(champ).toHaveValue('25 000')
    expect(screen.getByRole('status')).toHaveTextContent('25000')
  })

  it('ignore les lettres ; effacé, le montant est vide', () => {
    render(<Essai depart={1500} />)
    const champ = screen.getByLabelText('Montant reçu')
    expect(champ).toHaveValue('1\u202f500')
    fireEvent.change(champ, { target: { value: '1\u202f500a' } })
    expect(screen.getByRole('status')).toHaveTextContent('1500')
    expect(champ).toHaveValue('1\u202f500')
    fireEvent.change(champ, { target: { value: '' } })
    expect(screen.getByRole('status')).toHaveTextContent('vide')
  })

  it('erreur annoncée au lecteur d’écran', () => {
    render(
      <ChampMontant
        libelle="Montant"
        valeur={null}
        surChangement={() => undefined}
        erreur="Indiquez un montant."
      />,
    )
    const champ = screen.getByLabelText('Montant')
    expect(champ).toHaveAttribute('aria-invalid', 'true')
    expect(champ).toHaveAccessibleDescription('Indiquez un montant.')
  })
})
