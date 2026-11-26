# analysis.json format

What the agent writes into the snapshot directory. `mr-report assemble` merges it
with the MR, files and ticket data and validates the result; its error
messages name the exact field (`analysis.json:blocks[0].what`) or the
cross-reference that is wrong (`ends at line 99 but src/a.ts has 6 lines`).

```jsonc
{
  "figma": { "status": "read" | "not-linked" | "unavailable", "frames": [{ "url": "…", "title": "…" }] },
  "groups": [Group, …],   // reading order is fixed by kind, see SKILL.md
  "blocks": [Block, …]
}
```

## Block

```jsonc
{
  "id": "b1",                       // unique; referenced by groups
  "title": "exportCsv(): new function",
  "change": "added" | "changed" | "removed" | "moved",
  "ranges": [                       // at least one
    { "path": "src/export/exportCsv.ts", "new": { "start": 1, "end": 6 } }
  ],
  "what": "1–3 plain sentences.",
  "why": { "source": "ac" | "mr" | "ticket" | "figma" | "commit" | "inferred" | "none",
           "acIds": ["AC2"],        // required (non-empty) for "ac"; AC ids from the ticket
           "text": "…",             // "" for "none"
           "commit": "<sha>" },     // for "commit" in the whole-MR notes
  "tests": { "status": "in-mr" | "in-repo" | "none" | "not-applicable",
             "refs": [{ "path": "…", "line": 3, "inMr": true }] },   // required for in-mr / in-repo
  "callers": { "count": 6, "allUpdated": true, "refs": [ … ] },     // optional
  "warnings": []                    // optional
}
```

Range rules:

- `path` is the file's **new** path as listed in `files.json` (for a renamed
  file too; `old` lines then refer to its old content).
- `old` only on files that are not `added`; `new` only on files that are not
  `deleted`; neither on `binary` files except a whole-file range.
- Lines are 1-based, inclusive, and within the file's line count on that side.
- Omit both `old` and `new` for a whole-file block.

## Group

```jsonc
{
  "id": "g-ac2",
  "kind": "ac" | "feature" | "carried" | "tests" | "unexplained",
  "title": "Export respects active filters",
  "acIds": ["AC2"],                 // for kind "ac"; [] otherwise
  "blockIds": ["b1"]                // at least one; every block in exactly one group
}
```

## Worked example

From a synthetic MR "PROJ-123 Export expense list to CSV" (ACs: AC1 export
button, AC2 respects filters, AC3 locale dates).

```json
{
  "figma": { "status": "not-linked", "frames": [] },
  "groups": [
    {
      "id": "g-ac1",
      "kind": "ac",
      "title": "Export button on the expense list",
      "acIds": ["AC1"],
      "blockIds": ["b2"]
    },
    {
      "id": "g-ac2",
      "kind": "ac",
      "title": "Export respects active filters",
      "acIds": ["AC2"],
      "blockIds": ["b1"]
    },
    {
      "id": "g-carried",
      "kind": "carried",
      "title": "Carried along",
      "acIds": [],
      "blockIds": ["b3"]
    },
    {
      "id": "g-unexplained",
      "kind": "unexplained",
      "title": "Unexplained",
      "acIds": [],
      "blockIds": ["b5"]
    }
  ],
  "blocks": [
    {
      "id": "b1",
      "title": "exportCsv(): new function",
      "change": "added",
      "ranges": [{ "path": "src/export/exportCsv.ts", "new": { "start": 1, "end": 6 } }],
      "what": "Builds the CSV text from the expenses that are visible right now. It reuses applyFilters(), so the file matches what is on screen.",
      "why": {
        "source": "ac",
        "acIds": ["AC2"],
        "text": "Export respects active filters"
      },
      "tests": {
        "status": "in-mr",
        "refs": [{ "path": "src/export/exportCsv.test.ts", "line": 3, "inMr": true }]
      },
      "warnings": []
    },
    {
      "id": "b2",
      "title": "Header: export button added",
      "change": "changed",
      "ranges": [
        {
          "path": "src/expenses/ExpenseList.tsx",
          "old": { "start": 7, "end": 7 },
          "new": { "start": 8, "end": 11 }
        },
        { "path": "src/expenses/ExpenseList.tsx", "new": { "start": 2, "end": 2 } }
      ],
      "what": "Passes the current rows and filters into the new ExportButton in the list header.",
      "why": {
        "source": "ac",
        "acIds": ["AC1"],
        "text": "Export button on the expense list"
      },
      "tests": { "status": "none", "refs": [] },
      "warnings": []
    },
    {
      "id": "b3",
      "title": "formatAmount(): moved, not changed",
      "change": "moved",
      "ranges": [
        {
          "path": "src/expenses/ExpenseRow.tsx",
          "old": { "start": 2, "end": 5 },
          "new": { "start": 2, "end": 2 }
        },
        { "path": "src/utils/format.ts", "new": { "start": 1, "end": 3 } }
      ],
      "what": "Moved out of ExpenseRow into utils/format.ts. The body is identical; ExpenseRow now imports it.",
      "why": {
        "source": "inferred",
        "acIds": [],
        "text": "Probably moved so the CSV export can reuse it."
      },
      "tests": {
        "status": "in-repo",
        "refs": [
          { "path": "src/expenses/ExpenseRow.test.tsx", "line": 12, "inMr": false }
        ]
      },
      "callers": {
        "count": 6,
        "allUpdated": true,
        "refs": [{ "path": "src/expenses/ExpenseRow.tsx", "line": 10, "inMr": true }]
      },
      "warnings": []
    },
    {
      "id": "b5",
      "title": "Lockfile: date-fns added",
      "change": "changed",
      "ranges": [{ "path": "package-lock.json" }],
      "what": "Adds date-fns 3.6.0 to the lockfile. No package.json change in this MR declares it.",
      "why": { "source": "none", "acIds": [], "text": "" },
      "tests": { "status": "not-applicable", "refs": [] },
      "warnings": []
    }
  ]
}
```

