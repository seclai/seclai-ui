# seclai-ui

A pnpm workspace that publishes `@seclai/handlers` (server handlers over
`@seclai/sdk`) and `@seclai/react` (components and hooks that talk to those
handlers), with a demo app in `starters/playground`.

## Commands

Run from the repo root, in this order (CI's): `pnpm install`, `pnpm build`,
`pnpm typecheck`, `pnpm test`. The playground's typecheck reads the packages' built
types, and `packages/*/test/package.test.ts` checks the built `dist` (locally it is
skipped until there is one).

## Review rules

`.claude/skills/seclai-review-triage/` is vendored with `git subtree`. Don't edit
it here: the next sync overwrites it. Its rules apply to every change in this repo,
whether you are writing it or reviewing it:

@.claude/skills/seclai-review-triage/rules.md

What settles a claim here:

- **SDK behaviour:** the installed `@seclai/sdk` in
  `packages/handlers/node_modules/@seclai/sdk`, meaning its `dist/index.d.ts` and its
  `CHANGELOG.md`, which says what each release changed and from which API version.
- **Released behaviour:** the last release tag (`git tag --sort=-creatordate`).
- **What the browser and the handlers agree on:** `packages/react/src/types.ts`
  and the handlers' README. `@seclai/react` doesn't import `@seclai/handlers` or
  `@seclai/sdk`.

This repo has no `CHANGELOG.md`. CI sets the version when it publishes, so the
changes a release makes go in the PR description.

## Git

Never commit or push. The user does it.
