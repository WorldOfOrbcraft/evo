# Current frontend architecture

The [project scope](project-scope.md) and `config/site.json` define current delivery.

## Public application

React, TypeScript and Vite produce a hash-routed application under `/evo/` on Vercel. The full-screen paleomap and species-tree views are its primary entry points. Time, map camera, projection and selected material remain distinct state. Node-map requests require reliable source classification and exact model/frame provenance; see [node-map query](node-map-query.md).

Wikipedia windows show original-article links and matching status, not summaries or mirrored articles. Current node, story and guided-reading prose is paused publicly. Source and method information and applicable research tools remain within the dashboard rather than becoming duplicate sites. Older routes may show a retirement notice; they are not evidence that the former reader is available.

The application still has frozen scientific build inputs and release-pinned static runtime manifests. A closed screen is not proof that its data has no build or source dependency. Large scientific inputs do not belong in the Vite module graph or PWA precache. Hashes identify stored bytes; model results, observations and classification hypotheses retain separate meanings.

## GitHub Pages

`pages/` retains the bilingual introduction, template and legacy-worker helper. Its standalone generator writes `dist-pages/` and reports its file count and size. The Pages publishing workflow is disabled. See [publication scope](project-scope.md).

## Native and local authoring

Android and iOS retain Capacitor projects and their explicit platform adapters. Their release status and offline-data scope require separate native verification. Web work does not automatically produce or certify native installations.

Current scientific drafts are saved through the local embedded Turso service; see [local authoring](local-turso-authoring.md). File-based source content and the earlier database platform remain preserved migration/build inputs. There is no automatic publication of local drafts, and historical database publication proposals must not be described as deployed services.

## Deployment

Vercel builds the verified archive selected for manual production deployment. The [deployment procedure](vercel-deployment.md) owns the source allowlist and artifact contract. See [repository structure](repository-structure.md) for local development inputs.
