# Copilot instructions for gh-sleeper-finder

## Build and validation

This is a pnpm-managed TypeScript ESM CLI requiring Node.js 18 or newer. CI runs on Node 18, 20, 22, and 24.

```bash
pnpm install
pnpm run dev check torvalds
pnpm run type-check
pnpm run build
node dist/index.js --help
pnpm run clean
```

`pnpm run build` runs `tsc` and emits JavaScript, declarations, source maps, and declaration maps to `dist/`. CI validates type-checking, the build, the presence of `dist/index.js`, and the built CLI's `--help` command.

No test runner, single-test command, or lint script is configured. For a narrow check, run `pnpm run type-check`; after CLI or build changes, also run `pnpm run build && node dist/index.js --help`. Commands that call GitHub require `GITHUB_TOKEN` in `.env` or a `--token` option.

## Architecture

The request path crosses four layers:

1. `src/index.ts` defines the Commander commands (`check`, `batch`, `org`, and `rate-limit`), converts string options to numbers, creates terminal spinners, and formats results.
2. `InactiveUserChecker` in `src/checker.ts` orchestrates single-user, batch, team, organization, and multi-repository checks.
3. `GitHubAPIClient` in `src/api.ts` isolates Octokit REST calls and maps GitHub responses to the local types in `src/types.ts`.
4. `ActivityAnalyzer` in `src/analyzer.ts` combines API results and date helpers from `src/utils.ts` into `InactiveUserResult` values.

`src/index.ts` is both the executable entry point and the package export surface: it re-exports the checker, API client, analyzer, utilities, and types. Keep CLI behavior and exported APIs aligned when changing shared functionality.

There are three activity modes:

- Global checks inspect up to 100 recent public user events and use the first event as the latest activity.
- Single-repository checks combine commits and pull requests authored by the user, non-PR issues created by the user, and PR reviews submitted by the user with the `APPROVED` state.
- Multi-repository organization checks inspect repositories sequentially for each user and consider activity in any requested repository sufficient; the final date is the newest date across all repositories.

Organization and team listings are paginated, then each member is hydrated with a separate user-detail request. User batches run in fixed-size concurrent chunks via `Promise.allSettled`, pause one second between chunks, log individual failures, and return only successful results. API-call count and rate-limit impact therefore matter when changing batch, organization, or repository analysis.

## Repository conventions

- Source is strict TypeScript targeting ES2022 with `moduleResolution: "bundler"`. Local imports in `.ts` files use explicit `.js` extensions because the emitted package is ESM.
- Shared GitHub/result shapes belong in `src/types.ts`; date comparison and display helpers belong in `src/utils.ts`.
- Repository inputs use `owner/repo`; `--repos` is a comma-separated list parsed by the CLI.
- The inactivity boundary is strict: activity is inactive when `daysSinceLastActivity > daysThreshold`, not when equal. No global events, no repository contributions, or no multi-repository activity also means inactive.
- Repository activity stores counts and separate last commit, PR, issue, and approval dates, then derives `lastActivityDate` with `getMostRecentDate()`. Preserve all of these fields when extending result handling.
- Org `--repos` mode takes precedence over the singular `--repo` mode in `checkOrgMembers()`.
- Public events and repository activity requests use a maximum page size of 100 but are not paginated. Pull requests are searched by repository and author, and approvals are collected from up to 100 reviewed pull requests. Do not describe their counts as complete history.
- Repository activity request failures propagate so they cannot be mistaken for zero contributions. An empty Git repository's 409 response is represented as zero commits; user, organization, and team failures also propagate (team failures add 403/404 context).
- Keep terminal text and options synchronized with the usage examples in `README.md`; the CLI uses Chalk and Ora and exits with status 1 for top-level command failures.
