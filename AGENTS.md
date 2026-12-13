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

## The other standing rules

- **AI actions:** everything a user can change must be reachable by the local
  AI. See `AI-ACTIONS.md`.
- **Docs:** every feature gets a line in `DOC.md` with the version bump.
- **Widget look:** a running-window card is not a copy of the widget.
