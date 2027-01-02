# How hosts and agencies are paid
The numbers below are starting values chosen on 30 December 2026. An administrator changes them in the panel (Host pay), and every change is in the activity log. 2,000,000 earnings (diamonds in the app) are 1 US dollar.

**What counts.** Pakistan time, from the moment a host is approved.
- *Time on microphone*: finished stays on a microphone in voice rooms, split at midnight. It is added when the host leaves the microphone.
- *Gift earnings*: the receiver's share of gifts that were not reversed.

**Host salary and bonus.** Each rule has a time, a minimum of gift earnings and a reward. The highest rule reached is paid: one for the month, one for every day and one for every week (Monday to Sunday). A week belongs to the month its Sunday is in.

| Rule | For each | Time | Gift earnings | Reward |
|---|---|---|---|---|
| Daily 1 / Daily 2 | day | 2 h / 3 h | 300,000 / 1,000,000 | 15,000 / 60,000 |
| Weekly 1 / Weekly 2 | week | 10 h / 15 h | 2,000,000 / 7,000,000 | 100,000 / 400,000 |
| Starter | month | 20 h | 2,000,000 | 200,000 |
| Bronze | month | 40 h | 10,000,000 | 1,200,000 |
| Silver | month | 60 h | 30,000,000 | 4,500,000 |
| Gold | month | 80 h | 100,000,000 | 18,000,000 |
| Diamond | month | 100 h | 300,000,000 | 60,000,000 |

Every rule also asks for gifts, because sitting on a microphone counts even when nobody else is in the room. Each reward is between 5% and 20% of the gift earnings it asks for. Rules start and end at a month. They are never edited, so a finished month keeps its rules.

**Agency commission.** A percentage (0 to 50, a new agency starts with 10) of its hosts' gift earnings while they were its members. The platform pays it on top; nothing is taken from the host. It is rounded down. If "target required" is on (off at the start), a month below the target pays nothing. Managers and the owner's own gifts earn no commission.

**Bonus from the agency.** The owner of an agency may ask its hosts for hours and gift earnings in a month, and give those who reach both 0 to 90% of the commission their own gifts bring. It is taken from the commission, so it can never cost the agency more than it receives. The first target counts from the current month, a change from the next one.

**Targets on a person or agency** (a new host starts with 40 hours and 10,000,000, a new agency with 20,000,000) only show progress. An agency can set them for its own hosts.

**Monthly payment** (panel: Host pay)
1. Prepare, after the month ends. This works out every line and pays nothing. It can be repeated.
2. Check. Any line can be held with a reason. Suspended or blocked accounts are held automatically.
3. Pay, by an administrator with finance approval. If the month's total reaches the setting `dual_approval_threshold`, it must be someone other than the one who prepared it.

Money goes to Eligible Earnings through the ledger, once per line. A gift reversed after payment is not taken back automatically; use a balance adjustment.
