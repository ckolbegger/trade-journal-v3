# D10 prefactor provenance

Recorded 2026-12-04 at the session's location checks (handoff, section 1), on `claude-opus-5.5` at `9ef4904c` (plan revision 141, tag `claude-opus-5.5-plan-r141`), code base `claude-opus-5.5-d11` (`acc25e5c`). Every location check matched; `.claude/worktrees` holds only this implementation's old D9 and D9A-R lane worktrees (`d09-*`, `d09ar-*`). `git diff --name-only claude-opus-5.5-d11 HEAD -- src e2e tests tools bench package.json .claude .githooks` printed nothing.

| Item | Value |
|---|---|
| Node | v26.12.0 |
| `npm ci` | exit 0 |
| `npx vitest run --project unit` | 289 files, 3543 tests passed |
| `npx vitest run tests/integration` | 178 files, 459 tests passed |
| `ocr llm test` | ✓ Connection test successful, but on ocr's default provider (anthropic, model claude-opus-5-5), which reviews don't use; `llm test` takes no `--provider` |
| ChatGPT route (the one every review uses, `--provider chatgpt --model gpt-6.1-sol`) | `ocr llm models` lists gpt-6.1-sol; `.claude/scripts/ocr-usage-wait.sh` probe exit 0, "ChatGPT review worked (complete)" (2026-12-04 23:22 local). Checked at the user's direction: ocr reviews run on ChatGPT, never a Claude model |
| Ports 5175, 4175, 9341, 9342 | nothing listening |
| `git rev-parse --git-path hooks` | `.githooks` |
