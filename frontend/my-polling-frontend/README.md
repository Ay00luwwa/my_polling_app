# Survey Creator

The Next.js frontend publishes surveys and lists published questions. The Django
REST API in `../../backend` stores questions and their answer options.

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

Deploy the Django backend from this repository to a host with persistent storage.
Keep the existing database when updating an installation. If the backend moves,
set `DJANGO_ALLOWED_HOSTS` on the backend to its new hostname. The frontend publishes
through `POST /api/questions/create-survey/` and reads `GET /api/questions/`.
Verify that the configured Django app serves both routes.

Set `NEXT_PUBLIC_SURVEY_API_URL` in Vercel to the backend API base, including
`/api`, and redeploy the frontend so Next.js builds with that value. If it is
unset, the app uses `https://surverpoll.pythonanywhere.com/api`. Add the frontend
origin to Django's `CORS_ALLOWED_ORIGINS` when deploying to a different frontend
domain.
