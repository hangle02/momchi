# Proposal: Strengthening Quỹ Autopilot

**Status:** Draft for team discussion. Nothing here is decided or implemented yet.
**Scope:** Changes to the product idea and MVP scope, based on a "red team" review that played the role of competitors and critical judges.

## Why this proposal

The current idea (AI reads payment history → proposes Quỹ + rules → simulates → operates with approval) is sound, but a critical review found three serious weak points:

1. **Novelty:** each component already exists elsewhere (envelope budgeting, salary splitting into pots, rule-based auto-saving, AI budget chat). What makes us different is narrower than the current pitch.
2. **"Fake AI" risk:** with a deterministic analyzer, a strict validator and a 50/30/20 fallback, judges may ask whether the LLM is really the core.
3. **"Doesn't actually act":** everything is simulated and every action needs approval, so the demo risks looking like a form that produces a chart.

## Proposed new positioning

> **An AI that designs and keeps adjusting money rules for people with irregular income, inside an e-wallet they already use.**
> Moni is the analyst, Quỹ Autopilot is the operator.

## Files

| File | Contents |
|---|---|
| [01-critique.md](01-critique.md) | Weaknesses raised by each critic persona, and how novel the idea really is |
| [02-improvements.md](02-improvements.md) | 8 proposed improvements: the problem each solves, what it changes, rough cost |
| [03-scope-and-next-steps.md](03-scope-and-next-steps.md) | Priorities, what to cut, how to gather evidence, decisions the team needs to make |
| [04-cohort-prior-and-blending.md](04-cohort-prior-and-blending.md) | New accounts: starting estimate from people like you (GSO 2024 living-standards survey), then blend in the user's own records (steps 1–2 implemented, step 3 open) |
| [05-nha-minh-con-nho.md](05-nha-minh-con-nho.md) | Nhà Mình for children under 15: chores and rewards (money or stars), a savings goal, a yearly lì xì book, and the switch at age 15 (mostly implemented 12/12/2026; status table at the top) |

## The short version

If we only adopt three changes:

1. **Make variable income the core:** priority-based allocation plus income smoothing ([P1](02-improvements.md#p1-make-variable-income-the-hero)).
2. **Run an honest backtest:** build the plan from months 1–2, test it on month 3 ([P3](02-improvements.md#p3-honest-backtest-instead-of-hindsight)).
3. **Show a live demo:** a "play the month forward" mode with tiered autonomy ([P4](02-improvements.md#p4-tiered-autonomy), [P5](02-improvements.md#p5-play-the-month-forward-demo)).
