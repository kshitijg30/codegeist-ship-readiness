// Runs the app's own deterministic analysis (src/lib/analyze.ts) against a live
// Jira issue. Same code path the Rovo actions call; only the transport differs
// (direct REST with an API token instead of Forge's asUser()).
//   JIRA_BASE=https://site.atlassian.net JIRA_EMAIL=... JIRA_TOKEN=... node scripts/demo.mjs SRD-1
import { computeBlockers, extractDecisions } from '../.demo/analyze.js';

const base = process.env.JIRA_BASE;
const email = process.env.JIRA_EMAIL;
const token = process.env.JIRA_TOKEN;
const key = process.argv[2] || 'SRD-1';

const auth = 'Basic ' + Buffer.from(`${email}:${token}`).toString('base64');
async function get(path) {
  const res = await fetch(base + path, { headers: { Authorization: auth, Accept: 'application/json' } });
  if (!res.ok) throw new Error(`${path} -> ${res.status}`);
  return res.json();
}

const raw = await get(`/rest/api/3/issue/${key}?fields=summary,status,issuetype,assignee,resolution,duedate,priority,issuelinks,labels`);
const f = raw.fields;
const links = [];
for (const l of f.issuelinks ?? []) {
  for (const [dir, i] of [['outward', l.outwardIssue], ['inward', l.inwardIssue]]) {
    if (!i) continue;
    links.push({
      type: dir === 'outward' ? (l.type?.outward ?? l.type?.name) : (l.type?.inward ?? l.type?.name),
      direction: dir, key: i.key, summary: i.fields?.summary ?? '',
      status: i.fields?.status?.name ?? 'Unknown',
      statusCategory: i.fields?.status?.statusCategory?.key ?? 'new',
    });
  }
}
const issue = {
  key: raw.key, summary: f.summary, type: f.issuetype?.name ?? 'Issue',
  status: f.status?.name ?? 'Unknown',
  statusCategory: f.status?.statusCategory?.key ?? 'new',
  resolved: Boolean(f.resolution), assignee: f.assignee?.displayName ?? null,
  dueDate: f.duedate ?? null, priority: f.priority?.name ?? null,
  flagged: (f.labels ?? []).some((l) => /flag|impediment/i.test(l)),
  links, webUrl: `/browse/${raw.key}`,
};

const kids = await get(`/rest/api/3/search/jql?jql=${encodeURIComponent(`parent = "${key}"`)}&fields=summary,status,resolution,assignee&maxResults=100`).catch(() => ({ issues: [] }));
const children = (kids.issues ?? []).map((i) => ({
  key: i.key, summary: i.fields?.summary ?? '', status: i.fields?.status?.name ?? 'Unknown',
  statusCategory: i.fields?.status?.statusCategory?.key ?? 'new',
  resolved: Boolean(i.fields?.resolution), assignee: i.fields?.assignee?.displayName ?? null,
  webUrl: `/browse/${i.key}`,
}));

const comments = await get(`/rest/api/3/issue/${key}/comment`).catch(() => ({ comments: [] }));
const flat = (c) => {
  const walk = (n) => (n?.type === 'text' ? n.text : (n?.content ?? []).map(walk).join(' '));
  return (c.body?.content ?? []).map((b) => walk(b)).join('\n');
};
const cmts = (comments.comments ?? []).map((c) => ({
  author: c.author?.displayName ?? 'Unknown', body: flat(c), created: c.created ?? '',
}));

const { verdict, blockers } = computeBlockers(issue, children);
const decisions = extractDecisions(key, cmts, []);

console.log(`Ship Readiness - ${issue.key}`);
console.log(`${issue.key} - ${issue.summary} (${issue.type}, ${issue.status})`);
console.log('');
if (verdict === 'ready') console.log('Verdict: ready - no open blockers found and the item is resolved.');
else if (verdict === 'blocked') console.log(`Verdict: blocked - ${blockers.length} open item(s) stand in the way.`);
else console.log('Verdict: in progress - not resolved yet, no hard blockers found.');
if (blockers.length) {
  console.log('');
  console.log('Blockers:');
  for (const b of blockers) console.log(`- ${b.detail} - ${b.key}: ${b.summary}`);
}
if (decisions.length) {
  console.log('');
  console.log('Decisions:');
  for (const d of decisions) console.log(`- ${d.what}${d.who ? ` (${d.who})` : ''} - ${d.where}`);
}
