"""Run each job in its own process (FM-092), so the libraries that read uploaded files (Pillow, libheif, PyMuPDF,
ImageMagick, vtracer) work at arm's length from the server:

- a job that runs too long is killed, not just abandoned;
- a job gets a memory cap and a CPU-time cap (Linux), so one huge or hostile file can't starve the server;
- the job can't open network connections (sockets are blocked inside the worker), as a second line of defence;
- if a library crashes on a malformed file, only that job fails.

On Linux, workers are forked from a small pre-loaded "forkserver", so starting one takes milliseconds. Elsewhere
(local development on Windows) they're spawned, which is slower; FILEMILL_ISOLATION=thread runs jobs in-process
instead, as the tests do by default."""
import multiprocessing as mp
import socket
import sys
import traceback

from . import errors

_ctx = None


def _context():
    global _ctx
    if _ctx is None:
        method = "forkserver" if sys.platform.startswith("linux") else "spawn"
        _ctx = mp.get_context(method)
        if method == "forkserver":
            # Load the heavy libraries once in the fork server, so every worker starts with them in memory.
            _ctx.set_forkserver_preload(["app.convert", "app.tools", "app.pdftools", "app.combine", "app.preview"])
    return _ctx


class _NoNetwork(socket.socket):
    def __init__(self, *a, **kw):
        raise OSError("network access is blocked inside a FileMill worker")


def _limit(memory_mb: int, cpu_s: int) -> None:
    try:
        import resource
        resource.setrlimit(resource.RLIMIT_AS, (memory_mb * 1024 * 1024,) * 2)
        resource.setrlimit(resource.RLIMIT_CPU, (cpu_s, cpu_s + 1))
    except (ImportError, ValueError, OSError):
        pass  # not Linux, or not allowed here: the timeout still applies
    socket.socket = _NoNetwork  # type: ignore[misc]
    socket.create_connection = lambda *a, **kw: _NoNetwork()  # type: ignore[assignment]


def _child(conn, fn, args, settings, memory_mb: int, cpu_s: int) -> None:
    try:
        from . import imaging
        imaging.configure(settings)  # module state isn't inherited from the server process
        _limit(memory_mb, cpu_s)
        conn.send(("ok", fn(*args)))
    except errors.FileMillError as e:
        conn.send(("error", (e.status, e.detail, e.reason, e.headers)))
    except MemoryError:
        conn.send(("memory", None))
    except BaseException:  # anything else is a damaged or unreadable file, as in thread mode
        conn.send(("crash", traceback.format_exc(limit=6)))
    finally:
        conn.close()


class Crashed(Exception):
    """The worker died or raised something unexpected; the detail is for the server log only."""


def run(fn, args: tuple, settings, timeout_s: float, memory_mb: int):
    """Run fn(*args) in a fresh worker process and return its result. Blocking: call it from a thread.
    Raises errors.timed_out(), errors.too_much_memory(), the job's own FileMillError, or Crashed."""
    ctx = _context()
    parent, child = ctx.Pipe(duplex=False)
    proc = ctx.Process(target=_child, args=(child, fn, args, settings, memory_mb, int(timeout_s) + 5), daemon=True)
    proc.start()
    child.close()
    try:
        if not parent.poll(timeout_s):
            raise errors.timed_out()
        try:
            kind, value = parent.recv()
        except EOFError:
            # Died without a word: killed for using too much memory or CPU, or crashed inside a C library.
            proc.join(1)
            if proc.exitcode in (-9, -24):  # SIGKILL (often the memory cap), SIGXCPU
                raise errors.too_much_memory()
            raise Crashed(f"worker exited with code {proc.exitcode}")
    finally:
        if proc.is_alive():
            proc.kill()
        proc.join(5)
        parent.close()
    if kind == "ok":
        return value
    if kind == "error":
        status, detail, reason, headers = value
        raise errors.FileMillError(status, detail, reason, headers)
    if kind == "memory":
        raise errors.too_much_memory()
    raise Crashed(value)


def hang(seconds: float) -> None:
    """A job that just waits; used by the tests to check that timeouts kill the worker."""
    import time
    time.sleep(seconds)


def try_network(host: str = "127.0.0.1", port: int = 9) -> str:
    """A job that tries to connect out; used by the tests to check that workers can't."""
    try:
        socket.create_connection((host, port), timeout=1)
    except OSError as e:
        return str(e)
    return "connected"


def grab_memory(mb: int) -> int:
    """A job that asks for a lot of memory; used to check the memory cap (Linux)."""
    return len(bytearray(mb * 1024 * 1024))
