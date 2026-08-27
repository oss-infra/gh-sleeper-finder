# GitHub Sleeper Finder

![Screen Shots](./assets/screenshots.png)

A CLI tool to check inactive GitHub users, supporting global activity tracking, repository-specific analysis, batch checking, and organization member scanning.

## Quick Start

**Requirements:** Node.js >= 18.0.0

```bash
# Install
git clone <repository-url>
cd gh-sleeper-finder
pnpm install

# Setup GitHub Token
cp .env.example .env
# Edit .env and add your token from https://github.com/settings/tokens
# Required scopes: public_repo, read:user, read:org

# Run
pnpm run dev check <username>
```


## Usage

### Check Single User

```bash
# Global activity (90-day default)
pnpm run dev check torvalds

# Repository-specific activity
pnpm run dev check torvalds --repo torvalds/linux --days 180

# Custom threshold
pnpm run dev check gaearon --repo facebook/react --days 180
```

**Options:**
- `-d, --days <number>` - Days of inactivity threshold (default: 90)
- `-r, --repo <repository>` - Check activity in a specific repository (format: owner/repo)
- `-t, --token <token>` - GitHub personal access token (overrides GITHUB_TOKEN env variable)

### Batch Check Users

```bash
# Multiple users
pnpm run dev batch torvalds gaearon tj --days 180 --concurrency 3

# In specific repository
pnpm run dev batch user1 user2 user3 --repo facebook/react --days 90
```

**Options:**
- `-d, --days <number>` - Days of inactivity threshold (default: 90)
- `-c, --concurrency <number>` - Number of concurrent API requests (default: 5)
- `-r, --repo <repository>` - Check activity in a specific repository (format: owner/repo)
- `-t, --token <token>` - GitHub personal access token (overrides GITHUB_TOKEN env variable)

In repository mode, the repository format is validated before any user requests are made. Results include each user's commit, pull request, issue, and approval counts plus their latest matching activity. Individual user lookup failures are reported and omitted from the summary; other users continue to be processed.

### Check Organization Members

```bash
# Global activity of all org members
pnpm run dev org facebook

# Check specific team members
pnpm run dev org facebook --team developers

# In specific repository
pnpm run dev org facebook --repo facebook/react --days 60

# Across multiple repositories
pnpm run dev org facebook --repos facebook/react,facebook/jest,facebook/relay
```

**Options:**
- `-d, --days <number>` - Days of inactivity threshold (default: 90)
- `-c, --concurrency <number>` - Number of concurrent API requests (default: 5)
- `-r, --repo <repository>` - Check activity in a specific repository (format: owner/repo)
- `--repos <repositories>` - Check activity across multiple repositories (comma-separated, e.g., owner/repo1,owner/repo2)
- `--team <team>` - Check members of a specific team within the organization (e.g., 'developers')
- `-t, --token <token>` - GitHub personal access token (overrides GITHUB_TOKEN env variable)

**Multi-repo mode:** Aggregates activity across all specified repositories; user is active if they have contributions in ANY repo.

### Check API Rate Limit

```bash
pnpm run dev rate-limit
```

**Options:**
- `-t, --token <token>` - GitHub personal access token (overrides GITHUB_TOKEN env variable)


## Usage Tips

### Optimizing API Rate Limits

1. **Use Authentication:** Always use a GitHub token to get 5000 requests/hour instead of 60
2. **Adjust Concurrency:** Lower `--concurrency` value if you're hitting rate limits (try 2-3)
3. **Check Rate Limit:** Use `pnpm run dev rate-limit` before large batch operations

### Best Practices

1. **Choosing Days Threshold:**
   - **30-60 days:** Strict for active project contributors
   - **90 days (default):** Balanced for most scenarios
   - **180+ days:** Lenient for low-activity projects or maintainers

2. **Repository-Specific Checks:**
   - More accurate than global activity for project maintainers
   - Captures commits, PRs, issues, and approved reviews in the target repo
   - Use `--repos` to check across multiple related repositories

3. **Organization Scanning:**
   - Use `--team` to check specific teams instead of entire org
   - Combine with `--repo` or `--repos` to focus on project-specific activity
   - Set higher `--concurrency` (8-10) for large orgs if you have available rate limit

4. **Batch Operations:**
   - Group related users together for easier result analysis
   - Use moderate concurrency (3-5) to balance speed and rate limits
   - Export results by redirecting output: `pnpm run dev batch user1 user2 > results.txt`

### Common Use Cases

```bash
# Find inactive maintainers in a specific project
pnpm run dev org myorg --repo myorg/project --days 60

# Audit multiple related projects
pnpm run dev org myorg --repos myorg/api,myorg/web,myorg/mobile --days 90

# Check specific team's activity
pnpm run dev org myorg --team frontend --days 45

# Quick check on contributors before assigning tasks
pnpm run dev batch alice bob charlie --repo myorg/project --days 30
```

### Troubleshooting

- **403 Error:** Check your token has required scopes (public_repo, read:user, read:org)
- **Rate Limit Exceeded:** Use `pnpm run dev rate-limit` to check status, wait for reset, or reduce concurrency
- **No Activity Found:** User may have private activity only, or genuinely inactive
- **Team Not Found:** Ensure you have org admin access and the team slug is correct


## How It Works

**Global Activity:** Fetches up to 100 recent public events and calculates days since last activity.

**Repository-Specific:** Checks up to 100 commits, pull requests, non-PR issues, and reviewed pull requests matching the user in the repository. Approved reviews use their submission time as activity. Repository request failures are reported instead of being treated as zero activity. User is inactive if no contributions exist or last activity exceeds the threshold.

**Organization Scanning:** Fetches all org members and checks each member's activity (global or repository-specific).

## Development

```bash
pnpm run dev          # Development mode
pnpm run build        # Build production
pnpm run type-check   # TypeScript check
pnpm run clean        # Clean build files
```

## Notes

- API Rate Limit: 60 requests/hour (unauthenticated), 5000 requests/hour (authenticated)
- GitHub API: Returns maximum 100 recent public events

## License

This project is licensed under the [MIT License](./LICENSE), and provided by `mingcheng<mingcheng@apache.org>` from AntGroup OSPO department.
