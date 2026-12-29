from datetime import timedelta
from ipaddress import IPv6Address, ip_address, ip_network
from random import randrange

from django.conf import settings
from django.db import transaction
from django.utils import timezone
from django.utils.crypto import salted_hmac
from rest_framework.throttling import BaseThrottle

from .models import RateLimitBucket


def client_network(request):
    peer = request.META.get('REMOTE_ADDR')
    forwarded = None
    if settings.TRUST_VERCEL_CLIENT_IP:
        forwarded = request.META.get('HTTP_X_VERCEL_FORWARDED_FOR') or request.META.get('HTTP_X_FORWARDED_FOR')

    for value in (forwarded, peer):
        if not value:
            continue
        try:
            address = ip_address(value.split(',', 1)[0].strip())
        except ValueError:
            continue
        if isinstance(address, IPv6Address):
            return str(address.ipv4_mapped or ip_network(f'{address}/64', strict=False))
        return str(address)
    return 'unknown'


class DatabaseThrottle(BaseThrottle):
    def allow_request(self, request, view):
        if request.method != 'POST':
            return True

        now = timezone.now()
        client_key = salted_hmac(f'polls.rate-limit.{self.scope}', client_network(request), algorithm='sha256').hexdigest()
        if randrange(128) == 0:
            expired = RateLimitBucket.objects.filter(expires_at__lte=now).order_by('expires_at').values('pk')[:500]
            RateLimitBucket.objects.filter(pk__in=expired, expires_at__lte=now).delete()

        with transaction.atomic():
            bucket, created = RateLimitBucket.objects.select_for_update().get_or_create(
                scope=self.scope,
                client_key=client_key,
                defaults={'hits': 1, 'expires_at': now + self.window},
            )
            if created:
                return True
            now = timezone.now()
            if bucket.expires_at <= now:
                bucket.hits = 1
                bucket.expires_at = now + self.window
                bucket.save(update_fields=['hits', 'expires_at'])
                return True
            if bucket.hits >= self.limit:
                self.retry_after = (bucket.expires_at - now).total_seconds()
                return False
            bucket.hits += 1
            bucket.save(update_fields=['hits'])
            return True

    def wait(self):
        return self.retry_after


class SurveyCreationThrottle(DatabaseThrottle):
    scope = 'create'
    limit = 6
    window = timedelta(minutes=10)


class SurveyVoteThrottle(DatabaseThrottle):
    scope = 'vote'
    limit = 60
    window = timedelta(minutes=1)
