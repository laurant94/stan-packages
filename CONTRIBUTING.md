# Contribuer et publier

> [English version](CONTRIBUTING.en.md)

## Règles de développement

- Code, identifiants et commentaires en anglais ; documentation en français (`README.md`) et en anglais
  (`README.en.md`). On écrit « IMF », jamais « SFD ».
- Source de vérité : `docs/api_externe.md` du SIG (et le code qu'il cite). **N'inventez aucune route, aucun champ,
  aucun comportement** : en cas de doute, lisez le code du SIG.
- Toute évolution de l'API touche **les deux SDK** : mettez d'abord à jour `spec/fixtures`, puis les deux suites de
  tests, qui lisent les mêmes fichiers (mêmes concepts, mêmes noms, mêmes valeurs de `kind`).
- Aucune donnée réelle ni secret dans le dépôt (client fictif « KOFFI Ama », `+22900000000`, `boutique.example`).
  Les vecteurs cryptographiques se régénèrent par `node spec/tools/generate-vectors.mjs` (clé et secret **de test**).
- Lancez les suites **une à la fois** (machines à mémoire limitée) :

```bash
cd credit-commerce-php && vendor/bin/phpunit && vendor/bin/phpstan analyse   # PHP 8.1 ET 8.4
cd credit-commerce-js && npm run typecheck && npm test && npm pack --dry-run
cd credit-commerce-widget && npm run typecheck && npm test && npm run build
```

## Versions et étiquettes

- [SemVer](https://semver.org/lang/fr/) **par paquet**, `CHANGELOG.md` de chaque paquet tenu à jour.
- Une étiquette **préfixée par paquet** dans ce dépôt :
  `php-v0.1.0`, `js-v0.1.0`, `widget-v0.1.0`. Les versions des paquets sont indépendantes.
- Avant d'étiqueter : suites vertes, version mise à jour (`package.json` ; `Version::VERSION` en PHP ;
  `src/version.ts` en Node), section du `CHANGELOG.md` datée.

## Publication npm (SDK Node et widget)

npm accepte un sous-dossier : la publication se fait depuis chaque dossier.

```bash
cd credit-commerce-js   && npm ci && npm test && npm publish --access public --provenance
cd credit-commerce-widget && npm ci && npm test && npm run build && npm publish --access public --provenance
```

Prérequis : organisation npm `@stan-financial`, compte avec double authentification, jeton d'automatisation stocké
comme secret de la CI (`NPM_TOKEN`) ; `--provenance` exige une publication depuis GitHub Actions. Recommandé : un
workflow déclenché par les étiquettes `js-v*` et `widget-v*`.

## Publication Packagist (SDK PHP) : le problème du dépôt unique

Packagist lit le **`composer.json` à la racine** du dépôt et crée une version par **étiquette** du dépôt. Ce dépôt
unique (« monorepo ») pose donc trois problèmes :

1. le `composer.json` du SDK est dans `credit-commerce-php/`, pas à la racine ;
2. les étiquettes sont préfixées (`php-v0.1.0`) : Packagist attend `v0.1.0` / `0.1.0` et verrait aussi les étiquettes
   des paquets JavaScript ;
3. l'archive téléchargée par Composer contiendrait tout le dépôt (JavaScript, jeux d'essai…).

Options étudiées :

| Option | Avantages | Inconvénients |
|---|---|---|
| **A. Dépôt miroir en lecture seule** (`laurant94/stan-credit-commerce-php`) alimenté par découpage du sous-dossier (`splitsh/lite`, action `symplify/monorepo-split-github-action` ou `danharrin/monorepo-split-github-action`) à chaque étiquette `php-v*`, qui pousse l'étiquette `v*` sur le miroir | pratique standard (Symfony, Laravel) ; archive minimale ; étiquettes SemVer propres ; Packagist inchangé | un second dépôt à créer ; jeton d'écriture dans la CI ; les issues et demandes de fusion restent dans le monorepo (le miroir l'indique) |
| B. `composer.json` racine pointant vers `credit-commerce-php/src` | aucun dépôt supplémentaire | étiquettes partagées avec npm, archive volumineuse (sauf `archive.exclude` / `export-ignore` fragiles), confusion pour les contributeurs : **déconseillé** |
| C. Dépôts séparés dès maintenant | simple pour Packagist | perte de l'alignement PHP/JS par les jeux d'essai communs |
| D. Dépôt Composer privé (Private Packagist, Satis) de type `path`/`vcs` avec sous-dossier | possible pour un usage interne | pas de publication publique sur packagist.org |

**Recommandation : option A (miroir en lecture seule par découpage).** Le monorepo reste la source (tests communs avec
`spec/`) ; la CI lance les tests PHP 8.1 et 8.4 **dans le monorepo**, puis découpe `credit-commerce-php/` vers le miroir
et y pousse `v0.1.0` ; Packagist surveille le miroir (crochet GitHub). Le fichier `credit-commerce-php/.gitattributes`
exclut déjà les tests et outils de l'archive.

Attention : les tests du SDK PHP lisent `../spec/fixtures` ; ils ne tournent donc pas dans le miroir (c'est voulu :
le miroir ne reçoit que du code déjà testé).

## Étapes de la première publication (à faire approuver)

1. Créer le dépôt GitHub `laurant94/stan-packages` (public) et pousser `main`.
2. Créer le miroir `laurant94/stan-credit-commerce-php` (vide, public) et le workflow de découpage.
3. Créer l'organisation npm `@stan-financial` et le secret `NPM_TOKEN` ; compte Packagist relié au miroir.
4. Étiqueter `php-v0.1.0`, `js-v0.1.0`, `widget-v0.1.0` ; vérifier les pages Packagist et npm.
