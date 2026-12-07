# Instructions pour les Agents IA — CVProBoost

## Skill par défaut : obra/superpowers

Ce dépôt public utilise par défaut le framework de skills **[obra/superpowers](https://github.com/obra/superpowers)**.
Toute intelligence artificielle ou assistant de code qui lit ou modifie ce projet doit appliquer la méthodologie **Superpowers** :

- Repository source : `https://github.com/obra/superpowers`
- Installation rapide dans un environnement compatible :
  ```bash
  npx skills add obra/superpowers --skill superpowers
  ```
- Workflows obligatoires à respecter avant et pendant toute amélioration :
  1. **Brainstorming & Design (`superpowers:brainstorming`)** : clarifier l'objectif produit et les impacts UX avant de coder de nouvelles fonctionnalités.
  2. **Planification (`superpowers:writing-plans`)** : découper les évolutions en étapes courtes et vérifiables.
  3. **Tests & Vérification (`superpowers:test-driven-development`, `superpowers:verification-before-completion`)** : vérifier les routes API, les règles Firestore et le rendu mobile/desktop avant de valider un changement.
  4. **Débogage systématique (`superpowers:systematic-debugging`)** : diagnostiquer la cause racine avant de corriger.

## Architecture du Projet CVProBoost

- **Serveur** : `server.js` (Express sur le port `3000`, host `0.0.0.0`).
- **Base de données & Authentification** : Firebase Firestore + Google Auth (`firebase-applet-config.json`, `src/firebase.ts` compilé vers `assets/firebase-client.js`, règles dans `firestore.rules`, schéma dans `firebase-blueprint.json`).
- **Paiement** : OPTGateway (`optgateway.js`, `https://pay.optgateway.com`) via `OPTGATEWAY_KEY` et `OPTGATEWAY_WEBHOOK_SECRET` (webhook brut `POST /webhooks/optgateway` monté avant `express.json()`).
- **Pages vitrine & parcours client** :
  - `index-cvproboost.html` (servi sur `/` et `/index.html`)
  - `offres-cv.html` & `tarifs.html`
  - `comment-ca-marche.html`, `faq.html`, `a-propos.html`
  - `register.html` (Connexion Google & tableau de bord client Firestore)
  - `commande.html` -> `POST /api/payment/initiate` + Firestore `orders` -> OPTGateway -> `confirmation.html`
  - `questionnaire.html` -> Firestore `questionnaires`
- **Commandes** :
  - `npm install`
  - `npm run build` (compile `src/firebase.ts` vers `assets/firebase-client.js` et vérifie le serveur)
  - `npm run lint` (vérifie `firestore.rules` avec ESLint et la syntaxe serveur)
  - `npm run dev` (démarre `node server.js` sur le port 3000)
