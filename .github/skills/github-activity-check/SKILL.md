---
name: github-activity-check
description: "Use gh-sleeper-finder to check GitHub user activity, contributions between users and repositories, batches of users, organization or team members, and organization-wide multi-repository activity. Use when finding inactive or sleeper users, auditing maintainers by an inactivity threshold, comparing a user's commits, PRs, issues, and approvals in owner/repo, or checking an organization, team, or API rate limit."
argument-hint: "<user, organization, or owner/repo> [inactivity threshold in days]"
user-invocable: true
disable-model-invocation: false
---

# GitHub Activity Check

Use the CLI provided by this repository to perform checks and interpret results. Do not modify source code unless the user explicitly requests a feature change.

## Gather Inputs

Ask only for information required to complete the check:

- Target: one user, multiple users, an organization, or a team within an organization.
- Scope: global public activity, one `owner/repo`, or multiple repositories.
- Inactivity threshold: 90 days by default.
- Batch concurrency: 5 by default; use 2-3 for large checks or when approaching the rate limit.

Repository values must use the exact non-empty `owner/repo` format. The day threshold must be a non-negative integer, and concurrency must be a positive integer.

## Credentials and Preflight

1. Run commands from the `gh-sleeper-finder` repository root containing `package.json`.
2. Run `pnpm install` if dependencies are not installed.
3. Check whether `GITHUB_TOKEN` exists in the environment without printing its value.
4. If the token is missing, ask the user to set `GITHUB_TOKEN` in their terminal or in the Git-ignored `.env` file. Never request a token through chat, place it directly on a command line, or commit it to the repository.
5. Before a large batch, organization, or multi-repository check, run:

```bash
pnpm run dev rate-limit
```

## Select a Command

### One User, Global Activity

```bash
pnpm run dev check <username> --days <days>
```

### One User and One Repository

```bash
pnpm run dev check <username> --repo <owner/repo> --days <days>
```

### Multiple Users, Global or One Repository

```bash
pnpm run dev batch <username...> --days <days> --concurrency <count>
pnpm run dev batch <username...> --repo <owner/repo> --days <days> --concurrency <count>
```

### Organization or Team

```bash
pnpm run dev org <org> --days <days> --concurrency <count>
pnpm run dev org <org> --team <team-slug> --days <days> --concurrency <count>
pnpm run dev org <org> --repo <owner/repo> --days <days> --concurrency <count>
pnpm run dev org <org> --team <team-slug> --repo <owner/repo> --days <days> --concurrency <count>
```

### Organization and Multiple Repositories

```bash
pnpm run dev org <org> --repos <owner/repo1,owner/repo2> --days <days> --concurrency <count>
```

`--repos` takes precedence over `--repo`. Do not pass both because that makes the intended scope ambiguous.

The CLI has no single-user `--repos` mode. When checking one user across multiple repositories, run the single-repository `check` command once for each repository, then summarize the newest activity date and contribution counts for each repository. Do not substitute an organization check.

## Execution and Failures

1. Start with the smallest requested scope. Expand to an organization or additional repositories only when requested.
2. For batch and organization checks, preserve the successful result count returned by the CLI. Individual user failures are logged and omitted from the summary; never report an omitted user as inactive.
3. For a 403 response, check the API rate limit and token scopes first. Team checks usually require `read:org`, and the token owner must be able to access the organization.
4. For a 404 response, verify the username, organization name, team slug, and repository name.
5. Repository commit, pull request, issue, and approval request failures are reported and omitted from batch summaries. Never interpret a failed request as zero contributions. An empty Git repository is the exception: GitHub's 409 response is represented as zero commits.

## Interpretation Rules

- The threshold uses a strict comparison: a user is inactive only when `daysSinceLastActivity > daysThreshold`. A value exactly equal to the threshold is still active.
- Global mode examines at most 100 recent public events. It excludes private activity and does not represent complete history.
- Single-repository mode examines up to 100 matching commits, pull requests, non-PR issues, and reviewed pull requests. Only reviews submitted with the `APPROVED` state count as approvals.
- Repository mode uses the newest commit, PR, issue, or approval date as the last activity date. A user with zero contributions in all four categories is inactive.
- In organization multi-repository mode, a contribution in any requested repository counts as activity. The last activity date is the newest date across all requested repositories.
- Never interpret `No activity found` as proof that the user has never been active. State only that no activity was found within the query scope.

## Report Results

Use this concise structure:

```markdown
Scope: <global, repository, organization, team, or multiple repositories>
Threshold: <days> days
Result: <active/inactive, or user count summary>
Last activity: <date or none found within the query scope>
Repository contributions: <commits/PRs/issues/approvals; repository mode only>
Omissions or failures: <affected target count and reasons; omit when none>
Limitations: <public events, 100-item limits, permissions, or request failures relevant to this conclusion>
```

For batch results, list active and inactive users separately. For one user across multiple repositories, list contribution counts per repository and clearly state that the overall newest activity date is a derived aggregate.
