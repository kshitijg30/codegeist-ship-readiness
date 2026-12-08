import api, { route } from '@forge/api';

export interface IssueLink {
  type: string; // e.g. "is blocked by", "blocks"
  direction: 'inward' | 'outward';
  key: string;
  summary: string;
  status: string;
  statusCategory: string; // "new" | "indeterminate" | "done"
}

export interface Issue {
  key: string;
  summary: string;
  type: string;
  status: string;
  statusCategory: string;
  resolved: boolean;
  assignee: string | null;
  dueDate: string | null;
  priority: string | null;
  flagged: boolean;
  links: IssueLink[];
  webUrl: string;
}

const ISSUE_FIELDS =
  'summary,status,issuetype,assignee,resolution,duedate,priority,issuelinks,labels';

function statusCategory(fields: any): string {
  return fields?.status?.statusCategory?.key ?? 'new';
}

function siteUrl(key: string): string {
  // Relative; Rovo renders the key, the browser resolves against the site.
  return `/browse/${key}`;
}

function parseLinks(fields: any): IssueLink[] {
  const out: IssueLink[] = [];
  for (const link of fields?.issuelinks ?? []) {
    if (link.outwardIssue) {
      const i = link.outwardIssue;
      out.push({
        type: link.type?.outward ?? link.type?.name ?? 'links to',
        direction: 'outward',
        key: i.key,
        summary: i.fields?.summary ?? '',
        status: i.fields?.status?.name ?? 'Unknown',
        statusCategory: i.fields?.status?.statusCategory?.key ?? 'new',
      });
    }
    if (link.inwardIssue) {
      const i = link.inwardIssue;
      out.push({
        type: link.type?.inward ?? link.type?.name ?? 'linked from',
        direction: 'inward',
        key: i.key,
        summary: i.fields?.summary ?? '',
        status: i.fields?.status?.name ?? 'Unknown',
        statusCategory: i.fields?.status?.statusCategory?.key ?? 'new',
      });
    }
  }
  return out;
}

export async function getIssue(key: string): Promise<Issue> {
  const res = await api
    .asUser()
    .requestJira(route`/rest/api/3/issue/${key}?fields=${ISSUE_FIELDS}`);
  if (!res.ok) {
    throw new Error(`Could not read Jira issue ${key} (HTTP ${res.status}).`);
  }
  const data: any = await res.json();
  const fields = data.fields ?? {};
  const labels: string[] = fields.labels ?? [];
  return {
    key: data.key,
    summary: fields.summary ?? '',
    type: fields.issuetype?.name ?? 'Issue',
    status: fields.status?.name ?? 'Unknown',
    statusCategory: statusCategory(fields),
    resolved: Boolean(fields.resolution),
    assignee: fields.assignee?.displayName ?? null,
    dueDate: fields.duedate ?? null,
    priority: fields.priority?.name ?? null,
    flagged: labels.map((l) => l.toLowerCase()).includes('flagged') ||
      labels.map((l) => l.toLowerCase()).includes('impediment'),
    links: parseLinks(fields),
    webUrl: siteUrl(data.key),
  };
}

export interface ChildIssue {
  key: string;
  summary: string;
  status: string;
  statusCategory: string;
  resolved: boolean;
  assignee: string | null;
  webUrl: string;
}

// Children of an epic / parent. Works for team-managed ("parent = KEY")
// and still returns [] cleanly for issues with no children.
export async function getChildren(key: string): Promise<ChildIssue[]> {
  const jql = `parent = "${key}" ORDER BY status ASC`;
  const res = await api
    .asUser()
    .requestJira(
      route`/rest/api/3/search/jql?jql=${jql}&fields=summary,status,resolution,assignee&maxResults=100`
    );
  if (!res.ok) return [];
  const data: any = await res.json();
  return (data.issues ?? []).map((i: any) => ({
    key: i.key,
    summary: i.fields?.summary ?? '',
    status: i.fields?.status?.name ?? 'Unknown',
    statusCategory: i.fields?.status?.statusCategory?.key ?? 'new',
    resolved: Boolean(i.fields?.resolution),
    assignee: i.fields?.assignee?.displayName ?? null,
    webUrl: siteUrl(i.key),
  }));
}

export interface RemoteLink {
  title: string;
  url: string;
  confluencePageId: string | null;
}

// Confluence pages are usually attached to a Jira issue as remote links.
// We parse Confluence page ids out of the link url / globalId when present.
export async function getRemoteLinks(key: string): Promise<RemoteLink[]> {
  const res = await api
    .asUser()
    .requestJira(route`/rest/api/3/issue/${key}/remotelink`);
  if (!res.ok) return [];
  const data: any = await res.json();
  return (data ?? []).map((rl: any) => {
    const url: string = rl.object?.url ?? '';
    return {
      title: rl.object?.title ?? url,
      url,
      confluencePageId: parseConfluencePageId(url, rl.globalId ?? ''),
    };
  });
}

export function parseConfluencePageId(url: string, globalId: string): string | null {
  // /wiki/spaces/SPACE/pages/123456/Title  or  pageId=123456  in url/globalId
  const hay = `${url} ${globalId}`;
  const byPath = hay.match(/\/pages\/(\d+)/);
  if (byPath) return byPath[1];
  const byQuery = hay.match(/pageId=(\d+)/);
  if (byQuery) return byQuery[1];
  return null;
}

export async function getComments(key: string): Promise<{ author: string; body: string; created: string }[]> {
  const res = await api
    .asUser()
    .requestJira(route`/rest/api/3/issue/${key}/comment?maxResults=50`);
  if (!res.ok) return [];
  const data: any = await res.json();
  return (data.comments ?? []).map((c: any) => ({
    author: c.author?.displayName ?? 'Unknown',
    created: c.created ?? '',
    body: adfToText(c.body),
  }));
}

// Minimal Atlassian Document Format -> plain text walk (comments/description).
export function adfToText(node: any): string {
  if (!node) return '';
  if (typeof node === 'string') return node;
  if (node.type === 'text') return node.text ?? '';
  const children = Array.isArray(node.content) ? node.content.map(adfToText).join('') : '';
  if (node.type === 'paragraph' || node.type === 'heading') return children + '\n';
  if (node.type === 'listItem') return '- ' + children;
  return children;
}
