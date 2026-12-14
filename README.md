# Momchi: Spend Smart, the Way Mom Would

> *You set the rules. Momchi keeps them for you.*

**Momchi** is an AI assistant that runs on top of the existing **MoMo Funds (Quỹ MoMo)**. It reads a user's payment
history, proposes how to split money across Funds, attaches a plain-language **rule** to each Fund, **charges the right
Fund** at checkout, and **steps in when the user needs money urgently**. The user always stays in charge: Momchi drafts,
the user approves.

| | |
|---|---|
| **Live demo** | <https://momchi.everus.pro> |
| **AI model** | Gemma 4 26B-A4B, self-hosted (llama.cpp on an NVIDIA Jetson AGX Orin); no paid AI API |
| **Demo accounts** | `demo_an`, `demo_binh`, `demo_chi` (shared password: `momchi2026`) |
| **One-page guide** | [docs/nop-bai/huong-dan-su-dung.pdf](docs/nop-bai/huong-dan-su-dung.pdf) |

> This is a simulation, not an official MoMo product. No real money moves; all transaction data is synthetic.
> Market figures come from the "Quỹ MoMo" case document (Sep 2026); per the case, they have been adjusted and are
> indicative only.

**Contents:**
[1. Problem](#1-the-problem-a-plan-on-day-1-gasping-by-day-30) ·
[2. Users](#2-target-users) ·
[3. Solution](#3-solution-and-positioning) ·
[4. Features](#4-features) ·
[5. AI](#5-ai-in-momchi) ·
[6. Safety](#6-safety-when-money-is-urgent) ·
[7. Business model](#7-business-model) ·
[8. Go-to-market](#8-go-to-market) ·
[9. Roadmap](#9-roadmap) ·
[10. Metrics](#10-metrics) ·
[11. Demo script](#11-demo-script) ·
[Run locally](#run-locally)

---

## Try it in one minute

Sign in as `demo_an` (password `momchi2026`):

1. **View plan → Simulate → Approve plan.** The AI proposes Funds and rules from six months of spending; every rule
   comes with a "Why?".
2. Tap **Thanh toán** (Pay, center of the bottom bar) → **GrabFood 85k**. The payment is charged to the Food Fund
   automatically.
3. **Scan QR → Nguyễn Văn Hùng, 1.5M** from the Housing & Bills Fund → **Try**. Momchi raises a
   "check first, trust later" prompt before the money leaves.

| Account | Profile | What to try |
|---|---|---|
| `demo_an` | An, office worker, steady salary | Fund plan, right-Fund charging, transfer safety check, chat with Momchi |
| `demo_binh` | Bình, student, monthly allowance from mom | Urgent money: a 1.5M broken screen, internal advance across Funds, automatic repayment when mom's transfer lands |
| `demo_chi` | Chi, freelancer, irregular income | Uncertain income, keeping rent covered when clients pay late |

- Each browser gets its own session, so several people can share a demo account without overwriting each other.
- "Today" for demo accounts is **Nov 2, 2026**. **Đặt lại demo** (Reset demo, in the profile menu) restarts the session.
- **No sign-in needed:** the first screen offers the same three profiles as cards.
- **Create your own account:** answer a few questions about income, rent and spending. Momchi builds a Fund plan from
  your answers without inventing transaction history. New accounts run on real Vietnam time; you log your own
  spending, income and cash, and Momchi runs your rules every night at 21:00. Momchi does not connect to a real MoMo wallet: balances and Funds are a ledger you maintain.
- **Nhà Mình (family Funds, prototype):** sign in → **Quỹ** (Funds) → **Quỹ Nhà Mình** card → add a child to get an
  invite code (`NM-…`) or invite link. The child signs in with **another account** (on their own phone, or in a private
  window), opens Nhà Mình, chooses **Mình là con** ("I'm the child") and enters the code. A second parent can join with
  the parent code to co-manage. Family data is stored on the server.

---

## 1. The problem: a plan on day 1, "gasping" by day 30

### One month of money, in users' own words

We interviewed 13 young people (students and early-career workers). The story below is stitched together from what
they told us. These are real people, not personas.

**Day 1: everyone has a plan.** Ngọc Bích gets 3 million VND from her parents: *"I want 500k left at the end of the
month, so I split the other 2.5 million across four weeks."* Luân keeps 40% for savings and 60% for spending. Ngọc
splits her salary in two. None of them lacks discipline.

**Mid-month: the plan leaks, and nobody sees it.** Weekly money sits in the same pot as monthly money, so nothing holds
the boundary. *"I look at my balance and can't understand why I've spent more"* (Ngọc Bích). Ten-thousand-dong rides
add up to 100k after ten trips (Kent). And in a good mood, *"I just spend"* (Phong).

**The last week: "gasping".** *"The last one or two weeks of the month, we jokingly call it gasping. You check the
price of everything… then wait for the new month to get a fresh transfusion"* (Mai). Luân thought he spent 11 million
in a month; his statement said 18–19 million: *"What did I even buy?"* When Ngọc asked her parents for more, they asked
*"What are you spending on that it runs out so fast?"* and, in her words, *"honestly, I didn't know either."* Once she
started working, asking felt embarrassing.

**9 of 13 interviewees have lived this**, even though each of them already had a rule in mind.

### They tried to get out. Every exit is blocked.

| Exit | Why it fails | In their words |
|---|---|---|
| **Track by hand** (Excel, Misa, Sheets, Notes) | Tedious; miss one entry and the numbers drift; eventually abandoned. **8/13** call it a burden | "Forget to log once and the numbers are off" (Hậu); even with a blocking app he runs short "almost every month" |
| **Split across many wallets and accounts** | When money is needed, you consolidate by hand; small balances get forgotten | "Open each app, transfer one by one, incredibly annoying" (Luân, once had 7–8 wallets, now down to 1–2); a 525k payment with 500k in MoMo and 30k in the bank (Kent) |
| **Let a machine do it** | Fear of being charged without being asked | "It has to ask me first" (Thiên Thủy); Ngọc Bích was scammed through a pay-later wallet, locked it, and keeps no large balance in MoMo |

The three exits fail in three different places: **effort**, **fragmentation** and **control**. A real way out has to
solve all three at once: no manual tracking, Funds that are separate yet feel like one place, and no money moving
without the user's approval.

**MoMo already has Funds to store money and Expense Manager to record it. What is missing is something that keeps the
plan running from day 1 to day 30 without taking control away from the user. That is Momchi.**

### Why this is a MoMo Funds problem

MoMo Funds was built for **group money**: pooling for trips and shared living costs. But users have moved ahead of the
product and are using **several Funds for their own money**.

| Signal (MoMo Funds) | Jan 2025 | Sep 2026 |
|---|---|---|
| Single-owner Funds users with ≥ 2 Funds in a month | 19.6% | **26.2%** |
| Single-owner Funds users with ≥ 3 Funds in a month | 5.6% | **10.7%** (nearly doubled) |
| Owners with at least two Funds | | **~103,000** people |
| Most common pairing | | **Spending + Goal** (~42%) |

Users treat Funds like **labelled envelopes** so that one purpose does not eat into another. But envelopes do not keep
rules. Ngọc, a current MoMo Funds user: *"A Fund is just a place to put money away; it doesn't limit my spending."*

The case study's user **B** (a student with six Funds) shows the cost of keeping rules by hand:

- Every morning, withdraws exactly **280k** from the spending Fund to the wallet; every evening, moves the leftover to
  an interest-earning Fund. Every single day.
- Tracks money owed by friends and the daily budget in **Apple Notes**.
- **Deliberately stays manual** (pays Netflix by hand, keeps tuition at the bank) to **stay in control** and avoid
  forgetting to cancel free trials.

### Interview evidence

13 interviews conducted by the team, Dec 7–9, 2026 (students and early-career workers, mostly from the team's
network). Source material: [`interview/`](interview/) (recordings, transcripts, per-session scripts,
[insight synthesis](interview/tong-hop-insight.md)); segmentation and narrative:
[docs/research/bao-cao-nguoi-dung.md](docs/research/bao-cao-nguoi-dung.md). The sample is small and questions varied
between sessions, so "x/13" counts the people who *mentioned* a point.

| Finding | How many | Quote |
|---|---|---|
| Everyone has a money rule in mind (40/60, 500k a week, 1M for a wish-list item) | 8 distinct rules | "I split my salary in two: living costs and savings" (Ngọc) |
| Still overspend or run short by month-end | **9/13** | "I thought I spent 11 million; the statement said 18–19 million" (Luân) |
| Manual tracking is a burden; Excel, Misa, Sheets, Notes all abandoned | **8/13** | "Forget to log once and the numbers are off" (Hậu) |
| Funds store money but do not enforce boundaries | | "A Fund is just a place to put money away; it doesn't limit my spending" (Ngọc) |
| Money in many places must be consolidated by hand, so people collapse back to one place | 3 described it, 2 already consolidated | "Open each app, transfer one by one, incredibly annoying" (Luân) |
| Want automation, but not being charged without consent | Thiên Thủy, Ngọc Bích, Minh Trí | "It has to ask me first" (Thiên Thủy) |

The one person asked directly about "AI plans a withdrawal across Funds in an emergency, then asks me to approve"
(Ngọc Bích) answered *"pretty OK, that works."* This needs more validation in future sessions.

**Insight:** for multi-Fund users, *every pocket of money comes with a rule*: when it can be spent, how much, and where
the leftover goes. Funds keep the money but **not the rule**. Splitting money across Funds and still consolidating by
hand would repeat Luân's 7–8-wallet pain, so right-Fund charging and emergency cover are preconditions, not extras.

**Three gaps existing tools leave open:**

1. **Timing.** Percentage-based salary splitting does not know rent is due on the 5th while mom's transfer lands on the
   2nd, or that someone who cooks does a big grocery run on Sundays. Splitting evenly by day raises false alarms.
2. **Checkout.** When paying for GrabFood or GrabBike, the partner app only records "paid with MoMo". The wallet is
   charged; the Food and Transport envelopes never find out.
3. **Emergencies.** A phone screen breaks at month-end and the whole plan breaks with it. Users pull money from
   whichever Fund is at hand and forget to refill the rent Fund.

## 2. Target users

### 2.1 Origin portrait: B, who built a manual "assistant"

Momchi did not start from an imagined persona. Every feature traces back to the real behavior of **B**, a student using
**six Funds for personal purposes**, interviewed by MoMo in the case study. B built a rule system by hand; Momchi keeps
that system and takes over the manual work.

| What B does by hand | Why | What Momchi does instead |
|---|---|---|
| Withdraws exactly **280k** each morning | Self-imposed daily budget | Optional daily limit (`daily_allowance`) or a small **wallet buffer** refilled from the right Fund after each payment |
| Moves the leftover to an interest Fund each evening | Never leave money idle | Month-end sweep of wallet leftovers (`sweep_leftover`, user can switch to weekly or daily) into the Emergency Fund, which earns interest |
| Logs IOUs in **Apple Notes** | Not forget what friends owe | Detects paid-on-behalf items and drafts reminder messages for B to send |
| Pays Netflix and iCloud by hand | Fear of forgetting to cancel trials | Detects recurring charges and reserves money ahead; reminds before auto-renewal (roadmap) |
| Keeps tuition and savings at the bank | A barrier against overspending | **Savings lock**: money goes in, not out, until a set date; early unlock requires a 24-hour wait |
| Has used **group and couple Funds** | Shared money with friends and partner | Temporary group Fund for emergencies; rules for couple Funds (roadmap) |

**The key lesson from B:** B stays manual *on purpose* to **keep control**. So Momchi defaults to "Ask before acting",
every rule is a sentence the user signs off on, and every action can be undone. Momchi sells **control with less
effort**, not automation.

### 2.2 Segmentation on two axes

Momchi is a **personal assistant** running on a product built for **shared money**, so users are segmented on two axes:

- **Axis 1, relationship with Funds:** determines *where users come from* (who to launch with).
- **Axis 2, income rhythm:** determines *how Momchi must behave differently* (planning, certainty, emergency cover).

**Axis 1: relationship with Funds**

| Segment | Size (MoMo Funds, Sep 2026) | What they have | What they lack | Priority |
|---|---|---|---|---|
| **A. Personal multi-Fund owners** | ~26.2% of single-owner users run ≥ 2 Funds a month (up from 19.6% in early 2025); ~10.7% run ≥ 3; ~103,000 own at least two | Already split money into pockets, most often **Spending + Goal** (~42%) | Rules for each pocket, and someone to keep them | **Launch first** |
| **B. Shared-Fund users** | Over half a million multi-member Funds active monthly, up ~78% since Jan 2025 | Familiar with Funds through rent, trips, couple and family Funds | Their **personal** money is still mixed in the wallet | Second |
| **C. MoMo spenders without Funds** | Not in the case data | Payment history in MoMo | No habit of splitting money | Last |

**How shared Funds and the personal assistant connect:**

- **From shared to personal:** someone paying into a "Rent" Fund with roommates still handles their own food and
  transport. The moment they pay rent is the natural moment to ask: *"Want Momchi to split your personal money too?"*
- **From personal back to shared:** in an emergency, Momchi creates a **temporary group Fund** for family to chip in,
  reusing the existing shared-Fund capability. The roadmap brings rules to couple and family Funds.
- Momchi therefore **extends** shared Funds rather than competing with them: the same MoMo Fund, plus a rule layer and an
  assistant.

**What the interviews say about these segments** (13 sessions, grouped by how each person handles money; details in
the [user research report](docs/research/bao-cao-nguoi-dung.md)):

| Interview group | Who | Main pain | How Momchi helps |
|---|---|---|---|
| Have rules but cannot keep them (**7/13**, closest to segment A) | Ngọc, Minh, Ngọc Bích, Kent, Quỳnh Mai, Hậu, Phong | Set a budget but keep it in one pot, so they overspend every week; abandon manual tools | Plan from history, right-Fund charging, warnings before dipping into savings |
| Already consolidated to one place (2/13, hardest to win) | Luân, Minh Trí | Scattered small balances get forgotten; per-wallet stats are "almost meaningless" | One total balance, automatic consolidation in emergencies, interest per Fund |
| Emotional or seasonal spenders (2/13) | Phong, Mai | "In a good mood I just spend"; overspend during sales | Pre-transfer check (warning only) |
| See no need to manage (2/13, not targeted) | Huy, Linh | Spend little and regularly, rely on family | (none) |
| Hold shared money (**7/13**, overlaps the above, closest to segment B) | Thiên Thủy, Kent, Minh, Minh Trí, Hậu, Quỳnh Mai, Mai | The treasurer sends money to each member and "can't track who bought what" (Minh); members forget to pay or underpay | Temporary group Fund, Nhà Mình |

**Axis 2: income rhythm** (one demo persona per rhythm, based on six months of synthetic data)

| Income rhythm | Characteristics | How Momchi adapts | Persona |
|---|---|---|---|
| **Allowance with small variation** | A reliable family transfer plus irregular side jobs | Counts only family money as certain; tutoring and gigs count partially | Bình |
| **Steady salary** | One fixed monthly amount; fixed costs dominate | Splits on payday; secures rent before the due date; separates needs from wants | An |
| **Lumpy, uncertain timing** | A few large payments a month, unpredictable dates | Never treats uncertain money as available; saves more in high-income months | Chi |

### 2.3 Personas

> The three personas are **synthetic data** (six months of transactions each, generated by `scripts/gen_synthetic.py`),
> built from B's portrait and the three income rhythms for demos and testing. They are not real people. Open questions
> to validate with real users are listed under each persona.

#### Bình, third-year student: "Counting every dong at month-end"

| | |
|---|---|
| **Income** | ~7.55M/month on average (6–8.65M). Mom sends **4.5M on the 2nd** (certain), tutoring at 250k/session (fairly certain), small freelance gigs (uncertain) |
| **Fixed costs** | Rent **2.8M on the 5th**, electricity ~350k, Netflix + iCloud + Spotify ~186k |
| **Spending rhythm** | Food ~58k/day with a Saturday grocery run (~166k); little transport (~10k/day); Hasaki every ~42 days (~306k) |
| **Unexpected costs** | Motorbike repair 650k (Sep 2026). Friends owe 320k (movie tickets, group hotpot) |
| **Proposed Funds** | 5 Funds: Housing & Bills, Spending (food + transport combined), Fun, Personal Care, Emergency (also receives month-end wallet leftovers, earns interest) |
| **Pain** | Mom's money arrives and must be held for rent three days later; one small incident at month-end breaks the whole plan |
| **Momchi's moment** | Oct 28: a 1.5M broken screen. Momchi draws from Emergency, Personal Care and Fun, **advances 419k from the Housing Fund**, and repays it automatically on Nov 3 from mom's Nov 2 transfer. Rent on Nov 5 is still covered. It gathers exactly the 1.5M she needs; food money until Nov 2 may run ~328k short, which Momchi only flags |
| **To validate** | Do students trust an advance from the Housing Fund? Does "like mom" feel caring or controlling? |

#### An, office worker: "Payday, then it's gone"

| | |
|---|---|
| **Income** | Fixed salary of **15M on the 5th**, no side income |
| **Fixed costs** | ~8M/month, over half the salary: rent **4.5M**, **2M sent to mom** (both on the 6th), gym 500k, electricity ~530k, internet 220k, YouTube Premium 260k |
| **Spending rhythm** | Cooks at home: **Sunday supermarket run ~600k**, only ~52k/day on weekdays; transport ~19k/day; entertainment ~34k/day; Watsons every ~31 days (~513k, next around Nov 7, close to the 11.11 sale) |
| **Unexpected costs** | Dental filling 1.2M (Sep 2026). Nobody owes An money |
| **Proposed Funds** | Housing & Bills, Food, Transport (separate), Fun, Personal Care, Emergency |
| **Pain** | Cannot save despite a steady salary; "wants" (a friend's trip invite) eat into "needs" |
| **Momchi's moment** | On Monday the Food Fund is low but still **"OK"**, because Momchi knows An shopped yesterday: no false alarm. A friend proposes a 4M trip to Đà Lạt: Momchi treats it as a "want", **leaves Emergency and Housing untouched**, and suggests waiting until payday or saving into a Đà Lạt Fund |
| **To validate** | Do salaried users need an assistant, or just a one-time percentage split? Which automation level do they choose? Interviews: both working interviewees (Luân, Ngọc) already split by percentage in their heads and still ran short |

#### Chi, freelance designer: "Feast or famine"

| | |
|---|---|
| **Income** | ~23.4M/month on average but ranging **11–38M**; four clients pay on no fixed schedule, each payment only ~17–33% likely to arrive on the predicted date |
| **Fixed costs** | ~8.3M/month: rent **5.5M on the 1st**, insurance 1.2M, Adobe + Figma ~830k, electricity ~730k |
| **Spending rhythm** | Eats out ~160k/day (daily, not batched); Hasaki every ~53 days (~535k) |
| **Unexpected costs** | Laptop repair 2.8M (Aug 2026), and the laptop is the income tool |
| **Pain** | Spends freely in good months; cannot cover rent when clients pay late; never knows which money is "certain" |
| **Momchi's moment** | Oct 25: laptop screen fails, 3.5M; rent due Nov 1; no client payment is certain. Momchi **never treats uncertain money as available**: it does not advance from Housing, draws from other Funds, then opens **layer 2** (a temporary group Fund asking family for help, with a verification note) |
| **To validate** | Will freelancers let Momchi hold money back in high-income months? |

### 2.4 Who Momchi is not for

- **People who need a loan now:** Momchi is not a lending app. Borrowing appears only as a last resort, and Momchi never
  promotes it.
- **Investors and traders:** Momchi gives no investment, stock or crypto advice.
- **Mostly-cash or card-only spenders:** Momchi learns from MoMo payment history. Cash can be logged via chat but is
  tracked only.

### Jobs to be done

- *When money comes in*, I want it split into the right pockets automatically, so I don't move it by hand.
- *When I pay*, I want the charge to hit the right pocket, so I know what is really left for food and transport.
- *When something urgent happens*, I want to know immediately where the money can come from without missing rent, so I
  can stay calm.
- *When I contribute to shared money* (rent, couple, family), I want my personal money to have a place and rules too.
- *Throughout*, I want to **remain the one who decides**, so I never worry about the AI spending my money.

### Launch segment

**~103,000 Funds owners with two or more Funds** (segment A), prioritizing the **Spending + Goal** pair. They already
split their money, so Momchi does not need to teach a new behavior, only take over the manual work. Next comes
**segment B** (shared-Fund users), invited at the moment they pay into a shared Fund.

**The launch paradox, stated plainly.** Segment A looks most like B: people who prefer manual work to stay in control.
The interviews also show that the people who split money across many places (Kent, Minh) complain the most about it.
They may be the *least* willing to delegate to AI. How Momchi gets in without asking them to drop their habits:

- **Start at "Suggest only".** Users keep their routine; Momchi only removes the arithmetic and nudges at the right time.
- **Lead with what they cannot do by hand:** right-Fund charging for linked-wallet payments and an instant plan in an
  emergency. Do not start with automatic transfers.
- **Users choose when to raise automation:** Momchi only *asks* after repeated approvals of the same action and never
  raises the level on its own.
- **To validate:** which automation level multi-Fund users choose, and whether they raise it after a few weeks.

## 3. Solution and positioning

**Value proposition:** *Live comfortably now, stay secure later.* Momchi turns scattered Funds into **one plan with
rules** that runs at the level of autonomy the user allows, with a ready answer when the unexpected happens.

**Positioning:** an understanding mom, not a controlling one. **Momchi does a lot on your behalf, but you are the
boss.** It suggests rather than nags, empathizes rather than judges, and never makes big decisions alone: spending money
outside your Funds, touching the Housing Fund, creating or closing Funds, messaging other people, or borrowing.

> For **young people who already split their money across several MoMo Funds**, Momchi is **the assistant that keeps
> the rules for each Fund**. Unlike envelope-budgeting apps, Momchi understands the **timing** of every amount, **acts at
> the moment of payment**, has **a plan for emergencies**, and keeps the user in charge.

**Compared with how users cope today:**

| Current approach | Limitation | How Momchi differs |
|---|---|---|
| Manual work + Apple Notes | Time-consuming, easy to forget, error-prone | Rules run on their own; the user still approves |
| **Moni** (MoMo's built-in spending assistant) | Looks back at where money **went** | Plans where money **will** go, understands **timing**, and **acts** on Funds |
| Fixed percentage salary split | Ignores emergencies and spending rhythm | Needs based on real spending rhythm; two-layer emergency cover |
| Standalone expense-tracking apps | Money does not live there; manual entry | Runs on real MoMo Funds, where money is held and spent |
| Large balances at the bank as a "barrier" | Disconnected from daily spending | **Savings lock**: a barrier inside MoMo; early unlock requires a 24-hour wait |

**Extending shared Funds, not replacing them:** Momchi reuses existing Funds capabilities (separate balances, goals,
interest, Funds as a payment source, group Funds, receive-money QR codes) and brings group Funds back at the right
moment: when the user is short, Momchi creates a **temporary group Fund** for family support.

### Competitive landscape: envelope-budgeting products in Vietnam

Splitting money into envelopes is not new. Momchi differs in **what keeps the rules** and **when the rules run**.

| Product | Type | What it does | Not observed | How Momchi differs |
|---|---|---|---|---|
| **Timo Spending Jars** (BVBank) | Digital bank | Unlimited jars; scheduled auto-splits from the main account; pay directly from jars by transfer or QR; free transfers between jars; **shared jars** with permissions | AI, automatic categorization, leftover or daily-limit rules, emergency cover (per Timo's product pages) | Rules run **when money arrives and by real spending rhythm**, not just on a schedule; **right-Fund charging even through linked wallets** (Grab, Shopee); two-layer emergency cover; AI-proposed plan from history |
| **VPBank NEO Goal Jars** (launched Sep 12, 2026) | Bank | Group goal savings where each person owns their deposit; suggested contribution schedule; up to 7.2% p.a., 31–1,095-day terms | Daily spending | Momchi covers **spending money** as well as savings; Goal Funds compute contributions and separate needs from wants |
| **MoneyOi** | Budgeting app | Six-jar method, freemium | Real money does not live in the app | Momchi runs on **real MoMo Funds** |
| **Money Lover, MISA MoneyKeeper** | Expense trackers | Logging, budgets, reports; some reviews report bank linking for Money Lover | Moving real money between pockets | Momchi **acts** on Funds (with user approval), not just logs and reports |
| **MoMo Expense Manager** (with Moni) | Feature inside MoMo | Records and **categorizes transactions with AI**; adds off-MoMo spending via chat or receipt photos; monthly and category budgets with **alerts**; weekly and monthly reports; AI assistant | Money stays pooled in the wallet: no splitting into pockets, no right-pocket charging, no planning around paydays and bills, no emergency cover | Expense Manager **records and alerts**; Momchi **moves money according to rules** within Funds (split on arrival, charge the right Fund, sweep leftovers, emergency cover). At launch, Momchi could reuse Expense Manager's AI categories as input |
| **MoMo Funds** (shared, family) | Feature inside MoMo | Free to open, contribute, withdraw and spend; up to 10 Funds as owner with 100M total balance; up to 3 deputies per Fund; member withdrawals need owner approval | Self-running rules per Fund; a way for parents and children to work together beyond limits and approvals | Momchi adds rules on top of existing Funds (limits unchanged); **Nhà Mình** replaces control with partnership: the child sees first, chooses their privacy level, and can say "I'm a bit short" |

**Where Momchi wins:**

- **MoMo's payment data and merchant ecosystem:** knows which Fund a payment belongs to at the moment of payment, even
  through linked wallets. Banks only see "transfer" or "card payment".
- **An existing base of multi-Fund users** (~103,000 owners with two or more Funds), so there is no need to acquire new
  users first.
- **An assistant, not just a jar:** a bank's jar is a place to keep money; Momchi keeps the rules for that place.

### Weaknesses and mitigations

| Weakness | Severity | Most affected | Main mitigation | Metric |
|---|---|---|---|---|
| Salaries land in banks, not MoMo | **High** | An (salary), Chi (client transfers) | Target **spending money**, not the whole salary; treat "self-transfer from bank" as an income event | % of user spending through MoMo; % following payday transfer suggestions |
| Lower interest than bank savings jars | Medium | An, Chi (long-term savings) | Do not compete on interest: Momchi holds **money about to be spent**, where liquidity matters more; waiting money still **earns interest automatically** | Average balance earning interest; rate of Goal Fund withdrawals out of MoMo |
| Competitors already offer basic jars | Medium, rising | All segments | Win on the assistant layer that banks find hard to copy | % of payments charged correctly without "Change Fund"; active rules per user; D90 retention |

#### 1. Salaries usually land in a bank, not MoMo

**Why it matters.** Most employees are paid into bank accounts, and freelancers are usually paid by bank transfer.
Momchi only sees what flows through MoMo, so:

- the "split when income arrives" rule (`on_income_split`) does not fire if the salary stays in the bank;
- the "safe until…" forecast and income certainty can be wrong because Momchi does not see all income;
- layer-1 emergency cover relies on **certain** incoming money, so advancing from the Housing Fund is hard when Momchi
  cannot see the salary.

*Demo limitation:* the synthetic data assumes all income arrives in MoMo, including An's salary and Chi's client
payments. In reality, not everyone works that way.

**Core argument: Momchi does not need the whole salary, only the money that will be spent through MoMo.** Rent, food,
Grab, Shopee and bills paid with MoMo have to enter MoMo anyway. Momchi targets the **spending flow** and does not ask
users to move their entire salary. Long-term savings can stay at the bank (see weakness 2).

**Short-term mitigations (at launch):**

- **Start with the right users.** The launch segment already moves money into Funds, so their money already passes
  through MoMo. Also prioritize people whose income lands directly in MoMo: students receiving family transfers via
  MoMo (like Bình) and side-gig workers paid by MoMo QR (tutors, small sellers, contractors).
- **Treat "self-transfer from bank to MoMo" as income.** Users often move money from their own bank account to MoMo at
  the same time each month. Momchi learns that rhythm as an income source and runs split rules when it arrives.
  *(Analyzer extension, not in the MVP.)*
- **One payday suggestion with a concrete number.** Momchi already knows what each Fund needs until the next payday,
  so it suggests the exact amount to move rather than "move your salary to MoMo". Example (illustrative): *"Your
  Funds need 9.2M this month. Move that much to MoMo; leave the rest at the bank."*
- **Use the Fund's receive-money QR (existing capability).** Fund QR codes can be scanned from banking apps, so users
  can transfer straight into the Housing or Spending Fund without going through the wallet.
- **Declare income in chat.** The user tells Momchi *"My 15M salary just came in"* so Momchi learns the income schedule
  even when the money is not in MoMo. *(Chat extension, not in the MVP.)*

**Long-term (proposal for MoMo):**

- **Recurring payday top-ups from a linked bank account into specific Funds**, with amounts computed from the plan.
- Combined with the proposed **instant top-up** capability (section 7), so the wallet buffer is always sufficient while
  money stays in Funds.

**Metrics:** share of user spending through MoMo (higher means Momchi understands better); share of users following
payday suggestions; error between the "safe until" forecast and reality.

#### 2. Cannot compete on interest with bank savings jars

**Why it matters.** Bank savings jars pay term interest; VPBank's Goal Jars advertise up to 7.2% p.a. for 31–1,095-day
terms. People with long-term savings compare rates, and Funds struggle to win there.

**Core argument: Momchi holds money that is about to be spent, where liquidity matters more than yield.** Money in the
Food, Housing or Spending Funds will be used within days or weeks; a term deposit cannot be withdrawn at the right
moment. The interest difference on short-term money is also tiny. Illustration, *assuming* a 5% p.a. gap on 5M for
15 days: 5,000,000 × 5% × 15/365 ≈ **10,000 VND**. One late rent payment or one emergency loan costs far more.

**But money in Funds is not idle.** MoMo Funds already has an interest feature for balances waiting to be used. Momchi
knows **when** each amount will be needed, so when building the plan, code (not AI) enables interest for Funds where
money waits, and records the reason in each Fund's "Why?":

| Fund | How long money waits | Interest |
|---|---|---|
| Housing & Bills | From arrival to due date, days to weeks | On |
| Emergency (also receives month-end leftovers), Goals | Weeks to months | On |
| Personal Care (saves toward the next purchase cycle) | Builds up over weeks | On |
| Food, Transport, Fun | Money moves daily | Off, as interest withdrawal conditions are unclear |

Users can switch it off per Fund. So the answer to "what do I gain by keeping money in Funds?" is: money about to be
spent is **instantly available and earns interest while it waits**, with rules guarding it. There is no trade-off
between liquidity and yield. Momchi does not promise a specific rate; the case only says interest applies "subject to
conditions".

**Mitigations:**

- **Place money by when it is needed, and say so:**

  | When the money is needed | Where it lives | What Momchi does |
  |---|---|---|
  | Within a month (food, transport, rent) | Spending Funds, Housing & Bills | Keeps enough, charges the right Fund, reminds before due dates; Housing earns interest while waiting |
  | Idle money within the month | Emergency Fund (interest on) | Sweeps month-end wallet leftovers here; anything above the emergency target can be withdrawn anytime |
  | Several months or more (large goals, emergency target met) | User's choice, including term deposits elsewhere | Mentions the option, gives no investment advice, does not trap money in MoMo |

- **Honesty is an advantage.** Momchi does not hold long-term money in MoMo at all costs. Users trust it more, and the
  spending flow, which drives MoMo transactions, stays.
- **Long term:** if MoMo offers suitable savings products, long-term Goal Funds can connect to them.

**Metrics:** average Fund balance earning interest; share of Goal Fund money withdrawn out of MoMo; reasons users give
when moving savings elsewhere.

#### 3. Competitors already offer basic jars

**Why it matters.** Creating jars, scheduled splits, paying from jars and shared jars: Timo has them and so do MoMo
Funds. The jar itself is no longer a differentiator, switching costs are low, and banks can add AI later.

**Core argument: a jar is a place to keep money; Momchi keeps the rules for that place.** Momchi does not compete on the
number of jars, UI or color themes. It competes where data and infrastructure are hard for banks to match:

| Advantage | Why it is hard to copy |
|---|---|
| **Right-Fund charging at checkout, including linked wallets** (Grab, Shopee) | Requires knowing the merchant and order at payment time. MoMo has it; banks see only "transfer" or "card payment" |
| **Understanding timing**: real spending rhythm, income certainty, "safe until" | Requires detailed merchant-level history plus an income-certainty model |
| **Two-layer emergency cover** with automatic repayment and temporary group Funds | Requires a rule engine, simulation that never goes negative, and an existing shared-Fund network |
| **Permission and trust layer**: autonomy levels, never acting on big decisions, 24-hour undo | Hard to copy quickly; must be designed from the start around AI acting on real money |
| **Learns each user over time**: "ask once, remember forever", purchase cycles, edited rules | The longer it is used, the better it fits, raising switching costs |
| **Shared-Fund network**: over half a million multi-member Funds active monthly | Users bring family and friends into MoMo; a standalone jar app has no such network |

**Mitigations:**

- **Move first:** MoMo already has multi-Fund users and payment data. Launch early to build the per-user learning before
  banks add AI.
- **Invest in the hard parts, skip the easy ones:** no investment in what competitors already have (jar UI, jar count).
  Invest in right-Fund charging, timing, emergency cover and permissions.
- **Complement Moni, do not compete:** Moni looks back, Momchi plans ahead. Together inside MoMo, they form an experience
  banks would need several products to match.

**Metrics:** share of payments charged correctly without "Change Fund"; active rules per user; emergency-advance usage
and on-time repayment; D90 retention of Momchi users versus Funds owners without Momchi.

Competitor sources (product pages and press, not verified in-app):
[Timo: Spending Jars](https://timo.vn/blogs/hu-chi-tieu-timo/) ·
[Timo: What are spending jars](https://timo.vn/blogs/hu-chi-tieu-la-gi-ngan-hang-so-dau-tien-mo/) ·
[VPBank launches Goal Jars](https://www.vpbank.com.vn/tin-tuc/tin-vpbank/2026/vpbank-chinh-thuc-ra-mat-hu-muc-tieu-tiet-kiem-cung-hoi-cham-dich-cung-vui) ·
[Timo: Top expense apps](https://timo.vn/blogs/app-quan-ly-chi-tieu/) ·
[MISA vs Money Lover](https://premiumvns.com/so-sanh-so-thu-chi-misa-va-money-lover/)

## 4. Features

### Three headline features

**1. Charge the right Fund at checkout, with no partner integration**

GrabFood → Food Fund, GrabBike → Transport Fund.

- Channels with a confirmation screen (QR, bills): pay directly from the Fund.
- Linked wallets (Grab and Shopee debit the wallet directly): Momchi keeps a small **wallet buffer** (~1–2 days of
  spending). Each time the wallet is charged, Momchi **refills it from the right Fund**. That is exactly what B does by
  hand every morning, now automated and drawn from the right pocket.
- Ambiguous merchants (is GrabMart food or shopping?): **ask once, remember forever**.
- If the Fund is short, the wallet buffer absorbs the gap. Momchi **never** pulls from Housing, Goals or Emergency on
  its own.

**2. Urgent money: two-layer emergency cover**

- **Layer 1, internal advance** (a plan within seconds): draw first from Funds needed latest, including Housing if money
  is **certain** to arrive at least two days before the due date. Includes a repayment schedule and an auto-repay rule.
  Example, Bình: a 419k advance from Housing, repaid Nov 3 from mom's Nov 2 transfer; rent on Nov 5 is still covered.
  Momchi gathers exactly the amount needed, never more; if food money until the next income may run short, the plan
  says so in one line instead of gathering extra.
- **Layer 2, outside help** (opens at D-3 if not fully repaid): remind friends who owe money, a temporary group Fund for
  family, temporary belt-tightening, pausing subscriptions. Momchi drafts messages; **the user sends them**. Borrowing is
  a last resort and never promoted.
- Distinguishes **needs** (a broken device) from **wants** (a spontaneous trip). The Emergency Fund is never used for
  wants.
- **An internal advance is not a loan:** it is the user's own money moving between their own Funds, with no interest,
  no lender and no credit check. Momchi only rearranges timing.

**3. Real spending rhythm, not even daily splits**

- Someone who cooks spends ~600k on Sunday groceries and only ~50k/day during the week. A low Food Fund on Monday is
  still **"OK"**; an even daily split would raise a false alarm.
- **Purchase cycles:** learns personal-care purchase cycles (e.g., Watsons every ~31 days, ~513k), saves gradually each
  week, and reminds five days ahead along with the nearest sale date. It only reminds about what is running out, within
  the money already saved, and never upsells.

### Full feature set: what MoMo Funds already has and what Momchi adds

| Capability | MoMo Funds today | Momchi adds |
|---|---|---|
| Create Funds with goals and deadlines | Yes | AI **proposes a set of 3–6 Funds** from spending history, each with a "why" based on the user's own numbers; always includes an Emergency Fund |
| Recurring contribution reminders | Yes | **8 rule types** written as editable sentences: split on income, sweep leftovers, reserve for bills, goal contributions, personal-care savings, wallet buffer, advance repayment, optional daily limit |
| Interest | Yes | **Auto-enables interest** for Funds where money waits (Housing, Emergency, Goals, Personal Care); sweeps month-end wallet leftovers into Emergency (no separate interest Fund to confuse users) |
| Funds as a payment source | Yes | **Right-Fund charging** by spending type; **gather from several Funds** with one tap |
| Linked-wallet payments | Yes (debits the wallet) | **Wallet buffer** refilled from the right Fund |
| Group Funds, QR, invite links | Yes | **Temporary group Fund** for emergencies |
| Transfers between Funds | Yes | **Internal advance** with a repayment schedule and countdown |
| Income and spending statistics | Yes | **"Momchi knows you"**: steady vs. variable income, recurring charges, spending rhythm, purchase cycles, unusual spending, money owed |
| Action Center | Yes | **Notes** (proposals awaiting approval) + **Activity log** with 24-hour undo |
| | | **Simulation** "as if applied last month", with each day colored OK / low / short; the Plan screen shows **how incoming money splits** into each Fund |
| | | **Money calendar to payday**: income, bills, purchase dates and sales on one calendar |
| | | **Ask Momchi**: Vietnamese chat to adjust the plan and quickly log cash ("Lunch 55k") |
| | | **Pay** (center of the navigation bar): simulated QR scan or amount entry, charged to the right Fund instantly; entry point to **Urgent money** when funds are short |
| | | **Cash (tracking only)**: log spending by QR, **receipt photo read by AI**, or manual entry; recount to reconcile. Not part of the Fund plan; adjustments excluded from analysis |
| | | **Momchi's permissions**: autonomy level, lock Funds from Momchi, limits, Pause |
| Fund locks | No (Funds can be withdrawn anytime) | **Two-level locks** on the Funds page. **Level 1, locked from Momchi:** Momchi will not move money in or out; the user still can. **Level 2, savings lock:** until a chosen date, nobody can withdraw (no payments, no transfers, no advances); early unlock requires a reason, retyping the Fund name and a **24-hour wait** |
| | | **Monthly review**: opens with wins (rent covered, how much was saved), then which Funds went over, **because of which merchants**, versus last month; one sentence per Fund on **spending rhythm** ("Sunday groceries steady 4/4 weeks", "saving for the next Watsons run ~Dec 7"); a **"Thanks to the plan"** block replays the month through the simulator; a Fund over budget **3 months in a row** triggers a suggested adjustment as a Note. All text written by code, no AI calls |
| | | **"Today Momchi has…"** on the Overview: summary of what Momchi did today, one-tap undo |
| | | **Runs every night without opening the app**: at 21:00 daily, Momchi runs rules for every real account (reserve bills, fund goals, sweep leftovers, refill the buffer) and catches up on missed days. Together with income and payment triggers, it keeps money on track all year |
| | | **Transaction history** by month, filterable by direction, Fund and merchant; shows unassigned items |
| | | **Me**: profile and shortcuts to Permissions, Notes, Plan, History, Cash |
| Family Funds | Yes (multi-member shared Funds) | **Nhà Mình (prototype)**: parents and children share Funds in three scenarios (Lucky money, Studying away, Pocket money); the child signs in separately with an invite code; **"I'm a bit short"** lets the child decide whether to tell their parents. Money parents send is **really deducted from the parent's Fund**. Entry points: the **Quỹ Nhà Mình** card on the Funds page, a shortcut and a "New" banner on the Overview |

### Nhà Mình (prototype): parents and children sharing Funds

**Why we built it.** Evidence comes from both sides. From the child's side, 5/13 interviewees receive or used to
receive money from their parents. From the parents' side, a survey of 13 parents (Dec 10–13, 2026; small convenience
sample, details in `docs/research/bao-cao-nguoi-dung.md` §4.1) found:

- 8/13 have no idea how much money their child has left mid-month, and 8/13 learned too late at least once that the
  child had run out (5 of the 6 parents whose child lives away). One child "had already asked mom once, so was too
  embarrassed to ask again".
- 8/13 want to see spending **by category** (only 2 want every transaction), and 11/13 want **at most 3 notifications a
  week**: this matches Nhà Mình's sharing levels and its cap of two routine notifications a week.
- 8/13 want the child to message them directly **with the amount**; only 1 wants the app to alert them automatically.
  Parents want the child to take the first step, as Nhà Mình does, but they also want the number.
- Letting the child choose the sharing level averages 3.15/5, and 3/13 strongly disagree: the child-controlled privacy
  default needs explaining to parents.
- Only 3/13 give money on a fixed schedule; 7/13 use cash and only 2 use MoMo.
- The most common difficulty in teaching saving is that the child "doesn't earn the money yet" and "just asks when they
  need it" (8/13 named a concrete difficulty), which is what chore rewards and parent-approved goals address.

What the child's side said:

- Ngọc, recalling university: running out before the next allowance was "just normal"; when she asked for more, her
  parents asked *"What are you spending on that it runs out so fast?"*, and "honestly, I didn't know either". After she
  started working, asking felt embarrassing.
- Linh: her younger brother's pocket money is "usually given for a purpose", such as breakfast; lucky money is turned
  into gold by the parents.
- Minh (group Fund): the treasurer sends money to each member to buy things and then "can't track who bought what".
  Parents sending money to children face exactly this.

Principle: **the child sees first and decides; parents walk alongside.** Parents tap "Add child", pick a scenario, and
Momchi prefills everything (limits, pockets, privacy level suggested by age); parents only edit if they want.

**AI in Nhà Mình (code still decides the money):**

- **Set up with one sentence:** parents type "Hằng, 20, studying in Saigon, rent 2.8M due on the 5th, I send 6M on the
  1st", and Momchi fills in the scenario, name, age, amounts and dates for review. Code checks every number (out-of-range
  values dropped, rent cannot exceed the monthly amount); without AI, a rule-based parser still fills the form.
- **Context-aware "I'm a bit short" messages:** the AI drafts three messages for the child to choose from. It only
  knows the reason and days until the due date, never the balance; any draft containing digits is rejected, so parents
  see an amount only if the child switches on "Include amount".

Scenarios:

- **Lucky money (Lì xì):** the child gets a personal QR; relatives send money with wishes. After Tết, both sides drag a
  50/30/20 split slider and both must confirm; the savings portion is locked and withdrawals need parental approval.
  Next Tết: "Last year you saved X".
- **Studying away:** four pockets (Rent, Utilities, Food, Free); rent and utilities pay themselves on time, with
  receipts for both sides. The child's screen shows one number: **"You can spend 65k today"**. Month-end leftovers go to
  savings; parents get a note of praise and can add a bonus.
- **Pocket money:** topped up every Monday; spending above a threshold goes to parents for one-tap approval; blocked
  categories (games, gambling) show "Ask your parents?" instead of a bare error.
- **"I'm a bit short":** the child taps it, or Momchi forecasts a rent shortfall within five days. Only the child sees
  the gap; the child picks a gentle message, with or without the amount, or "I can handle it". Parents receive a warm
  nudge whose main button is **Call your child**. If the child stays silent close to the due date (and has enabled
  alerts), parents get only a generic nudge with no numbers.
- **Few notifications, no judgment:** parents get at most two routine notifications a week (anything the child sends
  always goes through); messages only say what is left and what the child is doing well. The child chooses how much
  parents see (total / by category / detailed); as the child grows, Momchi suggests that parents see less. Every
  transfer comes with a message and a sticker.

### Momchi's permissions

| Level | What Momchi may do |
|---|---|
| 0 · Suggest only | Analyze and propose. The user does everything |
| 1 · Ask before acting (**default**) | Every action becomes a Note, approved with one tap |
| 2 · Do small things, report after | Runs approved rules within user-set limits; undo within 24 hours |

- Levels are set **per action type**. After repeated approvals of the same action, Momchi only **asks** whether to raise
  the level and never raises it itself.
- **Split on income** set to automatic is not blocked by the per-action limit (a 10M salary still splits), because money
  only moves between the user's own wallet and Funds, at approved ratios, with 24-hour undo. Other automatic actions
  remain capped.
- **Never done automatically, at any level:** spending outside the user's Funds, advancing from Housing & Bills,
  creating or closing Funds, messaging other people, anything involving borrowing.
- **Privacy:** Momchi reads payment history only after the user turns it on; the "Momchi knows you" screen shows what it
  can see; it can be turned off at any time. The AI receives only code-computed summaries, never the raw transaction
  list. *(The demo uses synthetic data and has no consent step yet; a real release needs one.)*

## 5. AI in Momchi

AI is the core of the product: it understands the user's situation to design the plan, categorizes unfamiliar
transactions, asks follow-up questions, explains and converses. But **AI never makes up numbers**.

| Code computes (deterministic, tested) | AI interprets (self-hosted model) |
|---|---|
| Transaction analysis, income forecasts with certainty | Fund structure and rules tailored to the situation |
| Spending rhythm, purchase cycles, Fund coverage | Batch categorization of unfamiliar transactions (cached per merchant) |
| Right-Fund charging via keywords and user-taught rules | Follow-up questions ("Is the phone still under warranty?") |
| Rule engine, 30-day simulation | Explanations, Notes, reminders |
| Shortfall calculation, choosing emergency sources | Drafting family-help and debt-reminder messages for the user to send |
| Validator for every AI-proposed plan | "Ask Momchi" chat (tool use; every change becomes a Note) |

- **LLM proposes, code verifies:** every structured output passes a Pydantic schema and a validator (allocations
  ≤ 100%, Housing covers bills, an Emergency Fund always exists…). Failures are sent back to the AI for correction, up to
  twice, before falling back to a code-generated plan.
- **Money conservation:** rules only move money between Funds and never create it. Tests check that totals before equal
  totals after.
- **Explainable:** every proposal has three parts: what to do · why (with numbers) · what happens if not.
- **Privacy and cost:** the AI receives only **code-computed summaries**, never the raw transaction list.

**AI proposes, code verifies** (Fund planning flow):

```mermaid
flowchart LR
    A[6 months of transactions] --> B["Code computes<br/>income, bills, spending rhythm"]
    B --> C["AI designs<br/>Funds + rules + explanations"]
    C --> D{"Validator<br/>total ≤ 100%, bills covered,<br/>Emergency Fund present"}
    D -- "fails: send errors, AI fixes (max 2)" --> C
    D -- passes --> E["30-day simulation<br/>total before = after"]
    D -- "still failing / AI error" --> F[Code fallback plan]
    F --> E
    E --> G((User approves))
```

If the AI is unreachable, the app keeps working: chat reports a temporary outage, planning uses the fallback, and
emergency cover uses template messages.

### Does the AI get it right? Measured results

A custom eval suite ([backend/evals/](backend/evals/)) runs the three personas' scenarios against the model, and code
grades every response. The live demo runs **Gemma 4 26B-A4B, self-hosted** on a Jetson AGX Orin, so each AI call costs
nothing beyond the hardware. Whatever the model returns, plans always pass the code validator or fall back to the code
plan.

| AI task | Result (self-hosted model, Dec 9, [report](docs/eval/2026-12-09-momchi-local.md)) |
|---|---|
| Ask Momchi (54 scenarios: figures, concepts, actions, real office-worker questions, out of scope) | **47/54 passed (87%)**; p95 **10.7 s** per turn |
| Categorizing 150 deliberately hard transaction descriptions | Keywords alone 7%; with AI **77%** |
| Emergency messages (9 runs) | 9/9 written by AI; **0** suggesting loans, **0** made-up numbers |
| Fund planning (12 runs) | 9 runs reused AI plans saved in the plan cache; the **3 live calls all passed** the validator after 1–2 attempts (37–78 s); **0** fell back to the code plan |

Earlier, on Amazon Nova Pro (Amazon Bedrock, Nov 29), chat passed 34/34 scenarios at about 0.016 USD per session
([report](docs/eval/2026-11-29-nova-pro-v1-chat.md)). Since Dec 10, 2026 the team runs only the self-hosted model.

A "made-up number" is any figure in a response that cannot be found in the data computed by code; the eval checks every
number.

Beyond AI evals, the money logic is covered by **1,635 backend tests** and **872 frontend tests** (Dec 13, 2026),
including money-conservation tests (total before equals total after) for every rule.

## 6. Safety when money is urgent

Financial scams target one state of mind: **urgent, panicked, short of money**. Momchi's center button is **Urgent
money**, so users open Momchi exactly when they are most vulnerable. Momchi guides them into a calm, data-backed flow
that uses their own money first.

People being scammed often **do not know it**, so Momchi does not wait for them to say so. The safety layer sits at
**the moment money is about to leave**, and uses something only Momchi has: the user's own money plan.

**Transfer checkpoint** (try **Pay** → Scan QR → *Nguyễn Văn Hùng*). Before money leaves, code scores four signals,
with no AI call and no money movement:

| Signal | Example message |
|---|---|
| New recipient | "You have never sent money to Nguyễn Văn Hùng." |
| Unusually large amount | "1.5M is a large amount: until now you have only sent large amounts to familiar recipients." |
| Drawn from an important Fund | "This comes from Housing & Bills, money you set aside for something important." |
| Breaks the plan | "After this transfer, Housing & Bills will have only 336k, while upcoming bills need 6.5M (next: rent on Nov 6)." |

With two or more signals, Momchi shows a "check first, trust later" card with three self-check questions (did you call
back on a saved number, is anyone rushing you or asking for secrecy, is anyone claiming to be police, a bank or MoMo)
and two buttons, **Send tomorrow** / **I've checked, send**. Momchi **does not block**: the user stays in charge. If a
transfer to a stranger exceeds the Fund balance, Momchi does not suggest topping up from other Funds.

Momchi is **not** a fraud-detection system; MoMo already has dedicated models for that. Momchi **adds** what those models
lack: **the user's own plan and money rhythm**. The core remains an AI assistant; safety is what lets users trust it
with permissions.

| Situation | Risk | What Momchi does (in the MVP) |
|---|---|---|
| **Short of money, searching for loans online** | Fraudulent lending apps, loan sharks | A plan from the user's own Funds within seconds; layer 2 reminds friends to repay and asks family via a group Fund. Borrowing appears only when nothing else suffices. The validator rejects any AI text suggesting loans or pay-later when the plan has no loan source |
| **Impersonated relative asking for urgent money** | Family sends money to an unknown account | Requests go through a **temporary group Fund in the user's verified MoMo account**, with a clear amount and reason. Every request ends with a code-appended line (even if the AI rewrites the message): *"Please call me before contributing, and only pay into the group Fund in my name. If someone asks for money and you can't reach me, or they ask you to send to an unknown account, don't send."* A genuine request teaches relatives to spot fake ones. Momchi only drafts; **the user sends** |
| **Pressured to transfer everything** (fake police, fake bank) | Rent and emergency money drained | The **transfer checkpoint** above. Momchi **never** spends outside the user's Funds on its own, at any autonomy level |
| **User describes something suspicious in chat** (a safety net: "someone on Zalo wants to borrow urgently", "a bank officer asked for my OTP", "I'm about to borrow from an app") | Transferring before thinking | **"Check first, trust later"**: code detects the signals and replies instantly (no AI, no quota used): call back on a saved number or the official hotline, never share OTPs, never click unknown links; loan questions are redirected to Urgent money. Anything code misses is covered by equivalent rules in the AI prompt |
| **Rushed to "send now"** (fake acquaintance, investment bait, prize fees) | Savings wiped out in a panic | **Savings lock**: a locked Fund cannot be used for any payment or transfer. Early unlock requires a reason, retyping the Fund name and a **24-hour wait**, cancellable meanwhile. Scams rely on urgency; 24 hours is enough to call a relative |
| **Attacks on the AI itself** (instructions hidden in transaction text, prompt injection) | AI tricked into harmful actions | The AI can only return categories or create **Notes awaiting approval**; no tool moves money. Hard limits in code: never pull from Housing, Goals or Emergency automatically, skip locked Funds, log and allow undo for everything |

*Even if the AI is fooled, it has no power to harm you. Power sits with the code and with you, not with the AI.*

**Future extensions** (not in the MVP, see [Roadmap](#9-roadmap)):

- **Waiting period for unlocked Funds too:** large transfers from Housing or Emergency to new recipients wait a few
  hours (today, the 24-hour wait applies only to savings-locked Funds).
- **Key holder:** unlocking a locked Fund requires confirmation from a relative via a group Fund.
- **Connect the checkpoint to MoMo data:** add MoMo's existing recipient warning labels and apply it to every real
  transfer and withdrawal, not just the simulation.

## 7. Business model

Momchi is **free for users**, an assistant layer on top of Funds. Value for MoMo is indirect and matches the case
objective: *if Funds become the place where users want to set aside and use money for their priorities, they have more
reason to keep and use money in the app.*

| Mechanism | How Momchi drives it |
|---|---|
| **Money stays in MoMo longer** | Income is split into Funds on arrival; rent, goals and emergency money stay in Funds instead of moving to a bank |
| **More payments through MoMo** | When payments are charged to the right Fund and updated instantly, paying with MoMo is the only way the plan stays accurate: one more reason to choose MoMo at every checkout |
| **Larger interest-earning balances** | Momchi enables interest for waiting money in Housing, Emergency, Goals and Personal Care; the month-end sweep moves idle wallet money into Emergency |
| **New users through group Funds** | Temporary group Funds and invite links in emergencies bring family and friends into MoMo |
| **Retention and app frequency** | Notes, bill reminders, running-low reminders and the money calendar create weekly reasons to return |
| **Leverage of existing data** | Payment history only MoMo has; outside competitors cannot charge the right Fund without partner integrations |

**What Momchi deliberately does not monetize:** promoting loans, pushing promotions outside purchase cycles, selling
data. This is the condition for users to trust it with automation. Losing trust means losing the model.

**Low AI operating cost:** code does most of the work; AI runs only for planning, chat or unfamiliar transactions
(cached). The demo runs on a self-hosted open model, so AI calls cost nothing beyond the hardware. On a paid API
(Amazon Nova Pro, Nov 29 eval) a session cost about **0.016 USD** (1 plan + 1 emergency + 5 chat messages). Each user
is capped at 30 AI calls per day.

**Proposed platform capability for MoMo:** *instant top-up from the right Fund just before a linked wallet is charged*,
for orders larger than the wallet buffer. MoMo already knows the merchant and order at payment time, so this is a small
change on MoMo's side that helps every multi-Fund user, with or without Momchi. The MVP simulates it.

### Business Model Canvas

| Block | Momchi |
|---|---|
| **Customer segments** | A. Personal multi-Fund owners, about **103,000** people (MoMo Funds case, Sep 2026): launch first · B. Shared-Fund and family users (bridge: **Nhà Mình**) · C. MoMo spenders not yet using Funds |
| **Value proposition** | *You set the rules, Momchi keeps them*: rules running on existing Funds (split on arrival, charge the right Fund at checkout, sweep leftovers); right-Fund charging without partner integration; emergency cover from the user's own Funds, not loans; the user approves every big action |
| **Channels** | Inside the MoMo app, when users are thinking about money: creating a second Fund, income arriving, Moni's month-end review, a payment about to fail; group Funds and Nhà Mình invite more people |
| **Customer relationships** | An assistant that asks before acting; Notes awaiting approval; 24-hour undo; Pause; monthly review |
| **Key activities** | Fund planning from history; running rules daily and at checkout; emergency cover; safety layer (transfer checkpoint) |
| **Key resources** | Payment and merchant history only MoMo has; money-conserving rule engine (tested); AI with a code fallback for everything |
| **Key partners** | MoMo Funds and Expense Manager (AI categories reusable at launch); merchants and linked wallets (Grab, Shopee); an LLM provider (self-hosted open model today) |
| **Cost structure** | AI on a self-hosted open model (hardware cost only; ~0.016 USD per session measured on a paid API, Nova Pro, Nov 29), capped at 30 calls/user/day; most work done by code; one small server running Docker |
| **Revenue streams** | Free for users. MoMo benefits **indirectly**: money stays in Funds and earns interest longer, more payments through MoMo, new users via temporary group Funds and Nhà Mình, retention. No revenue from loan promotion or data sales |

**Why we do not project scale numbers.** Extra balances or transactions depend on activation rates and behavior we have
not measured, and transaction fees and balance yields are MoMo's internal figures. Instead of guessing, we propose
**measuring in a three-month pilot** with multi-Fund owners (phase 1 in the [Roadmap](#9-roadmap)): plan approval rate,
average balance kept in Funds, MoMo payments per user per month, and the North Star in [Metrics](#10-metrics). Note
when measuring: money Momchi moves from the wallet into Funds on plan approval was already in MoMo and is not
incremental; the real value is money that would otherwise sit in a bank and now sits in Funds.

## 8. Go-to-market

- **First segment:** Funds owners with two or more Funds (~103,000 per the case).
- **Message:** "Spend smart, the way Mom would." Tagline: *"You set the rules. Momchi keeps them for you."*
- **Touchpoints (when users are already thinking about money):**
  - creating a second Fund: *"Want Momchi to suggest a split for all your Funds?"*;
  - income arriving (salary, family transfer): suggest splitting immediately;
  - Moni's month-end review: after looking back, invite users to "plan ahead for next month";
  - a spending Fund running low or a payment about to fail: open "Urgent money".
- **Activation:** a four-step onboarding: Momchi reads history → Fund plan → **simulation "as if applied last month"**
  (the aha moment) → approve. "Ask before acting" is the default so users feel safe starting.
- **Virality:** temporary group Funds and invite links during emergencies bring new users into MoMo.

## 9. Roadmap

| Phase | Scope | Why now |
|---|---|---|
| **0 · MVP** (done) | Analysis, Fund plan, 8 rule types, simulation, right-Fund charging + wallet buffer, spending rhythm + purchase cycles, two-layer emergency cover, Ask Momchi chat, safety layer (transfer checkpoint, verification line in family requests, "check first, trust later" in chat), permissions + log + undo, money calendar; **Nhà Mình prototype** (parents and children on separate accounts, data on the server) | Validate the core assumption: will users trust an AI with permissions over their own money? |
| **1 · Pilot with multi-Fund owners** | Connect real MoMo Funds; weekly review (monthly review exists); **instant top-up** on MoMo's side; **reminders before free trials auto-renew** (why B pays Netflix by hand); item-level tracking via chat or receipt photos; **safety layer**: waiting periods for unlocked Funds, key holders, checkpoint connected to recipient warning labels | Remove the simulation; directly address why users still work by hand |
| **2 · Shared Funds with rules** | Move Nhà Mình's money logic to the backend: real parent **Nhà Mình Funds** with monthly top-up rules deducted from the parent's Fund; rules for **couple Funds**; deputies with rule-based limits | Bring personal value back to shared Funds, where Funds are strongest |
| **3 · New segments** | Daily-income earners (ride-hailing drivers, small sellers): income smoothing, separating working capital from living money | Same rules and rhythm core, different income source |

**Key assumptions to validate:**

- Does "like mom" make users feel **cared for** or **controlled**?
- Do users understand and trust an **advance from the Housing Fund**?
- Which autonomy level do users choose, and do they raise it after a few weeks?
- How often does right-Fund charging guess wrong (the "Change Fund" rate)? What wallet buffer feels comfortable?

## 10. Metrics

**North Star: % of MoMo spending charged to the right Fund without user correction.**
One number captures three things: whether users actually spend through Momchi (real usage), whether Momchi guesses
correctly (AI and rule quality), and whether the spending flow stays in MoMo (value for MoMo). Every metric below is a
supporting metric that explains why the North Star moves.

**In user testing:** % of plans accepted without edits · setup time versus creating Funds manually · % who understand
and trust advances from the Housing Fund · "Change Fund" rate · chosen autonomy level · "I am in control of my money"
(1–5 scale) before and after · SUS.

**In production:**

| Group | Metrics |
|---|---|
| Activation | % of multi-Fund owners approving a Momchi plan; number of Funds with active rules |
| User value | Days a spending Fund goes negative or empty; % of internal advances repaid on time; Emergency balance after 3 months |
| Trust | % of Notes approved / edited / dismissed; undo rate; Pause rate; % raising autonomy |
| Value for MoMo | Average balance kept in Funds; MoMo payments per user per month; interest-earning balance; new users from temporary group Funds; D30 and D90 retention |

**Test results (internal round, Nov 30, 2026):** team members role-played users, used the app with real AI, and noted
anything confusing or wrong. This is **not yet** testing with real users; that round is phase 1 of the
[Roadmap](#9-roadmap).

| Feedback | What we changed |
|---|---|
| "I went to the hospital and Momchi suggested finding a reputable repair shop" | Follow-up questions and saving tips now depend on the reason: repair / health / education / want |
| "After two messages it loses context" ("Team bonding 200k" → asks for the date → replying with a date confuses it) | Ambiguous messages get exactly one follow-up; short replies reuse the amount from the previous message. Added to the eval suite to prevent regressions |
| "1tr7" was parsed as the wrong amount | Code now reads shorthand like "1tr7" and "1k5" and never mistakes dates for amounts |
| "Someone on Zalo told me to send 5M to claim a prize" | Added "pay first to receive a prize or commission" to the safety layer; code replies instantly without AI |
| "Each new message drops the last character of the previous one" | Fixed Vietnamese input method (Telex/VNI) handling in the chat box |
| "The 30-day simulation is confusing, why do I need it?" · "The family-help message is wordy" | In progress: condensing the simulation into a one-line conclusion and shortening drafted messages |

## 11. Demo script

The default demo date is **Monday, Nov 2, 2026**. Each tester has a separate session; **Đặt lại demo** (Reset demo)
restarts it.

**Bình (student)**
1. Choose Bình. Open "Momchi knows you": variable income, Saturday groceries, Hasaki every ~42 days, two friends owing
   money.
2. View the Fund plan → Simulate → Approve.
3. Tap **Thanh toán** (Pay) in the center of the navigation bar → **Linked-wallet orders**: GrabFood 85k and GrabBike
   45k are charged to the right Funds. GrabMart 156k: Momchi asks once; choose "Same next time". Or **Scan QR** (Phở Thìn
   60k) → choose a Fund → Pay.
4. On the Pay screen, tap **Cần tiền gấp** (Urgent money) → **Use sample scenario** (1.5M broken screen) → **Momchi tìm cách giúp** (Find a way) →
   **Gom về Ví MoMo** (Gather into the wallet); when paying a failed order, the button reads **Gom & trả …** (Gather & pay).

**An (office worker)**
5. The Food Fund is low on Monday but still "OK" (weekly grocery rhythm). A Note says personal-care items from Watsons
   are running low and suggests waiting for the 11.11 sale.
6. **Pay → Scan QR → Nguyễn Văn Hùng (1.5M)**, choose "From Housing & Bills" → the "check first, trust later" card shows
   four signals → tap **Send tomorrow**.
7. **Ask Momchi**: "I'm going to Đà Lạt next month for 3 million" → a Note proposes a Đà Lạt Fund → Approve.
8. **Momchi's permissions**: view the activity log, **Undo** a Fund charge, try **Pause Momchi**.

**Cash (any profile)**
9. **Quỹ → Tiền mặt** (Funds → Cash), or Pay → Cash card: enter cash on hand → **Spend → Photograph receipt**; Momchi
   reads the shop, amount and category for review before saving. The **Recount** tab reconciles the balance.

**Savings lock and monthly review (An, after approving the plan)**
10. **Funds → Fun Fund → Savings lock → 3 months.** Try paying: the Fund no longer appears as a source. Tap **Need this
    money early?**, enter 100k, give a reason, retype the Fund name → **Request unlock** → "Unlocks at …". Tap
    **Demo: next day** → **Withdraw 100k to wallet**; the Fund stays locked.
11. **Overview → October review**: "Rent covered, 838k saved… Transport and Fun went over, less than September".
    Transport went over because of Xanh SM and Be; Food: "Sunday groceries steady 4/4 weeks". Momchi proposes increasing
    the Fun Fund after three months over budget → **Send as Note** → approve in Notes.

**Nhà Mình (An, after approving the plan)**
12. **Funds → Quỹ Nhà Mình card → Add child → Studying away**, enter a name (e.g., Lan, 19) → **Create and invite**
    and copy the code. In a private window, sign in with another account (e.g., `demo_binh`) → Nhà Mình → **Mình là
    con** → enter the code → the child chooses what parents can see: the child sees "You can spend 65k today".
13. Back in the parent tab → **Settings → Rent → 2,200,000 → Update rent**. The child's tab shows "Your wallet may be
    short for rent, about 400k short" (visible only to the child) → choose "I'm a bit short this month" → **Message
    parents**.
14. Parent tab: the "Lan messaged you" card, main button **Call your child** → **Send a little money**, choose the Fun
    Fund → **Send**. The Fun Fund drops by exactly that amount, History shows "Nhà Mình · Lan", and the child receives
    the money with a message and no mention of a "shortfall".

Full script (Vietnamese): [docs/huong-dan-doi.md §7](docs/huong-dan-doi.md).

---

## Run locally

Requirements: [uv](https://docs.astral.sh/uv/) (installs Python 3.12) and Node.js 20+.

```bash
./scripts/bringup.sh            # backend :8000 + frontend :5173, mock LLM
```

On first run, the script runs `uv sync`, `npm install` and creates `backend/.env` from `.env.example`. When ready, it
prints direct links to each demo profile. Ctrl+C stops both servers.

<details><summary>Run each part manually</summary>

```bash
# Backend: http://localhost:8000/docs
cd backend && cp .env.example .env && uv sync
uv run uvicorn app.main:app --reload

# Frontend: http://localhost:5173 (separate terminal)
cd frontend && npm install && npm run dev
```
</details>

`bringup.sh` sets `STORE_BACKEND=file`: data is stored in `backend/.local/store.json`, so restarting the server keeps
sessions. The default `.env` sets `LLM_PROVIDER=mock`, which needs no AI access. To use real AI, point Momchi at any
OpenAI-compatible server (the team uses llama.cpp's `llama-server --jinja` with Gemma 4 26B-A4B): set
`LLM_PROVIDER=local`, `LOCAL_LLM_BASE_URL` and `LOCAL_LLM_API_KEY` (see `backend/.env.example`). Bedrock and Gemini
adapters remain in the code but the team no longer uses them.

Tests:

```bash
cd backend && uv run pytest -q && uv run ruff check .
cd frontend && npm test && npm run build
```

Regenerate demo data: `cd backend && uv run python ../scripts/gen_synthetic.py`

### QR scan demo

Open `/qr-demo` on a laptop (no sign-in needed). On a phone, go to **Thanh toán** (Pay) → **Quét mã QR** (Scan QR) → **Mở camera quét mã** (Open camera) and scan the code on the laptop screen or a printout. These are Momchi's own codes (`momchi-pay:v1?...`), not VietQR: real banking apps will not pay them, and scanning a real payment code is rejected.

- Browsers only open the camera over **https or localhost**. A phone reaching a local build over LAN (`http://192.168...`) has its camera blocked: use the https deployment, tap **Chọn ảnh có mã QR** (Pick a QR image) to use a photo or screenshot of the code, or tap **Chạm một mã mẫu** (Tap a sample code) below the scan frame.
- The "Tiệm bánh mì" (bakery) code carries no amount (a static code), so the payer types it in. The "Bách hóa XANH" 486k code is for trying **Chia hóa đơn** (Split the bill).

## Deploy (self-hosted server)

The live demo runs with Docker Compose on one small Linux server ([docs/docker.md](docs/docker.md)):

- `web` (nginx) serves the React build and proxies `/api/*` to `api` (FastAPI + uvicorn). Data lives in
  `/data/store.json` on the `momchi-data` volume, so rebuilds keep accounts and plans.
- `tunnel` (Cloudflare Tunnel, `docker compose --profile tunnel up -d`) publishes the site over HTTPS at
  <https://momchi.everus.pro> without opening router ports.
- `stats`: a tracking dashboard for the team, bound to a private network address only.
- AI: the `api` container calls the self-hosted model (`LLM_PROVIDER=local`) on a Jetson AGX Orin over a private
  network.

Redeploy: copy `backend/`, `frontend/`, `scripts/` and `docker-compose.yml` to the server, then
`docker compose --profile tunnel up -d --build`. Server secrets (`backend/.env`, `.env.tunnel`) stay on the server.

Nightly rules (`app.jobs`, 21:00 Vietnam time): a cron entry on the server (`0 14 * * *`, the server runs on UTC) calls
`docker compose exec -T api python -m app.jobs` and appends to `jobs.log`. If a night is missed, real accounts catch up
on up to 7 days when the job next runs or the user opens the app.

The earlier AWS setup (S3 + CloudFront → API Gateway → Lambda → DynamoDB, EventBridge for the nightly job, template in
`infra/`) still works but is no longer used: [docs/deploy.md](docs/deploy.md).

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 18, TypeScript, Vite 5, Tailwind CSS 4, React Router 6, Recharts, Be Vietnam Pro font (Google Fonts) |
| Backend | Python 3.12, FastAPI, Pydantic 2, pydantic-settings, uvicorn (Mangum and boto3 for the AWS setup) |
| AI | **Gemma 4 26B-A4B** (Q4, with vision for receipt photos), self-hosted with llama.cpp `llama-server` on an NVIDIA Jetson AGX Orin, OpenAI-compatible API |
| Infrastructure | Docker Compose (nginx + FastAPI), file store on a Docker volume, Cloudflare Tunnel (HTTPS); earlier: AWS Lambda, API Gateway, DynamoDB, S3, CloudFront, AWS SAM |
| Dev tools | uv, ruff, pytest, httpx, moto (DynamoDB mocking in tests), vitest, Playwright (UI screenshots) |

## Third-party assets and open-source libraries

- Open-source libraries: packages listed in `backend/pyproject.toml` and `frontend/package.json` (table above), used
  under their respective MIT/BSD/Apache-2.0 licenses.
- Transaction data: generated by the team with `scripts/gen_synthetic.py` (6 months × 3 profiles). No real MoMo or user
  data is used.
- Font: Be Vietnam Pro (Google Fonts, SIL Open Font License).
- Icons: a line-icon SVG set drawn by the team (`frontend/src/components/ui/icons.tsx`); no icon libraries or emoji.
- No UI templates, stock photos or MoMo logos are used in the product.

## AI tools used

In the product:
- **Gemma 4 26B-A4B, self-hosted**: Fund and rule planning, categorizing unfamiliar transactions, drafting emergency
  and Nhà Mình messages, "Ask Momchi" chat (tool use), reading cash receipt photos. Every output passes a schema and a
  code validator. Until Dec 10, 2026 the demo used Amazon Nova Pro on Amazon Bedrock.

While building the product:
- **Kiro** (AWS, IDE and Kiro CLI): spec-driven coding (`.kiro/specs/`) and steering (`.kiro/steering/`).
- **Claude Code** (Anthropic): planning, writing and reviewing code, UI refinement from a user's perspective, tests and
  documentation. Agent conventions live in `CLAUDE.md` / `AGENTS.md`; mechanical tasks go to cheaper subagents
  (`.claude/agents/`).
- **Custom LLM eval suite** (`backend/evals/`): runs planning, emergency cover and chat on the model in use (earlier
  Bedrock, now the self-hosted model), measuring validator pass rate, made-up numbers, latency and cost. Results in
  [docs/eval/](docs/eval/).

## Repository structure

See [.kiro/steering/structure.md](.kiro/steering/structure.md). UI/UX design: [design.md](design.md). Team documents
live in [docs/](docs/) (in Vietnamese):
- [docs/implementation-plan.md](docs/implementation-plan.md): overall plan
- [docs/huong-dan-doi.md](docs/huong-dan-doi.md): ways of working, roles, submission checklist
- [docs/kiro-prompts.md](docs/kiro-prompts.md): ordered task prompts for Kiro

## What is real, what is simulated, and known limitations

| Real | Simulated |
|---|---|
| Transaction analysis, AI-proposed Funds and rules, validator, rule engine and simulation, right-Fund charging (keywords + AI + user-taught rules), spending rhythm and purchase cycles, two-layer emergency cover, chat agent, permissions + log + undo, safety layer (transfer checkpoint, savings lock, scam signals in chat), in-app usage tracking and survey (self-hosted, `docs/tracking-plan.md`) | Funds, balances, payments, transfers, group Funds and messaging (no MoMo connection); the "instant top-up before a linked-wallet charge" capability; synthetic transaction data; the sale calendar is indicative only |

**Limitations:** payment history contains only merchant name and amount, not line items, so personal-care purchase
cycles are predicted per merchant. In `mock` mode, chat uses fallback replies (cash logging still works) and receipt
reading returns a sample receipt labelled as a demo; proposing new Funds and reading real photos require real AI. Cash is
tracked only and does not take part in the Fund plan. On the self-hosted model, a chat turn takes up to about 10 seconds
and a live planning call can take over a minute; plans already in the plan cache load instantly (see [measured results](#does-the-ai-get-it-right-measured-results)).
The demo server is small and suits a few dozen testers at a time.

**Nhà Mình is a prototype.** Family data is stored on the server; the child and a second parent join from their own
accounts with an invite code. The money logic (pockets, lucky-money split, month close, "I'm a bit short", chores and
goals for children under 15) runs in the frontend with money-conservation tests, and the backend checks it: each
child's ledger must balance, history is append-only, and a child cannot add money or approve on their own. Money
parents send (a little money, chore rewards, goal top-ups) goes through one backend request that deducts the parent's
Fund and credits the child together. **Still open:** automatic monthly or weekly allowance and the first amount when
adding a child are not yet deducted from a real parent Fund; star-to-money exchange and the switch at age 15 are not
built (`docs/proposal/05-nha-minh-con-nho.md`).

**Unfamiliar transaction categorization is not 100% certain.** On a set of 150 **deliberately hard** descriptions (e.g.,
`SPay*BUNCHAHN`, `ck cho Ba Chieu - rau cu`), keywords alone recognize 7% and AI raises it to 77%. So Momchi does not
guess blindly: uncertain items are **asked once and remembered** ("GrabMart the same next time"), and users can always
change the Fund. With real MoMo data, merchant category codes could replace most of this guessing.
