# mr-report

An agent skill that explains a GitLab merge request to its reviewer. Every
changed block, for the whole MR and for each commit, gets a note on what it
does, why it was made, whether it is tested and who calls it. The notes are
served next to a Monaco diff on `http://127.0.0.1:4380`.

```sh
npx skills add petrbily/skills --skill mr-report -g
```

- `SKILL.md`: the procedure the agent follows.
- `analysis-format.md`: the notes format the agent writes.
- `runtime/`: the built CLI and viewer, run with `node`. Do not edit it; it is
  generated from `packages/mr-report`.

Prerequisites, login, privacy and development notes are in the
[repository README](https://github.com/petrbily/skills#readme).
