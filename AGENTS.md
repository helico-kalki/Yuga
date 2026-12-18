# Rules for AI agents

Read this before you touch the code. These rules outrank habit.

## English first

The app is **English first**. English is the language the UI shows by
default, and English is the language of every stored label.

- Never show a German word in the UI. "Angepinnt" is **"Pinned"**.
  "Datei-Sammlungen" is **"File Collections"**. "Sammlungen" is
  **"Collections"**.
- Visible text goes through `tr()` (German key, English value in `uiEn` in
  `src/lib/i18n.ts`) or through `t()` for `files.*` keys. A raw German literal
  in a component is a bug.
- Data that the user sees and that is saved to the workspace (database names,
  table names, entry names, widget labels) is stored in English. Never store a
  German label and translate it later.
- German is only a translation, never the source of truth. 
- VERY IMPORTANT: Change a non-translated German text if you encounter one!

## The other standing rules

- **AI actions:** everything a user can change must be reachable by the local
  AI. See **AI actions** below.
- **Docs:** every feature gets a line in `DOC.md` with the version bump.
- **Widget look:** a running-window card is not a copy of the widget.

## AI actions

Everything a user can change in Yuga must also be reachable by the local AI in
the Terminal. This is a product rule, not an optional extra: a feature without
an action is considered incomplete.

### Protocol

The model ends its answer with one action per line:

```
[[set-route from="Berlin" to="Kopenhagen"]]
```

- One `[[type key="value"]]` line per action, double quotes, no JSON and no
  code fences.
- The chat strips action lines from the visible answer and shows a clickable
  chip. Nothing is applied until the chip is clicked.
- `src/lib/aiActions.ts` owns parsing (`splitActions`), descriptions
  (`describeAiAction`), prompt help (`appActionHelp`, `workspaceActionHelp`)
  and application (`applyAiAction`). Malformed JSON from older prompts is
  hidden and salvaged where possible.

### Default coverage

New persisted state is AI-editable without writing a new action:

- `[[set-field path="any.dotted.field" value="..."]]` changes any field of the
  open file. Numbers and `true`/`false` are typed automatically. This covers
  new map, pix, form, trax and document fields by default.
- `[[set-element id="..." property="..." value="..."]]` changes any property of
  a Dox/Canvas element; ids are listed in the system prompt.
- `[[set-title name="..."]]` renames the open file.

Complex operations need a semantic action so the AI does not have to invent
coordinates or storage details: routes and markers, element insertion and
removal, tracks and clips, page setup, files, tasks, events,
mail drafts and settings. See the `appActionHelp` / `workspaceActionHelp`
catalogs in `src/lib/aiActions.ts`.

Compound results are built from several actions, not from one giant action: a
hollow pentagon prism is `[[add-sketch sides="5" radius="20"]]`, then
`[[extrude-sketch h="20" name="Prism"]]`, then the inner polygon with
`[[add-sketch sides="5" radius="14"]]` and `[[extrude-sketch h="20" op="cut"
target="Prism"]]`. With **Auto-Aktionen** off the user confirms each chip; with
it on all actions of one answer run in order.

### Adding a feature

1. Persist its state in the file doc or workspace.
2. Prefer an existing generic action (`set-field`, `set-element`) when the
   feature is plain data.
3. For operations with side effects, add a semantic action to `KNOWN`,
   `describeAiAction`, the relevant help catalog and `applyAiAction`.
4. If the feature is workspace-wide (not tied to one file), add it to
   `workspaceActionHelp` and `WORKSPACE_TYPES`.
5. Verify that the action updates an open editor live via `useFileUpdated`.
