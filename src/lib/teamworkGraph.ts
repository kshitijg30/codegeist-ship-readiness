import api from '@forge/api';

// Teamwork Graph integration (targets the Codegeist "Best Teamwork Graph
// integration" bonus prize).
//
// Notes carried from the Teamwork Graph API contract:
//  - reached via api.asUser().requestGraph(query, variables, headers), which
//    posts to the Atlassian GraphQL gateway as the signed-in user.
//  - every operation name must be shaped [company]_[operation]
//    (company >= 3 chars, operation >= 4 chars) or the call returns HTTP 200
//    with a DataFetchingException instead of a 4xx.
//  - curated queries cap `first` at 25.
//  - a rate-limited call can return zero rows even when data exists; callers
//    should treat an error/empty result as "unknown", not "none".
//
// The exact curated query shape depends on the schema exposed on the target
// site, so this call is defensive: on any error it returns null and the REST
// path in jira.ts/confluence.ts still produces the full answer. Refine the
// query below against the live dev site once it is provisioned.

export interface GraphEnrichment {
  statusName: string | null;
  assignee: string | null;
  raw: unknown;
}

const OPERATION_NAME = 'orgcomputers_shipReadiness';

const QUERY = `query ${OPERATION_NAME}($issueAri: ID!) {
  node(id: $issueAri) {
    ... on JiraIssue {
      key
      summary
      status { name }
      assignee { name }
    }
  }
}`;

export async function enrichFromGraph(issueAri: string): Promise<GraphEnrichment | null> {
  try {
    const res = await api.asUser().requestGraph(QUERY, { issueAri });
    if (!res.ok) return null;
    const body: any = await res.json();
    // Teamwork Graph reports query problems inside `errors` with HTTP 200.
    if (!body || body.errors) return null;
    const node = body?.data?.node;
    if (!node) return null;
    return {
      statusName: node.status?.name ?? null,
      assignee: node.assignee?.name ?? null,
      raw: node,
    };
  } catch {
    return null;
  }
}

// Build a Jira-issue ARI from the cloud id and numeric issue id.
export function jiraIssueAri(cloudId: string, issueId: string): string {
  return `ari:cloud:jira:${cloudId}:issue/${issueId}`;
}
