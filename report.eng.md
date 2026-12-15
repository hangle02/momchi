# MoMo Funds, Your Way: A Direction for Funds in Personal Use

**Product Proposal** · December 2026 · AI assistant inside Funds: **Momchi**

---

## Executive Summary

**The brief's question:** What must Funds deliver to become part of how users care for what matters to them and to each other?

**Users have moved ahead of the product.** Funds were built for shared money, yet a growing number of people "hire" Funds to separate their own money: the share of single-owner Fund users holding two or more Funds rose from 19.6% (Jan 2025) to 26.2% (Sep 2026), roughly 103,000 people. 13 user interviews show two things. First, **everyone handles money their own way**: 13 people described eight different ways of splitting money (40/60, splitting salary in half, 500k a week…), while user B in the case withdraws exactly 280,000 VND per day. Second, **every approach has to be kept by hand**, so most people still overspend or run short in the final week of the month ("gasping"). As one user put it, *"A Fund feels like a place to stash money; it doesn't actually limit spending."*

**Proposed direction: Funds that care for money according to each person's needs.** Funds shift from one identical place to stash money for everyone into a set of Funds that **understands each person** and **takes care of things** for them:

- **Understands each person (personalization):** Funds read the real rhythm of income and spending (when money lands, fixed bills, spending habits), then propose a personal set of Funds and rules. A student, a salaried worker, and a freelancer with irregular income receive three different plans.
- **Takes care all month (care):** splits money when income lands, charges the right Fund at checkout, sweeps leftover cash at month-end, warns ahead with *"Covered until …"*, and pools enough in one tap when urgent money is needed.
- **The user is always in charge:** not a single dong moves before the user nods; ask-first by default, with 24-hour undo.

AI is a core component: the assistant **Momchi** inside Funds reads history to build a plan for each person, recognizes the merchant to charge the right Fund, and converses using the user's own numbers. Every number is computed by code that conserves total money; AI only proposes and explains.

**Why would users choose Funds over what they use today?** Current options hand everyone **the same mold, then wait for them to do the work**: tracking apps split money on paper and require manual entry, bank pots split by fixed ratios and do not know who the user is paying, and Moni looks back at where money went. Funds are the only option that combines **real money separated by purpose**, **presence right at the point of payment** (including linked-wallet orders such as Grab and Shopee), and **a personal plan built on each person's own money rhythm**.

**Extending from the shared Funds foundation: caring for yourself and for each other.** This direction preserves everything users value in Group Funds (shared contributions, transparency, Owner–Deputy permissions) and brings the same core of care back to shared needs: temporary Group Funds when family support is needed in an emergency, and **Nhà Mình** (*Family Funds*) for parents and children, with each child handled in the way that fits their age, built on partnership rather than control.

**For MoMo**, when Funds become the place users want to keep and spend money for daily priorities, balances stay in Funds longer, more payments flow through MoMo (because that is how the plan stays automatically updated), and Group Funds and Nhà Mình bring in new users. This direction is free for users and runs on existing Fund capabilities. We propose a **three-month controlled pilot** with the most ready cohort: multi-Fund owners (≥2 Funds) already paying for daily expenses via MoMo.

| Brief Requirement (Product Proposal) | Key Contents | Ref |
|---|---|---|
| Users & Priority Opportunity | Users who have their own way of splitting money but cannot keep it; JTBD; alternatives; rationale for opportunity selection; saving skills starting young (parent survey) | 1, 2 |
| Value Proposition & Positioning | Funds that care for money according to each person's needs; why users choose Funds; extending value from shared Funds | 3 |
| Solution Direction | Concept and feature set (separating existing Fund capabilities from proposed additions); alternatives considered; key assumptions and trade-offs | 4 |
| Value for MoMo & Go-to-Market | Value-creation mechanisms, feasibility, competitive edge; launch cohort, messaging, touchpoints, activation | 5 |
| Supplement: Pilot, Roadmap & Risks | Metrics, hypotheses to test, phased roadmap, key risks | 6, 7 |

---

## 1. Context: Funds Are Being Used Beyond Their Original Design

MoMo Funds was built for **group money**: rent pools, group trips, couple funds, and family budgets. Over half a million multi-member Funds are active each month, up nearly 78% since early 2025. In parallel, users have moved ahead of the product and started using multiple Funds for **their own money**.

| Signal (MoMo Funds case data) | Jan 2025 | Sep 2026 |
|---|---|---|
| Single-owner Fund users with ≥2 Funds in a month | 19.6% | **26.2%** |
| Single-owner Fund users with ≥3 Funds in a month | 5.6% | **10.7%** |
| Owners with at least two Funds | — | **~103,000** |
| Most common Fund pairing | — | **Spending + Goal** (~42%) |

*Note: Per the case brief, MoMo Funds figures have been adjusted and are indicative only for framing the product context.*

Users treat Funds like labelled envelopes so one purpose does not encroach on another. But envelopes are identical for everyone and do not enforce rules on their own. Case user B, a student managing six Funds, illustrates both points. B has a very personal way of handling money: every morning B withdraws exactly 280,000 VND from a Spending Fund to the wallet, every evening sweeps the remainder into a Yield Fund, tracks IOUs and daily budgets in Apple Notes, and deliberately pays Netflix manually so as not to forget cancelling free trials. And B has to do all of it by hand, not out of enjoyment, but because Funds do not yet understand B's way and doing it manually is the only way to remain in control.

The **product question** is therefore not *"how do we get users to create more Funds?"*, but **how do we make Funds understand how each person handles money and take care of it that way, while keeping users firmly in charge?**

---

## 2. Users and Priority Opportunity

### 2.1 Methodology

| Source | Scope |
|---|---|
| In-depth interviews | 13 participants, Dec 7–9, 2026, ~3 hours of recordings; mostly university students and early-career workers |
| Parent survey | 13 responses (Dec 10–13, 2026), 16 questions: how parents give money, visibility into children's spending, preferred check-in style, privacy sharing, notifications, lucky money (*lì xì*), and challenges teaching children to save |
| Secondary research | UOB 2025, Sun Life 2026, Trinh & Pham 2025 (convenience sample); Decision Lab, Mibrand 2026, Vietnam Household Living Standards Survey 2024; competitor product pages; child financial education studies (Bucciol & Veronesi 2014, Whitebread & Bingham 2013) |
| Case data | Sep 2026 MoMo Funds data provided in the case brief |
| Simulated data | 10 synthetic profiles with 5.1–30M VND monthly income run through the Momchi prototype |

The interview sample is small and questions varied across conversations. Accordingly, counts written as "x/13" in this proposal represent how many participants **mentioned** an idea, not a survey percentage. We use interviews to understand behavior and motivation, and case data to gauge scale.

### 2.2 Key Findings

| # | Finding | Prevalence | Observed Evidence |
|---|---|---|---|
| 1 | Primary money sits in banks; MoMo is a payment and promo rail | ~8/13 | One user pays across 4–5 channels and says per-wallet statistics are "almost meaningless" |
| 2 | Users lose track of where money went; overspending or end-of-month shortfalls | ~9/13 | One user thought he spent 11M VND; his statement showed 18–19M VND; the final week is called "gasping" |
| 3 | Users already have mental rules, but nothing enforces them | 8 distinct rules | 40/60 split; splitting salary in half; 500k/week kept in one undifferentiated balance |
| 4 | Strong aversion to manual work; tracking tools are abandoned | ~8/13 | "Miss logging once and everything drifts"; managing manual jars feels "exhausting" |
| 5 | Users want automation, but only if asked first | Multiple users | "It has to ask whether I agree first" |
| 6 | Unaware of existing features; interface feels overloaded | ~8/13 | Unaware one person can create multiple personal Funds; MoMo's cluttered secondary features (one user compared it to a "trough of mixed feed") |
| 7 | Money split across places requires manual pooling, driving users back to one spot | 3 detailed stories | Consolidated from 7–8 wallets down to 1–2; paying 525k with 500k in MoMo and 30k in a bank |
| 8 | Group Funds are widely used; pain points are spending permissions and tracking | 4 active MoMo Group Fund users; 7/13 manage or managed shared funds (including off-app) | "Can't track who bought what"; members forget to contribute or underpay |
| 9 | Yield and promos pull users harder than budgeting tools | 3 users | Left a savings product when yield dropped; immediately liked "withdraw from one compartment while others keep earning interest" |

Roughly 4/13 interviewees spend little and predictably, remember their expenses easily, and view saving as "purely willpower." This group has no clear pain and falls outside our launch scope.

