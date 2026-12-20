"""Exercise the government data watchlist at a project subpath in Chromium."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import shutil
import tempfile
import threading
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def check_signal_board(page, limit):
    page.wait_for_function("""limit =>
        document.querySelectorAll('#trend button').length ===
        Math.min(limit, document.querySelectorAll('#capture option').length)""", arg=limit)
    active = page.locator('#trend button[aria-pressed=true]')
    assert active.get_attribute('data-capture') == page.locator('#capture').input_value()
    checked = int(page.locator('#metric-checked').inner_text())
    assert active.locator('.track span').count() == checked
    if checked:
        reached = active.locator('.track .on').count()
        assert active.locator('strong').inner_text() == f'{reached}/{checked}'
    assert page.locator('#find button svg').is_visible()


def main():
    screenshots = ROOT / "browser-checks"
    screenshots.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory() as temporary:
        shutil.copytree(ROOT / "dist", Path(temporary) / "example-tool")
        server = ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietHandler, directory=temporary))
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as p:
                import os
                browser = p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'))
                page = browser.new_page(viewport={"width": 1280, "height": 1000})
                errors = []
                page.on("pageerror", lambda error: errors.append(str(error)))
                page.goto(f"http://127.0.0.1:{server.server_port}/example-tool/")
                page.locator(".dataset-button").first.wait_for()
                assert page.locator(".dataset-button").count() >= 8
                check_signal_board(page, 9)
                page.locator('#trend button[data-capture="1"]').press('Enter')
                page.locator('#trend button[data-capture="1"][aria-pressed=true]').wait_for()
                assert page.locator('#capture').input_value() == '1'
                check_signal_board(page, 9)
                page.set_viewport_size({"width": 390, "height": 844})
                check_signal_board(page, 5)
                page.set_viewport_size({"width": 1280, "height": 1000})
                check_signal_board(page, 9)
                page.locator('#trend button[data-capture="0"]').click()
                page.locator('#trend button[data-capture="0"][aria-pressed=true]').wait_for()
                assert page.locator('#capture').input_value() == '0'
                page.locator('#search').fill('no_match_4028')
                page.locator('#search').press('Enter')
                assert page.locator('#empty').is_visible()
                page.locator('#reset').click()
                assert page.locator('#search').input_value() == ''
                assert page.locator('#export-csv').is_enabled()
                page.locator('.scope-buttons button').last.click()
                assert page.locator('.overview-row:visible').filter(has_text='Air border waits').count()==1
                assert page.locator('.overview-row:visible').filter(has_text='Canadian sanctions').count()==0
                page.locator('.scope-buttons button').nth(1).click()
                page.locator(".overview-row").filter(has_text="Canadian sanctions").click()
                assert "Sanctions" in page.locator(".connections").inner_text() or "sanctions" in page.locator(".connections").inner_text()
                page.get_by_text("Full download history").click()
                page.locator(".record-history li a").last.click()
                page.locator("#detail h3").wait_for()
                assert "sanction" in page.locator("#detail").inner_text().lower()
                assert page.locator("#capture").input_value() != "0"
                page.locator("#capture").select_option("0")
                page.locator("#overview .overview-row").first.wait_for()
                page.locator("#search").fill("border")
                assert page.locator(".dataset-button").count() == 3
                page.locator(".dataset-button").filter(has_text="Historical border waits").click()
                assert "Historical Border Wait Times" in page.locator("#detail h3").inner_text()
                page.locator("#toggle-resources").click()
                assert page.locator(".resource").count() > 2
                with page.expect_download() as download:
                    page.locator("#export-csv").click()
                assert download.value.suggested_filename.endswith(".csv")
                page.locator("#search").fill("not-a-record-<script>")
                assert page.locator("#empty").is_visible()
                assert page.locator("#export-csv").is_disabled()
                page.locator("#search").fill("")
                page.locator("#threshold").select_option("90")
                page.locator("#state").select_option("review")
                assert page.locator(".dataset-button").count() > 0
                page.locator("#state").select_option("")
                page.screenshot(path=str(screenshots / "desktop.png"), full_page=True)
                page.set_viewport_size({"width": 320, "height": 844})
                assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
                page.screenshot(path=str(screenshots / "mobile.png"), full_page=True)
                page.locator('.dataset-button').nth(1).click()
                assert page.locator('#detail').evaluate('e => e===document.activeElement')
                with page.expect_download() as note:
                    page.locator('#save-evidence').click()
                assert note.value.suggested_filename.endswith('.txt')
                assert not errors, errors
                browser.close()
            print("Browser checks passed: project subpath, filters, evidence detail, CSV download and mobile layout")
        finally:
            server.shutdown()


if __name__ == "__main__":
    main()
