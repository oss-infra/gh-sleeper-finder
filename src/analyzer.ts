import type { GitHubUser, RepoActivity } from "./types.js";
import { GitHubAPIClient } from "./api.js";
import {
  calculateDaysDifference,
  getLastActivityDate,
  getMostRecentDate,
} from "./utils.js";

export class ActivityAnalyzer {
  private readonly apiClient: GitHubAPIClient;

  constructor(apiClient: GitHubAPIClient) {
    this.apiClient = apiClient;
  }

  async checkGlobalActivity(
    user: GitHubUser,
    daysThreshold: number
  ): Promise<{
    lastActivityDate: Date | null;
    daysSinceLastActivity: number | null;
    isInactive: boolean;
  }> {
    const events = await this.apiClient.fetchUserEvents(user.login);
    const lastActivityDate = getLastActivityDate(events);
    const daysSinceLastActivity = lastActivityDate
      ? calculateDaysDifference(lastActivityDate, new Date())
      : null;

    const isInactive =
      daysSinceLastActivity !== null
        ? daysSinceLastActivity > daysThreshold
        : events.length === 0;

    return {
      lastActivityDate,
      daysSinceLastActivity,
      isInactive,
    };
  }

  async fetchRepoActivity(
    username: string,
    owner: string,
    repo: string
  ): Promise<RepoActivity> {
    const activity: RepoActivity = {
      lastCommitDate: null,
      lastPRDate: null,
      lastIssueDate: null,
      lastApprovalDate: null,
      lastActivityDate: null,
      commitCount: 0,
      prCount: 0,
      issueCount: 0,
      approvalCount: 0,
    };

    const commits = await this.apiClient.fetchRepoCommits(
      owner,
      repo,
      username
    );
    activity.commitCount = commits.length;
    if (commits.length > 0 && commits[0].commit.author?.date) {
      activity.lastCommitDate = new Date(commits[0].commit.author.date);
    }

    const prs = await this.apiClient.fetchRepoPullRequests(
      owner,
      repo,
      username,
    );
    activity.prCount = prs.length;
    if (prs.length > 0 && prs[0].created_at) {
      activity.lastPRDate = new Date(prs[0].created_at);
    }

    const issues = await this.apiClient.fetchRepoIssues(owner, repo, username);
    const actualIssues = issues.filter((issue) => !issue.pull_request);
    activity.issueCount = actualIssues.length;
    if (actualIssues.length > 0 && actualIssues[0].created_at) {
      activity.lastIssueDate = new Date(actualIssues[0].created_at);
    }

    const approvals = await this.apiClient.fetchRepoApprovals(
      owner,
      repo,
      username,
    );
    activity.approvalCount = approvals.length;
    activity.lastApprovalDate = getMostRecentDate(
      approvals.map((approval) => new Date(approval.submittedAt)),
    );

    activity.lastActivityDate = getMostRecentDate([
      activity.lastCommitDate,
      activity.lastPRDate,
      activity.lastIssueDate,
      activity.lastApprovalDate,
    ]);

    return activity;
  }

  async checkRepoActivity(
    user: GitHubUser,
    owner: string,
    repo: string,
    daysThreshold: number
  ): Promise<{
    lastActivityDate: Date | null;
    daysSinceLastActivity: number | null;
    isInactive: boolean;
    repoActivity: RepoActivity;
  }> {
    const repoActivity = await this.fetchRepoActivity(user.login, owner, repo);
    const lastActivityDate = repoActivity.lastActivityDate;
    const daysSinceLastActivity = lastActivityDate
      ? calculateDaysDifference(lastActivityDate, new Date())
      : null;

    const hasNoContributions =
      repoActivity.commitCount === 0 &&
      repoActivity.prCount === 0 &&
      repoActivity.issueCount === 0 &&
      repoActivity.approvalCount === 0;

    const isInactive =
      daysSinceLastActivity === null ||
      daysSinceLastActivity > daysThreshold ||
      hasNoContributions;

    return {
      lastActivityDate,
      daysSinceLastActivity,
      isInactive,
      repoActivity,
    };
  }

  async checkMultiRepoActivity(
    user: GitHubUser,
    repos: string[],
    daysThreshold: number
  ): Promise<{
    lastActivityDate: Date | null;
    daysSinceLastActivity: number | null;
    isInactive: boolean;
    repoActivities: Map<string, RepoActivity>;
  }> {
    const repoActivities = new Map<string, RepoActivity>();
    const activityDates: Date[] = [];
    let hasAnyActivity = false;

    for (const repo of repos) {
      const [owner, repoName] = repo.split("/");
      if (!owner || !repoName) {
        console.error(`Invalid repository format: ${repo}`);
        continue;
      }

      try {
        const activity = await this.fetchRepoActivity(
          user.login,
          owner,
          repoName
        );
        repoActivities.set(repo, activity);

        if (activity.lastActivityDate) {
          activityDates.push(activity.lastActivityDate);
        }

        if (
          activity.commitCount > 0 ||
          activity.prCount > 0 ||
          activity.issueCount > 0 ||
          activity.approvalCount > 0
        ) {
          hasAnyActivity = true;
        }
      } catch (error) {
        console.error(`Error checking ${user.login} in ${repo}: ${error}`);
      }
    }

    const lastActivityDate = getMostRecentDate(activityDates);
    const daysSinceLastActivity = lastActivityDate
      ? calculateDaysDifference(lastActivityDate, new Date())
      : null;

    const isInactive =
      !hasAnyActivity ||
      daysSinceLastActivity === null ||
      daysSinceLastActivity > daysThreshold;

    return {
      lastActivityDate,
      daysSinceLastActivity,
      isInactive,
      repoActivities,
    };
  }
}
