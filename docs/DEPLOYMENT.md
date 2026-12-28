# Deployment

The Pages workflow runs on pushes (including merge commits) and manual dispatch, not pull_request events. Only branches in this repository are published. PR tests run on pull requests only.

1. In Settings → Pages select GitHub Actions as the source.
2. In Settings → Environments → github-pages permit deployments from trusted branches, including feat/web-app and main. The workflow attempts automatic Pages enablement where permissions allow.
3. Push or rerun Publish Pages.

The deployment job fetches current branch refs, archives each web/ tree, checks JavaScript syntax and assembles one Pages artifact. main is published at the root and /main/. Other branches use lowercase paths with punctuation/slashes normalized to hyphens. Collisions fail the workflow. Deleted branches disappear on the next publication. No generated site branch or force push is required.

The Pages concurrency group serializes publications; rebuilding from current refs means a superseded pending job does not lose its preview. Preview and production URLs share one origin and therefore browser permissions/storage. Publish only trusted branches; preview paths are not a security boundary. Fork PRs do not deploy.

If enablement or environment policy fails, repository administrators must configure Pages manually.
