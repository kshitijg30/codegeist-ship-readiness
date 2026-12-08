import {
  getIssue,
  getChildren,
  getRemoteLinks,
  getComments,
} from './lib/jira';
import { getPage, ConfluencePage } from './lib/confluence';
import { computeBlockers, extractDecisions } from './lib/analyze';

interface ActionPayload {
  issueKey?: string;
}

function normaliseKey(raw?: string): string | null {
  if (!raw) return null;
  const m = raw.trim().toUpperCase().match(/[A-Z][A-Z0-9]+-\d+/);
  return m ? m[0] : null;
}

// Rovo action: Assess ship readiness.
export async function assessReadiness(payload: ActionPayload): Promise<string> {
  const key = normaliseKey(payload.issueKey);
  if (!key) {
    return 'Please provide a Jira issue or epic key, for example PROJ-123.';
  }

  let issue;
  try {
    issue = await getIssue(key);
  } catch (e: any) {
    return `I could not read ${key}: ${e.message}`;
  }

  const [children, remoteLinks] = await Promise.all([
    getChildren(key),
    getRemoteLinks(key),
  ]);

  const { verdict, blockers } = computeBlockers(issue, children);

  const lines: string[] = [];
  lines.push(`**${issue.key} — ${issue.summary}** (${issue.type}, ${issue.status})`);

  if (verdict === 'ready') {
    lines.push('Verdict: **ready** — no open blockers found and the item is resolved.');
  } else if (verdict === 'blocked') {
    lines.push(`Verdict: **blocked** — ${blockers.length} open item(s) stand in the way.`);
  } else {
    lines.push('Verdict: **in progress** — not resolved yet, no hard blockers found.');
  }

  if (blockers.length) {
    lines.push('\nBlockers:');
    for (const b of blockers) {
      lines.push(`- ${b.detail} — ${b.key}: ${b.summary}`.trim());
    }
  }

  const confluenceLinks = remoteLinks.filter((r) => r.url.includes('/wiki/') || r.confluencePageId);
  if (confluenceLinks.length) {
    lines.push('\nLinked Confluence pages:');
    for (const r of confluenceLinks) lines.push(`- [${r.title}](${r.url})`);
  }

  if (children.length) {
    const done = children.filter((c) => c.statusCategory === 'done').length;
    lines.push(`\nProgress: ${done}/${children.length} child issues done.`);
  }

  return lines.join('\n');
}

// Rovo action: Find decisions.
export async function findDecisions(payload: ActionPayload): Promise<string> {
  const key = normaliseKey(payload.issueKey);
  if (!key) {
    return 'Please provide a Jira issue or epic key, for example PROJ-123.';
  }

  let issue;
  try {
    issue = await getIssue(key);
  } catch (e: any) {
    return `I could not read ${key}: ${e.message}`;
  }

  const [comments, remoteLinks] = await Promise.all([
    getComments(key),
    getRemoteLinks(key),
  ]);

  const pageIds = remoteLinks
    .map((r) => r.confluencePageId)
    .filter((id): id is string => Boolean(id));

  const pages: ConfluencePage[] = [];
  for (const id of pageIds) {
    const p = await getPage(id);
    if (p) pages.push(p);
  }

  const decisions = extractDecisions(key, comments, pages);

  if (!decisions.length) {
    const scanned =
      pages.length > 0
        ? `I scanned ${key}'s comments and ${pages.length} linked Confluence page(s)`
        : `I scanned ${key}'s comments (no linked Confluence pages were found)`;
    return `${scanned} and found no explicitly recorded decisions. Decisions may have been made elsewhere or stated informally.`;
  }

  const lines: string[] = [`Decisions recorded against **${issue.key} — ${issue.summary}**:`];
  for (const d of decisions) {
    const who = d.who ? `**${d.who}**` : '_owner not recorded_';
    const where = d.whereUrl ? `[${d.where}](${d.whereUrl})` : d.where;
    lines.push(`- ${who} — ${d.what} _(${where})_`);
  }
  return lines.join('\n');
}
