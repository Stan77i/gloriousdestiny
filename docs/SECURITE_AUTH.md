# Sécurité des comptes (Supabase Auth)

État au 6 décembre 2026, projet `jsaggenlgszbosgjymmz`, organisation au **forfait gratuit**.
Aucun réglage Auth n'a été modifié pendant le lot 2.0.

## 1. Protection contre les mots de passe divulgués : non disponible

Le conseiller de sécurité Supabase signale « Leaked password protection disabled ». Cette protection refuse les mots de passe connus des fuites publiques, grâce au service HaveIBeenPwned.

- Supabase la réserve au **forfait Pro et au-delà**. Source : https://supabase.com/docs/guides/auth/password-security
- L'organisation étant au forfait gratuit, **elle ne peut pas être activée aujourd'hui**. Elle n'est **pas** active.
- Pour l'activer : passer l'organisation au forfait Pro, puis Authentication › Providers › Email › « Prevent use of leaked passwords ». C'est une décision de la propriétaire ; elle a un coût mensuel.

## 2. Mesures disponibles sans changer de forfait

À régler par la propriétaire dans le tableau de bord Supabase (Authentication › Providers › Email, et Authentication › Settings). L'outil utilisé par Claude ne permet pas de lire ces réglages : ils restent **à vérifier**.

| Mesure                                 | Réglage conseillé                                                   | Pourquoi                                                                                                      |
| -------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Longueur minimale du mot de passe      | 12 caractères au moins                                              | La longueur est la meilleure défense sans contrôle des fuites.                                                |
| Caractères exigés                      | minuscules, majuscules, chiffres et symboles                        | Écarte les mots de passe triviaux.                                                                            |
| Inscriptions publiques                 | **désactivées** (« Allow new users to sign up » sur off)            | Seul le personnel a un compte ; les comptes sont créés par la propriétaire. Les clientes n'ont pas de compte. |
| Confirmation de l'e-mail               | activée                                                             | Évite un compte sur une adresse non maîtrisée.                                                                |
| Comptes du personnel                   | un compte par personne, jamais partagé ; profil désactivé au départ | Le rôle est relu en base à chaque action (`profiles.actif`, `private.peut`).                                  |
| Mot de passe propre à Glorious Destiny | consigne écrite au personnel                                        | Remplace en partie le contrôle des fuites : un mot de passe réutilisé ailleurs est le premier risque.         |

## 3. Ce qui protège déjà les données, indépendamment des mots de passe

- RLS activée sur toutes les tables ; écritures uniquement par des fonctions `SECURITY DEFINER` au `search_path` vide.
- Permissions par rôle vérifiées **en base** :
  - remboursements et annulations de paiement : propriétaire et administration seulement ;
  - coûts et finances : propriétaire et administration.
- Aucune clé secrète dans le front : seule la clé publiable, et `scripts/check-secrets.mjs` bloque désormais la publication en cas de fuite.
- Historique commercial et financier immuable : annulation tracée, jamais d'effacement.