Secondary research reinforces this pattern: 77.3% of finance app users use them primarily for tracking, 52.4% worry spending habits do not improve, and 42.9% worry about security (Trinh & Pham 2025; convenience survey of 255 young people, though these three shares are computed on ~21–22 respondents to the trend section and are treated as directional signals). Many products already handle tracking; **turning visibility into action on real money** remains unsolved.

**Market scale and traction for personal finance management (PFM) in Vietnam** show a mainstream, accelerating demand rather than a niche:

| Product Category | Market Signals (Public Sources) | Implication for Momchi |
|---|---|---|
| **Legacy tracking apps** *(MISA MoneyKeeper, Money Lover)* | MISA MoneyKeeper >2.5M downloads; Money Lover used by 18.2% of respondents (Mibrand May 2026) | Demand for expense tracking is in the millions, yet manual-entry fatigue remains the shared drop-off barrier |
| **Native MoMo tracking** *(Expense Manager / Moni)* | >3M monthly users (on a >30M MoMo user base) | Millions of MoMo users already review spending; the missing link is enforcing rules on real money |
| **Bank-embedded PFM** *(Techcombank, MB Bank)* | Techcombank–Personetics: >4M customers received >52M AI insights; MB BeeRich: 23.5% active usage among respondents (May 2026) | Major banks are investing heavily in AI insights + money pots to retain balances—confirming the strategic stakes |
| **New-wave consumer apps** *(Rolly, Monii)* | **Rolly** (AI chat expense logger): reached #1 Finance app on App Store Vietnam (Nov 2024), currently 4.8★ (~13,000 ratings); **Monii** (money calendar + safe daily spending limit, iOS): 4.9★ (288 ratings, #73 Free Finance, Dec 2026). App Store does not disclose downloads | Young users strongly embrace clean, private tools that cut manual friction with AI and show safe daily spending—yet standalone apps remain stuck with manual input and paper budgets |

### 2.3 User Segments

We segment by **how users handle money and interact with Funds**, not by age or occupation.

| Segment | Characteristics | What Is Missing | Priority |
|---|---|---|---|
| **A. Multi-Fund personal owners (≥2 Funds) spending daily via MoMo** | Already separate money into multiple Funds (most commonly Spending + Goal); pay daily with MoMo; have rules but cannot sustain them | An assistant to keep rules running and pool across Funds | **Pilot (3 months)** |
| **B. Single-Fund or Expense Manager / Moni users on MoMo** | Have MoMo payment history and review reports, but have not created multiple Funds; money sits in one wallet so overspending continues | Ready-made plans from history to move from "looking back" to "enforcing limits on real money" | **Wave 1 expansion** *(in-app, CAC ≈ 0)* |
| **C. MoMo Group Fund users** | Familiar with Funds through rent, trips, or family (>500,000 active Group Funds); personal money still unorganized in main wallet | A structured place and rule set for personal money linked from shared Funds | **Wave 1–2 expansion** *(organic viral loop)* |
| **D. Users tracking on external apps or spreadsheets** *(MISA, Money Lover, Excel, Sheets, Notes)* | Proven demand and discipline (3/13 interviewees actively log in MISA, Excel, or Google Sheets and cite heavy effort; 2 others already quit); budgets exist only on paper; MoMo is Vietnam's most widely used e-wallet (61% active respondents, Decision Lab Q4 2024) | Separating real money and charging the right Fund automatically without manual entry | **Wave 2 expansion** *(high-intent cohort)* |
| **E. Bank-first users or bank-pot users** *(Timo, Techcombank, Cake, VPBank NEO)* | Salary lands in banks, use multiple payment rails; bank pots pay interest but cannot read linked-wallet merchants or pool across pots in one tap | Competitive Fund yield (*Sinh lời*) + payday prompt to move just the daily spending budget | **Wave 3 expansion** *(once yield is competitive)* |

Within each segment, needs also differ by **income rhythm**: regular family allowance plus sporadic part-time gigs, fixed monthly salary, or lumpy freelance income. This is why Funds must personalize rather than hand out one common mold: even for "saving", a salaried worker needs to split right on payday, while a freelancer needs to hold a buffer for lean months. For uncertain income, Funds never count unreceived money as available cash.

### 2.4 Jobs-to-be-Done (JTBD)

| When… | I want to… | So that… |
|---|---|---|
| income arrives (salary, family transfer) | have money split automatically according to my rules | I don't have to remember and transfer manually every time |
| paying for something | charge the right compartment and get a heads-up if it runs low | I know how much is truly left for food and transport |
| facing an urgent expense | immediately see where to pull money without touching rent, then repay automatically | I don't have to open multiple apps and transfer piece by piece |
| the month ends | see how this month compares to last month and why it drifted | I can adjust next month's plan |
| contributing to a shared pool | keep my personal money organized with its own rules too | shared money and personal money never get mixed up |
| in every situation | ensure not a single dong moves without my consent | I never worry about AI spending money on my behalf |

**Core JTBD:** *When money arrives, when I pay, and when I am suddenly short, I want my money to move the way I have planned, so I can live calmly until the next time money comes in without having to calculate and transfer by hand, and without a single dong moving before I agree.*

**Outcome that makes users choose Funds:** knowing for sure how long they are fine ("Covered until …"), the right compartment is charged as soon as they pay, one tap is enough when they run short, and the plan fits their own way of living rather than a common template.

**Core problem:** each person holds their own money-splitting rule in their head, but nothing understands that rule and keeps it on real money; pooling across compartments is completely manual. This creates the Segment A paradox: the users who split their money the most feel the greatest friction. Multi-Fund usage only sticks when Funds **understand the user and take over the manual work**.

### 2.5 Current Alternatives

| How Users Cope Today | Strengths | Limitations |
|---|---|---|
| Keeping everything in one place (wallet or bank) | Simple | Rules stay in the user's head and break easily |
| Expense trackers & money calendars (MISA, Money Lover, MoneyOi, Rolly, Monii) | Categorization, money calendars, daily limits, AI chat | Split money on paper; still require manual typing/chatting; cannot debit real money |
| MoMo Expense Manager and Moni | AI auto-categorization, budgets, alerts | Money remains in one undifferentiated wallet; no splitting, no right-Fund debiting |
| Bank pots & personal funds (Timo, Techcombank Personal Funds, VPBank NEO) | Real money separation, interest; some allow QR/transfer directly from a pot | Users must pick the pot manually at checkout; no merchant-based auto-routing; blind to linked-wallet order details; no cross-pot pooling when short |
| Current MoMo Funds | Real money separation, payment source, Group Funds | Splitting, pooling, and sweeping are all manual |
| Multiple wallets and apps | Capturing promotions | Manual consolidation required; users eventually retreat to one account |

### 2.6 Rationale for Selecting This Opportunity

Three independent evidence streams point to the same opportunity:

1. **Case data** confirms the behavior already exists and is accelerating: the share of single-owner users with ≥3 Funds nearly doubled in 20 months. Funds do not need to teach a new habit; they only need to understand how users already do it and replace the manual labor.
2. **Interviews** show the pain sits in rule enforcement and consolidation, not tracking: 7/13 participants already have rules they cannot keep, and eight different rules show that one common mold is not enough.
3. **Secondary research and competitor analysis** reveal the gap: no product simultaneously holds real money, builds personal rules around each person's money rhythm and enforces them on that real money at checkout, and asks the user before acting.

This opportunity also fits the brief: it makes Funds useful for more personal needs while keeping the values users already came to Group Funds for (section 3.3).

Other opportunities considered and deferred:

| Opportunity | Why Not Prioritized Now |
|---|---|
| Adding more spending reports and analytics | Moni and Expense Manager already cover this well; more tracking alone rarely changes behavior |
| Pulling entire salaries from banks into MoMo | Requires strong real yield and compelling switching incentives; insufficient evidence on the yield threshold needed |
| Managing friend Group Funds end-to-end | Clear pain, but a distinct problem from personal money; better leveraged as an entry wedge and Phase 2 expansion |
| Aggregating balances across external banks and wallets | Requires external Open Banking integrations; not feasible within 6 months |

### 2.7 Skills Start Young: The Parent Perspective

Finding #3 shows young adults have rules they struggle to keep. That raises an upstream question: when do money-keeping habits form? A review commissioned by the UK Money Advice Service concludes that foundational money habits—planning ahead, delaying gratification, and self-regulation—largely take shape before age 7 (Whitebread & Bingham 2013). A Dutch household study found adults who recall being taught to save by parents or grandparents are ~16% more likely to save and save ~30% more (Bucciol & Veronesi 2014). Because this is correlational retrospective data, the authors explicitly caution against treating it as causal; the strongest link occurs when parents combine allowance with joint spending decisions (ages 8–12) and budgeting/saving advice (ages 12–16), whereas giving allowance alone has no effect. Both studies are non-Vietnamese and serve as directional reference only.

