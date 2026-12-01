# 03: Scope, evidence and next steps

## Priorities

| Priority | Proposals | Reason |
|---|---|---|
| **Must** | P1 variable income, P3 honest backtest, P5 play-forward demo | Together they answer the three most damaging criticisms: novelty, "fake AI", "doesn't act" |
| **Should** | P2 LLM-specific jobs, P4 tiered autonomy, P6 Moni positioning | High impact; P6 costs almost nothing |
| **Could** | P7 goal-lock, P8 small by default | Cheap differentiators if time allows |

## Proposed scope changes to the current MVP

| Current P0 item | Proposal |
|---|---|
| Demo login + 3 personas | **Keep.** Make transaction descriptions messier (P2) |
| CSV upload | **Defer** to stretch |
| "AI understands you" insights screen | **Keep**, add an income-variability insight |
| Fund plan screen | **Keep.** Merge the separate "Funds" screen into it |
| 30-day simulation | **Change** to a held-out-month backtest (P3) plus play-forward mode (P5) |
| Chat agent + Action Center | **Keep**, add tiered autonomy (P4) |
| Funds list UI | **Merge** into the Plan screen |

Net effect: fewer screens, one stronger end-to-end story.

## Target demo story (about 3 minutes)

1. Pick the `freelancer` persona → the AI explains their irregular income in plain language.
2. The AI proposes 3 Quỹ with priority rules and income smoothing, each with a reason based on their own numbers.
3. Backtest on a month the AI didn't see → "bills always covered, 1.2tr saved, 92% confidence".
4. Chat: "Đà Lạt next month, 3tr" → the AI negotiates the trade-off and creates a proposal.
5. Play the month forward → income arrives late, the AI makes small automatic moves and asks approval for a big one.
6. *(If P7 is built)* Try sending goal money to a stranger → warning and cooling-off period.

## Evidence to collect (before and during the build)

| Evidence | How | Used in |
|---|---|---|
| Real user pain | 5–10 short interviews with fellow students and freelancers: how many Quỹ, what they do by hand, how irregular their income is | Slides (problem), validates P1 |
| Analyzer accuracy on messy data | Labeled synthetic data with realistic noise; optionally a few anonymized real exports from volunteers | Slides (credibility) |
| Planner reliability | % of plans valid on the first try, % needing retry, % falling back to the template | Slides (AI is core but safe) |
| Backtest results | Held-out-month and randomized-run results for each persona | Demo and slides |
| LLM cost per session | Token logs | Budget tracking, slides |

## Decisions the team needs to make

- [ ] **D1.** Adopt the new positioning (irregular income + "Moni's operator")?
- [ ] **D2.** Change the principle from "AI never acts" to tiered autonomy (P4)?
- [ ] **D3.** Defer CSV upload and merge the Funds screen into Plan?
- [ ] **D4.** Promote the goal-lock (P7) to a small P0?
- [ ] **D5.** Who runs the user interviews, and by when?

## After decisions are made

1. Update `docs/implementation-plan.md` with the adopted proposals.
2. Update `.kiro/steering/product.md` (positioning, principles) and `.kiro/steering/structure.md` (screens, API) where affected.
3. Revise the Kiro specs (`analyzer`, `planner`, `rule-engine`, `chat-agent`, `frontend-core`) to match, before implementation starts.
