"""Exercise the built starter at a project subpath in Chromium."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import json
import shutil
import tempfile
import threading
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def main():
    manifest = json.loads((ROOT / "dist/data/history/manifest.json").read_text())
    earliest, latest = manifest["earliest_date"], manifest["latest_date"]
    screenshots = ROOT / "browser-checks"
    screenshots.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory() as temporary:
        shutil.copytree(ROOT / "dist", Path(temporary) / "example-tool")
        server = ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietHandler, directory=temporary))
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as p:
                browser = p.chromium.launch()
                page = browser.new_page(viewport={"width": 1280, "height": 1000})
                errors = []
                page.on("pageerror", lambda error: errors.append(str(error)))
                page.goto(f"http://127.0.0.1:{server.server_port}/example-tool/")
                page.locator("#results .card").first.wait_for()
                page.wait_for_function("document.querySelector('#history-status').textContent.startsWith('Viewing ')")
                assert "Latest report date" in page.locator("#status").inner_text()
                assert "THANKYOU" not in page.locator("#filter").inner_text()
                assert page.locator("#search").bounding_box()["width"] >= 220
                page.locator("#results .follow").first.click()
                page.reload()
                page.locator("#results .card").first.wait_for()
                page.wait_for_function("document.querySelector('#history-status').textContent.startsWith('Viewing ')")
                page.locator("#saved-only").check()
                assert page.locator("#results .card").count() == 1
                page.locator("#saved-only").uncheck()
                page.locator("#topics-tab").click()
                page.locator("#month").select_option(earliest[:7])
                page.wait_for_function("!document.querySelector('#date').disabled")
                page.locator("#date").select_option(earliest)
                page.wait_for_function("value => document.querySelector('#result-count').textContent.includes(value)", arg=earliest)
                assert "archived values" in page.locator("#history-status").inner_text()
                assert "baseline is unavailable" in page.locator("#results").inner_text()
                assert f"date={earliest}" in page.url
                page.reload()
                page.wait_for_function("value => document.querySelector('#result-count').textContent.includes(value)", arg=earliest)
                assert page.locator("#topics-tab").get_attribute("aria-pressed") == "true"
                page.locator("#country-tab").click()
                first = next(d for m in manifest["months"] for d in m["dates"] if d["date"] == earliest)
                if not first["country"]:
                    assert "No Canadian-country ranking was archived" in page.locator("#history-status").inner_text()
                    assert page.locator("#results .card").count() == 0
                page.locator("#month").select_option(latest[:7])
                page.wait_for_function("!document.querySelector('#date').disabled")
                page.locator("#date").select_option(latest)
                page.wait_for_function("value => document.querySelector('#result-count').textContent.includes(value)", arg=latest)
                page.locator("#topics-tab").click()
                page.locator("#search").fill("Halifax")
                assert page.locator("#results .card").count() >= 1
                assert "worldwide views" in page.locator("#results").inner_text()
                with page.expect_download() as download:
                    page.locator("#export").click()
                assert download.value.suggested_filename.endswith(".csv")
                page.locator("#search").fill('<img src=x onerror="alert(1)">')
                assert page.locator("#results img").count() == 0
                assert "No articles match" in page.locator("#results").inner_text()
                page.locator("#search").fill("")
                page.locator("#clear-saved").click()
                assert page.locator("#followed-links a").count() == 0
                page.goto(f"http://127.0.0.1:{server.server_port}/example-tool/records/halifax-explosion/")
                page.get_by_role("link", name="December 6, 2017", exact=True).click()
                page.wait_for_function("document.querySelector('#history-status').textContent.startsWith('Viewing 2017-12-06')")
                assert page.locator("#search").input_value() == "Halifax Explosion"
                assert page.locator("#results .card").count() == 1
                page.screenshot(path=str(screenshots / "desktop.png"), full_page=True)
                page.set_viewport_size({"width": 390, "height": 844})
                assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
                page.screenshot(path=str(screenshots / "mobile.png"), full_page=True)
                link = f"http://127.0.0.1:{server.server_port}/example-tool/?date=2024-04-08&view=country&language=en&q=Solar+eclipse"
                page.goto(link)
                page.wait_for_function("document.querySelector('#history-status').textContent.startsWith('Viewing 2024-04-08')")
                assert page.locator('#filter').input_value() == 'en.wikipedia'
                assert page.locator('#results article').count() == 1
                assert 'source rank 6' in page.locator('#results article').inner_text()
                assert page.locator('#country-report').get_attribute('href').endswith('/CA/all-access/2024/04/08')
                assert 'language=en' in page.url and 'q=Solar' in page.url
                page.reload()
                page.wait_for_function("document.querySelector('#history-status').textContent.startsWith('Viewing 2024-04-08')")
                assert page.locator('#results article').count() == 1
                page.locator('#search').fill('eclipse')
                assert page.locator('#results article').count() > 1
                assert 'language=' not in page.url and '&q=' not in page.url
                page.locator("#reset").click()
                page.locator("#movement").select_option("up")
                assert page.locator("#results h3").first.inner_text() == "Éclipse solaire"
                assert "Up 104" in page.locator("#results .detail").first.inner_text()
                page.locator("#results .track").first.click()
                page.wait_for_function("document.querySelector('#history-status').textContent.startsWith('Viewing 2024-04-08')")
                assert page.locator("#filter").input_value() == "fr.wikipedia"
                assert "Source rank 26" in page.locator("#rank-reading").inner_text()
                assert page.locator("#tracking").evaluate("e => e === document.activeElement")
                page.reload()
                page.wait_for_function("document.querySelector('#history-status').textContent.startsWith('Viewing 2024-04-08')")
                assert "Source rank 26" in page.locator("#rank-reading").inner_text()
                assert page.locator("#results .card").count() == 1
                page.locator("#newer").click()
                page.wait_for_function("document.querySelector('#history-status').textContent.startsWith('Viewing 2024-04-09')")
                assert "language=fr" in page.url
                assert "2024-04-09" in page.locator("#rank-reading").inner_text()
                page.locator("#older").click()
                page.wait_for_function("document.querySelector('#history-status').textContent.startsWith('Viewing 2024-04-08')")
                assert page.locator("#results .card").count() == 1
                page.locator("#reset").click()
                page.locator("#latest").click()
                page.wait_for_function("value=>document.querySelector('#result-count').textContent.includes(value)",arg=latest)
                assert page.locator("#newer").is_disabled()
                assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
                assert not errors, errors
                browser.close()
            print("Browser checks passed: subpath, dated archive links, coverage gaps, modes, follows, CSV, safe text and mobile layout")
        finally:
            server.shutdown()


if __name__ == "__main__":
    main()
