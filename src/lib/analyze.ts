import { Issue, ChildIssue, IssueLink } from './jira';
import { ConfluencePage } from './confluence';

// --- Blockers (deterministic; the model only phrases the output) ---

export interface Blocker {
  kind: 'blocking-link' | 'open-child' | 'flagged' | 'no-due-date' | 'self-open';
  key: string;
  summary: string;
  status: string;
  detail: string;
}

const BLOCKING_LINK_TYPES = ['is blocked by', 'blocks', 'depends on', 'is caused by'];

export function computeBlockers(
  issue: Issue,
  children: ChildIssue[]
): { verdict: 'blocked' | 'ready' | 'in-progress'; blockers: Blocker[] } {
  const blockers: Blocker[] = [];

  // 1. Blocking issue links that are not yet done.
  for (const link of issue.links) {
    const isBlocking = BLOCKING_LINK_TYPES.some((t) => link.type.toLowerCase().includes(t));
    if (isBlocking && link.statusCategory !== 'done') {
      blockers.push({
        kind: 'blocking-link',
        key: link.key,
        summary: link.summary,
        status: link.status,
        detail: `${issue.key} ${link.type} ${link.key} (${link.status})`,
      });
    }
  }

  // 2. Unresolved children of an epic/parent.
  for (const child of children) {
    if (child.statusCategory !== 'done') {
      blockers.push({
        kind: 'open-child',
        key: child.key,
        summary: child.summary,
        status: child.status,
        detail: `child ${child.key} is ${child.status}${child.assignee ? `, assigned to ${child.assignee}` : ', unassigned'}`,
      });
    }
  }

  // 3. The issue itself is flagged / impediment.
  if (issue.flagged) {
    blockers.push({
      kind: 'flagged',
      key: issue.key,
      summary: issue.summary,
      status: issue.status,
      detail: `${issue.key} is flagged as an impediment`,
    });
  }

  // 4. Still open with no due date set (soft signal).
  if (issue.statusCategory !== 'done' && !issue.dueDate && children.length === 0) {
    blockers.push({
      kind: 'no-due-date',
      key: issue.key,
      summary: issue.summary,
      status: issue.status,
      detail: `${issue.key} is ${issue.status} with no due date set`,
    });
  }

  const hard = blockers.filter((b) => b.kind === 'blocking-link' || b.kind === 'open-child' || b.kind === 'flagged');
  let verdict: 'blocked' | 'ready' | 'in-progress';
  if (hard.length > 0) verdict = 'blocked';
  else if (issue.statusCategory === 'done') verdict = 'ready';
  else verdict = 'in-progress';

  return { verdict, blockers };
}

// --- Decisions (scan Jira comments + Confluence pages) ---

export interface Decision {
  what: string;
  who: string | null;
  where: string; // source label
  whereUrl: string | null;
}

const DECISION_MARKERS = [
  /\bdecision\b\s*[:\-]/i,
  /^DECISION:/m,
  /\bwe decided\b/i,
  /\bdecided to\b/i,
  /\bagreed\b\s*(to|that)\b/i,
  /\bwe will\b/i,
  /\bgoing with\b/i,
  /\bchose\b/i,
];

const OWNER_MARKERS = /(owner|decided by|by|driver|dri)\s*[:\-]?\s*@?([A-Z][a-zA-Z.'-]+(?:\s+[A-Z][a-zA-Z.'-]+)?)/;

function extractFromText(text: string, where: string, whereUrl: string | null): Decision[] {
  const out: Decision[] = [];
  const lines = text.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  for (const line of lines) {
    if (DECISION_MARKERS.some((re) => re.test(line))) {
      const ownerMatch = line.match(OWNER_MARKERS);
      out.push({
        what: line.replace(/^DECISION:\s*/i, '').slice(0, 300),
        who: ownerMatch ? ownerMatch[2] : null,
        where,
        whereUrl,
      });
    }
  }
  return out;
}

export function extractDecisions(
  issueKey: string,
  comments: { author: string; body: string; created: string }[],
  pages: ConfluencePage[]
): Decision[] {
  const out: Decision[] = [];

  for (const c of comments) {
    for (const d of extractFromText(c.body, `Jira comment on ${issueKey}`, `/browse/${issueKey}`)) {
      // A decision stated in a comment is attributed to the comment author when no explicit owner was named.
      out.push({ ...d, who: d.who ?? c.author });
    }
  }

  for (const p of pages) {
    out.push(...extractFromText(p.text, `Confluence: ${p.title}`, p.url));
  }

  return out;
}
