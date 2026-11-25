# Vercel deployment

The Vercel project is `evo` in the `dajiaohuangdjh` scope. The public site
uses `/evo/`; the domain root redirects there. The current application opens
the paleomap and species tree. Original node, topic and guided-reading prose
is paused. GitHub Pages is a separate introduction only.

```sh
rtk proxy vercel link --project evo --scope dajiaohuangdjh
rtk proxy vercel deploy --prod --scope dajiaohuangdjh
```

Vercel receives only the deployment configuration, `package.json`, the artifact
descriptor and `scripts/deploy-static-artifact.mjs`. It downloads the public
site archive recorded in `deployment-artifact.json`, checks its exact byte
count and SHA-256, then extracts it. It checks the Web edition, dataset version
and source commit before publishing. Runtime payloads retain their original
bytes and integrity descriptors. Static document metadata uses the Vercel host.

Git-triggered Vercel deployments are disabled in `vercel.json`. Source and
documentation pushes must not accidentally republish an old artifact. Publish
the verified descriptor explicitly with the scoped CLI; the scope helper is
also included in the Vercel source allowlist.

This avoids uploading the authoring corpus, private research directories,
credentials or the full runtime as Vercel source files. It also avoids running
the scientific generators a second time on Vercel. No server functions or
paid build machine are required by this configuration.

When application code or canonical content changes, create one fresh
production output with `npm run build`. Package its public `dist/` contents
under an `evo/` archive prefix, publish the archive as a GitHub release asset,
and update the descriptor with the actual URL, bytes, SHA-256, source commit
and dataset version. Preserve the previous artifact; do not replace an
existing release asset with different bytes. Deploy again after those fields
match the new output.

The former [full reading publication](../archive/docs/full-reading-publication.md)
procedure is archived and does not authorize republishing the local corpus.
Current Turso drafts remain local. See [project scope](project-scope.md).

The current hosted `deployment.json` records the single verified release archive.
Compare the descriptor you intend to publish with that production record before
running the CLI. The older two-archive descriptor in Git remains a historical
input. When GitHub rejects an unauthenticated asset download, give only this build
a short-lived asset URL through `EVO_RELEASE_ASSET_URL` and keep the GitHub release
digest and byte count pinned. Previous GitHub Releases and Vercel deployments
serve as historical records.

The archive must contain generated public site files only. Local previews,
candidate/review folders and credentials are not deployment inputs. Verify the
production entry point, `/evo/release.json`, `/evo/data/current.json`, and actual
map/data requests after deploying; a successful upload alone is not acceptance.
