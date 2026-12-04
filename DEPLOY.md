# Deploying MySoul Flows

You need: a small Linux server (2 GB memory is plenty), a domain name, and Docker.

## First deploy (about 20 minutes)
1. Point your domain (for example `flows.mysoul.com`) at the server.
2. On the server: `git clone <your company repo> && cd mysoul-fms && cp .env.example .env`
3. Edit `.env`: set `SECRET` (a long random text), `DOMAIN`, and the WhatsApp / Google / Sentry values you have.
4. `docker compose --profile https up -d --build` — starts the app, the database, nightly backups and HTTPS.
5. Create the company and the first flow: `docker compose exec app npm run seed`. Note the sign-in it prints.
6. Open `https://<your domain>` and sign in. People choose their own password at first sign-in.

## Staging (try every change here first)
Run a second copy on another port with its own data: `PORT=5001 docker compose -p fms-staging up -d --build` (do not use the https profile). Test changes there, then deploy to production. GitHub runs the tests on every push (`.github/workflows/test.yml`).

## Backups (automatic) and the restore test (do this once a month)
- Every night the `backup` service saves the database (`backups/fms-DATE.gz`) and uploaded files (`backups/uploads-DATE.tgz`), and keeps 14 days.
- Copy `./backups` to another place (another server or cloud storage) every day. A backup on the same server is not safe.
- Prove it works: `./scripts/restore-test.sh`. It restores the newest backup into a scratch database and shows the counts next to the live ones.

## Monitoring
- **Uptime:** add `https://<your domain>/api/v1/health` to a free uptime monitor (for example UptimeRobot) and send alerts to the developer and the Super Admin.
- **Errors:** make a free project at sentry.io, put its address in `SENTRY_DSN`, restart. Real bugs (not normal "add a name" messages) show up there.

## Updating
`git pull && docker compose --profile https up -d --build`. The database and files are kept.
