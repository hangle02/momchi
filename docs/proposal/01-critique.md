# 01: Critique and novelty assessment

To stress-test the idea, the review played our toughest critics. Each section states the criticism, then whether we think it's fair.

## 1. Novelty: "every piece already exists"

| Our component | Similar existing products (examples) |
|---|---|
| Multiple envelopes for one person | YNAB, Goodbudget (envelope budgeting) |
| Splitting income into pots by % | Monzo Salary Sorter, Revolut pots/vaults |
| Rules attached to envelopes (round-ups, sweeps, scheduled saving) | Qapital (if-this-then-move-money rules) |
| Algorithm decides how much to save | Digit-style automatic saving |
| Chat with an AI about your budget | Cleo; MoMo's own Moni |
| Categorization, unusual-spend alerts, saving tips | **Moni (inside MoMo)** |

**Assessment: fair.** No single component is new. What could be new:
- Rules designed by AI from real history and goals stated in plain language, then **kept up to date** as life changes.
- Built for **irregular income**, which pot and percentage products serve poorly.
- Runs inside an e-wallet people already use, on top of Quỹ capabilities that already exist (Sinh lời, Action Center, recurring reminders).

## 2. Overlap with Moni

> "This is a Moni feature with a different name."

**Assessment: partly fair.** MoMo judges know Moni well. If we present ourselves as a rival, the obvious answer is "fold it into Moni". If we present ourselves as **Moni's operator** (Moni analyzes, we act), the overlap becomes a strength: an obvious extension MoMo could ship.

## 3. Is the LLM really the core?

> "Your analyzer is deterministic, your validator rejects creativity, your fallback is a fixed template. If it works without the LLM, the LLM is just a narrator."

**Assessment: the most dangerous criticism.** The contest requires AI to be the core component. Right now the LLM's unique contribution, the part code can't do, isn't clearly defined in the plan.

## 4. Hindsight bias in the simulation

> "'You could have saved X last month' is fitted and tested on the same data. Of course it looks good."

**Assessment: fair, and judges with a finance background will notice.** It also undercuts our credibility on "explainable" and "no made-up numbers".

## 5. Fixed rules for variable income

> "The student persona with irregular income gets a fixed 280k/day allowance. Fixed rules break exactly when income is irregular."

**Assessment: fair.** The case insight is about *automating persona B's habit*, but the real pain behind it is income variability. The current rule set (fixed %, fixed amounts) doesn't address that.

## 6. The name "Autopilot" versus approving everything

> "Every action needs approval. That's a co-pilot asking permission. Users will either approve without reading or stop opening the Action Center."

**Assessment: fair.** Human-centered design is a principle we should keep, but "approve everything" is the bluntest version of it. We need a **graded** version.

## 7. Designed for a power user

> "Most people don't want six envelopes. That's why they gave up on budgeting apps."

**Assessment: partly fair.** Persona B (6 Quỹ) is the extreme case. The plan already says 3–6 Quỹ. We should make sure the *default* plan is small (2–3 Quỹ) and grows only when needed.

## 8. Nothing real in the demo, circular evaluation

> "Fake money, fake funds, fake data, and the analyzer is tested against labels from your own generator."

**Assessment: fair about the evaluation. Simulated money is acceptable** (the contest allows prototypes). But an analyzer scored against cleanly generated data proves nothing. Real MoMo history is messy: P2P transfer notes without diacritics ("tra tien com", "ck"), mixed languages, vague merchant names.

## 9. Scope against capacity

> "3–4 people, 3–4 weeks, 5 specs, 6 P0 items, 2 LLM providers, $20. You'll ship six half-finished screens."

**Assessment: real risk.** One polished end-to-end flow beats six thin screens at demo time.

## Summary

| # | Criticism | Fair? | Severity |
|---|---|---|---|
| 1 | Components not novel | Yes | Medium (fixed by reframing) |
| 2 | Moni overlap | Partly | Medium (fixed by positioning) |
| 3 | LLM not really core | Yes | **High** |
| 4 | Hindsight bias | Yes | High |
| 5 | Fixed rules vs. variable income | Yes | **High** |
| 6 | Autopilot vs. approving everything | Yes | Medium |
| 7 | Power-user design | Partly | Low |
| 8 | Circular evaluation | Yes | Medium |
| 9 | Scope too wide | Yes | High |
