# Sown

A shared budget app you can install on a phone. Accounts and live sync run on Neon.

## Put it online free with GitHub Pages

1. On a computer, go to github.com and sign in. Click **+ > New repository**. Name it `sown`, keep it **Public**, click **Create repository**.
2. On the new repo page click **uploading an existing file**. Open the unzipped `sown-web` folder, select everything INSIDE it (not the folder itself, and include the `icons` folder and the hidden `.nojekyll` file if you can see it), and drag it onto the page. Click **Commit changes**.
3. Go to **Settings > Pages**. Under Branch choose **main** and **/ (root)**, then **Save**.
4. After about a minute the page shows your address: `https://YOURNAME.github.io/sown/`.
5. **Send that address to Claude** so sign-in can be allowed for it. (Only the part up to `.github.io` matters.)

## Using it

- Everyone makes an account (name, email, password) and starts with their own private budget.
- An account is required. A budget someone started on their phone before that stays there and is offered to them when they sign up.
- Budgets start with one person. Settings > People adds or removes others at any time. Someone with their own account who is removed gets a private copy of what they logged and what was shared (`server/split-copy.sql`).
- To budget with someone: Settings > **Budget with someone** > start a shared budget, then tap **Share invite** and send the link. They sign up, tap the link, and join.
- Switch between your own budget and the shared one in Settings > Your budgets. The Together view only appears inside a shared budget.
- Changes show up on other phones within a few seconds. An open app asks for a short change mark every 4 seconds and downloads the budget only when it is different (`server/speed.sql`).
- Treat the invite code like a password.

## Also included

- Repeating expenses post themselves every week, every 2 weeks or every month. Switch on **Repeats** on the full form or when editing an expense, and pick how often. The ones by weeks count from the date of that expense. The full list, with an on/off switch for each, is under Budget > Overview > Fixed costs.
- When a repeating expense comes due, a pop-up shows its amount to confirm or change, since bills like water and electric differ each time. It starts from the last amount, and counts at that amount until it is checked. **Same amount every month** (or **every time**) stops the asking for that one, and the Fixed costs list turns it back on. In a shared budget, people with their own account are asked only about their own and shared ones. It shows when the app is open, not as a phone notification.
- One-tap quick add buttons appear for expenses you repeat.
- Optional tags and a spending-by-tag summary. Tags you've used show as buttons, most used first, so you only type a tag once.
- Settings > Your data: download CSV or a full JSON backup.
- Plan tab holds Forecast, Goals and Payoffs.
- First-run setup guides new users through income, split and a first expense.
- Password reset by email, and a Privacy Policy page (`privacy.html`).

## Sample previews

Until someone adds their own, each tab and section shows a framed preview marked **Sample** with made-up numbers, one line on what it does and a button for the first step (`sample.js`, `sample.css`). Before an income is set, the one on Budget takes the place of the rows of zeros. The numbers are only drawn on the page: never saved, counted, exported or shared. Each preview goes away by itself once that part has something real in it, or with **Hide**, which is remembered on that device for that account. To change what one says, edit `SAMPLES` in `sample.js`.

## Locking a budget

Settings > Privacy & security > **Lock my budget** scrambles your own budget on the phone before it is saved, so nobody with access to the database can read it (`lock.js`, the lock part of `backend-neon.js`, `server/lock.sql`). It is off unless someone turns it on, and works for a personal budget with one person in it.

- The key comes from a 24-character recovery code made on the phone. The code is kept on each device where the budget is open and never sent to the server. A new phone, or one that signed out, needs it.
- Password resets work as before and don't touch the lock. Someone who loses the code and has no phone that still opens the budget can only start over. We can't recover it.
- The database refuses readable records in a locked budget, so an older version of the app can't undo the lock by mistake. Locking also erases the earlier versions kept for undo.
- Still readable: the account's name and email, the budget's name, the type and id of each record (the ids of hours contain the date), and when it was saved. Not covered: shared budgets and Instant alerts.
- Fixes to stored data can't be made in the database for a locked budget. They have to run in the app.
- Before the app version with the lock goes out, run `server/lock.sql` in the Neon SQL editor. `server/lock.test.sql` checks it in a throwaway database.

## The four buckets

Fixed costs, Spending, Savings and Investing. Groceries, gas, medicine and other monthly basics count as Fixed costs: older entries stored as `spend` that read as one are counted there by `grp()` in `streak.js`. Anyone can move an item with **Move to Fixed costs** or **Move to Spending**. The info button on each bucket explains what goes there.

## No-extra-spending streak

Budget > Overview shows how many days in a row you've gone without an extra purchase, and your best run. Only one-off Spending breaks it. Fixed costs, savings, investing, repeating bills and payoff payments don't.

## Quick add

The round + on Budget and Calendar is how you log everything: type an amount and tap Fixed cost, Spending, Savings or Investing to save it for today (or the day picked on the Calendar). **More details** opens the full form for another date, person, split, tag or payoff. A name is optional. Things you buy often appear as one-tap buttons.

