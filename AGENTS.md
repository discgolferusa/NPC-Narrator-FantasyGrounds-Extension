# NPC Narrator Fantasy Grounds Extension — agent instructions

This repo is the Fantasy Grounds Unity client for NPC Narrator. It talks to `NPC-Yaml-Editor-CSharp` only.

## Required workflow

1. Branch off latest `main` before any code changes.
2. Commit on the feature branch when implementation is complete.
3. `git push -u origin HEAD` immediately after every commit.
4. Open a PR to `main` when work is ready for review.
5. For pairing/session/GET adapter changes, update the paired yaml-editor repo and cross-link PRs.

## Testing (required)

New or changed product behavior must include unit tests and functional/integration tests in the same PR. Run `npm test` before push.

Fantasy Grounds-related changes must keep Layer 2 talking to the sibling Yaml Editor. See `.cursor/rules/fantasygrounds-harness-required.mdc`.
