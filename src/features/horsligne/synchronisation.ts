import {
  listerOperations,
  modifierOperation,
  type OperationHorsLigne,
  type StatutOperation,
} from './stockage'

type Executer = (charge: Record<string, unknown>) => Promise<unknown>
const executeurs = new Map<string, Executer>()

export function enregistrerExecuteur(type: string, executer: Executer): () => void {
  executeurs.set(type, executer)
  return () => {
    if (executeurs.get(type) === executer) executeurs.delete(type)
  }
}

function statutErreur(erreur: unknown): StatutOperation {
  const message = erreur instanceof Error ? erreur.message : String(erreur)
  return /réseau|network|fetch|offline|connexion|timeout/i.test(message) ? 'a_reessayer' : 'refusee'
}

export async function synchroniserCompte(compteId: string): Promise<OperationHorsLigne[]> {
  const operations = await listerOperations(compteId)
  for (const operation of operations) {
    if (!['en_attente', 'a_reessayer'].includes(operation.statut)) continue
    const executer = executeurs.get(operation.type)
    if (!executer) continue
    const enCours = {
      ...operation,
      statut: 'en_cours' as const,
      tentatives: operation.tentatives + 1,
    }
    await modifierOperation(enCours)
    try {
      const resultat = await executer(operation.charge)
      const confirmee = { ...enCours, statut: 'confirmee' as const, resultat }
      delete confirmee.erreur
      await modifierOperation(confirmee)
    } catch (erreur) {
      const message = erreur instanceof Error ? erreur.message : String(erreur)
      await modifierOperation({ ...enCours, statut: statutErreur(erreur), erreur: message })
      if (statutErreur(erreur) === 'a_reessayer') break
    }
  }
  return listerOperations(compteId)
}

export function installerDeclencheurs(compteId: string): () => void {
  const synchroniser = () => {
    if (typeof navigator === 'undefined' || navigator.onLine) void synchroniserCompte(compteId)
  }
  window.addEventListener('online', synchroniser)
  window.addEventListener('focus', synchroniser)
  const intervalle = window.setInterval(synchroniser, 120_000)
  synchroniser()
  return () => {
    window.removeEventListener('online', synchroniser)
    window.removeEventListener('focus', synchroniser)
    window.clearInterval(intervalle)
  }
}
