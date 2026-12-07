# Spécification de Sécurité Firestore — CVProBoost

## 1. Invariants de Données
- Aucun document utilisateur, commande ou questionnaire ne peut être lu ou créé par un utilisateur non authentifié ou dont l'e-mail n'est pas vérifié (`request.auth.token.email_verified == true`).
- L'utilisateur ne peut créer ou consulter que des documents dont `userId == request.auth.uid` (sauf l'administrateur vérifié).
- Le rôle initial d'un utilisateur est verrouillé sur `'client'` à la création (`users/{userId}`).
- Les informations personnelles sensibles (`email`, `phone`) sont isolées dans `/users/{userId}/private/{docId}` ou strictement restreintes au propriétaire et à l'administrateur dans `/questionnaires/{questionnaireId}`.
- Les horodatages `createdAt` et `updatedAt` doivent correspondre à `request.time` ; `createdAt` et `userId` sont immuables après création.
- Une commande dont le statut atteint `'COMPLETED'` est verrouillée contre toute modification client (seul l'administrateur vérifié peut intervenir).

## 2. Les 12 Charges Utiles Malveillantes ("Dirty Dozen")
1. **Usurpation d'identité (`create` /orders)** : `{ "userId": "autre-uid", "reference": "INF-1", "service": "optimisation-cv", "customerName": "Test", "amount": 15000, "currency": "CDF", "status": "PENDING" }` -> `PERMISSION_DENIED`.
2. **Élévation de privilèges (`create` /users/{uid})** : `{ "uid": "<uid>", "displayName": "Hacker", "role": "admin", "createdAt": "<time>" }` -> `PERMISSION_DENIED`.
3. **Champ fantôme ("Shadow Update" sur /orders)** : ajout de `"isAdminApproved": true` -> rejeté par `keys().hasOnly(...)`.
4. **Falsification d'horodatage (`create` /orders)** : `"createdAt": "2020-01-01T00:00:00Z"` -> rejeté par `createdAt == request.time`.
5. **Poison d'ID de document** : `orders/` avec ID de 1500 caractères ou caractères spéciaux -> rejeté par `isValidId(orderId)`.
6. **Contournement d'état terminal (`update` /orders)** : passer de `'COMPLETED'` à `'PENDING'` ou modifier le montant après complétion -> rejeté.
7. **Fuite PII (`get` /users/{autreUid}/private/info)** : lecture par un autre utilisateur connecté -> `PERMISSION_DENIED`.
8. **Scraping de liste (`list` /orders ou /questionnaires)** : requête non filtrée par `userId == request.auth.uid` -> `PERMISSION_DENIED`.
9. **E-mail non vérifié (`create` /questionnaires)** : `request.auth.token.email_verified == false` -> `PERMISSION_DENIED`.
10. **Injection de type / taille excessive** : `parcours` de 50 000 caractères ou `amount: "15000"` (string au lieu de number) -> `PERMISSION_DENIED`.
11. **Mutation de champ immuable (`update` /orders)** : changement de `userId` ou `reference` ou `createdAt` -> `PERMISSION_DENIED`.
12. **Écriture sur chemin non prévu (`/unknown/doc`)** : bloqué par le bloc catch-all `match /{document=**} { allow read, write: if false; }`.
