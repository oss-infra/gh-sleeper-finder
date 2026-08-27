export interface GitHubUser {
  login: string;
  id: number;
  name: string | null;
  email: string | null;
  created_at: string;
  updated_at: string;
  public_repos: number;
  followers: number;
  following: number;
}

export interface GitHubEvent {
  id: string;
  type: string;
  created_at: string;
  repo?: {
    name: string;
  };
}

export interface RepoActivity {
  lastCommitDate: Date | null;
  lastPRDate: Date | null;
  lastIssueDate: Date | null;
  lastApprovalDate: Date | null;
  lastActivityDate: Date | null;
  commitCount: number;
  prCount: number;
  issueCount: number;
  approvalCount: number;
}

export interface InactiveUserResult {
  user: GitHubUser;
  lastActivityDate: Date | null;
  daysSinceLastActivity: number | null;
  isInactive: boolean;
  repoActivity?: RepoActivity;
  repoActivities?: Map<string, RepoActivity>;
}

export interface CheckOptions {
  username: string;
  daysThreshold?: number;
  repo?: string;
}

export interface BatchCheckOptions {
  usernames: string[];
  daysThreshold?: number;
  concurrency?: number;
  repo?: string;
}

export interface OrgCheckOptions {
  org: string;
  team?: string;
  repo?: string;
  repos?: string[];
  daysThreshold?: number;
  concurrency?: number;
}
