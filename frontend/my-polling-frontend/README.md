# Surveyor

The Next.js frontend publishes surveys of up to 10 questions, collects votes and
shows live results. The Django REST API in `../../backend` stores surveys, their
questions and answer options.

## Run locally

From the repository root, install and start Django in a Python virtual environment.

```sh
python -m pip install -r backend/requirements.txt
python backend/manage.py migrate
python backend/manage.py runserver
```

In this frontend directory, copy `.env.example` to `.env.local`, then run:

```sh
npm ci
npm run dev
```

Open http://localhost:3000. The API tests run with
`python backend/manage.py test polls` from the repository root.

## Deploy

Deploy the same repository as a separate Django project on Vercel, with
`backend` as its Root Directory. Connect Neon Postgres to the backend's
Production environment to provide `DATABASE_URL`, and set `DJANGO_SECRET_KEY`
as a sensitive Production environment variable.

From a checkout linked to the Django project, install the Python dependencies
and apply the database migrations before deploying:

```sh
python -m pip install -r backend/requirements.txt
vercel env run -e production -- python backend/migrate_postgres.py
```

When a release changes both projects, migrate the database, deploy the backend,
then deploy the frontend.

Keep the existing database when updating an installation. Add custom backend
hostnames to `DJANGO_ALLOWED_HOSTS` if needed. The frontend publishes
through `POST /api/questions/create-survey/` and reads `GET /api/questions/`.
Verify that the configured Django app serves both routes.

Set `NEXT_PUBLIC_SURVEY_API_URL` in Vercel to the backend API base, including
`/api`, and redeploy the frontend so Next.js builds with that value. If it is
unset, the app uses its original API address. Configure
`DJANGO_CORS_ALLOWED_ORIGINS` with the frontend origin when deploying to a
different frontend domain.

Set `NEXT_PUBLIC_SURVEY_SITE_URL` to the production frontend origin if copied
survey links should use a preferred domain. Keep previous frontend origins in
Django's CORS list for as long as those domains serve the app.

## Public submission limits

Survey creation allows six requests per client network in ten minutes. Voting
allows 60 requests per client network in one minute. The legacy and current API
routes share their respective limits. The API returns HTTP 429 with a
`Retry-After` header when a limit is reached. Reading surveys and results is
unrestricted by these counters, and voting remains open to guests.
