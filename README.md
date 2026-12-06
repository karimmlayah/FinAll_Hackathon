# MIZEN · ميزان

**Du carnet de caisse à l’inventaire d’atelier, une application financière pour les artisans tunisiens.**

Combien reste-t-il après les dépenses du mois ? Combien vaut une scie dont on a perdu la facture ? MIZEN réunit ces deux perspectives. L’artisan suit son activité en dinars tunisiens (TND), photographie son matériel et examine les annonces qui peuvent justifier une estimation. L’interface du prototype FinAll Hackathon est disponible en français et en arabe.

## Découvrir le prototype

| Parcours | Ce que l’on peut essayer |
| --- | --- |
| **Suivre la caisse** | Ouvrir le compte de démonstration, consulter les encaissements et dépenses, explorer les écrans de paiement et de réception du portefeuille simulé. |
| **Tester la solidité de l’activité** | Faire varier les ventes, le coût des matières ou les mensualités dans le stress test. Observer la trésorerie restante et la capacité à couvrir les remboursements. |
| **Présenter son activité** | Consulter le score, les conseils et le passeport financier. Sur mobile, le passeport utilise les fonctions d’export PDF et de partage. |
| **Inventorier un atelier** | Photographier ou importer une image, vérifier les équipements détectés, rechercher des offres comparables et enregistrer les actifs dans le patrimoine du compte. |

Le portefeuille, le score et la connexion par code utilisent des données ou services de démonstration. Le parcours patrimoine communique avec une API Python et peut interroger des fournisseurs externes avec les clés configurées sur le serveur.

## De la photo à l’estimation

1. **Identifier.** L’application transmet les images à l’API. Le service de vision propose une fiche par équipement, avec son nom, sa catégorie, sa marque ou son modèle lorsque l’image le permet.
2. **Confirmer.** L’artisan examine le recadrage, corrige l’identification et vérifie la quantité. Une référence de modèle lisible aide à distinguer deux machines d’apparence similaire.
3. **Comparer.** Le serveur recherche des annonces, extrait les prix et examine la devise, les caractéristiques et l’état du matériel. Le suivi par équipement permet de consulter l’avancement et de relancer une recherche.
4. **Valoriser.** Le moteur déterministe traite les offres retenues et distingue les références de prix neuf des éléments qui justifient une valeur actuelle. Lorsque les preuves sont insuffisantes, la valeur peut rester indéterminée.
5. **Conserver.** L’artisan enregistre les fiches dans son patrimoine et peut ensuite modifier un actif ou consulter son historique.

**Un exemple du dépôt.** Lors d’une recherche rejouée sur 11 équipements de menuiserie déjà identifiés, le moteur a produit deux références de prix et aucune valeur actuelle retenue. Pour la scie à onglets Makita, une annonce Bosch a été écartée malgré la correspondance du type de machine. Le rapport permet de suivre les requêtes, les annonces et les motifs de rejet. [Consulter le cas de l’atelier](backend/benchmarks/workshop.md)

## Architecture

```mermaid
flowchart TD
    UI["Écrans Expo Router · React Native / Web"]
    UI --> Finance["État financier · Zustand"]
    Finance --> Mock["Services et données de démonstration"]
    Finance --> Local["Persistance locale · AsyncStorage"]
    UI --> Client["Client patrimoine · TypeScript"]
    Client -->|HTTP et JSON| API["FastAPI · validation Pydantic"]
    API --> Vision["Identification et recadrage"]
    Vision --> Models["Groq / Gemini"]
    Vision --> Media["Images de session sur disque"]
    API --> Search["Recherche et extraction des prix"]
    Search --> Sources["Tavily / SerpAPI et pages marchandes"]
    Search --> Cache["Cache de marché · SQLite"]
    API --> Estimate["Valorisation déterministe en TND"]
    API --> Inventory["Patrimoine par compte"]
    Inventory --> DB["Inventaire et historique · SQLite"]
```

| Point d’entrée | Rôle |
| --- | --- |
| [app/](app/) | Routes Expo Router, navigation, portefeuille, passeport, stress test et écrans du patrimoine. |
| [src/stores/](src/stores/) et [src/services/](src/services/) | État client, simulations financières et appels HTTP vers l’API. |
| [src/locales/](src/locales/) et [src/components/](src/components/) | Traductions, composants d’interface et graphiques. |
| [backend/main.py](backend/main.py) et [backend/routes/](backend/routes/) | Application FastAPI et points d’entrée HTTP. |
| [backend/models/](backend/models/) et [backend/services/](backend/services/) | Schémas de données, vision, recherche, sélection des offres, calculs et stockage. |
| [backend/tests/](backend/tests/) et [backend/benchmarks/](backend/benchmarks/) | Tests automatisés et résultats détaillés du cas de menuiserie. |

