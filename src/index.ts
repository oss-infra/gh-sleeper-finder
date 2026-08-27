#!/usr/bin/env node

import { Command, InvalidArgumentError } from "commander";
import { config } from "dotenv";
import chalk from "chalk";
import ora, { Ora } from "ora";
import { InactiveUserChecker } from "./checker.js";
import type { InactiveUserResult } from "./types.js";
import { formatDateTime, formatTimeAgo } from "./utils.js";

export { InactiveUserChecker } from "./checker.js";
export { GitHubAPIClient } from "./api.js";
export { ActivityAnalyzer } from "./analyzer.js";
export * from "./utils.js";
export * from "./types.js";

config();

const DEFAULT_DAYS_THRESHOLD = 90;
const DEFAULT_CONCURRENCY = 5;

interface CommonOptions {
  days?: number;
  token?: string;
  repo?: string;
}

interface BatchOptions extends CommonOptions {
  concurrency?: number;
}

interface OrgOptions extends CommonOptions {
  org?: string;
  concurrency?: number;
}

const parseIntegerOption = (
  value: string,
  optionName: string,
  minimum: number,
): number => {
  if (!/^\d+$/.test(value)) {
    throw new InvalidArgumentError(`${optionName} must be an integer`);
  }

  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < minimum) {
    throw new InvalidArgumentError(`${optionName} must be at least ${minimum}`);
  }

  return parsed;
};

const parseDaysThreshold = (value: string): number =>
  parseIntegerOption(value, "Days threshold", 0);

const parseConcurrency = (value: string): number =>
  parseIntegerOption(value, "Concurrency", 1);

const getToken = (options: CommonOptions): string => {
  const token = options.token ?? process.env.GITHUB_TOKEN;
  if (!token) {
    console.error(chalk.red("Error: GitHub token is required!"));
    console.error(chalk.yellow("Set GITHUB_TOKEN or use --token option"));
    process.exit(1);
  }
  return token;
};

const handleError = (spinner: Ora, message: string, error: unknown): never => {
  spinner.fail(chalk.red(message));
  console.error(
    chalk.red(error instanceof Error ? error.message : String(error))
  );
  process.exit(1);
};

const displayResult = (
  result: InactiveUserResult,
  threshold: number,
  repo?: string
): void => {
  const {
    user,
    lastActivityDate,
    daysSinceLastActivity,
    isInactive,
    repoActivity,
  } = result;

  console.log(
    chalk.bold(
      `\nUser: ${chalk.cyan(user.login)}${
        repo ? ` in ${chalk.yellow(repo)}` : ""
      }\n`
    )
  );
  if (user.name) {
    console.log(`Name: ${user.name}`);
  }
  console.log(`Created: ${formatDateTime(user.created_at)}`);
  console.log(`Repos: ${user.public_repos}`);
  console.log(`Followers: ${user.followers}`);
  console.log(`Following: ${user.following}`);

  if (repoActivity) {
    console.log(chalk.bold(`\nRepository Activity:`));
    console.log(`Commits: ${repoActivity.commitCount}`);
    console.log(`Pull Requests: ${repoActivity.prCount}`);
    console.log(`Issues: ${repoActivity.issueCount}`);
    console.log(`Approvals: ${repoActivity.approvalCount}`);
    if (repoActivity.lastCommitDate) {
      console.log(
        `Last Commit: ${formatDateTime(repoActivity.lastCommitDate)}`
      );
    }
    if (repoActivity.lastPRDate) {
      console.log(
        `Last Pull Request: ${formatDateTime(repoActivity.lastPRDate)}`
      );
    }
    if (repoActivity.lastIssueDate) {
      console.log(`Last Issue: ${formatDateTime(repoActivity.lastIssueDate)}`);
    }
    if (repoActivity.lastApprovalDate) {
      console.log(
        `Last Approval: ${formatDateTime(repoActivity.lastApprovalDate)}`,
      );
    }
  }

  console.log();
  if (lastActivityDate) {
    console.log(`Last Activity: ${formatDateTime(lastActivityDate)}`);
    console.log(`Days Since: ${daysSinceLastActivity} days ago`);
  } else {
    console.log(chalk.gray("  No recent activity found"));
  }

  console.log();
  console.log(
    isInactive
      ? chalk.red(
          `INACTIVE (>${threshold} days without activity${
            repoActivity &&
            repoActivity.commitCount === 0 &&
            repoActivity.prCount === 0 &&
            repoActivity.issueCount === 0 &&
            repoActivity.approvalCount === 0
              ? " and no contributions"
              : ""
          })`,
        )
      : chalk.green(`ACTIVE (activity within ${threshold} days)`),
  );
  console.log();
};

