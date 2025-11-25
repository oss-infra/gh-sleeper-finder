# GitHub Sleeper Finder

![Screen Shots](./assets/screenshots.png)

A CLI tool to check inactive GitHub users, supporting global activity tracking, repository-specific analysis, batch checking, and organization member scanning.

## Quick Start

**Requirements:** Node.js >= 18.0.0

```bash
# Install
git clone <repository-url>
cd gh-sleeper-finder
npm install

# Setup GitHub Token
cp .env.example .env
# Edit .env and add your token from https://github.com/settings/tokens
# Required scopes: public_repo, read:user, read:org

# Run
npm run dev check <username>
```


## Usage

### Check Single User

```bash
# Global activity (90-day default)
npm run dev check torvalds

# Repository-specific activity
npm run dev check torvalds --repo torvalds/linux --days 180

# Custom threshold
npm run dev check gaearon --repo facebook/react --days 180
```

**Options:** `-d, --days <number>`, `-r, --repo <owner/repo>`, `-t, --token <token>`

### Batch Check Users

```bash
# Multiple users
npm run dev batch torvalds gaearon tj --days 180 --concurrency 3

# In specific repository
npm run dev batch user1 user2 user3 --repo facebook/react
```

**Options:** `-d, --days`, `-c, --concurrency <number>` (default: 5), `-r, --repo`, `-t, --token`

### Check Organization Members

```bash
# Global activity of all org members
npm run dev org facebook

# In specific repository
npm run dev org facebook --repo facebook/react --days 60

# Across multiple repositories
npm run dev org facebook --repos facebook/react,facebook/jest,facebook/relay
```

**Options:** `-d, --days`, `-c, --concurrency`, `-r, --repo`, `--repos <comma-separated>`, `-t, --token`

**Multi-repo mode:** Aggregates activity across all specified repositories; user is active if they have contributions in ANY repo.

### Check API Rate Limit

```bash
npm run dev rate-limit
```


## How It Works

**Global Activity:** Fetches up to 100 recent public events and calculates days since last activity.

**Repository-Specific:** Checks commits, pull requests, and issues. User is inactive if no contributions exist or last activity exceeds threshold.

**Organization Scanning:** Fetches all org members and checks each member's activity (global or repository-specific).

## Development

```bash
npm run dev          # Development mode
npm run build        # Build production
npm run type-check   # TypeScript check
npm run clean        # Clean build files
```

**Tech Stack:** TypeScript 5.3+, ES2022, Octokit, Commander.js, Chalk, Ora

## Notes

- **API Rate Limit:** 60 requests/hour (unauthenticated), 5000 requests/hour (authenticated)
- **Token Security:** Never commit `.env` file
- **GitHub API:** Returns maximum 100 recent public events

## License

This project is licensed under the [MIT License](./LICENSE), and provided by mingcheng<mingcheng@apache.org> from AntGroup OSPO department.
