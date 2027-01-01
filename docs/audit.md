# Launch check: notes app

This is the report a client gets. The app and its data are invented.

## Result: do not launch yet

Five problems would let a user read other people's data or run up the bill. Each one has a test that fails on the old version and passes on the new one.

| # | Problem | How to see it | Severity |
|---|---|---|---|
| 1 | Any signed-in user can read any note by changing the number in the address | Test 3 | Critical |
| 2 | The AI assistant gets everyone's notes, so a user can simply ask for them | Test 4 | Critical |
| 3 | The model key is in the web page. Anyone can copy it and use it at your cost | Test 6 | Critical |
| 4 | The database does not check who owns a row, so one forgotten filter is a leak | Test 5 | High |
| 5 | Nothing limits how many questions one person can ask | Test 7 | High |

The test numbers are the order in `npm test`.

## Cause and fix

**1, 2 and 4 have one cause.** The queries did not say whose notes they wanted, and the database did not ask. PostgreSQL row-level security now decides which rows each user can see. A query without a filter returns only that user's notes, and a query without a user returns nothing. The assistant reads through the same rule, so a clever question cannot reach someone else's notes: they never get to the model.

**3.** Only the server has the key now. In a real case, replace the old key as well. It was public, so removing it from the page is not enough.

**5.** Each person has a daily number of tokens. The app reserves the largest possible cost before it calls the model, then corrects it to the real cost. Twenty questions at the same moment cannot pass the limit together. If a call fails, the reserved amount stays, because the provider may have charged for it.

## Release

| Check | Before | Now |
|---|---|---|
| A version that starts but does not work | Stays live | A real write and read fail, and the previous version comes back |
| A backup that was never restored | Unknown | Restored into an empty server, compared, and used by the app |
| Database changes | By hand | Numbered files, each applied once |

## Also found, not changed

- Sign-in tokens do not expire.
- There is no limit on wrong tokens from one address.
- A release stops the old container before it starts the new one, so there is a short gap.
