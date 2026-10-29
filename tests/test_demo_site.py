"""FM-119: the public demo site has the product page at the root and the app at /app/, and every link still lands."""
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
from build_demo_site import build  # noqa: E402


def test_the_page_is_at_the_root_and_its_links_reach_the_app(tmp_path):
    out = tmp_path / "site"
    build(out)
    assert (out / "index.html").exists() and (out / "app" / "index.html").exists() and not (out / "app" / "about").exists()
    page = (out / "index.html").read_text(encoding="utf-8")
    assert "../" not in page and 'href="app/?mode=browser"' in page
    for ref in re.findall(r'(?:href|src)="([^"#:]+)"', page):
        target = out / ref.split("?")[0]
        assert target.exists(), ref
        if target.is_dir():
            assert (target / "index.html").exists(), ref
    css, js = (out / "landing.css").read_text(encoding="utf-8"), (out / "landing.js").read_text(encoding="utf-8")
    for font in re.findall(r"url\(([^)]+)\)", css):
        assert (out / font).exists(), font
    for mod in re.findall(r"from '([^']+)'", js):
        assert (out / mod).exists(), mod


def test_the_app_links_back_to_the_page(tmp_path):
    build(tmp_path / "site")
    app = (tmp_path / "site" / "app" / "app.js").read_text(encoding="utf-8")
    assert "'about/'" not in app and '"about/"' not in app
    assert '<a href="../">About FileMill</a>' in app
