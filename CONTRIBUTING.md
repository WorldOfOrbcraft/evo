# Contributing to Evo Atlas

Follow the [current project scope](docs/project-scope.md). The interactive application is on Vercel. GitHub Pages is an introduction, not a second application or reading collection.

## Choose a contribution

- Application changes: preserve map/time/tree state, keyboard and touch access, explicit loading and unknown states.
- Wikipedia links: retain exact identity evidence, candidates, source versions and manifest integrity. Do not request or publish summaries.
- Fossil maps: retain recorded IDs, age intervals, classification source and exact reconstruction model/frame. Never substitute modern coordinates for missing reconstructed positions.
- Scientific drafts: use [local Turso authoring](docs/local-turso-authoring.md), the [node standard](docs/node-presentation-standard.md) and [template](docs/templates/node-presentation.md). Draft acceptance does not publish prose.
- Source or rights corrections: provide the affected identifier, source version, page or record, correction and supporting source. Do not attach material without redistribution rights.

## Checks

Use Bun 1.4 (Capacitor and the Vercel functions still need Node.js 22+) and install dependencies with `rtk bun install --frozen-lockfile`. Run `rtk bun run typecheck` for TypeScript changes and `rtk bun run build` to build the application from its frozen inputs. Use the relevant import and data validation commands when changing a scientific source.

Preserve original source bytes and hashes. Existing data and content still used by generators remain dependencies even if a navigation entry has been retired.

## Publication

Follow [upload boundaries](docs/project-scope.md) and [Vercel deployment](docs/vercel-deployment.md). Vercel source upload is constrained by `.vercelignore`; runtime archives must be verified and bound to the actual source revision. Do not publish local databases, credentials, logs, research workspaces or the repository archive.

This reorganization does not remove old GitHub Releases or Vercel deployments. Remote cleanup beyond current Git files and website delivery needs separate authorization.
