# Hall 40 — simulateur IELTS Academic

Application locale : React + TypeScript + Vite + Tailwind, sauvegarde dans IndexedDB,
petit serveur Node pour la correction IA (Writing, Speaking).

## Commandes

| Commande | Rôle |
|---|---|
| `npm run dev` | Lance l'application (http://localhost:5173) **et** le serveur de correction |
| `npm run dev:web` | Lance seulement l'application |
| `npm run server` | Lance seulement le serveur de correction (lit `.env`) |
| `npm test` | Tests automatiques (bandes, arrondis, correction, chronomètre, historique…) |
| `npm run build` | Vérification des types et build de production |
| `npm run import -- --cambridge sources --audio-dir sources/L` | Importe les PDF Cambridge en brouillons |
| `npm run validate:content` | Vérifie tous les tests de `content/tests` |
| `npm run explain -- --id cam19-t1` | Fait rédiger par l'IA les explications (FR + EN) des questions Listening et Reading d'un test (`--all` pour tous, `--section reading`, `--force` pour réécrire les explications IA) |

Ajouter `--explain` à `npm run import` rédige les explications juste après l'import.
Les explications IA sont marquées comme telles, l'épreuve repasse en brouillon pour relecture,
et un doute de l'IA sur une réponse officielle devient un problème à vérifier (la réponse n'est jamais modifiée).

Import d'un test isolé :
`npm run import -- --id mon-test --title "Mon test" --reading R.pdf --listening L.pdf --writing W.pdf --speaking S.pdf --audio-dir dossier-audio`

## Correction IA

Copier `.env.example` en `.env` et renseigner `ANTHROPIC_API_KEY` (ou utiliser `ant auth login`).
Sans clé, ou si l'IA échoue, la réponse est conservée et l'auto-évaluation avec la grille est proposée.
Les bandes affichées sont des estimations, pas des scores IELTS officiels.

## Prononciation (Speaking)

Claude ne reçoit pas d'audio : la prononciation est mesurée sur les enregistrements par
**Azure AI Speech** (Pronunciation Assessment). Renseigner `AZURE_SPEECH_KEY` et
`AZURE_SPEECH_ENDPOINT` (ou `AZURE_SPEECH_REGION`) dans `.env`. Les enregistrements sont convertis
en WAV 16 kHz dans le navigateur, découpés en morceaux de 25 s au plus, puis envoyés à Azure par le serveur.
La note Azure (0–100) est convertie en band avec une table approximative, affichée sur la page de résultat.
Sans Azure, la prononciation reste « non évaluée » et la band Speaking est estimée sur 3 critères.

## Ajouter un test

1. Importer les PDF (commande ci-dessus) : chaque épreuve devient un brouillon dans `content/tests/<id>/`.
2. Ouvrir **Content review** (`npm run dev`), corriger ce qui est signalé, puis publier chaque épreuve.
   Rien n'est inventé : une réponse ou une question absente du PDF est signalée et bloque la publication.

## Données

- `sources/` (PDF, audio) et `content/tests/*` (contenus importés) restent locaux : ils sont exclus de git.
- Les tentatives, réponses et enregistrements Speaking sont stockés dans le navigateur (IndexedDB).

## Déploiement Vercel

`vercel.json` lance `npm run build:vercel`, qui produit le site statique et une fonction `/api` (correction IA, prononciation).
Le site en ligne ne contient que les tests présents dans le dépôt (le test `sample`).

Variables d'environnement à définir dans le projet Vercel (Settings → Environment Variables) :

- `ANTHROPIC_API_KEY` (correction Writing et Speaking), `AI_MODEL` facultatif ;
- `AZURE_SPEECH_KEY`, `AZURE_SPEECH_REGION` ou `AZURE_SPEECH_ENDPOINT`, `AZURE_SPEECH_LOCALE` (prononciation) ;
- `API_MAX_DURATION` facultatif (durée maximale de la fonction en secondes, 60 par défaut).
