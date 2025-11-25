import { Octokit } from "@octokit/rest";
import type { GitHubUser, GitHubEvent } from "./types.js";
import { delay } from "./utils.js";

export class GitHubAPIClient {
  private readonly octokit: Octokit;

  constructor(token: string) {
    this.octokit = new Octokit({
      auth: token,
      userAgent: "gh-sleeper-finder",
    });
  }

  async fetchUser(username: string): Promise<GitHubUser> {
    const { data } = await this.octokit.users.getByUsername({
      username,
    });

    return {
      login: data.login,
      id: data.id,
      name: data.name,
      email: data.email,
      created_at: data.created_at,
      updated_at: data.updated_at,
      public_repos: data.public_repos,
      followers: data.followers,
      following: data.following,
    };
  }

  async fetchUserEvents(
    username: string,
    perPage = 100
  ): Promise<GitHubEvent[]> {
    const { data } = await this.octokit.activity.listPublicEventsForUser({
      username,
      per_page: perPage,
    });

    return data.map((event: any) => ({
      id: event.id,
      type: event.type,
      created_at: event.created_at,
      repo: event.repo
        ? {
            name: event.repo.name,
          }
        : undefined,
    }));
  }

  async fetchOrgMembers(org: string): Promise<GitHubUser[]> {
    const members: GitHubUser[] = [];
    let page = 1;
    const perPage = 100;

    while (true) {
      try {
        const { data } = await this.octokit.orgs.listMembers({
          org,
          per_page: perPage,
          page,
        });

        if (data.length === 0) break;

        // Fetch detailed user information for each member
        const memberDetails = await Promise.all(
          data.map(async (member) => {
            const { data: user } = await this.octokit.users.getByUsername({
              username: member.login,
            });
            return {
              login: user.login,
              id: user.id,
              name: user.name,
              email: user.email,
              created_at: user.created_at,
              updated_at: user.updated_at,
              public_repos: user.public_repos,
              followers: user.followers,
              following: user.following,
            };
          })
        );

        members.push(...memberDetails);

        if (data.length < perPage) break;
        page++;

        // Add delay to avoid rate limiting
        await delay(1000);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        throw new Error(`Failed to fetch organization members: ${message}`);
      }
    }

    return members;
  }

  async fetchRepoCommits(
    owner: string,
    repo: string,
    author: string,
    perPage = 100
  ) {
    try {
      const { data } = await this.octokit.repos.listCommits({
        owner,
        repo,
        author,
        per_page: perPage,
      });
      return data;
    } catch (error) {
      return [];
    }
  }

  async fetchRepoPullRequests(
    owner: string,
    repo: string,
    state: "all" | "open" | "closed" = "all",
    perPage = 100
  ) {
    try {
      const { data } = await this.octokit.pulls.list({
        owner,
        repo,
        state,
        per_page: perPage,
      });
      return data;
    } catch (error) {
      return [];
    }
  }

  async fetchRepoIssues(
    owner: string,
    repo: string,
    creator: string,
    state: "all" | "open" | "closed" = "all",
    perPage = 100
  ) {
    try {
      const { data } = await this.octokit.issues.listForRepo({
        owner,
        repo,
        state,
        creator,
        per_page: perPage,
      });
      return data;
    } catch (error) {
      return [];
    }
  }

  async getRateLimit() {
    const { data } = await this.octokit.rateLimit.get();

    return {
      limit: data.rate.limit,
      remaining: data.rate.remaining,
      reset: new Date(data.rate.reset * 1000),
    };
  }
}
