# 02: Proposed improvements

Each proposal lists the criticism it answers (numbers refer to [01-critique.md](01-critique.md)), what changes compared with `docs/implementation-plan.md`, and a rough cost. Cost: **S** = under 2 person-days, **M** = 2–5, **L** = over 5.

---

## P1. Make variable income the hero

**Answers:** #1 novelty, #5 fixed rules
**Cost:** M

**Proposal**
- **Priority-based allocation** (waterfall) as the main income rule: when money arrives, fill bills first → reach a minimum buffer → goals → everything left goes to savings. Percentages and fixed amounts become optional.
- **Income smoothing:** a buffer Quỹ pays the user a steady daily or weekly "salary". The AI recalculates the amount as real income comes in, so the allowance adjusts instead of staying fixed at 280k.
- The `freelancer` and `sinhvien` personas become the main demo story. `vanphong` (steady salary) becomes the control case.

**What changes in the current plan**
- The rule set: `on_income_split` gets a priority/waterfall mode, and `daily_allowance` gets a dynamic mode tied to the buffer.
- The pitch and slides lead with "built for irregular income".

---

## P2. Give the LLM jobs code can't do

**Answers:** #3 LLM not core, #8 messy data
**Cost:** M

**Proposal.** Define the LLM's unique responsibilities explicitly:
1. **Goals and constraints in plain language → rules.** E.g. "Laptop by Tết, Mom sends money irregularly, I eat out on weekends" becomes a set of rules plus the reasoning behind each.
2. **Making sense of messy Vietnamese transactions:** P2P notes without diacritics, slang, unclear merchants.
3. **Negotiating trade-offs in chat:** "Đà Lạt costs 3tr. Your goal slips 3 weeks, or cut the daily allowance by 40k. Which do you prefer?"

Present the validator as **"the LLM is creative, code keeps it safe"**. Plans for different personas and goals must look very different, so it's clear the template isn't doing the work.

**What changes**
- The synthetic data generator should produce messy, realistic transaction descriptions (to be designed later).
- Add a demo moment where a judge types their own goal and sees a tailored plan.

---

## P3. Honest backtest instead of hindsight

**Answers:** #4 hindsight bias
**Cost:** S–M

**Proposal**
- Build the plan from months 1–2 and **test it on month 3**, which the plan hasn't seen.
- Optional: run the simulation many times with randomly varied income and report risk, e.g. "92% chance the bills fund never runs out".
- In the UI, use wording like "tested on a month the AI didn't see".

**What changes:** the simulation spec (`rule-engine`) gets train/test month splitting and, optionally, randomized runs.

---

## P4. Tiered autonomy

**Answers:** #6 Autopilot vs. approving everything
**Cost:** S–M

**Proposal**

| Level | Example actions | Behavior |
|---|---|---|
| Automatic + notify + undo | Small transfers between the user's own Quỹ: sweeping leftovers, reserving bill money | Runs, then shows in the activity feed with an Undo button |
| Needs approval | Creating or deleting a Quỹ, changing a goal, any transfer above a threshold | Proposal in the Action Center |
| Never | Sending money outside the user's own Quỹ | Not available to the AI |

The user picks how much autonomy to grant (like levels of self-driving). This keeps the human-centered principle with less approval fatigue.

**What changes:** the "AI never acts, only proposes" principle becomes "AI acts only within limits the user set, and anything larger is a proposal". **This needs team agreement** because it changes a product principle.

---

## P5. "Play the month forward" demo

**Answers:** #8 nothing real in the demo, and the contest's "acts on the user's behalf" requirement
**Cost:** M

**Proposal.** A button that runs time forward day by day. Events happen: income arrives late, a Netflix trial is about to renew, the spending fund runs low. The agent reacts with automatic actions (within P4 limits) or proposals. Judges watch the AI **operate**, not just plan.

**What changes:** builds on the rule engine and simulator. It replaces the P1 "weekly check-in" stretch item in the current plan and moves it into the core demo.

---

## P6. Position as Moni's operator

**Answers:** #2 Moni overlap
**Cost:** S (pitch only)

**Proposal.** "Moni is the analyst, Quỹ Autopilot is the operator." Show how we build on Quỹ capabilities that already exist (Sinh lời, Action Center, recurring reminders, Quỹ as a payment source), and call this a natural next step for MoMo.

**What changes:** README, slides, and the positioning line in `.kiro/steering/product.md`.

---

## P7. Promote the goal-lock / scam protection

**Answers:** #1 novelty; touches a second contest theme
**Cost:** S–M

**Proposal.** When money leaves a goal Quỹ for an unknown recipient, the AI shows a warning and a cooling-off period (e.g. 24h). Distinctive, emotionally compelling, and cheap to build on the rule engine. A small version could be worth more than CSV upload.

**What changes:** moves from stretch (P1 in the current plan) to "small P0" if the team agrees.

---

## P8. Small by default

**Answers:** #7 power-user design
**Cost:** S

**Proposal.** The default plan has 2–3 Quỹ (e.g. Spending + Bills + one Goal). The AI suggests extra Quỹ only when the data justifies it ("you have 4 subscriptions, want a separate Quỹ for them?").

**What changes:** the planner prompt and validator limits (3–6 → 2–5, starting small).
