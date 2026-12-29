# Token-Efficiency & Output Quality Rule

- **Search first, read bounded:** Use `rg` with line numbers to find exact symbols before reading narrow line slices (`StartLine`/`EndLine`). Never scan full repos unnecessarily.
- **Batch in parallel:** Group independent reads, searches, and edits into a single turn.
- **Surgical diffs only:** Edit only the target lines; preserve unrelated code and comments.
- **Bounded tool output:** Filter command outputs (`head`, `tail`, `--json --jq`, targeted checks).
- **Verify thoroughly, report concisely:** Run syntax/smoke/build checks before finishing, then reply with concise, high-signal verified results (no filler or summaries of unchanged files).