## Lancer le projet en local

Prévoir Git, npm, Node.js 22.13 ou ultérieur dans la branche 22.x, et Python 3.11 pour l’API. Les commandes suivantes utilisent deux terminaux à partir du même dépôt.

```sh
git clone https://github.com/karimmlayah/FinAll_Hackathon.git
cd FinAll_Hackathon
```

### Terminal 1 · API

Sous Windows PowerShell, depuis la racine du dépôt :

```powershell
cd backend
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn main:app --host 0.0.0.0 --port 8280
```

Sous macOS ou Linux :

```sh
cd backend
python3.11 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python -m uvicorn main:app --host 0.0.0.0 --port 8280
```

Le port **8280** correspond à l’adresse attendue par le client Expo. Vérifier que le serveur répond avec [le contrôle de santé](http://localhost:8280/health), puis ouvrir [la documentation interactive de l’API](http://localhost:8280/docs).

### Terminal 2 · Application

Depuis la racine du dépôt :

```sh
npm ci
npm run web
```

Ouvrir l’adresse affichée par Expo et choisir le **compte de démonstration**. Pour utiliser le lanceur Expo sur mobile, exécuter `npm start`. Les scripts `npm run android` et `npm run ios` ciblent respectivement Android et le simulateur iOS sur macOS.

### Configurer la vision et la recherche

Créer `backend/.env` et y renseigner les fournisseurs disponibles. L’API peut démarrer sans clé. Pour essayer le parcours complet sur ses propres photos, configurer un fournisseur de vision et un fournisseur de recherche, puis redémarrer l’API.

| Variable côté serveur | Usage |
| --- | --- |
| `GEMINI_API_KEY` ou `GROQ_API_KEY` | Identification visuelle et traitements de texte selon le fournisseur. |
| `TAVILY_API_KEY` ou `SERPAPI_API_KEY` | Recherche d’annonces et de pages produit. |
| `DEFAULT_VISION_PROVIDER` | Sélection du fournisseur de vision. La valeur par défaut est `auto`. |

Les fichiers `.env` sont ignorés par Git. Les modèles, délais d’attente et limites de concurrence sont définis dans [la configuration serveur](backend/config.py).

**Sur un téléphone physique**, connecter le téléphone et l’ordinateur au même réseau. Dans un fichier `.env` à la **racine du dépôt**, définir `EXPO_PUBLIC_MIZEN_API_URL=http://192.168.1.20:8280` en remplaçant l’IP d’exemple par celle de l’ordinateur, puis relancer Expo. Le navigateur et le simulateur iOS utilisent `localhost:8280` par défaut. L’émulateur Android utilise `10.0.2.2:8280`.

## Repères API

| Domaine | Routes principales |
| --- | --- |
| État du serveur et des fournisseurs | `GET /health`, `GET /providers/status`, `POST /providers/test` |
| Session de démonstration | `POST /auth/session` |
| Identification | `POST /assets/detect`, `POST /assets/crop`, `POST /assets/refine` |
| Recherche de marché | `POST /assets/search`, `POST /assets/search/jobs`, `GET /assets/search/jobs/{job_id}` |
| Estimation et export | `POST /assets/estimate`, `POST /assets/estimate/batch`, `POST /inventory/export` |
| Inventaire du compte | `GET /patrimony/assets`, `POST /patrimony/assets/batch`, `PATCH` ou `DELETE /patrimony/assets/{asset_id}`, `GET /patrimony/assets/{asset_id}/history` |

Pour appeler les routes de patrimoine dans un client HTTP, transmettre le jeton de session dans l’en-tête `Authorization: Bearer <token>`. Les schémas de requête et de réponse sont consultables dans Swagger sur `/docs`.

## Vérifier une installation

| Vérification | Commande ou résultat attendu |
| --- | --- |
| Code TypeScript | À la racine, lancer `npx tsc --noEmit`, puis `npm run lint`. |
| Tests Python | Depuis `backend/`, lancer `.\.venv\Scripts\python.exe -m pytest -q` sous Windows ou `.venv/bin/python -m pytest -q` sous macOS/Linux. La suite couvre notamment les doublons, les devises, la séparation neuf/occasion et les offres insuffisantes. |
| API inaccessible sur téléphone | Ouvrir `http://<IP-du-PC>:8280/health` depuis le navigateur du téléphone. Si la page répond, vérifier ensuite l’URL publique configurée dans Expo. |
| API accessible, fournisseur indisponible | Consulter `/providers/status`, puis tester le fournisseur concerné via `/providers/test` dans Swagger. |
