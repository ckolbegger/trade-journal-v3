# D11 provenance

Recorded 2026-11-28 at the session's location checks (handoff, section 1), on `claude-opus-5.5` at `632bee33` (plan revision 135, tag `claude-opus-5.5-plan-r135`), code base `claude-opus-5.5-d9.5` (`2069ab9d`). Every location check matched; `.claude/worktrees` holds only this implementation's old D9 and D9A-R lane worktrees.

| Item | Value |
|---|---|
| Node | v26.12.0 |
| `npm ci` | exit 0 |
| `npx vitest run --project unit` | 268 files, 3295 tests passed |
| `npx vitest run tests/integration` | 163 files, 398 tests passed |
| `ocr llm test` | ✓ Connection test successful (default provider anthropic, model claude-opus-5-5; reviews pass `--provider chatgpt --model gpt-6.1-sol`) |
| Ports 5175, 4175, 9341, 9342 | nothing listening |
