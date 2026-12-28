# Deployment

CI runs on every branch push, including merges to main, and manual dispatch. Fork pull requests run tests without deployment. Same-repository pull requests use push CI to avoid duplicate tests.

The publish job depends on tests and starts only if all checks pass. The Ubuntu 24.04 runner is pinned for Playwright compatibility. Protocol, Python deployment-selection tests, reference vectors and browser tests must all succeed.

1. In Settings → Pages select GitHub Actions as the source.
2. In Settings → Environments → github-pages permit deployments from trusted branches, including feat/web-app and main.
3. Push or run CI manually for the desired branch.

The deployment job fetches current branch refs and selects only a commit with successful unit, reference and browser checks in the same branch's push/manual CI history. The triggering commit is eligible after its tests job succeeds. Other branches use the closest tested ancestor of their current head. Failed or untested branch tips are not published. Branches without any eligible commit are omitted. Deleted branches disappear on the next publication. A force-pushed-away commit is not eligible.

The combined artifact publishes main at the root and /main/ and other branches at normalized paths such as /feat-web-app/. previews.json maps paths to branches; revisions.json records exact deployed commit SHAs. Collisions fail instead of overwriting content. Publication jobs are serialized across the repository. All previews share a browser origin: publish only trusted branches.

The GitHub Pages environment may require administrative approval even after tests pass. Do not approve runs of superseded, ungated deployment workflows.

## Client caching and updates

Each published site has a version.json manifest containing its exact tested commit. All JavaScript modules and CSS are served from _build/<commit>/, so the browser cannot mix cached files from different revisions. Relative module imports remain within that release. On opening a cached HTML page, the bootstrap checks the manifest without using the browser cache and navigates once to a revision-specific URL if necessary.

Open tabs check the manifest every minute and when they regain focus. The Update available button preserves the pixel draft, closes the Bluetooth session, and reloads the same page/branch and section with the new revision. It is disabled during device operations. Reconnection is required after an update. GitHub Pages CDN propagation is outside the app's control; the new revision becomes available when the manifest and release assets are served.

## Retrying publication

Each deployment attempt uploads and deploys an artifact named `github-pages-<run-id>-<run-attempt>`. Re-running the failed publish job cannot select an older artifact with the default name. Browser screenshots are also named by attempt. The tests dependency and shared Pages deployment concurrency are unchanged.

## Shared preview dependencies

The publisher reads the selected tested revision's tracked `web/src/video-vendor.json`, not the triggering branch's application files. It prepares the allowlisted pinned video runtime from the publisher's own helper before stamping the revision. No code from a selected preview is executed to build dependencies, and npm lifecycle scripts are disabled. Unsupported package manifests fail publication instead of producing a broken site. This infrastructure must be present in every branch allowed to deploy; merge the publisher fix into main before depending on video previews, and update or disable legacy deployment branches. Old workflow runs must not be re-run after this migration. Branches without the manifest have no video dependencies in their release.
