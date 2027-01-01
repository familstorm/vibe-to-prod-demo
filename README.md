# From AI-built app to production

A small notes app with an AI assistant, the kind you can build in a weekend with an AI tool. It worked in the demo, and it was not ready for real users. This repository takes it there, one commit at a time.

I wrote the app and its mistakes for this demo, and all the data is invented.

## Read it in order

| Step | Commit |
|---|---|
| 1. The app, with five launch problems in it | [`8b7112b`](https://github.com/familstorm/vibe-to-prod-demo/commit/8b7112b) |
| 2. Tests that show all five | [`2f9255d`](https://github.com/familstorm/vibe-to-prod-demo/commit/2f9255d) |
| 3. The fix, with every test green | [`712fc42`](https://github.com/familstorm/vibe-to-prod-demo/commit/712fc42) |
| 4. Release, rollback, backup and restore | [`bc77686`](https://github.com/familstorm/vibe-to-prod-demo/commit/bc77686) |
| The report a client gets | [docs/audit.md](docs/audit.md) |

Two of the five come with the AI part. The assistant was given everyone's notes, so a user could simply ask for them. And nothing stopped one person from running up the model bill.

## Watch a bad release go back by itself

You need Docker and Bash. The output below is shortened. There is no account to set up: without a key, a stand-in answers instead of the model.

```sh
git clone https://github.com/familstorm/vibe-to-prod-demo.git
cd vibe-to-prod-demo
ops/drill.sh
```

```text
1. Build, and put version 1 live
LIVE vtp-drill:v1

2. Version 2 starts and looks healthy, but nobody can read a note
curl: (22) The requested URL returned error: 500
FAILED vtp-drill:v2
ROLLED BACK to sha256:b2e7d6ed6cec...
users can read their notes again

3. Back up, then restore into an empty server
model_usage|1|27b88e54391362a0db11e174cb4020a3
notes|6|432cbac0858b119477a4a543fd5926c7
users|2|efec4aeef10c4e812cf64a4cf3f00993
RESTORED and working in 6 s
```

Version 2 passes its health check, because the server runs and the database answers. What catches it is a check that does what a user does: write a note and read it back.

## Run the tests

```sh
docker run -d --rm --name notes-test -e POSTGRES_PASSWORD=test -p 127.0.0.1:5544:5432 postgres:16-alpine
npm ci
npm test
docker stop notes-test
```

You need Node.js 22.14 or later. To see the five failures, run `git switch --detach 2f9255d` first.

## Put it on a server

1. Copy `.env.example` to `.env` and fill it in.
2. Run `ops/release.sh IMAGE` for each version. The first time, create the account for the release check too.
3. Run `ops/backup.sh` every day and copy the two files to another machine.
4. Run `ops/restore-drill.sh FILE IMAGE` every month. It does not touch the live data.

## Limits

- Going back changes the app, not the database. Each database change must also work with the previous version: add first, remove in a later release.
- One server, one container. There is a short gap during a release.
- The restore check compares the backup with the live data. If someone writes in the second between the two, it reports a difference.
- The assistant was tested with a stand-in, not with a real model. The tests are about what reaches the model and what it may cost.

## Contact

Hoa Pham, [familstorm.com](https://familstorm.com)

[MIT license](LICENSE)
