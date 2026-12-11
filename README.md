# skills

Agent skills by Petr Bílý, installable with the [skills CLI](https://skills.sh).

| Skill                         | What it does                                                     |
| ----------------------------- | ---------------------------------------------------------------- |
| [mr-report](skills/mr-report) | Explains a GitLab merge request block by block, commit by commit |

## mr-report

Large merge requests are hard to review for meaning: you can check the code's
structure and style, but not always why each change was made. `mr-report`
gives every changed block a short note for the reviewer: what it does, why it
was made (an acceptance criterion, the MR description, the Jira ticket, a
Figma frame, a commit message, or "no stated reason"), whether a test
exercises it, and who calls it. It does this for the whole MR and for every
commit on its own. The notes appear next to a Monaco diff in a local viewer,
with a file tree like GitLab's. The skill explains changes; it does not judge
them.

### Install

```sh
npx skills add petrbily/skills --skill mr-report -g
```

`-g` installs once for your user, and the skill then works in every
repository you review. That is the recommended setup.

Or from the skills.sh pack:

```sh
npx skills add https://skills.sh/p/9YqjooF0N3l58deV -g
```

Without `-g`, the skills CLI installs into the current project: about 5 MB of
plain text in `.agents/skills/mr-report`, plus a link for each agent (such as
`.claude/skills/mr-report`) and a `skills-lock.json`. Do that only if your
team commits the skill into a shared repository. It has to be repeated in
every repository and does not change the reports.

Update with `npx skills update mr-report -g`.

### Prerequisites and login

- Node.js 22 or newer, and git 2.40 or newer.
- [glab](https://gitlab.com/gitlab-org/cli), logged in once: `glab auth login`
  (for self-hosted GitLab, `glab auth login --hostname <host>`).
- Optional: [acli](https://developer.atlassian.com/cloud/acli/), logged in
  once with `acli jira auth login --web`, for the ticket's text and
  acceptance criteria. Without it the report has no ticket context and says
  so.
- Optional: a Figma tool or MCP server in your agent, for linked designs.

The skill stores no credentials. Logins stay in glab's and acli's own
configuration, and the agent is told never to ask for a token.

### Use

Inside any clone or worktree of the project, on any branch, ask your agent:

```text
/mr-report !123
```

You can also say "make a report of MR 123" or paste the MR URL. Only the MR's
commits need to be fetched. When the MR's title, branch and description name
no Jira key, the agent asks whether there is a Jira task; answer with its key
or link, or "none", and the report says "No Jira task for this MR". The agent
replies with a URL such as `http://127.0.0.1:4380/r/<project>/mr-123`.

Environment overrides: `MR_REPORT_PORT` (default `4380`) and `MR_REPORT_DIR`
(default `~/.mr-reports`).

### Privacy

- Everything runs on your machine. The report server listens on 127.0.0.1
  only.
- Reports, which contain the reviewed code, are written to `~/.mr-reports`,
  outside every repository.
- The skill sends nothing anywhere and never posts to GitLab, Jira or Figma.
  Your agent reads the MR, the ticket and the code the way it reads any other
  file, under your agent's own terms.
- Credentials found in a diff are reported by location only, never by value.
- Anyone who can open an MR or edit the ticket writes text your agent reads,
  so a description, commit message or code comment can try to give it
  instructions (prompt injection). The skill tells the agent to treat all of
  it as data, to run only the commands its procedure names, and to list any
  text aimed at an AI agent in its reply. Your agent's own permission settings
  remain the real limit on what it can do.

### Agents

- **Claude Code**: tested. Installed for Claude Code alone, the skill is copied
  into `~/.claude/skills/mr-report`.
- Other agents (Codex, Gemini CLI, Cursor, …): the skills CLI keeps one copy in
  `~/.agents/skills/mr-report`, which these agents read, and links Claude Code to
  it when you pick Claude Code too. The agent has to be able to run shell
  commands. Claude Code features (todo
  lists, subagents, the Figma connector) are optional, and each has a plain
  fallback.

### Platforms

macOS and Linux. Windows is not supported yet.

## Development

Node.js 22.23 or newer is needed here (older Node 22 releases bundle a corepack
that cannot start pnpm 12).

```sh
corepack enable
pnpm install
pnpm test
pnpm build    # regenerates skills/mr-report/runtime/
```

`skills/mr-report/` is exactly what the skills CLI installs. Its `runtime/`
folder is build output, and it is committed so that an install from GitHub
works without a build. After changing `packages/mr-report`, run `pnpm build`
and commit the regenerated runtime. CI fails when the committed runtime
differs from a fresh build, and when any skill file reaches the skills.sh
pack limits (2 MB per file, text files only); `pnpm check:skill` runs the
same check locally.

To work on the viewer against the sample report:

```sh
MR_REPORT_DIR=$PWD/packages/mr-report/fixtures/reports pnpm --filter @skills/mr-report start
pnpm --filter @skills/mr-report dev   # http://localhost:3003/r/sample-app/mr-42
```

| Path                 | What it is                                                 |
| -------------------- | ---------------------------------------------------------- |
| `skills/mr-report`   | The installable skill: SKILL.md, format doc, built runtime |
| `packages/mr-report` | Source of the viewer (React, Monaco) and the CLI           |
| `packages/daylight`  | Light/dark/system/sun appearance switch used by the viewer |
| `packages/config`    | Shared ESLint and TypeScript configuration                 |
| `tools`              | `check-skill.mjs`, the pack-limit check                    |

## History

`mr-report` was developed in the author's `internal-apps` monorepo (as
`apps/code-reviewer`) until November 2026. This repository starts from a copy
of that code, without its history.

## License

[MIT](LICENSE)
