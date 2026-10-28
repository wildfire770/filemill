"""Job entry points with a fixed argument order (src, kind, base, job, ...), as named module-level functions so they
can be sent to a worker process (app/worker.py)."""
from . import convert as convert_mod, tools


def convert(src, kind, base, job, target, settings, opts):
    return convert_mod.convert(src, kind, target, base, job, settings, opts)


def tool(src, kind, base, job, name, params, settings):
    return tools.run(name, params, src, kind, base, job, settings)
