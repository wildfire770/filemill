"""Fair use (FM-115): one person's big batch, script or ten open tabs can't slow FileMill down for everyone.

Per person (the signed-in name, or the name a sign-in proxy passes in FILEMILL_USER_HEADER): at most N jobs at once
and M jobs a minute; over that, a 429 with Retry-After, which the page waits out and retries by itself. Without a
person there's no per-person limit: by address alone, everyone behind the same proxy would share one allowance.
Server-wide, at most FILEMILL_MAX_JOBS jobs run at once (one per CPU by default); the rest wait their turn.
Counters are in memory, per server process."""
import threading
import time
from collections import Counter, defaultdict, deque

from . import errors


class FairUse:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self.running: Counter = Counter()
        self.recent: dict[str, deque] = defaultdict(deque)

    def enter(self, who: str, at_once: int, per_minute: int, now: float | None = None) -> errors.FileMillError | None:
        """Admit one job for `who`, or say how long to wait. Call leave(who) when an admitted job is done."""
        now = now if now is not None else time.monotonic()
        with self._lock:
            times = self.recent[who]
            while times and now - times[0] >= 60:
                times.popleft()
            if self.running[who] >= at_once:
                return errors.too_busy(2)
            if len(times) >= per_minute:
                return errors.too_busy(max(1, int(60 - (now - times[0])) + 1))
            self.running[who] += 1
            times.append(now)
        return None

    def leave(self, who: str) -> None:
        with self._lock:
            self.running[who] -= 1
            if self.running[who] <= 0:
                del self.running[who]
