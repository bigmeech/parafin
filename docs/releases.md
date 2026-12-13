# Checks and releases

[Documentation index](README.md)

## Automatic checks

The **CI** workflow runs on pull requests and pushes to `main`. It checks formatting, lint, types, tests, and coverage on Node 22.18 and Node 24.

After those checks pass, it builds an npm package and installs it in a clean project. A small test imports the public entry points, runs the installed command, and checks that reports were created.

Coverage reports and the package file are attached to the workflow run for 14 days. Pull-request jobs have read-only repository permissions and do not publish packages.

## Preview a release

In GitHub, open **Actions → Release → Run workflow**. Choose `main` and leave **publish** unchecked.

This runs version validation, all CI checks, package installation checks, and an npm publication dry run. It does not publish a version, create a tag, or create a GitHub release. It can be used even if the current version was already published.

From the command line:

```sh
gh workflow run release.yml --ref main -f publish=false
```

## Publish a new version

Choose an unused version. The release workflow accepts stable versions such as `0.1.1`; prerelease versions are not supported yet.

1. Update the version in a development branch with `npm version patch --no-git-tag-version` (or `minor` / `major`). This updates both package files.
2. Commit the change and merge it into `main` after CI passes.
3. Pull the updated `main`, create the matching tag, and push it:

```sh
git switch main
git pull --ff-only
# Example: package.json must already contain version 0.1.1.
git tag v0.1.1
git push origin v0.1.1
```

Pushing a `v*` tag starts **Release**. The workflow checks that the commit belongs to `main`, the tag matches `package.json`, and the lockfile has the same version. It runs the complete checks again, then publishes the exact package file that passed the installation test.

After publication, it verifies the version in GitHub Packages and creates a GitHub release with generated notes and the package attached. It uses GitHub's built-in workflow token; no separate publishing token is needed.

Alternatively, run **Release** from `main` with **publish** checked after updating the version. This publishes that version and creates its tag through the GitHub release step. Choose either the tag route or the manual route for a version, not both.

## If something fails

If validation or tests fail, nothing is published. Fix the problem before retrying. Do not move a release tag to a different commit; choose a new version when a code change is needed.

Published versions cannot be overwritten. If publishing succeeds but creating the GitHub release fails, finish the release manually using the original commit and tested package artifact. Do not rerun publication of the same version. The old one-step publishing workflow has been replaced by this pipeline.

Adding these workflows does not enable branch protection. Repository administrators can require the CI checks before merging through GitHub's branch rules.
