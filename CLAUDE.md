# CLAUDE.md

Ce projet suit par défaut les skills et bonnes pratiques de **obra/superpowers** (`https://github.com/obra/superpowers`).

Avant toute modification significative :
- Appliquer les principes `using-superpowers`, `brainstorming`, `systematic-debugging` et `verification-before-completion` issus de `https://github.com/obra/superpowers`.
- Conserver les variables sensibles (`MONGODB_URI`, `GOFRESH_MERCHANT_ID`, `GOFRESH_MERCHANT_SECRET`) uniquement dans `.env` (voir `.env.example`), jamais en dur dans le code.
- Vérifier toutes les pages HTML et routes Express (`npm run dev` sur `0.0.0.0:3000`) après chaque modification.

Voir `AGENTS.md` pour l'architecture complète du projet CVProBoost.
