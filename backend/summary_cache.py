"""Redis is optional. Only cache counters after a fresh session check in PostgreSQL."""

from contracts import SummaryEpoch
import json
import os
import time
from datetime import datetime, timedelta

from redis import Redis
from redis.backoff import NoBackoff
from redis.exceptions import RedisError
from redis.retry import Retry

FIELDS = {
    "new",
    "assigned",
    "working",
    "review",
    "closed",
    "cancelled",
    "overdue",
    "total",
}
TTL = timedelta(seconds=30)


class SummaryCache:
    def __init__(self, client):
        self.client = client
        self.retry_after = 0.0

    def available(self):
        return self.client is not None and time.monotonic() >= self.retry_after

    def read(self, key):
        if not self.available():
            return None
        try:
            raw = self.client.get(key)
            if raw:
                data = json.loads(raw)
                if (
                    isinstance(data, dict)
                    and data.keys() == FIELDS
                    and all(type(n) is int and n >= 0 for n in data.values())
                    and sum(data[s] for s in FIELDS - {"total", "overdue"})
                    == data["total"]
                    and data["overdue"] <= data["total"]
                ):
                    return data
        except RedisError:
            self.retry_after = time.monotonic() + 1
        except (ValueError, RecursionError):
            # Replace malformed entries with the authoritative aggregate.
            pass
        return None

    def write(self, key, counts, expires: datetime):
        if not self.available():
            return False
        # Absolute expiry prevents a slow query from extending a counter past a deadline.
        try:
            return self.client.set(
                key, json.dumps(counts), pxat=int(expires.timestamp() * 1000)
            )
        except RedisError:
            self.retry_after = time.monotonic() + 1
            return False


host = os.getenv("REDIS_HOST")
cache = SummaryCache(
    Redis(
        host=host,
        socket_connect_timeout=0.075,
        socket_timeout=0.075,
        retry=Retry(NoBackoff(), 0),
        max_connections=32,
    )
    if host
    else None
)


def summary_key(user):
    # /summary has no filters. The epoch changes in the same transaction as the ticket.
    epoch = SummaryEpoch(revision=str(user.summary_revision))
    return f"summary:v1:all:{user.role}:{user.site_id}:{user.id}:{epoch.revision}"
