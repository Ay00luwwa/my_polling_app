"""Apply Django migrations using the configured direct PostgreSQL connection."""

import os
import secrets

import django
from django.core.management import call_command


def main():
    database_url = os.environ.get('DATABASE_URL_UNPOOLED') or os.environ.get('DATABASE_URL')
    if not database_url:
        raise SystemExit('Set DATABASE_URL_UNPOOLED or DATABASE_URL before running migrations.')

    os.environ['DATABASE_URL'] = database_url
    os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'myproject.settings')
    # This one-off process never signs production sessions.
    if not os.environ.get('DJANGO_SECRET_KEY'):
        os.environ['DJANGO_SECRET_KEY'] = secrets.token_urlsafe(64)
    django.setup()
    call_command('migrate', interactive=False)


if __name__ == '__main__':
    main()
