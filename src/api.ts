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

    return this.mapToGitHubUser(data);
  }

  private mapToGitHubUser(data: any): GitHubUser {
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

  private async fetchDetailedUsers(
    userLogins: { login: string }[]
  ): Promise<GitHubUser[]> {
    return Promise.all(
      userLogins.map(async (user) => {
        const { data } = await this.octokit.users.getByUsername({
          username: user.login,
        });
        return this.mapToGitHubUser(data);
      })
    );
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
    return this.paginatedFetch(async (page, perPage) => {
      const { data } = await this.octokit.orgs.listMembers({
        org,
        per_page: perPage,
        page,
      });
      return data;
    });
  }

  async fetchTeamMembers(org: string, teamSlug: string): Promise<GitHubUser[]> {
    try {
      return await this.paginatedFetch(async (page, perPage) => {
        const { data } = await this.octokit.teams.listMembersInOrg({
          org,
          team_slug: teamSlug,
          per_page: perPage,
          page,
        });
        return data;
      });
    } catch (error: any) {
      // Provide more helpful error messages
      if (error.status === 404) {
        throw new Error(
          `Team '${teamSlug}' not found in organization '${org}'. ` +
            `Please verify the team slug is correct. Note: You must be a member of the organization to access team information.`
        );
      } else if (error.status === 403) {
        throw new Error(
          `Access denied to team '${teamSlug}' in organization '${org}'. ` +
            `Your token needs 'read:org' scope and you must be a member of the organization.`
        );
      }

      // Re-throw with better context
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`Failed to fetch team members: ${message}`);
    }
  }

  private async paginatedFetch(
    fetchPage: (page: number, perPage: number) => Promise<{ login: string }[]>
  ): Promise<GitHubUser[]> {
    const members: GitHubUser[] = [];
    let page = 1;
    const perPage = 100;

    while (true) {
      const data = await fetchPage(page, perPage);

      if (data.length === 0) break;

      // Fetch detailed user information for each member
      const memberDetails = await this.fetchDetailedUsers(data);
      members.push(...memberDetails);

      if (data.length < perPage) break;
      page++;

      // Add delay to avoid rate limiting
      await delay(1000);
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
