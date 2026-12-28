# Deployment

CI runs on every branch push, including merges to main, and manual dispatch. Fork pull requests run tests without deployment. Same-repository pull requests use push CI to avoid duplicate tests.

The publish job depends on tests and starts only if all checks pass. The Ubuntu 24.04 runner is pinned for Playwright compatibility. Protocol, Python deployment-selection tests, reference vectors and browser tests must all succeed.

1. In Settings → Pages select GitHub Actions as the source.
2. In Settings → Environments → github-pages permit deployments from trusted branches, including feat/web-app and main.
3. Push or run CI manually for the desired branch.

The deployment job fetches current branch refs and selects only a commit with successful unit, reference and browser checks in the same branch's push/manual CI history. The triggering commit is eligible after its tests job succeeds. Other branches use the closest tested ancestor of their current head. Failed or untested branch tips are not published. Branches without any eligible commit are omitted. Deleted branches disappear on the next publication. A force-pushed-away commit is not eligible.

The combined artifact publishes main at the root and /main/ and other branches at normalized paths such as /feat-web-app/. previews.json maps paths to branches; revisions.json records exact deployed commit SHAs. Collisions fail instead of overwriting content. Publication jobs are serialized across the repository. All previews share a browser origin: publish only trusted branches.

The GitHub Pages environment may require administrative approval even after tests pass. Do not approve runs of superseded, ungated deployment workflows.
