# Deploy guide

The app is built and ready. These are the exact steps to register, deploy and
install it on an Atlassian developer site (target site: `kshitij-gera-dev.atlassian.net`).

## Prerequisites

- Node.js 22.23.4+ (or 24.22.1+) — the Forge CLI 16.x requires it.
- Forge CLI: `npm install -g @forge/cli@latest`
- A Forge API token for the dev-site account.

## Headless / CI auth (no desktop keychain)

The CLI uses the OS keychain by default. On a headless box, skip the keychain by
exporting credentials instead of `forge login`:

```bash
export FORGE_EMAIL="<dev-site account email>"
export FORGE_API_TOKEN="<token>"
# one-time, avoids the interactive analytics prompt in non-TTY shells:
forge settings set usage-analytics false
```

## Build → deploy → install

```bash
npm install          # install @forge/api etc.
npm run typecheck    # optional: tsc --noEmit, should be clean

forge register       # creates the app and writes `app.id` into manifest.yml
forge deploy         # deploys to the development environment
forge install        # choose Jira, then run again and choose Confluence
#   -> select site: kshitij-gera-dev.atlassian.net
```

`forge register` edits `manifest.yml` to add the real `app.id`. Commit that change
back to the repo so the live id is recorded:

```bash
git add manifest.yml && git commit -m "Register app id" && git push
```

## "Start sharing your app" installation link

After `forge deploy` + `forge install`, generate the shareable installation link so
judges can install it:

```bash
forge install --list        # confirm the installation
```

Then open the app in the Atlassian developer console
(<https://developer.atlassian.com/console/myapps/>) → your app → **Distribution** →
enable sharing, which produces the public **"start sharing your app"** installation
URL for the Codegeist submission.

## Try it

Open **Rovo Chat** on the dev site and talk to **Ship Readiness**:

- "What blocks PROJ-123?"
- "Who decided what on this epic?"

## If something fails

Deploy/build errors come back to the app author to fix. Capture the full output of
the failing `forge` command (re-run with `--verbose`) and send it over.