Our parent survey (13 responses; full breakdown in `docs/research/bao-cao-nguoi-dung.md` §4.1) echoes this signal:

| Response to "What makes teaching your child to save hard?" | Parents |
|---|---|
| Cited a specific difficulty | 8/13 |
| Found it not difficult | 2/13 |
| Blank or unclear | 3/13 |

Difficulties cited include: *"kids don't appreciate the value of money"*, *"they don't earn money themselves yet"*, *"when they need something they ask and parents rarely say no"*, *"they don't know how to save"*, *"young people's wants are high across the board"*, and *"hard to talk to my child about it."* Though the convenience sample is small, most answers share one root cause: **money reaches children without effort or waiting, giving them no reason to hold onto it.**

The survey also shows parents lack visibility more than control, and prefer light-touch partnership:

| Finding (n=13) | Implication for Nhà Mình |
|---|---|
| 8 parents have zero idea how much money their child has left mid-month (1/5 score) | Parents want to know if their child is okay, not inspect every line item |
| 8 have learned too late that their child ran out of money (5/6 among parents of away-from-home students) | "I'm a bit short" (*Con hơi kẹt*) lets children signal early without awkwardness (*"already asked Mom before so embarrassed to ask again"*) |
| 8 prefer category-level visibility, 3 total balance only, 2 transaction-level | Aligns directly with category-level sharing |
| 11 want at most 3 notifications per week | Aligns with the cap of 2 routine notifications per week |
| 8 want the child to message with a specific amount; only 1 wants an auto-alert | Matches child-initiated requests, and suggests pre-filling the requested amount |
| Letting the child choose privacy level: mean 3.15/5; 3 strongly disagree | Need to explain clearly to parents why child-controlled privacy builds trust |
| Only 3 give fixed-schedule allowance; 7 give cash, 2 use MoMo | Support on-demand "send when needed" flows plus cash logging alongside scheduled allowance |
| 10 already set aside part of lucky money (*lì xì*) for their child | A transparent Lucky Money Fund splitting "save" vs. "spend" directly formalizes this habit |

| Difficulty | What Funds Do in Nhà Mình (Children Under 15) |
|---|---|
| Child does not earn money yet | Parents assign chores. Daily routines (making the bed, packing schoolbags) earn stars; "extra jobs" (washing the car together) earn money, subject to a weekly cap. Never deducts money or penalizes |
| Asking whenever they want; parents rarely refuse | Child picks a desired item, parent approves the goal once. Parents no longer have to say "no"—just "wait until you have enough"; once funded, the child buys it without asking again |
| Child does not grasp the value of money | Progress bar framed in effort (*"85,000 VND left—4 more tasks to go"*); celebration screen (*"Bought it yourself after 12 days of saving"*); shelf of self-bought items; multi-year lucky money book |

The age-15 threshold follows Vietnam's e-wallet regulations (Circular 40/2024/TT-NHNN, amended by Circular 41/2025/TT-NHNN) and MoMo's current policy: users aged 15 to under 18 can open a MoMo wallet online via national ID and eKYC for basic payment services, whereas savings, accumulation, investment, lending, and BNPL are restricted to users 18+. Children under 15 use a parent-managed sub-wallet inside Nhà Mình; teens 15+ use allowance or away-from-home flows on their own wallet. Two legal items require MoMo confirmation before launch: sub-wallets for children under 15 are not yet an existing MoMo capability, and Fund yield (*Sinh lời*) may not be permitted for users under 18.

---

## 3. Value Proposition and Positioning

### 3.1 Value Funds Deliver: Caring for Money According to Each Person's Needs

> **Everyone handles money their own way. Funds understand your way, then take care of it that way, and not a single dong moves before you nod.**

The value rests on two pillars, set on one principle:

- **Understands each person (personalization).** Funds read the user's real money rhythm (when income lands, fixed bills, spending habits by week or by batch), then propose a personal set of Funds and rules; from Phase 1, Funds also ask how the user splits money today so the plan is built around existing rules. Users can edit each card; when income changes, users choose to keep spending as before or scale it up. In the prototype, three profiles receive three different plans from their own history: the student gets food and transport merged into one Spending Fund, while the office worker and the freelancer get them separated; Housing and Buffer amounts follow each person's bills and income rhythm.
- **Takes care all month (care).** Funds do not wait for users to act but take care ahead of time at four moments: splitting money when income lands, charging the right Fund at checkout, sweeping leftover cash at period end, and pooling enough when short. Overview gives one memorable line: *"Covered until …"*.
- **Principle: care, not control.** Funds propose, users decide. Ask-first by default, 24-hour undo, and some things Funds never do on their own (draw from Housing before approval, suggest borrowing).

| Today, Funds Are… | Under This Direction, Funds… |
|---|---|
| Identical for everyone; everyone builds their own compartments | Give each person a set of Funds and rules matched to their own money rhythm, built from payment history |
| Labelled places to park money | Are rule-driven compartments: auto-split when income arrives, right-Fund debit at checkout, month-end leftover sweep |
| Wait for users to transfer back and forth | Keep the rules running all month; the user simply approves |
| Unable to curb overspending | Offer Savings lock, optional daily limit (for even spenders like B), pre-transfer safety check |
| Leave users to scramble manually when short | Offer one-tap pooling: your own money first, then family; borrowing strictly last resort |
| Multiple compartments, scattered numbers | Show one combined balance and one clear line: *"Covered until …"* |

### 3.2 Why Users Choose Funds Over Alternatives

Every alternative users rely on today **hands everyone the same mold, then waits for them to do the work**. Funds **understand each person and take care ahead of time, right where money is spent**:

| Current Alternative | Common Mold, Where Users Do the Work | How Funds Differ |
|---|---|---|
| One undifferentiated account | Rules live only in the user's head | Real money is separated, and each compartment holds the user's own rule |
| Expense trackers and money calendars (MISA, Money Lover, Rolly, Monii) | Template budgets; manual entry; money split on paper | A plan built from real history with no manual entry; every MoMo transaction automatically debits the right Fund |
| Bank pots (Timo, Techcombank, VPBank NEO) | Split by fixed ratios or schedules; do not know who the user is paying on wallet payments; no pooling when short | Identify the merchant at checkout, including linked-wallet orders such as Grab and Shopee; pool enough in one tap |
| Expense Manager / Moni | Looks back at where money *went*; money still sits in one shared wallet | Keeps money that *will go* heading the right way; reuses Expense Manager's transaction categorization as input |
| Splitting across several wallets, noting in Notes (like B) | Matches the user's own way but must be done by hand every day | Keeps the user's own way and removes only the manual part; the user still sees one total |

Three things only Funds can combine: **real money separated by purpose**, **presence right at the point of payment** with MoMo's merchant data, and **a personal plan built on each person's money rhythm**. This is why Funds stay the choice even when banks also offer pots.

### 3.3 Extending Value from the Shared Funds Foundation: Caring for Yourself and for Each Other

This direction does not create a product detached from Funds; it directly extends the core value of shared Funds (**separating real money by purpose, with transparency and consent before spending**) in two directions:

- **From "many people, one goal" to "one person, many goals":** building on existing separate balances, goals, yield, and payment-source capabilities, a layer that understands and keeps rules lets an individual coordinate multiple personal priorities (rent, food, goals, buffer) without manual upkeep.
- **Bringing care back to shared needs:** everything users value in Group Funds (shared contributions, transparent history, Owner–Deputy permissions) stays intact, and personalization extends to the people nearby:
  - **Temporary Group Funds** when someone needs urgent family support, with a built-in anti-scam verification reminder.
  - **Nhà Mình** (*Family Funds*): parents and children on one Fund foundation, with each child handled in the way that fits their age (children under 15 practice saving through chores and self-purchased goals; older children have allowance or away-from-home budgets). Partnership rather than control: separate accounts, where members cannot view each other's personal Funds or private transactions.

### 3.4 Positioning

