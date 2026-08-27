import type {
  InactiveUserResult,
  CheckOptions,
  BatchCheckOptions,
  OrgCheckOptions,
  GitHubUser,
} from "./types.js";
import { GitHubAPIClient } from "./api.js";
import { ActivityAnalyzer } from "./analyzer.js";
import { delay } from "./utils.js";

const parseRepository = (repo: string): [owner: string, name: string] => {
  const parts = repo.split("/");
  if (parts.length !== 2 || parts.some((part) => part.length === 0)) {
    throw new Error("Invalid repository format. Use 'owner/repo'");
  }

  return [parts[0], parts[1]];
};

const validateNonNegativeInteger = (value: number, name: string): void => {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`${name} must be a non-negative integer`);
  }
};

const validatePositiveInteger = (value: number, name: string): void => {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`${name} must be a positive integer`);
  }
};

export class InactiveUserChecker {
  private readonly apiClient: GitHubAPIClient;
  private readonly analyzer: ActivityAnalyzer;
  private readonly defaultDaysThreshold = 90;

  constructor(token: string) {
    this.apiClient = new GitHubAPIClient(token);
    this.analyzer = new ActivityAnalyzer(this.apiClient);
  }

  async checkUser(options: CheckOptions): Promise<InactiveUserResult> {
    const {
      username,
      daysThreshold = this.defaultDaysThreshold,
      repo,
    } = options;

    validateNonNegativeInteger(daysThreshold, "Days threshold");

    const repository = repo ? parseRepository(repo) : undefined;
    const user = await this.apiClient.fetchUser(username);

    if (repository) {
      const [owner, repoName] = repository;
      const result = await this.analyzer.checkRepoActivity(
        user,
        owner,
        repoName,
        daysThreshold,
      );

      return {
        user,
        ...result,
      };
    }

    const result = await this.analyzer.checkGlobalActivity(user, daysThreshold);
    return {
      user,
      ...result,
    };
  }

  async checkUsers(options: BatchCheckOptions): Promise<InactiveUserResult[]> {
    const {
      usernames,
      daysThreshold = this.defaultDaysThreshold,
      concurrency = 5,
      repo,
    } = options;

    validateNonNegativeInteger(daysThreshold, "Days threshold");
    validatePositiveInteger(concurrency, "Concurrency");

    if (repo) {
      parseRepository(repo);
    }

    return this.processBatch(
      usernames,
      async (username) => this.checkUser({ username, daysThreshold, repo }),
      concurrency
    );
  }

  async checkOrgMembers(
    options: OrgCheckOptions
  ): Promise<InactiveUserResult[]> {
    const {
      org,
      team,
      repo,
      repos,
      daysThreshold = this.defaultDaysThreshold,
      concurrency = 5,
    } = options;

    validateNonNegativeInteger(daysThreshold, "Days threshold");
    validatePositiveInteger(concurrency, "Concurrency");

    if (repos && repos.length > 0) {
      repos.forEach(parseRepository);
    } else if (repo) {
      parseRepository(repo);
    }

    const members = team
      ? await this.apiClient.fetchTeamMembers(org, team)
      : await this.apiClient.fetchOrgMembers(org);

    if (repos && repos.length > 0) {
      return this.checkUsersInMultipleRepos(
        members,
        repos,
        daysThreshold,
        concurrency
      );
    }

    const usernames = members.map((member) => member.login);
    return this.checkUsers({
      usernames,
      daysThreshold,
      concurrency,
      repo,
    });
  }

  async getRateLimit() {
    return this.apiClient.getRateLimit();
  }

  private async checkUsersInMultipleRepos(
    users: GitHubUser[],
    repos: string[],
    daysThreshold: number,
    concurrency: number
  ): Promise<InactiveUserResult[]> {
    return this.processBatch(
      users,
      async (user: GitHubUser) => {
        const result = await this.analyzer.checkMultiRepoActivity(
          user,
          repos,
          daysThreshold
        );
        return {
          user,
          ...result,
        };
      },
      concurrency
    );
  }

  private async processBatch<T, R>(
    items: T[],
    processor: (item: T) => Promise<R>,
    concurrency: number
  ): Promise<R[]> {
    const results: R[] = [];

    for (let i = 0; i < items.length; i += concurrency) {
      const batch = items.slice(i, i + concurrency);
      const batchResults = await Promise.allSettled(
        batch.map((item) => processor(item))
      );

      for (const result of batchResults) {
        if (result.status === "fulfilled") {
          results.push(result.value);
        } else {
          console.error(`Error processing item: ${result.reason}`);
        }
      }

      if (i + concurrency < items.length) {
        await delay(1000);
      }
    }

    return results;
  }
}
