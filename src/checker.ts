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

    const user = await this.apiClient.fetchUser(username);

    if (repo) {
      const [owner, repoName] = repo.split("/");
      if (!owner || !repoName) {
        throw new Error("Invalid repository format. Use 'owner/repo'");
      }

      const result = await this.analyzer.checkRepoActivity(
        user,
        owner,
        repoName,
        daysThreshold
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