## Weekly check-in

Every Sunday, and through Monday if it isn't dismissed, a card on Overview compares the week's extra spending with the week before. Weeks run Monday to Sunday. While it shows, it replaces the streak card and includes the streak.

## What's in each bucket

On Budget > Overview, tap Fixed costs, Spending, Savings or Investing to list what's in it for the month on screen. Tap an item to edit or delete it. Deleting can be undone from the message that appears.

## Goals that grow

The round + on Goals adds one: a name and an amount are enough. Payoffs works the same way.

The next goal shows inside the Savings bucket as a plant that grows with it. Savings can be logged toward a goal (quick add asks which one), and a monthly repeat keeps feeding the same goal. A goal's total is the amount typed on the Goals tab plus every Savings entry linked to it.

## FAQ

Settings > FAQ answers common questions, with a search box (`faq.js`). To add or change one, edit `FAQ` at the top of that file. Every answer has to be true of the live app and agree with `privacy.html`, so check it when a feature it mentions changes.

## Your field

Plan > Field draws the money steps from a first $1,000 to retirement as land that turns green as they are finished (`field.js`, `field.css`). The first visit asks what is already done. The close-up shows the current step, **Full map** shows all eight, with the amounts for the first $1,000 and the full emergency fund, and the scenery follows the season. Debts grow from Payoffs (a mortgage is left out). Emergency savings grow from a goal with "emergency" or "rainy day" in its name. The first $1,000 and full emergency fund steps have a box for what is saved so far, which updates that goal or starts one. The first $1,000 is green only while $1,000 is saved, and can't be ticked by hand. Once it is done it only says that, and the whole amount is on the full fund. Save on a step closes its window. The full emergency fund shows a range, 3 to 6 months of the fixed costs logged last month (or so far this month, if there are none before it), and tapping 3, 4, 5 or 6 months makes that amount the goal right away, with no second button. That step is green only while what is saved reaches the goal (the whole 6 months until one is picked), can't be ticked by hand, and goes back if the amount drops. The step lists the fixed costs it is worked out from. With too little logged it goes by the fixed costs budget instead. The Roth IRA and 401(k) steps show the IRS limit for the year next to what you've put in, which you type in yourself (`limits.js`). The numbers for each year are in a table at the top of that file, and the app moves to the next year on January 1. The extra for people 50 and over is added when an age is on the Rank tab. A 401(k) that comes out of each paycheck can be entered once, as a percentage of pay or an amount, with how often and a payday, and the app adds it up by itself (`paycheck.js`). What the company adds is shown on its own, because it doesn't count toward the employee's limit. It is on the 401(k) step, in the Investing list and under Edit income, and it never counts as income, spending or the Investing bucket. "Max your Roth IRA" and "Max your 401(k)" are green only when what's in reaches the year's limit, so they start over each January, and "Get the full 401(k) company match" only when the percentage entered gets all of the match. That step has a box for the percentage put in and one for where the match stops (`field.mq`), and hides the ones the paycheck 401(k) already answers. None of the three can be ticked by hand, but someone without a 401(k) or a match, or who earns too much for a full Roth IRA, can skip it. The other steps are marked by hand. It is kept with net worth, so in a shared budget it stays private. With more than one person, each tab has its own field: yours, theirs once they share it (steps and percentages, never amounts), and Together, which uses the shared budget's debts and savings plus one mark each for the match, Roth IRA and 401(k). It replaced the badges, levels and XP.

## Your journey

Plan > Your journey keeps jobs, certificates, degrees, big life moments (like buying a first home) and other milestones, drawn as one plant that starts from the first one (`journey.js`, `journey.css`). The round + adds one: a name and a year are enough. Something still in progress sits on top as a bud until it's marked finished. Opening a milestone shows pay per hour for the three months before and after it, when there are at least three days with hours logged on each side. A job can also hold what it paid (per hour, week, month or year) and the hours a week. Raises are kept inside the job (`r`), each with its own date and pay, and show as branches of their own; a total counts each pay for the months it lasted. A job you still have sits at the top as "Now", and where it began stays in its own year. Compare your pay draws pay over time as a graph that steps up at each raise, and puts every job side by side per hour, per year or in all; anything that can't be worked out asks for what is missing instead of guessing. Each milestone is saved as `cfg/cash-jr-<id>`, so the owner-only rule for cash records covers it, and nobody in a shared budget receives it.

The year story (`year.js`) plays from the same page: this year's from December, last year's before that. It is about one person only and its last screen has no dollar amounts. The month story uses the same player (`playStory` in `story.js`).

## Your month as a story

At the start of each month, last month plays as a short story: tap or swipe through it. The last screen is a recap with no dollar amounts, so it is safe to share. Replay any past month from its report (Calendar > Reports).