const displayBatchResults = (
  results: InactiveUserResult[],
  threshold: number,
  repo?: string,
): void => {
  const inactiveUsers = results.filter((r) => r.isInactive);
  const activeUsers = results.filter((r) => !r.isInactive);

  console.log(
    chalk.bold(`\n📊 Batch Check Results (Threshold: ${threshold} days)\n`),
  );
  if (repo) {
    console.log(`Repository:     ${chalk.yellow(repo)}`);
  }
  console.log(`Total Users:    ${results.length}`);
  console.log(chalk.red(`Inactive Users: ${inactiveUsers.length}`));
  console.log(chalk.green(`Active Users:   ${activeUsers.length}`));
  console.log();

  const displayUserList = (
    users: InactiveUserResult[],
    icon: string,
    color: typeof chalk.red | typeof chalk.green,
    title: string,
  ) => {
    if (users.length === 0) return;
    console.log(color.bold(title));
    users
      .sort(
        (a, b) =>
          (a.daysSinceLastActivity ?? 0) - (b.daysSinceLastActivity ?? 0),
      )
      .forEach(
        ({ user, daysSinceLastActivity, lastActivityDate, repoActivity }) => {
          const days = daysSinceLastActivity ?? "N/A";
          const activity =
            days !== "N/A" && lastActivityDate
              ? `${formatTimeAgo(lastActivityDate)}`
              : // ? `${days} days (${formatTimeAgo(lastActivityDate)})`
                "No activity found";
          const counts = repoActivity
            ? ` | Commits: ${repoActivity.commitCount}, PRs: ${repoActivity.prCount}, Issues: ${repoActivity.issueCount}, Approvals: ${repoActivity.approvalCount}`
            : "";
          console.log(
            `  ${color(icon)} ${chalk.cyan(
              user.login.padEnd(20),
            )} - Last activity: ${activity}${counts}`,
          );
        },
      );
    console.log();
  };

  displayUserList(inactiveUsers, "❌", chalk.red, "Inactive Users:");
  displayUserList(activeUsers, "✅", chalk.green, "Active Users:");
};

const program = new Command()
  .name("gh-sleeper-finder")
  .description("Find inactive GitHub users")
  .version("1.0.0");

program
  .command("check")
  .description("Check if a GitHub user is inactive")
  .argument("<username>", "GitHub username to check")
  .option(
    "-d, --days <number>",
    "Days of inactivity threshold",
    parseDaysThreshold,
    DEFAULT_DAYS_THRESHOLD,
  )
  .option(
    "-r, --repo <repository>",
    "Check activity in specific repo (format: owner/repo)",
  )
  .option("-t, --token <token>", "GitHub personal access token")
  .action(async (username: string, options: CommonOptions) => {
    const token = getToken(options);
    const daysThreshold = options.days ?? DEFAULT_DAYS_THRESHOLD;
    const message = options.repo
      ? `Checking user ${chalk.cyan(username)} in ${chalk.yellow(
          options.repo,
        )}...`
      : `Checking user ${chalk.cyan(username)}...`;
    const spinner = ora(message).start();

    try {
      const checker = new InactiveUserChecker(token);
      const result = await checker.checkUser({
        username,
        daysThreshold,
        repo: options.repo,
      });
      spinner.stop();
      displayResult(result, daysThreshold, options.repo);
    } catch (error) {
      handleError(spinner, "Failed to check user", error);
    }
  });

