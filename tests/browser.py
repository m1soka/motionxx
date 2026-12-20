"""Integración del panel con una señal sintética y respuestas HTTP simuladas."""

import shutil
import unittest
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright


class TrackerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        server = ThreadingHTTPServer(("127.0.0.1", 0), SimpleHTTPRequestHandler)
        Thread(target=server.serve_forever, daemon=True).start()
        cls.addClassCleanup(server.server_close)
        cls.addClassCleanup(server.shutdown)
        cls.url = f"http://127.0.0.1:{server.server_port}/"

        playwright = sync_playwright().start()
        cls.addClassCleanup(playwright.stop)
        chrome = shutil.which("chromium") or shutil.which("google-chrome")
        cls.browser = playwright.chromium.launch(executable_path=chrome)
        cls.addClassCleanup(cls.browser.close)

    def setUp(self):
        self.page = self.browser.new_page()
        self.addCleanup(self.page.close)
        self.errors = []
        self.page.on("pageerror", lambda error: self.errors.append(str(error)))
        self.page.goto(self.url)

    def tearDown(self):
        self.assertEqual(self.errors, [])

    def test_demo(self):
        page = self.page
        requests = []
        page.on("request", lambda request: requests.append(request.url))
        page.locator("#start").click()
        expect(page.locator("#save")).to_be_disabled()
        expect(page.locator("#state")).to_have_text("Demo completa", timeout=15000)
        expect(page.locator("#count")).to_have_text("125")
        page.locator("#save").click()
        expect(page.locator("#error")).to_have_text("11.13°")
        expect(page.locator("#deviation")).to_have_text("Media")
        expect(page.locator("tbody tr")).to_have_count(1)
        expect(page.locator("tbody tr")).to_contain_text("Demo")
        expect(page.locator("#count")).to_have_text("0")
        self.assertEqual(requests, [])
        for width in (390, 1440):
            page.set_viewport_size({"width": width, "height": 844})
            self.assertTrue(page.evaluate("document.documentElement.scrollWidth <= innerWidth"))
            expect(page.locator("#analysisGraph")).to_be_visible()

    def test_sensor_valid_then_invalid(self):
        page = self.page
        page.get_by_text("ESP32", exact=True).click()
        page.locator("#ip").fill(self.url + "sensor")
        samples = iter([{"pitch": 10}] * 10 + [{"pitch": None}])
        page.route("**/sensor", lambda route: route.fulfill(json=next(samples)))
        page.locator("#start").click()
        expect(page.locator("#state")).to_have_text("Interrumpida")
        expect(page.locator("#count")).to_have_text("10")
        page.locator("#save").click()
        expect(page.locator("tbody tr")).to_contain_text("ESP32")
        expect(page.locator("#count")).to_have_text("0")

    def test_late_read_after_reset(self):
        page = self.page
        page.get_by_text("ESP32", exact=True).click()
        page.locator("#ip").fill(self.url + "sensor")
        # Una respuesta que termina de procesarse después de cancelar la captura.
        page.evaluate("""() => {
            window.fetch = async () => ({
                ok: true, json: () => new Promise(resolve => window.finish = resolve)
            });
        }""")
        page.locator("#start").click()
        page.wait_for_function("typeof window.finish === 'function'")
        page.locator("#reset").click()
        page.evaluate("window.finish({ pitch: 24 })")
        expect(page.locator("#count")).to_have_text("0")
        expect(page.locator("#state")).to_have_text("En espera")
        expect(page.locator("#save")).to_be_disabled()


if __name__ == "__main__":
    unittest.main()
