"""React consumer fixture tests; no live TLC account or API."""
import json
import os
import pathlib
import sys
import unittest
from playwright.sync_api import sync_playwright

BUNDLE = pathlib.Path(sys.argv.pop(1)).read_text()
HTML = '''<style>body{min-height:2400px}dialog{box-sizing:border-box;max-width:calc(100% - 24px);max-height:90vh;overflow:auto}.drawer{margin:0;width:280px;height:100vh;max-height:100vh}@media(min-width:1024px){#menu{display:none}}</style><div id="root"></div>'''

class ReactConsumerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pw = sync_playwright().start()
        cls.browser = cls.pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None, args=['--no-sandbox'])

    @classmethod
    def tearDownClass(cls):
        cls.browser.close(); cls.pw.stop()

    def setUp(self):
        self.page = self.browser.new_page(viewport={'width':390,'height':844})
        self.errors = []
        self.page.on('pageerror', lambda e: self.errors.append(str(e)))
        self.page.set_content(HTML)
        self.page.add_script_tag(content=BUNDLE)
        self.page.get_by_role('button', name='Menu', exact=True).wait_for()

    def tearDown(self):
        self.page.close(); self.assertEqual(self.errors, [])

    def event(self, name):
        self.page.evaluate('(name) => window.dispatchEvent(new Event(name))', name)

    def complete(self, request_id):
        self.page.evaluate("(id) => window.dispatchEvent(new CustomEvent('fixture-complete', {detail:id}))", request_id)

    def pending(self):
        return int(self.page.locator('#pending').text_content())

    def records(self):
        return json.loads(self.page.locator('#records').text_content())

    def fill(self):
        self.page.get_by_role('button', name='Enquire', exact=True).click()
        self.page.get_by_label('Name', exact=True).fill('Synthetic User')
        self.page.get_by_label('Mobile', exact=True).fill('9999999999')

    def test_drawer_focus_escape_strict_mode_reopen(self):
        menu = self.page.get_by_role('button', name='Menu', exact=True)
        for _ in range(2):
            menu.click(); self.page.get_by_role('dialog', name='Navigation').wait_for()
            self.assertEqual(self.page.evaluate('document.activeElement.textContent'), 'Close Navigation')
            for _ in range(6):
                self.page.keyboard.press('Tab'); self.assertNotIn(self.page.evaluate('document.activeElement.id'), ('menu','main'))
            self.page.keyboard.press('Escape'); self.page.get_by_role('dialog').wait_for(state='detached')
            self.assertEqual(self.page.evaluate('document.activeElement.id'), 'menu')
            self.assertEqual(menu.get_attribute('aria-expanded'), 'false')

    def test_route_and_breakpoint_cleanup(self):
        self.page.evaluate("document.body.style.overflow = 'auto'")
        self.page.click('#menu'); self.assertEqual(self.page.evaluate('document.body.style.overflow'), 'hidden')
        self.page.get_by_role('button', name='Properties').click(); self.page.get_by_role('dialog').wait_for(state='detached')
        self.assertEqual(self.page.evaluate('document.body.style.overflow'), 'auto')
        self.assertEqual(self.page.evaluate('document.activeElement.id'), 'main')
        self.page.click('#menu'); self.page.set_viewport_size({'width':1280,'height':800})
        self.page.get_by_role('dialog').wait_for(state='detached'); self.assertEqual(self.page.evaluate('document.body.style.overflow'), 'auto')

    def test_responsive_dialog_and_initial_focus(self):
        for width in (320,390,768,1280):
            self.page.set_viewport_size({'width':width,'height':844})
            self.page.get_by_role('button', name='Enquire', exact=True).click()
            box = self.page.get_by_role('dialog').bounding_box()
            self.assertGreaterEqual(box['x'], 0); self.assertLessEqual(box['x'] + box['width'], width)
            self.assertEqual(self.page.evaluate('document.activeElement.name'), 'name')
            self.page.get_by_role('button', name='Close Commercial enquiry').click()
            self.page.get_by_role('dialog').wait_for(state='detached')

    def test_form_labels_error_consent_and_busy_guard(self):
        self.fill(); mobile = self.page.get_by_label('Mobile', exact=True); mobile.fill('123')
        submit = self.page.get_by_role('button', name='Request visit'); submit.click()
        self.page.get_by_role('alert').wait_for(); self.assertEqual(mobile.get_attribute('aria-invalid'), 'true')
        for ident in mobile.get_attribute('aria-describedby').split():
            self.assertTrue(self.page.evaluate('(id) => !!document.getElementById(id)', ident))
        mobile.fill('9999999999'); submit.click(); self.assertFalse(submit.is_disabled()); self.assertEqual(self.records(), [])
        self.page.get_by_label('Agree to contact').check(); submit.click(); self.assertTrue(submit.is_disabled())
        self.page.keyboard.press('Escape'); self.assertTrue(self.page.get_by_role('dialog').is_visible())
        request_id = self.pending(); self.complete(request_id); self.complete(request_id)
        self.page.get_by_text('Request received', exact=True).wait_for()
        self.assertEqual(self.records(), [{'name':'Synthetic User','phone':'9999999999','consent':True,'attribution':'fixture-trusted-partner'}])

    def test_account_reset_discards_pending_and_fields(self):
        self.fill(); self.page.get_by_label('Agree to contact').check(); self.page.get_by_role('button', name='Request visit').click()
        old_id = self.pending(); self.event('fixture-context'); self.page.get_by_role('dialog').wait_for(state='detached')
        self.complete(old_id); self.assertEqual(self.records(), [])
        self.page.get_by_role('button', name='Enquire', exact=True).click()
        self.assertEqual(self.page.get_by_label('Name', exact=True).input_value(), '')
        self.assertFalse(self.page.get_by_label('Agree to contact').is_checked())
        self.page.get_by_label('Name', exact=True).fill('Second User'); self.page.get_by_label('Mobile', exact=True).fill('9999999999')
        self.page.get_by_label('Agree to contact').check(); self.page.get_by_role('button', name='Request visit').click()
        new_id = self.pending(); self.assertNotEqual(old_id, new_id); self.complete(old_id); self.assertEqual(self.records(), [])
        self.complete(new_id); self.page.get_by_text('Request received', exact=True).wait_for(); self.assertEqual(self.records()[0]['name'], 'Second User')

if __name__ == '__main__':
    unittest.main(verbosity=2)
