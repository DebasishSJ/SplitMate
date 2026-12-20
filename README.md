# SplitMate – Group Expense Splitter

SplitMate helps friends, roommates, college students and travelling groups share expenses. Create a group, add members, record bills, and SplitMate works out who owes whom and the fewest payments needed to settle up.

It is plain HTML, CSS and vanilla JavaScript. There is no backend and no build step. All data is stored in your browser's LocalStorage.

Link:  https://debasishsj.github.io/SplitMate/

## Quick start

1. Keep these four files together in one folder:
   - `index.html`
   - `style.css`
   - `script.js`
   - `logic.js`
2. Open `index.html` in any modern browser (Chrome, Edge, Firefox, Safari).

That's it. It works offline, apart from the optional Inter web font, which falls back to your system font.

Prefer a local server? Either of these works too:

```bash
python3 -m http.server 8000      # then visit http://localhost:8000
npx serve .
```

To explore quickly, go to **Settings → Add sample group**. It loads a demo Goa trip with equal, exact and percentage splits plus a partial settlement.

## Features

**Dashboard**
- Total you paid, total you owe, total owed to you, and number of groups
- Outstanding balances per group with the suggested payments
- Recent transactions across all groups
- Quick actions to create a group or add an expense

**Groups**
- Create, edit and delete groups (delete asks for confirmation)
- Categories: Trip, Home, College, Friends, Other
- Multiple members per group; mark which one is you
- Search groups by name, category or member
- Each group has its own expenses, balances and settlements

**Expenses**
- Title, amount, paid by, date, category, optional description
- Three split methods: **Equal**, **Exact amounts**, **Percentage**
- Validation: exact amounts must add up to the total, percentages must equal 100%, with live "left / over" feedback
- Edit, delete and view details for any expense
- Filter by category, member and date range; search; sort by date or amount

**Balances and settling up**
- Per-member paid, share, net balance, amount owed and amount to receive
- "Who owes whom" before simplifying
- Debt simplification: the minimum number of payments, with every person's net balance preserved
- Record full or partial settlements; payments that exceed what is owed are rejected
- Settlement history, with delete

**Other**
- Indian rupee formatting (₹1,25,000.00)
- Export a group as CSV (expenses and settlements)
- Dark mode toggle
- Toast notifications and confirmation dialogs before destructive actions
- Responsive layout: sidebar on desktop, bottom navigation and bottom-sheet forms on mobile
- Clear all data from Settings (with confirmation)

## How the maths works

**Integer paise.** All money is stored as whole paise (1 rupee = 100 paise), so there are no floating-point errors. User input is parsed from text, never through floats.

**Splits always add up exactly.**
- Equal: the base share is divided evenly and leftover paise go one each to the first participants. ₹100 among 3 people gives ₹33.34 / ₹33.33 / ₹33.33.
- Percentage: the largest-remainder method.
- Exact: validated to equal the total.

**Net balance** for each member:

```
net = paid − share + settlements sent − settlements received
```

A positive net means the member should receive money. A negative net means they owe money. Nets in a group always sum to zero.

**Debt simplification.** Net balances are split into the largest possible number of independent zero-sum subgroups. A subgroup of *k* people then needs exactly *k − 1* payments, which is the minimum. This is exact for up to 16 people with non-zero balances; beyond that it falls back to a greedy match. Example:

| Situation | Plan |
|---|---|
| Rahul owes SJ ₹500, Aman owes SJ ₹300, SJ owes Rahul ₹100 | Rahul pays SJ ₹400, Aman pays SJ ₹300 |

**Settlement limits.** A payment from A to B can be at most the larger of:
- A's direct outstanding debt to B, or
- what A owes overall, capped by what B is owed overall.

The second rule allows payments from the simplified plan, which can be between people with no direct debt.

## Project structure

```
index.html   Page shell: sidebar, mobile nav, dialogs, toast container
style.css    Light/dark themes, layout, components, responsive rules
logic.js     Pure logic: money, splits, balances, simplification, CSV (no DOM)
script.js    UI: storage, views, forms, modals, routing, event handling
tests.js     Node test suite for logic.js (optional)
```

`logic.js` has no DOM access, so the maths can be tested on its own. `script.js` is organised into numbered sections (setup, persistence, utilities, icons, toasts/modals, view helpers, views, forms, actions, router).

## Running the tests

Requires Node.js. No packages to install.

```bash
node tests.js
```

The suite covers parsing and Indian formatting, the three split methods, balances with multiple payers and partial settlements, debt simplification (checked against brute force on small cases), settlement limits and CSV export.

## Data and privacy

- Everything is stored in your browser's LocalStorage under the key `splitmate:v1`. Nothing is sent to any server.
- Data is per browser and per device. Clearing site data, or using **Settings → Clear all data**, deletes it permanently.
- Private or incognito windows usually discard LocalStorage when closed.
- CSV cells starting with `=`, `+`, `-` or `@` are escaped so spreadsheets can't run them as formulas.

## Notes and limitations

- Currency is fixed to Indian rupees (₹). The maximum amount per expense is ₹10,00,00,000.
- A member who has expenses or settlements can't be removed from a group.
- Deleting an expense or settlement recalculates balances. Earlier settlements are kept, so balances can flip direction if they no longer match what is owed.
- There are no accounts or syncing. To move data between devices, use the CSV export for records.
