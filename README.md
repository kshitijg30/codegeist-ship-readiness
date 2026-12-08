# Ship Readiness — a Forge Rovo agent

A [Forge](https://developer.atlassian.com/platform/forge/) app for
[Codegeist 2026](https://codegeist2026.devpost.com/). It adds a **Rovo agent**
called *Ship Readiness* that reads a Jira issue or epic and its linked Confluence
pages and answers two questions teams keep asking before a release:

1. **What blocks this release?**
2. **Who decided what?**

It targets the **Best Rovo agents** and **Best Teamwork Graph integration** bonus
prizes.

## What it does

The agent exposes two Rovo actions:

- **Assess ship readiness** (`assess-readiness`) — given an issue/epic key, gathers
  blocking issue links, unresolved child issues, flagged items and status straight
  from Jira, then returns a one-line verdict (blocked / in progress / ready) and the
  specific blockers with their keys and statuses, plus the linked Confluence pages.
- **Find decisions** (`find-decisions`) — scans the issue's comments and its linked
  Confluence pages for recorded decisions and returns *who decided what, and where*,
  with a link back to the source.

The blocker and decision logic lives in deterministic TypeScript
(`src/lib/analyze.ts`); the model is used only to phrase the result and to pick
which action to call. Facts are always cited back to a Jira key or a Confluence
page so a user can verify them.

## How it reads your work

- **Jira REST** (`/rest/api/3/...`) — issue fields, issue links, epic children,
  comments and remote links. Called as the signed-in user, so results respect that
  user's permissions.
- **Confluence REST** (`/wiki/api/v2/pages/...`) — the body of each linked page.
- **Teamwork Graph** (`requestTeamworkGraph`) — used to enrich an issue with its
  graph node (status, assignee). The call is defensive: if the curated query is not
  available on a site it falls back silently to the REST path. See
  `src/lib/teamworkGraph.ts`.

## Project layout

```
manifest.yml              Forge modules: rovo:agent + two actions + functions
src/index.ts              Action handlers (assessReadiness, findDecisions)
src/lib/jira.ts           Jira REST reads + ADF/text helpers
src/lib/confluence.ts     Confluence page fetch + storage->text
src/lib/teamworkGraph.ts  Teamwork Graph (GraphQL) enrichment
src/lib/analyze.ts        Deterministic blocker + decision logic
src/prompts/agent-prompt.md  The Rovo agent prompt
```

## Run it yourself

Requires the [Forge CLI](https://developer.atlassian.com/platform/forge/getting-started/)
and a free Atlassian developer site with Rovo enabled.

```bash
npm install
forge login            # email + API token
forge register         # creates your own app id and writes it into manifest.yml
forge deploy
forge install          # install onto your Jira/Confluence site
```

Then open Rovo Chat on your site and talk to **Ship Readiness**, e.g.
*"What blocks PROJ-123?"* or *"Who decided what on this epic?"*.

## License

[MIT](./LICENSE) © 2026 Kshitij Gera
