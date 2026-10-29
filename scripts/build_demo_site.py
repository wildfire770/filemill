"""Build the public demo site (FM-119): the product page at the root, the app (browser mode) at /app/.

A company's own install keeps the app at / and the product page at /about/; only the public site flips them, so
someone who finds FileMill online reads about it first. Used by .github/workflows/demo.yml:

    python scripts/build_demo_site.py _site
"""
import re
import shutil
import sys
from pathlib import Path

WEB = Path(__file__).resolve().parent.parent / "web"
PAGE = ("index.html", "landing.css", "landing.js")


def build(out: Path) -> None:
    if out.exists():
        shutil.rmtree(out)
    shutil.copytree(WEB, out / "app", ignore=shutil.ignore_patterns("about"))
    for name in PAGE:
        # The page reaches the app and its shared files (fonts, favicon, engine) with ../; they now live in app/.
        text = (WEB / "about" / name).read_text(encoding="utf-8")
        (out / name).write_text(re.sub(r"\.\./", "app/", text), encoding="utf-8", newline="\n")
    # The app's "About FileMill" links point one level up, to the page at the root.
    app_js = out / "app" / "app.js"
    js = app_js.read_text(encoding="utf-8")
    links = js.count("'about/'") + js.count('"about/"')
    if links != 2:
        raise SystemExit(f"Expected 2 'about/' links in app.js, found {links}: update build_demo_site.py")
    app_js.write_text(js.replace("'about/'", "'../'").replace('"about/"', '"../"'), encoding="utf-8", newline="\n")
    (out / ".nojekyll").write_text("")


if __name__ == "__main__":
    build(Path(sys.argv[1] if len(sys.argv) > 1 else "_site"))
