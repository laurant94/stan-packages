# Contributing and releasing

> [Version française](CONTRIBUTING.md)

## Development rules

- Code, identifiers and comments in English; docs in French (`README.md`) and English (`README.en.md`). Write « IMF »,
  never « SFD ».
- Source of truth: `docs/api_externe.md` of the SIG and the code it references. **Never invent a route, field or
  behaviour.**
- Any API change touches **both SDKs**: update `spec/fixtures` first, then both test suites (same concepts, names and
  `kind` values).
- No real data or secret in the repository. Crypto vectors are regenerated with `node spec/tools/generate-vectors.mjs`
  (test key and secret).
- Run the suites **one at a time** (PHP 8.1 and 8.4; Node; widget).

## Versions and tags

SemVer **per package**, one `CHANGELOG.md` per package, **package-prefixed tags** in this repository: `php-v0.1.0`,
`js-v0.1.0`, `widget-v0.1.0`. Before tagging: green suites, bumped versions (`package.json`, `Version::VERSION`,
`src/version.ts`), dated changelog section.

## npm (Node SDK and widget)

npm publishes from a sub-folder: `npm publish --access public --provenance` in `credit-commerce-js/` and
`credit-commerce-widget/` (after `npm test` / `npm run build`), ideally from a GitHub Actions workflow triggered by the
`js-v*` and `widget-v*` tags, with an `NPM_TOKEN` secret and the `@stan-financial` npm organisation (2FA).

## Packagist (PHP SDK): the monorepo problem

Packagist reads the **root `composer.json`** and creates one version per **repository tag**. Here the PHP
`composer.json` lives in `credit-commerce-php/`, tags are prefixed (`php-v0.1.0`) and shared with the JS packages, and
the Composer archive would contain the whole repository.

| Option | Pros | Cons |
|---|---|---|
| **A. Read-only split mirror** (`laurant94/stan-credit-commerce-php`) fed by a sub-tree split (`splitsh/lite`, `symplify/monorepo-split-github-action` or `danharrin/monorepo-split-github-action`) on each `php-v*` tag, pushing `v*` to the mirror | standard practice (Symfony, Laravel); minimal archive; clean SemVer tags | one more repository; a write token in CI; issues/PRs stay in the monorepo |
| B. Root `composer.json` pointing to `credit-commerce-php/src` | no extra repository | tags shared with npm, large archive, confusing: **not recommended** |
| C. Separate repositories right away | simple for Packagist | loses the PHP/JS alignment through the shared fixtures |
| D. Private Composer repository (Private Packagist, Satis) | fine for internal use | no public packagist.org release |

**Recommendation: option A (read-only split mirror).** The monorepo stays the source (shared `spec/` tests); CI runs
the PHP 8.1 and 8.4 tests **in the monorepo**, then splits `credit-commerce-php/` to the mirror and pushes `v0.1.0`;
Packagist watches the mirror. `credit-commerce-php/.gitattributes` already excludes tests and tooling from the archive.
The PHP tests read `../spec/fixtures`, so they do not run in the mirror (by design).

## First release steps (to be approved)

1. Create the public GitHub repository `laurant94/stan-packages` and push `main`.
2. Create the mirror `laurant94/stan-credit-commerce-php` and the split workflow.
3. Create the `@stan-financial` npm organisation and the `NPM_TOKEN` secret; link Packagist to the mirror.
4. Tag `php-v0.1.0`, `js-v0.1.0`, `widget-v0.1.0`; check the Packagist and npm pages.