program
  .command("batch")
  .description("Check multiple GitHub users")
  .argument("<usernames...>", "GitHub usernames to check (space-separated)")
  .option(
    "-d, --days <number>",
    "Days of inactivity threshold",
    parseDaysThreshold,
    DEFAULT_DAYS_THRESHOLD,
  )
  .option(
    "-c, --concurrency <number>",
    "Concurrent requests",
    parseConcurrency,
    DEFAULT_CONCURRENCY,
  )
  .option(
    "-r, --repo <repository>",
    "Check activity in specific repo (format: owner/repo)",
  )
  .option("-t, --token <token>", "GitHub personal access token")
  .action(async (usernames: string[], options: BatchOptions) => {
    const token = getToken(options);
    const daysThreshold = options.days ?? DEFAULT_DAYS_THRESHOLD;
    const concurrency = options.concurrency ?? DEFAULT_CONCURRENCY;
    const message = options.repo
      ? `Checking ${usernames.length} users in ${chalk.yellow(options.repo)}...`
      : `Checking ${usernames.length} users...`;
    const spinner = ora(message).start();

    try {
      const checker = new InactiveUserChecker(token);
      const results = await checker.checkUsers({
        usernames,
        daysThreshold,
        concurrency,
        repo: options.repo,
      });
      spinner.stop();
      displayBatchResults(results, daysThreshold, options.repo);
    } catch (error) {
      handleError(spinner, "Failed to check users", error);
    }
  });

program
  .command("rate-limit")
  .description("Check GitHub API rate limit status")
  .option("-t, --token <token>", "GitHub personal access token")
  .action(async (options: CommonOptions) => {
    const token = getToken(options);

    try {
      const checker = new InactiveUserChecker(token);
      const { limit, remaining, reset } = await checker.getRateLimit();

      console.log(chalk.bold("\n📊 GitHub API Rate Limit Status:\n"));
      console.log(`  Limit:     ${chalk.cyan(limit)}`);
      console.log(`  Remaining: ${chalk.green(remaining)}`);
      console.log(`  Resets at: ${chalk.yellow(reset.toLocaleString())}`);
      console.log();
    } catch (error) {
      console.error(chalk.red("Failed to check rate limit"));
      console.error(
        chalk.red(error instanceof Error ? error.message : String(error))
      );
      process.exit(1);
    }
  });

program
  .command("org")
  .description("Check all members of a GitHub organization or team")
  .argument("<org>", "Organization name")
  .option(
    "-d, --days <number>",
    "Days of inactivity threshold",
    parseDaysThreshold,
    DEFAULT_DAYS_THRESHOLD,
  )
  .option(
    "-c, --concurrency <number>",
    "Concurrent requests",
    parseConcurrency,
    DEFAULT_CONCURRENCY,
  )
  .option(
    "--team <team>",
    "Team slug to check members from (e.g., 'developers')",
  )
  .option(
    "-r, --repo <repository>",
    "Check activity in specific repo (format: owner/repo)",
  )
  .option(
    "--repos <repositories>",
    "Check activity in multiple repos (comma-separated, format: owner/repo,owner/repo)",
  )
  .option("-t, --token <token>", "GitHub personal access token")
  .action(
    async (
      org: string,
      options: OrgOptions & { repos?: string; team?: string },
    ) => {
      const token = getToken(options);
      const daysThreshold = options.days ?? DEFAULT_DAYS_THRESHOLD;
      const concurrency = options.concurrency ?? DEFAULT_CONCURRENCY;

      const repos = options.repos?.split(",").map((r) => r.trim());

      let message: string;
      const targetText = options.team
        ? `team ${chalk.magenta(options.team)} in ${chalk.cyan(org)}`
        : `organization ${chalk.cyan(org)}`;

      if (repos && repos.length > 0) {
        message = `Fetching members from ${targetText} and checking activity in ${chalk.yellow(
          repos.length,
        )} repositories...`;
      } else if (options.repo) {
        message = `Fetching members from ${targetText} and checking activity in ${chalk.yellow(
          options.repo,
        )}...`;
      } else {
        message = `Fetching members from ${targetText} and checking their activity...`;
      }
      const spinner = ora(message).start();

      try {
        const checker = new InactiveUserChecker(token);

        const results = await checker.checkOrgMembers({
          org,
          team: options.team,
          daysThreshold,
          concurrency,
          repo: options.repo,
          repos,
        });

        spinner.stop();
        displayBatchResults(results, daysThreshold);

        console.log(chalk.gray(`Organization: ${org}`));
        if (options.team) {
          console.log(chalk.gray(`Team: ${options.team}`));
        }
        if (repos && repos.length > 0) {
          console.log(chalk.gray(`Repositories: ${repos.join(", ")}`));
        } else if (options.repo) {
          console.log(chalk.gray(`Repository: ${options.repo}`));
        }
        console.log();
      } catch (error) {
        handleError(spinner, "Failed to check organization members", error);
      }
    },
  );

program.parse();
