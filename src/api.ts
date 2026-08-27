import { Octokit } from "@octokit/rest";
import type { GitHubUser, GitHubEvent } from "./types.js";
import { delay } from "./utils.js";

interface ApprovalSearchResponse {
  search: {
    nodes: Array<{
      reviews: {
        nodes: Array<{
          author: { login: string } | null;
          submittedAt: string | null;
        }>;
      };
    }>;
  };
}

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
    } catch (error: any) {
      if (error.status === 409) {
        return [];
      }
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(
        `Failed to fetch commits for ${author} in ${owner}/${repo}: ${message}`
      );
    }
  }

  async fetchRepoPullRequests(
    owner: string,
    repo: string,
    author: string,
    state: "all" | "open" | "closed" = "all",
    perPage = 100
  ) {
    try {
      const stateQualifier = state === "all" ? "" : ` state:${state}`;
      const { data } = await this.octokit.request("GET /search/issues", {
        q: `repo:${owner}/${repo} is:pr author:${author}${stateQualifier}`,
        sort: "created",
        order: "desc",
        per_page: perPage,
      });
      return data.items;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(
        `Failed to fetch pull requests for ${author} in ${owner}/${repo}: ${message}`
      );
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
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(
        `Failed to fetch issues for ${creator} in ${owner}/${repo}: ${message}`
      );
    }
  }

  async fetchRepoApprovals(
    owner: string,
    repo: string,
    reviewer: string,
    perPage = 100
  ): Promise<Array<{ submittedAt: string }>> {
    try {
      const data = await this.octokit.graphql<ApprovalSearchResponse>(
        `query ($searchQuery: String!, $first: Int!) {
          search(type: ISSUE, query: $searchQuery, first: $first) {
            nodes {
              ... on PullRequest {
                reviews(first: 100, states: APPROVED) {
                  nodes {
                    author { login }
                    submittedAt
                  }
                }
              }
            }
          }
        }`,
        {
          searchQuery: `repo:${owner}/${repo} is:pr reviewed-by:${reviewer} sort:updated-desc`,
          first: perPage,
        }
      );

      return data.search.nodes.flatMap((pullRequest) =>
        pullRequest.reviews.nodes
          .filter(
            (review) =>
              review.submittedAt !== null &&
              review.author?.login.toLowerCase() === reviewer.toLowerCase()
          )
          .map((review) => ({ submittedAt: review.submittedAt! }))
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(
        `Failed to fetch approvals for ${reviewer} in ${owner}/${repo}: ${message}`
      );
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