## Per commit

`commits/<sha>/analysis.json` has the same `groups` and `blocks` as above,
without `figma`. Ranges and `path`s refer to that commit's own
`commits/<sha>/files.json` (old = the commit's first parent, new = the
commit). A block may cite the commit's own message with
`{"source": "commit", "text": "<quote>"}` — no `commit` field needed there.

## Per-commit example

The sample MR's second commit, "Move formatAmount to utils — So the CSV export
can reuse it. Also renames the constants file.":

Note b6: the message explains the rename, not the page size change, which is
the block's only changed line — so its reason is `none`, not the message.

```json
{
  "groups": [
    {
      "id": "g-carried",
      "kind": "carried",
      "title": "Carried along",
      "acIds": [],
      "blockIds": ["b3", "b6"]
    },
    {
      "id": "g-unexplained",
      "kind": "unexplained",
      "title": "Unexplained",
      "acIds": [],
      "blockIds": ["b5"]
    }
  ],
  "blocks": [
    {
      "id": "b3",
      "title": "formatAmount(): moved, not changed",
      "change": "moved",
      "ranges": [
        {
          "path": "src/expenses/ExpenseRow.tsx",
          "old": { "start": 2, "end": 5 },
          "new": { "start": 2, "end": 2 }
        },
        { "path": "src/utils/format.ts", "new": { "start": 1, "end": 3 } }
      ],
      "what": "Moved out of ExpenseRow into utils/format.ts. The body is identical; ExpenseRow now imports it.",
      "why": {
        "source": "commit",
        "acIds": [],
        "text": "So the CSV export can reuse it."
      },
      "tests": {
        "status": "in-repo",
        "refs": [
          { "path": "src/expenses/ExpenseRow.test.tsx", "line": 12, "inMr": false }
        ]
      },
      "warnings": []
    },
    {
      "id": "b5",
      "title": "Lockfile: date-fns added",
      "change": "changed",
      "ranges": [{ "path": "package-lock.json" }],
      "what": "Adds date-fns 3.6.0 to the lockfile. No package.json change in this commit declares it.",
      "why": { "source": "none", "acIds": [], "text": "" },
      "tests": { "status": "not-applicable", "refs": [] },
      "warnings": []
    },
    {
      "id": "b6",
      "title": "Constants file renamed, page size 20 → 50",
      "change": "changed",
      "ranges": [
        {
          "path": "src/expenses/renamed file.ts",
          "old": { "start": 2, "end": 2 },
          "new": { "start": 2, "end": 2 }
        }
      ],
      "what": "The file is renamed and PAGE_SIZE goes from 20 to 50.",
      "why": { "source": "none", "acIds": [], "text": "" },
      "tests": { "status": "none", "refs": [] },
      "warnings": []
    }
  ]
}
```