## Rank tab

Enter age, assets and debts to see where your net worth ranks among US families your age (Federal Reserve 2025 Survey of Consumer Finances). The Net worth guide button explains how. Settings > Layout switches the tab icons on or off.

## Assets and credit score

- Rank > Assets: track what accounts, retirement plans, stocks, crypto, a home and vehicles are worth. Values are typed in, and old ones are flagged.
- Rank > Net worth: age, assets and net worth are private, kept in your own budget in a record the people you share a budget with can't open (`cfg/cash-nw`). In a shared budget, **Show my net worth** shares totals there, off unless you turn it on. Older versions kept them in the budget's settings; the app moves them the first time you open it.
- Rank > Credit: type in a credit score from any free app and see it over time. Scores are kept in your own private budget, never in a shared one.

## Tips and commission calendar

Cash > **View calendar**, or the link under Monthly income on Budget > Overview, shows what was earned each day: tips, commission and cash jobs, less tip outs. Tap a day to see, add or fix entries, or a month below to open it. It reads the same private cash log, so in a shared budget each person sees only their own.

Hours worked are optional, one total per day, added on a day in the calendar or while adding cash. Start and end times fill in the total (an end before the start is the next day), or it can be typed. The times are kept with the hours. Pay per hour is shown for the day, week, month and day of the week, and uses only days that have hours, for both the money and the time. Hours are saved as `cfg/cash-hrs-<date>`, so the owner-only rule for cash records covers them.

## Instant alerts

Settings > Instant alerts: a phone automation sends each purchase to the `alerts` Neon Function (`server/alerts`), which saves it for review and sends a notification. Each person makes their own private link in the app. The screen also shows what last arrived from their phone. The pop-up for a new purchase shows your tags as buttons. A store you have logged by the same name before comes with its tag filled in.

## Payoffs

Enter the remaining balance, its date and the interest rate. An expense marked as a payoff payment covers the interest first, and the rest lowers the balance.

## Premium (not turned on)

Bank linking and the Premium screens are in the code but hidden until `premium.functionUrl` is set in `config.js`. See `server/SETUP.md`. To see them with sample data, add `?demo=premium` to the app address.

## Money coach (hidden test)

Tap the Sown logo 7 times quickly, or open the app with `?coach=test`, and an **Ask coach** button shows at the top on that device. Do it again, or use `?coach=off`, to hide it. It is hidden, not locked: anyone who knows the trick can turn it on for themselves, and it only ever uses their own budget.

You can talk or type. It says how much of the budget is left, what was spent on something, how long it takes to save for something, whether buying or renting comes out ahead, and which step extra money goes to. It also logs a purchase, like "Log $3.71 into fixed costs, tag groceries", with Undo.

- `coach-brain.js` works out the answers on the device with written rules. There is no AI in it yet and nothing is sent to an AI company. The mortgage rate at the top is a dated average, so update it now and then.
- `coach.js` is the screen. Talking uses the browser's own speech recognition, which can send the sound to Apple or Google, so it asks first. It is why `_headers` lets Sown itself ask for the microphone. Apple has said this doesn't work in apps added to the Home Screen, so there the coach falls back to typing, where the keyboard's microphone works.
- Before this is offered to everyone, `privacy.html` needs a part about it.

## What's inside

- `config.js`: the two Neon web addresses (not secrets).
- `backend-neon.js`: sign-in and data code (plain fetch, no libraries).
- Neon tables: `households`, `members`, `docs`, protected by row-level security so you only see budgets you belong to.
- `tests/`: the automatic checks, see below.

## Automatic checks

Every pull request opens the app in a phone-sized browser with made-up data (`.github/workflows/checks.yml`). It visits each page, adds an expense, a goal, a payoff, cash and a milestone, signs in and signs up. Any error in the page fails it, and so do two files using the same function name. The result shows on the pull request as **App works**. The same checks run again after each change to main, but by then it is already publishing.

They never touch the live database: `tests/server.js` changes every Neon address to one that does not exist, and `tests/neon.js` answers in its place. If the app starts making a new kind of server call, add it to `tests/neon.js`.

After changing any file the app loads, bump `CACHE` in `sw.js` and run `node tests/stamp.js`. It writes a fingerprint of each file into `sw.js`, so a phone that updates while a release is still going out waits for all of it instead of mixing old and new files. A check fails if this was missed.

To run them: `cd tests`, `npm ci`, `npx playwright install chromium`, `npm test`.

## Known limits

- Live sync checks every ~4 seconds (not instant push).
- Google sign-in is not turned on.
- Anyone in the US or its territories can create an account on your sign-in page; they only see budgets whose code they know.
- The US check is in the app (`inUS` in `backend-neon.js`) and goes by the country Cloudflare sees for the connection. Signing in is not limited. A VPN set to the US gets past it, and so would someone technical who calls the sign-in server directly.