- **Where Funds are moving from and to:** from *"a place to pool and stash money, the same for everyone"* to *"a place that cares for money and understands each person"*, for your own needs and for each other's.
- **Campaign line:** *"One place for your money. Every dong with a job."* (inspired directly by a user's own phrasing in interviews), backed by the promise *"Not a single dong moves without your nod."*
- **Positioning principle:** position Funds around **what they do for each person's money**, not around technology labels. The word "AI" does not help users tell products apart and actually heightens fears of unauthorized deductions. **Momchi** is the name of the assistant inside Funds, appearing when Funds propose or chat, not a separate product.

**Full positioning statement:**

> For young adults who already split their money into compartments yet still end up "gasping" by month-end, MoMo Funds are a place that cares for money in the way each person lives. Funds understand your income and spending rhythm to build your own compartments and rules, then keep those rules running all month: splitting when income lands, charging the right compartment when you pay, warning ahead when you are about to run short, pooling enough in an urgent moment. Not a single dong moves without your nod. Unlike tools that hand everyone the same mold and wait for you to do the work, Funds understand you and take care ahead of time.

**Validating the positioning:** the word "care" can easily be read as "deciding for me". The MVP hypothesis H5 therefore directly measures whether users feel **cared for** or **managed** (section 4.5, G5), and H4 measures their sense of control before and after.

---

## 4. Solution Direction

### 4.1 Concept

**Funds your way:** each person gets a set of Funds and rules built from their own money rhythm, and Funds keep those rules running all month. The "understanding" and the "caring" are handled by the assistant **Momchi** inside Funds, across four layers; the first two create personalization, the last two create care:

1. **Analysis (understanding the user):** reads six months of payment history to identify income patterns, fixed bills, spending rhythms, and recurring purchase cycles. New accounts without history start from peer-cohort estimates (Vietnam Household Living Standards Survey 2024) and blend progressively with real records once the user logs at least seven days of spending.
2. **Planning (a personal plan):** proposes a set of Funds and plain-language rules. AI drafts the proposal; deterministic code validates every figure; if validation fails, code generates a guaranteed fallback plan. Users approve in one tap (*"Use this plan"*) or edit individual cards.
3. **Rules (caring all month):** code executes rules daily, routes payments to the right Fund at checkout, and orchestrates emergency cover when short. Every rule strictly conserves total money.
4. **Conversation (caring when the user asks):** users talk to Momchi in plain Vietnamese; Momchi answers using their own computed figures and only drafts **proposals**. Money moves only after user approval.

AI is a core component that creates value, not a side feature: without AI, Funds could not read history to build a plan for each person, could not infer the Fund for an unfamiliar merchant, and could not converse using the user's own numbers. But AI does not decide money: code computes, validates, and conserves every figure.

### 4.2 Core Mechanism: Funds Caring at Four Moments

| Moment | User Pain | What Funds Do (via Momchi) |
|---|---|---|
| **When income lands** | "When money comes in, I want 20–30% set aside automatically" | Splits income across Funds by rule; if enabled by the user, sweeps surplus from spending Funds into savings while keeping enough in each Fund until the next payday |
| **At checkout** | Shuffling money between accounts just to pay one bill | Debits the right Fund by merchant; for linked-wallet orders (Grab, Shopee), keeps a small **wallet float** (*tiền sẵn trong ví*) and refills it from the right Fund (for orders exceeding the float, proposes instant pre-debit top-up on MoMo's side); if misclassified, users switch Funds in one tap |
| **End of period (default: month-end)** | Small leftover balances across accounts are "super easy to forget" | Sweeps excess wallet cash (preserving the wallet float) into the Buffer Fund at month-end, or weekly/daily if the user prefers |
| **When running short** | "Opening each app and transferring one by one is infuriating" | One-tap pooling (*"Pool to MoMo Wallet"* or *"Pool & Pay …"* mid-checkout): draws from Buffer Fund first (excess above target first), then the Fund needed latest, then surplus from essential spending Funds (preserving minimum food money), and Housing & Bills last (only if certain income arrives before the due date) with automatic repayment. If still short: suggests trimming the need, pausing subscriptions, or requesting family help via a temporary Group Fund |

Across all four moments, code computes every amount, transfers pass through the user's chosen permission level, and total money remains conserved.

**Safety boundaries:**

- For "wants" (trips, shopping), Momchi uses only excess above the Buffer Fund target: never touches the core Buffer, never borrows from Housing & Bills, and never opens a Group Fund.
- During background rules or when a spending Fund falls short at checkout, Momchi never automatically draws from Housing & Bills, Goal, or Buffer Funds, and always skips locked Funds. Those Funds are pooled only inside *Urgent Money* after the user reviews the plan and taps the pooling button.
- For essential needs where all internal sources still fall short, Momchi drafts a borrow message to a trusted friend/relative (interest-free, with a repayment date and a callback reminder to distinguish it from impersonation scams); the user decides whether to send it. Credit or BNPL appears strictly as a last resort, clearly labelled with fees and interest, and Momchi never initiates borrowing.
- Messages showing scam indicators or loan intent receive pre-written safety responses directly from code, bypassing AI.
- Every action Momchi takes is logged in *"What Momchi Did"* and can be undone within 24 hours (reversing internal transfers between the user's wallet and Funds as long as balances have not been spent; does not apply to external payments).

**Results across 10 simulated profiles** (run Dec 3, 2026; monthly income 5.1–30M VND, urgent expenses 0.8–5M VND):

| Metric | Result |
|---|---|
| Urgent expenses fully covered using only the user's own Funds | 10/10 |
| Required borrowing from Housing & Bills | 0/10 |
| Number of Funds pooled | 1 Fund: 5 profiles · 2 Funds: 3 · 4 Funds: 1 · 5 Funds + wallet: 1 |
| Money conservation after 30 days | 10/10 |
| Simulated payments routed to the right Fund | 49/50 |

The student profile (5.1M VND/month) had to pool across five Funds and the wallet to cover a 1.2M VND expense—precisely the "transfer one by one" friction Momchi collapses into a single tap.

### 4.3 Feature Set

The brief asks to distinguish existing Fund capabilities from proposed additions. Every feature below runs on existing Fund capabilities; the proposed addition is the layer that understands and keeps rules.

| User Need | Existing Fund Capability | Proposed Addition | Phase |
|---|---|---|---|
| Personal plan, zero manual entry | Creating multiple Funds; goals and deadlines | Set of Funds and rules built from payment history (AI proposes, code validates); can construct history from Expense Manager category totals (prototype: script-imported, not yet self-serve in-app) | MVP |
| Know how this month compares to last | Income and spending statistics (2026) | Month-over-month line on Overview; Review screen explaining changes by merchant | MVP |
| Zero manual pooling | Transfers between Funds and wallet; Funds as payment source | Income split, right-Fund routing by merchant, leftover sweep, one-tap emergency cover | MVP |
| Never debited without consent | Withdrawal-request approval; Action Center | Ask-first default; Items for Approval; 24-hour undo; Pause Momchi | MVP |
| Curb overspending | Fund locking | Savings lock (24-hour cooldown for early unlock); optional daily limit; pre-transfer safety check | MVP |
| Ask in plain words, answered with your own numbers | (none yet) | Chat with Momchi; creates proposals only, money moves only after user approval | MVP |
| Save raises instead of inflating lifestyle | (none yet) | On income change: *"Spend as before, save the raise"* (default) or *"Scale spending with new income"* | MVP |
| Spot tight cashflow days early | Recurring reminders (for contributions) | Money calendar until payday, bill reminders, the *"Covered until …"* line | MVP |
| Need family support in an emergency | Group Funds, invite links, QR receive | Temporary Group Fund opened from *Urgent Money*, with a verification reminder | MVP |
| Respect existing user rules | (none yet) | Onboarding prompt *"How are you splitting money today?"* to build the plan around existing habits | Phase 1 |
| Gentle nudge at checkout | Funds as payment source | *"Food Fund has 200k left for 4 days. Still pay from here?"* Asks only, never blocks | Phase 1 |
| Fewer, simpler Funds | (none yet) | Default cap of 4 Funds, with *"Split further"* option | Phase 1 |
| Real yield on waiting cash | Yield (*Sinh lời*) | Enable Fund yield across all idle balances | Phase 1, with MoMo |
| Teach kids to save young | Goals; QR receive | Nhà Mình for under-15s: chore rewards, self-bought goals, multi-year lucky money book | Built in prototype; real Funds in Phase 2 |
| Rule-enabled Group Funds | Deputies; contribution reminders; shared transaction history | Contribution reminders, contribution tracker, rule-governed Deputy spending; Nhà Mình on real Funds (including allowance & away-from-home teens 15+) | Phase 2 |

### 4.4 Alternatives Considered and Key Trade-Offs

**Product directions considered:**

| Direction | Strengths | Why Not Chosen as Primary Direction |
|---|---|---|
| **A. Turn Funds into a tracker, budget, and reporting tool** | Familiar, straightforward | Overlaps with Expense Manager and Moni (backward-looking); 8/13 users abandon manual tracking; reports do not enforce real-money boundaries |
| **B. Fixed-% salary auto-splitting** *(Timo Money Pot style)* | Simple to grasp | Fails on emergencies and lumpy spending rhythms; banks already offer this; irregular earners have no fixed salary to split evenly |
| **C. Digitize User B's daily allowance habit directly** | Faithful to the case persona | Equal daily splits trigger false alarms for batch spenders (e.g., ~600k Sunday grocery runs, minimal weekday spend). Retained as an **optional rule**, not the default |
| **D. Standalone PFM app outside MoMo** | Design freedom | Does not hold real money, so cannot debit the right compartment at checkout; loses MoMo's merchant data moat |
| **E. Improve shared Group Funds only** | True to Funds' heritage | Misses the core case signal (single-owner ≥2 Funds rising from 19.6% to 26.2%). Retained via **Nhà Mình** and Phase 2 Group Funds built on the same personal core |
| **F. One identical template Fund set for everyone** *(e.g., "Spending – Goal – Buffer" at suggested ratios)* | Fast, needs no data | 13 interviewees described eight different splitting approaches; a one-size template repeats the exact problem of tracking apps and bank pots. Retained as the **starting point** for new accounts without history, then blended progressively with real data |
| **Chosen: Personalized, self-caring Funds, powered by the Momchi assistant on existing Funds** | Personal plan matched to each user's money rhythm; enforces boundaries without manual logging; acts at checkout; leverages MoMo-exclusive data | Must solve user trust when an assistant touches real money (trade-offs below) |

**Key design decisions and trade-offs:**

| Trade-Off / Decision | Choice | Downside Accepted | Mitigation |
|---|---|---|---|
| **Automation ↔ control** | Ask-first default; per-action autonomy levels; 24-hour undo | More approval taps; "hands-free" feeling arrives slower | Once a user enables auto-split on income, it is uncapped by small-transfer limits (internal transfers only); Momchi only *asks* to raise autonomy after repeated approvals |
| **AI flexibility ↔ numerical accuracy** | Code computes and validates every figure; AI drafts and explains; self-hosted model with daily call cap | Less creative plans when AI misses constraints; higher latency on local model | Every AI output passes a validator with guaranteed code fallback; every rule has money-conservation tests |
| **Multiple Funds ↔ friction** | Few Funds by default (max 4 from Phase 1), expandable on demand; Momchi routes and pools | Coarser default buckets; more complex engine logic than one pot | Unified total balance and zero manual transfers—critical for users who previously consolidated 7–8 wallets back down to 1–2 |
| **Pooling scope** | Inside MoMo only (no external bank/wallet aggregation) | Ignores cash sitting in banks | Zero external API dependency; payday nudge suggests transferring just the daily spending amount from bank to MoMo |
| **When running short** | User's own Funds first, then family/friends; credit strictly last resort for essentials | Extra steps before resolution; edge cases still leave a gap | Protects trust and avoids pushing users into fee-bearing debt; validator blocks AI from suggesting loans |
| **Warning ↔ blocking transfers** | Warn only, never block; hard friction only on Savings Lock | Cannot stop a determined or panicked user | Early unlock on Savings Lock enforces a 24-hour cooldown—enough time to cool down and call family to verify |
| **Liquidity ↔ yield** | Momchi holds *soon-to-be-spent* money; enables yield across all Funds and merges idle savings into Buffer | Depends on MoMo's yield policy; long-term savings may stay in banks | Avoids competing head-on with long-term deposit rates while ensuring every waiting dong still earns yield |
| **Data depth ↔ privacy** | AI sees only aggregated summaries; data has merchant + amount (no item-level SKUs) | Less granular item-level reminders | *"How Momchi Sees You"* screen transparently exposes what Momchi reads; production version requires explicit consent |
| **Breadth ↔ depth** | Personal core first; Nhà Mình secondary (real Funds in Phase 2) | Nhà Mình remains a prototype; parent survey is a small convenience sample (n=13) | Validate personal core first; test Nhà Mình separately with a parent cohort segmented by child age |
| **Free for users ↔ revenue** | Free; no loan promotion, no data monetization | No direct fee revenue | Indirect value for MoMo: longer Fund balances, higher payment share, new users via temporary Group Funds and Nhà Mình |

### 4.5 Key Assumptions

Core assumptions G1–G8 map directly to pre-registered MVP validation criteria H1–H7 (`docs/kich-ban-test.md` and `docs/nop-bai/mvp.md`); G9–G10 govern subsequent expansion waves:

| # | Assumption | If Wrong | Risk | How to Validate |
|---|---|---|---|---|
| **G1** | Users trust the AI-proposed plan built from their history | Core product fails to activate | High | **H1:** ≥60% approve the plan editing at most 1 Fund card |
| **G2** | Users want automatic right-Fund payment routing | Loses flagship feature and North Star | High | **H2:** ≥70% enable auto-routing at approval; "Switch Fund" rate |
| **G3** | Delegating to an assistant does not erode users' sense of control | Pilot cohort (hands-on like User B) refuses to turn it on | High | **H4:** "I feel in control of my money" (1–5) post ≥ pre; chosen autonomy level |
| **G4** | Users understand and trust one-tap emergency pooling, including temporary Housing & Bills advances (only when certain income arrives pre-due, auto-repaid) | *Urgent Money* goes unused | Medium | **H3:** ≥60% accurately explain how it works and say they would use it; pooling usage rate |
| **G5** | The "like Mom" framing feels caring rather than controlling | Drop "like Mom" campaign; anchor on *"You set the rules…"* and *"No more end-of-month gasping"* | Medium | **H5:** ≥60% choose "cared for" in end-of-pilot survey |
| **G6** | Enough daily spending flows through MoMo for analysis and routing to matter | Forecasts and plans drift, especially for bank-salaried users (~8/13 interviewees) | High | Share of pilot users' spending via MoMo; uptake of payday transfer nudges |
| **G7** | Merchant data is rich enough to route payments accurately | Frequent manual overrides erode trust | Medium | "Switch Fund" rate (on 150 hard descriptions: keywords 7% → AI 77%; ambiguous ones asked once and remembered) |
| **G8** | Pilot cohort is large enough to validate and seed expansion | Early business impact is small | Low | Case: ~103,000 ≥2-Fund owners; **H7** measures stated activation intent |
| **G9** | Chore rewards tied to self-bought goals build saving habits for children under 15 | Redesign Nhà Mình mechanics before real Funds in Phase 2 | Medium | Parent survey (8/13 cited specific challenges) + parent pilot branch: goal completion rate & second-goal rate |
| **G10** | Real Fund yield pulls cash from bank accounts into MoMo Funds | Expansion into Segment E slows | Medium | Survey on minimum yield threshold; Segment E Fund balances |

---

## 5. Value for MoMo and Go-to-Market

### 5.1 Value-Creation Mechanisms for MoMo

The case objective is to make Funds a place users want to save and spend for their priorities, creating more reasons to keep and use money inside MoMo. This direction is free for users; MoMo captures value through seven mechanisms:

| Mechanism | How This Direction Creates It | Metrics |
|---|---|---|
| **Money stays in MoMo longer** | Incoming cash splits immediately into Funds; rent, goals, and buffers stay in Funds instead of flowing back to banks | Average Fund balance; Fund-to-bank withdrawal rate |
| **More payments via MoMo** | Paying via MoMo is the only way the plan automatically updates the right Fund—giving users a concrete reason to pick MoMo at checkout | MoMo transactions per user; share of spend via MoMo |
| **Larger yield-bearing balances** | Idle cash across every Fund earns yield; excess wallet cash sweeps into Buffer at month-end | Total yield-earning balance |
| **New user acquisition via Group Funds** | Temporary Group Funds during emergencies and Nhà Mình invite family and friends into MoMo | New users acquired via Group Fund invites |
| **Retention and weekly engagement** | Items for Approval, bill reminders, low-balance heads-ups, and Money Calendar create natural weekly return triggers | D7 and D90 retention |
| **Building habits early for lifelong retention** | Under-15s practice saving in parents' Nhà Mình sub-wallets; at 15 they open their own MoMo wallet carrying their habits, purchase shelf, and multi-year lucky money book | Active under-15s with a savings goal; conversion rate to own MoMo wallet at age 15 |
| **Monetizing MoMo-exclusive data** | Merchant-level payment history powers accurate right-Fund debiting at checkout | Share of payments debited to the right Fund without manual correction |

**Early financial habits build long-term loyalty.** E-wallets typically acquire users only after they earn income—when money habits are already set and anchored to a bank. Nhà Mình flips this funnel: parents who already use MoMo bring their children onto the same platform early as a family hand-me-down. A single user's arc can run from saving for a Lego set at age 9 in Nhà Mình, to opening their own wallet at 15 for allowance Funds, to managing college budgets as a Segment A user—never starting from scratch. Lunar New Year lucky money (*lì xì*) adds a warm secondary touchpoint: relatives scan the child's QR to send lucky money into the Fund, encountering MoMo during a joyful family moment.

This value only lasts if MoMo never exploits children: Nhà Mình has zero ads or promotions aimed at kids, never gamifies spending, keeps parents approving goals, and derives value from long-term family retention rather than child spending.

**North Star Metric:** percentage of MoMo spending automatically debited to the right Fund without user correction. One metric captures three truths simultaneously: whether users actually spend following the Fund's plan, whether Momchi routes accurately, and whether spending volume stays inside MoMo.

When measuring incremental impact, balances shifted from the user's MoMo wallet into Funds upon plan approval were already inside MoMo and are excluded from incremental balance gains. Real value comes from money that would otherwise sit in a bank and payments that would otherwise go through competing rails.

This direction deliberately **does not** monetize through loan promotion, off-cycle shopping promos, or data sales. This restraint is the foundation of user trust—losing trust breaks the entire model.

### 5.2 Feasibility

**Product.** This direction runs entirely on existing Fund capabilities (personal Funds, Group Funds, Fund locking, Yield, Funds as payment source, QR receive), requires no new financial license or product, and preserves all current limits (up to 10 owned Funds totaling 100M VND, up to 3 Deputies per Fund). Momchi only moves money between the user's own Funds within user-approved permissions.

**Technical.** The working prototype runs end-to-end: history analysis, planning, eight rule types, right-Fund routing, two-layer emergency cover, chat, permission controls, and undo. It is backed by 1,635 backend tests and 872 frontend tests, including money-conservation tests for every rule; the backend also rejects saving Nhà Mình state if any child's ledger fails to balance. Every AI touchpoint has a deterministic code fallback so the app stays operational even if AI is unavailable.

**Cost.** Code performs the bulk of the work; AI runs only for planning, chat, and classifying unfamiliar merchants (with cached results). Each user is capped at 30 AI calls per day. Measured on a paid API (Amazon Nova Pro, Nov 29, 2026), a full session (1 plan, 1 emergency cover, 5 chat turns) cost roughly **$0.016**; on a self-hosted model, marginal per-call cost is near zero.

**Support needed from MoMo:**

| Capability | Role | Notes |
|---|---|---|
| Permission for assistant to read payment history | Input for analysis and right-Fund routing | Strictly within user-consented scope |
| Instant pre-debit top-up from the right Fund for linked wallets | Route linked-wallet orders larger than the wallet float | MoMo already knows merchant and order at checkout; benefits all multi-Fund users even without Momchi. Currently simulated in prototype |
| Yield on Funds | Reason to keep waiting money in Funds and attract Segment E | Prototype toggles Yield flag; actual rates follow MoMo policy |

### 5.3 Competitive Advantage

| Advantage | Why It Is Hard to Copy |
|---|---|
| Sees merchant at checkout, including linked-wallet orders | Banks see merchant names on card transactions but only see "wallet top-up" when users pay through e-wallets, and do not auto-assign transactions to pots; trackers rely on manual input or delayed sync |
| Existing Fund base: ~103,000 multi-Fund owners, >500,000 active Group Funds | No cold-start user acquisition; Group Funds act as an organic distribution engine |
| Money-conserving rule engine + strict permission layer (ask-first, undo, never-auto guardrails) | Competitors offer money pots, not a rule-enforcing assistant on top of them |
| Nhà Mình: parents and children on one Fund rail with separate accounts; under-15 chore-to-goal loop | Requires both generations on one payment platform; users onboarded young retain with the family |

| Product | Money Splitting | Leftover Sweep | Pooling When Short | Right-Compartment Debit at Checkout | Ask-First Automation |
|---|---|---|---|---|---|
| Timo Money Pot | Yes, scheduled | Not observed | No | Via transfer or QR | N/A |
| Techcombank Personal Funds | Manual transfer | Not observed | No | User manually picks fund; transfer or QR | N/A |
| VPBank NEO Goal Pot | Savings only | No | No | No | N/A |
| Money Lover, MISA, MoneyOi | On paper | No | No | Manual entry or bank sync (Money Lover) | N/A |
| MoMo Expense Manager & Moni | No | No | No | No | N/A |
| Current MoMo Funds | Manual | Manual | Manual | Fund as payment source | N/A |
| **Proposed Funds direction** | On income, by real spending rhythm | Yes | Yes, one tap | Yes, including linked wallets | Yes, by default |

Competitor comparison is based on public product documentation. Digital banks are pushing both money pots and AI insights (e.g., Techcombank with Personetics and Personal Funds, MB BeeRich, Timo Money Pot), while only ~24% of Vietnamese adults meet financial literacy benchmarks—making ready-made plans essential. The direction's durable moat lies in uniting **real-time merchant payment data (including linked wallets)** with **a personal plan for each user, rule enforcement, one-tap cross-Fund rescue, and >500,000 Group Funds**, rather than merely offering passive pots or backward-looking reports.

### 5.4 Pilot Cohort and Expansion Path

The **three-month pilot** (beachhead) draws from the ~103,000 multi-Fund owners (≥2 Funds), prioritizing those **already paying for daily expenses via MoMo** (especially the **Spending + Goal** pair). They already separate money—requiring no new habit—and already generate MoMo payment history so Momchi can route accurately and measure clean lift from day one.

For this pilot cohort, Funds start with tasks they **cannot do manually** (right-Fund debiting for linked-wallet orders, instant cross-Fund pooling when short), rather than leading with automatic transfers. Users keep their routines; Funds simply take over the math and the timely nudges.

This pilot cohort is an entry wedge, not our market ceiling. Once core metrics clear target thresholds, the direction expands in three waves:

1. **In-MoMo expansion (near-zero CAC):** reach **Segment B** (single-Fund users and Expense Manager/Moni viewers—triggered when income lands and at month-end after viewing reports) and **Segment C** (>500,000 Group Funds—prompting personal splitting right when contributing to a group pool). Backed by >30M MoMo users and >43% YoY growth in cashless transaction volume (9M 2025), this is the fastest growth lever.
2. **Converting fatigued external-tracker users (Segment D):** MISA, Money Lover, Excel, Google Sheets, and Notes users already demonstrate clear financial intent but frequently drop off from manual entry and paper-only splits. Because many already use MoMo for payments, Momchi reaches them at checkout touchpoints and via *"Share your rules"* links—starting with their **daily spending budget** rather than demanding they move all assets immediately.
3. **Expanding to bank-first and bank-pot users (Segment E):** once Funds offer competitive Yield, pair it with payday prompts suggesting users move just their monthly daily-spending budget from their bank, avoiding a direct long-term interest-rate war.

### 5.5 Messaging and Brand Voice

**Messaging framework:**

| Role | Copy | Rationale |
|---|---|---|
| Core message | **"Everyone handles money their own way. Funds take care of it your way."** | 13 interviewees described eight different ways of splitting money; everyone wants to keep their own way and stay in charge |
| Assistant tagline (inside Funds) | **"You set the rules. Momchi keeps them for you."** | Introduces Momchi as the assistant inside Funds; the user stays in charge |
| Primary campaign theme | **"No more end-of-month gasping."** | Anchored in the exact moment ~9/13 users described in their own words |
| Universal trust promise | **"Not a single dong moves without your approval · 24-hour undo."** | Directly addresses the #1 fear of unauthorized auto-debits |

**Pain-specific messaging:**

| Audience | What They Say | Momchi's Response |
|---|---|---|
| Have rules, cannot keep them | "A Fund feels like a place to stash money; it doesn't limit spending" | "You keep 40/60 in your head. Momchi enforces it on your Funds." |
| Tired of manual tracking apps | "Miss logging once and everything drifts" | "No manual entry, no paper splits: real money separates and charges the right Fund automatically." |
| Fragmented wallets, pooling fatigue | "Opening each app and transferring one by one is infuriating" | "Split without manual pooling: pay and it charges the right Fund; run short and one tap pools enough." |
| Fear losing control | "It has to ask whether I agree first" | "Not a single dong moves without your approval. Change your mind? Undo within 24 hours." |
| Managing shared money | "Can't track who bought what" | "Rule-enabled Group Funds: Deputies spend within limits, full item visibility, plus contribution reminders." (Phase 2) |

**Brand voice and visual identity:**

| Element | Direction |
|---|---|
| Personality | "Thoughtful mom, not controlling mom": suggests instead of nagging, empathizes instead of judging |
| Tone | Refers to itself as "Momchi", addresses user as "you"; brief, warm, grounded in the user's own numbers; every proposal states what it does, why, and what happens if skipped |
| Signature cue | The **"Covered until …"** line on Overview—like a weather forecast for money. Users remember their date, not feature names |
| Visuals | Symbol of multiple compartments uniting into one block; MoMo's signature magenta accent; no mascot, no emoji |

The "Mom" framing must be validated before wide rollout: interviews revealed three distinct reactions (*"mom safeguards my money"*, *"nobody decides for me"*, and *"mom forbids overspending"*), and working professionals may find it juvenile. Accordingly, **"Spend smart, the way Mom would"** is held as a secondary campaign option pending pilot validation.

Messaging avoids misleading claims: never promises *"AI plans everything for you"*, never advertises interest rates before MoMo confirms them, and never uses copy that nudges borrowing.

### 5.6 Touchpoints

Momchi appears strictly inside MoMo at moments when users are already thinking about money, in priority order:

| # | Moment | Prompt |
|---|---|---|
| 1 | Income arrives (salary, family transfer) | "Split this by your 40/60 rule now?" |
| 2 | Creating a second Fund | "Let Momchi suggest a split across both Funds?" |
| 3 | Contributing to a Group Fund | "Want to split your personal money too?" |
| 4 | Month-end, right after Moni's recap | "Food went 1.2M over this month. Let Momchi guard next month's limit?" |
| 5 | Spending Fund running low or payment about to fail | Open *"Urgent Money"* |

### 5.7 Activation: Guiding Users to First Value

| Step | Experience |
|---|---|
| Entry | Triggered from a contextual touchpoint above, not buried in a menu |
| Single start screen | Momchi reads history and asks *"How are you splitting money today?"* to build around existing rules |
| One-tap approval | *"Use this plan"*, defaulting safely to *"Ask before acting"* |
| First value | First payment debits the right Fund; Overview displays *"Covered until …"* and a month-over-month comparison |
| Aha moment | First shortfall resolved with one tap |
| Progressive autonomy | Momchi only asks to upgrade automation after repeated approvals of the same action—never auto-upgrades |

### 5.8 Organic Distribution Loops

Zero-ad viral loops that never expose personal balances:

| Loop | How It Works | User Motivation |
|---|---|---|
| Share your rules | Users share their rule template (*"40/60, sweep leftovers at month-end"*) as a card or link; friends tap to generate a matching plan. Percentages only, never amounts | Everyone has a personal rule and enjoys comparing with friends |
| Group Fund invite | Each Group Fund has 3–20 members; while contributing, Momchi invites members to organize personal money too | Groups already exist natively inside MoMo |
| Nhà Mình | Parents create a family space and send invite codes to children and co-parents; each joins on their own account | Parents send the money and want peace of mind |
| Lucky money via child's QR | Each child has a personal QR; relatives scan to send lucky money + wishes; after Tết, parent and child split it across compartments | Annual family moment when extended relatives send money |
| Emergency family request | Temporary Group Fund with invite link and anti-scam verification reminder | Brings relatives onto MoMo right when support matters |
| Month-end card *"Kept my rules this month"* | Shows only rule-adherence rate and covered days; opt-in sharing | Pride without exposing money; tied to *"No more end-of-month gasping"* |

---

## 6. Pilot and Roadmap

### 6.1 Three-Month Controlled Pilot

Rather than projecting unverified revenue, we propose a three-month pilot with the launch cohort compared against a matched control group without Momchi enabled.

| Question | Metric |
|---|---|
| Does the personalized plan fit each user? | Share approving the plan with ≤1 Fund card edited; cards edited by income rhythm |
| Do users want automatic right-Fund routing? | Share enabling auto-routing at approval |
| Will users trust emergency pooling? | Usage rate of the pooling button in *Urgent Money* when short; proposal approval rate |
| Does Momchi preserve users' sense of control? | Pre/post *"I feel in control of my money"* score (1–5); chosen autonomy levels |
| Does "like Mom" feel caring or controlling? | End-of-pilot survey |
| Is Momchi's routing accurate? | "Switch Fund" override rate |
| Does MoMo benefit? | Average Fund balance, MoMo transactions, D7 and D90 retention vs. control |
| Will users keep using it? | *"Would you turn Momchi on if available in MoMo?"* |

Separately for **Nhà Mình (children under 15)**, a dedicated parent-user branch will be tested prior to Phase 2 real-Fund integration, tracking: goal self-purchase completion rate, average days to purchase, second-goal creation rate, and parents' post-3-month reassessment of *"what makes teaching your child to save hard?"*

The activation funnel tracks Touchpoint → Plan Generated → Plan Approved → First Right-Fund Payment → D7 Return. Positioning is validated via three quick tests: a 5-second Overview check where users say back what the Fund is doing for them, a plan check where users answer "does this plan match how I actually spend?", 24-hour message recall, and campaign-line preference testing.

### 6.2 Roadmap

| Phase | Scope | Objective |
|---|---|---|
| **0 · Prototype** *(built)* | Analysis, Fund planning, 8 rule types, right-Fund routing, two-layer rescue, chat, safety layer, permissions & undo, Money Calendar; temporary Group Funds for emergencies; Nhà Mình with invite codes, separate parent/child accounts, and under-15 chore/goal/lucky-money flow | Validate core assumption: will users grant an assistant permissions over their own money? |
| **1 · Multi-Fund Owner Pilot** | Live MoMo Fund integration; instant pre-debit top-up on MoMo's side; existing-rule onboarding prompt; checkout low-balance nudge; fewer default Funds; free-trial renewal reminders; real Fund yield | Replace simulation with real money; directly eliminate why users still operate manually |
| **2 · Rule-Enabled Group Funds** | Nhà Mình on real Funds with scheduled child top-ups; age-15 transition to own wallet preserving saving history; couple Fund rules; contribution reminders & tracker; rule-governed Deputy spending | Bring personal-rule value back into Group Funds, Funds' strongest moat |
| **3 · New Segments** | Daily earners (ride-hailing drivers, small merchants): income smoothing and separating business working capital from living expenses | Reuse the same rule engine and rhythm logic for daily-income cohorts |

---

## 7. Risks and Mitigations

| Risk | Severity | Mitigation |
|---|---|---|
| Primary income sits in banks, not MoMo | High | Target daily spending budgets rather than full salaries; treat self-transfers from banks as "income events"; prompt exact payday top-up amounts |
| Users resist granting pooling permissions | High | Ask-first default; lead with tasks impossible by hand; 24-hour undo; users choose when to raise autonomy |
| Inaccurate proposals erode trust | Medium | Plans grounded in real spending rhythms; deterministic code validates every figure; cohort priors blend progressively with real data for new accounts |
| AI latency and reliability | Medium | AI never computes or moves money; every AI call has a code fallback; monitor latency and validator pass rates |
| Fund yield lower than bank pots | Medium | Do not compete on long-term yield: Momchi manages soon-to-be-spent cash where liquidity and payment integration beat yield |
| Competitors already offer money pots | Medium, rising | Compete via the rule-keeping assistant and real-time merchant payment data banks struggle to replicate |
| Scammers exploiting family requests or urgent transfers | Medium | Mandatory callback verification reminders in every request; pre-transfer risk checks; scam prompts bypass AI; Phase 1 adds cooldowns and trusted key-holders for large transfers |
| Feature overload confuses users | Medium | One primary CTA per screen; fewer default Funds; Momchi surfaces only at relevant money moments |

---

## Appendices

### A. Prototype Status

*Note: The prototype runs as a simulation and does not connect to real money or live MoMo wallets.*

| Area | Measured Result |
|---|---|
| Automated tests | 1,635 backend tests, 872 frontend tests passing; money-conservation tests cover every rule |
| 10-profile simulation | 10/10 urgent expenses solved via own Funds; 0/10 required borrowing from Housing & Bills; 49/50 test payments routed accurately; 10/10 money conservation over 30 days |
| Chat (54 scenarios, self-hosted model) | 85–87% pass rate; 8/8 numerical queries, 10–11/11 actions; p95 latency ~10.5s (95% of turns below this). Suggested quick prompts are answered instantaneously by code |
| AI Fund planning (self-hosted model) | 3/3 live model calls passed validation within 1–2 attempts (9/12 runs reused cached AI plans; 0 fell back to code). Code fallback guarantees a valid plan whenever AI fails or times out |
| Emergency explanations | 9/9 passed; zero banned phrases, zero ungrounded numbers |
| Hard transaction classification (150 tricky descriptions) | 7.3% with keywords alone; 76.7% with AI |
| UI simplification | After UI streamlining, start-to-approve dropped from ~1,640 words & 68 buttons to 472 words & 12 buttons; Overview dropped from 624 words to 251 words |

The three demo profiles (Bình — student, An — office worker, Chi — freelancer) use six months of synthetic data modeled on case User B and three income rhythms; they are not real individuals.

### B. Secondary Research & Sources

Source types: `[K]` independent survey, `[N]` academic/research study, `[D]` company-disclosed figure (unverified independently), `[P]` legal/regulatory text. URLs accessed Dec 2026.

| Signal | Figure | Source |
|---|---|---|
| Save >10% of income | 82% | [K] UOB, *ASEAN Consumer Sentiment Study 2025 – Vietnam* (Jun 2025, n=1,000 in VN): https://www.uobgroup.com/asean-insights/articles/acss-2025-vietnam.page |
| Find monthly expenses harder due to inflation | 84% | [K] Sun Life, *Financial Resilience Index 2026* (Jul 2026), via An Ninh Thủ Đô Jul 3, 2026: https://anninhthudo.vn/nguoi-tieu-dung-viet-thich-ung-tot-truoc-nhung-bien-dong-chi-phi-sinh-hoat-post658406.antd |
| No financial plan, or planning horizon under 1 year (combined) | 61% | [K] Sun Life 2026, above; VietnamFinance Jul 11, 2026: https://vietnamfinance.vn/31-nguoi-viet-co-nang-luc-tai-chinh-cao-vuot-singapore-malaysia-d147420.html |
| Use finance apps primarily for tracking | 77.3% | [N] Trinh K. C. & Pham Q. A. (2025), "The trend of using personal finance management apps among young people", *GSAR Journal of Economics, Business and Management* 4(6): 28–36: https://gsarpublishers.com/wp-content/uploads/2025/06/GSARJEBM882025-Gelary-script.pdf. Convenience sample of 255; these three shares reflect ~21–22 respondents |
| Feel apps do not improve spending habits | 52.4% | [N] Trinh & Pham 2025, above |
| Concerned about data security | 42.9% | [N] Trinh & Pham 2025, above |
| Adults recalling childhood saving guidance: higher likelihood of saving (correlational, not causal) | ~16% (~30% higher savings amount) | [N] Bucciol A. & Veronesi M. (2014), "Teaching children to save: What is the best strategy for lifetime savings?", *Journal of Economic Psychology* 45: 1–17, doi:10.1016/j.joep.2014.07.003 (Dutch household retrospective data) |
| Foundational money-habit capabilities form early | largely before age 7 | [N] Whitebread D. & Bingham S. (2013), *Habit Formation and Learning in Young Children*, review for UK Money Advice Service: https://maps.org.uk/content/dam/maps-corporate/en/our-work/mas-habit-formation-and-learning-in-young-children-may-2013.pdf |
| Vietnamese adults meeting financial literacy benchmark (≥3/4 correct) | 24% (global avg ~33%) | [K] Klapper, Lusardi & van Oudheusden (2015), *S&P Global FinLit Survey* (2014 data): https://gflec.org/wp-content/uploads/2015/11/Finlit_paper_16_F2_singles.pdf |
| Cashless transactions, 9M 2025 YoY | +43.32% volume, +24.23% value | [D] State Bank of Vietnam, via SGGP: https://www.sggp.org.vn/giao-dich-khong-tien-mat-dat-260-trieu-ty-dong-trong-9-thang-post824366.html |
| MoMo user base | >30 million users (Nov 2025) | [D] MoMo 15th Anniversary Press Release: https://www.momo.vn/tin-tuc/thong-cao-bao-chi/15-nam-momo-hanh-trinh-chuyen-minh-cung-su-lon-8211 |
| MoMo active usage share | 61% of respondents (Q4 2024, n>1,400; 68% in Q1 2023) | [K] Decision Lab, *Connected Consumer Q4 2024*, via Fintech News Singapore Apr 30, 2025: https://fintechnews.sg/110658/vietnam/fintech-platforms-in-vietnam-lose-momentum-to-bank-apps/ |
| MoMo Funds limits | Up to 10 owned Funds, 100M VND total balance; up to 3 Deputies | [D] MoMo Jan 8, 2025: https://www.momo.vn/tin-tuc/khuyen-mai/quy-nhom-momo-da-nang-cap-lam-chu-toi-10-quy-tich-7082 ; MoMo Nov 3, 2025: https://www.momo.vn/tin-tuc/thong-bao/ban-tin-gop-y-va-tinh-nang-moi-thang-10-2025-8097 |
| Digital banks investing in AI advice & personal funds | Techcombank–Personetics: >52M insights to >4M customers (Jun 2024); Techcombank Personal Funds: dedicated account numbers, transfer/QR spend, up to 5.5%/yr yield; MB BeeRich: 23.5% active usage | [D] Techcombank Keynote Jun 28, 2024: https://techcombank.com/thong-tin/thong-bao/su-kien-cong-nghe-techcombank-keynote-danh-dau-ky-nguyen-ngan-hang-the-he-moi-tren-nen-tang-ai ; [D] https://techcombank.com/lp/quy-ca-nhan ; [K] Mibrand May 2026 (n≈900, ages 18–60, HN/HCMC/DN), via VTC News: https://vtcnews.vn/mb-beerich-thanh-nen-tang-quan-ly-tai-chinh-ca-nhan-dan-dau-ve-muc-do-nhan-biet-ar1022614.html |
| Scale of PFM apps in Vietnam | MISA MoneyKeeper >2.5M downloads; Money Lover 18.2% active respondents; MoMo Expense Manager >3M monthly users | [D] https://sothuchi.misa.vn/ ; [K] Mibrand May 2026, above; [D] https://www.momo.vn/quan-ly-chi-tieu |
| New-wave PFM apps for young users (AI & money calendars) | Rolly: #1 downloaded Finance app on App Store VN (Nov 2024), currently 4.8★ (~13,000 ratings); Monii: 4.9★ (288 ratings, #73 Free Finance, Dec 2026) | VietnamFinance Nov 26, 2024: https://vietnamfinance.vn/quan-gia-tai-chinh-tich-hop-ai-gay-sot-vi-biet-mang-nguoi-tieu-dung-d119325.html ; App Store VN: https://apps.apple.com/vn/app/id6636525257 , https://apps.apple.com/vn/app/monii-money-calendar/id6803572087 |
| Spending structure by income quintile (prior for new accounts) | Household living expenditure structure by income group and area | [K] National Statistics Office, *Vietnam Household Living Standards Survey 2024*: https://www.nso.gov.vn/wp-content/uploads/2026/03/Sach-Khao-sat-muc-song-dan-cu-2024.pdf ; tables: https://www.nso.gov.vn/wp-content/uploads/2025/05/bieu-so-lieu-cong-bo-ksms2024.xlsx |
| E-wallet age regulations | Ages 15 to under 18 may open a wallet via ID + eKYC; savings, investment, and credit restricted to 18+ | [P] Circular 40/2024/TT-NHNN, amended by Circular 41/2025/TT-NHNN; [D] MoMo FAQ: https://www.momo.vn/hoi-dap/toi-chua-du-18-tuoi-co-the-dang-ky-thanh-toan-qua-momo-bang-cach-nao |

### C. Research Questions for the Next Wave

- *"Momchi pools money across your Funds when urgent expenses hit, and you approve in one tap"*: ask every participant directly.
- What interest rate or perk threshold is strong enough to move a portion of your bank balance into MoMo Funds?
- Do you want Momchi to ask before every action, or only above a certain amount?
- Does the *"like Mom"* persona feel caring or controlling? What tone of address do you prefer?
- Expand the parent survey (currently 13 responses) to ask explicitly about paying for chores and segment cleanly by child age (separating under-15s).
- Do parents prefer cash rewards only for extra chores or star rewards for all tasks? What weekly reward cap feels reasonable?
