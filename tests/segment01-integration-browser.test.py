"""Synthetic consumer integration; no TLC API, account or live submission."""
import os
import pathlib
import sys
import unittest
from playwright.sync_api import sync_playwright

MODULES = '\n'.join(pathlib.Path(sys.argv.pop(1)).read_text() for _ in range(2))
HTML = '''<style>body{min-height:2400px}dialog{box-sizing:border-box;max-width:calc(100% - 24px);max-height:90vh;overflow:auto}#drawer{margin:0;width:280px;height:100vh;max-height:100vh}@media(min-width:1024px){#menu{display:none}}</style>
<button id="menu" aria-expanded="false">Menu</button><button id="enquire">Enquire</button><main id="main" tabindex="-1">Page</main>
<dialog id="drawer" aria-label="Navigation"><button id="closeDrawer">Close menu</button><button id="route">Properties</button></dialog>
<dialog id="enquiry" aria-label="Commercial enquiry"><button id="closeForm">Close enquiry</button><form id="form"><label id="nameLabel">Name</label><input id="name" name="name" required><label id="phoneLabel">Mobile</label><input id="phone" name="phone" type="tel" pattern="[0-9]{10}" required><div id="details"></div><label><input id="consent" name="consent" type="checkbox" required>Agree to contact</label><button id="submit">Request visit</button></form><p id="result" role="status"></p></dialog>'''
SCRIPT = '''
const $ = id => document.getElementById(id);
const drawer = $('drawer'), enquiry = $('enquiry'), form = $('form');
let handle, previousOverflow, active, generation = 0, busy = false;
const records = [];
function finish() {
  if (!active) return;
  handle.dispose(); active = null; document.body.style.overflow = previousOverflow;
  $('menu').setAttribute('aria-expanded', 'false');
}
function launch(dialog, focus) {
  if (active) finish();
  previousOverflow = document.body.style.overflow;
  handle = openModal(dialog, {initialFocus: focus, canDismiss: () => !busy, onDismiss: finish});
  active = dialog; document.body.style.overflow = 'hidden';
  $('menu').setAttribute('aria-expanded', String(dialog === drawer));
}
function resetContext() {
  generation++; busy = false; finish(); form.reset(); $('result').textContent = ''; $('main').focus();
}
function field(key, label, input, opts) {
  const a = accessibleField('enquiry-fixture', key, opts);
  label.htmlFor = a.labelProps.htmlFor;
  input.id = a.controlProps.id;
  for (const k of ['aria-required','aria-invalid','aria-describedby']) {
    const v = a.controlProps[k]; if (v === undefined) input.removeAttribute(k); else input.setAttribute(k, String(v));
  }
  for (const d of [a.help,a.error]) if (d) { const p = document.createElement('p'); p.id = d.id; p.textContent = d.text; $('details').append(p); }
}
const name = $('name'), phone = $('phone');
function describe(error) {
  $('details').replaceChildren(); field('name', $('nameLabel'), name, {required:true});
  field('phone', $('phoneLabel'), phone, {required:true, help:'10 digits', error});
}
describe(); phone.addEventListener('invalid', () => describe('Enter a valid mobile'));
phone.addEventListener('input', () => describe());
$('menu').onclick = () => launch(drawer, $('closeDrawer'));
$('enquire').onclick = () => launch(enquiry, name);
$('closeDrawer').onclick = $('closeForm').onclick = () => handle.requestDismiss('button');
$('route').onclick = resetContext;
matchMedia('(min-width:1024px)').addEventListener('change', e => {if(e.matches && active === drawer) resetContext();});
form.addEventListener('submit', e => {
  e.preventDefault(); if (busy) return; busy = true;
  const token = generation;
  const data = new FormData(form);
  // Synthetic trusted attribution. Never an actual API or client-supplied identifier.
  const record = {name:data.get('name'), phone:data.get('phone'), consent:data.get('consent') === 'on', attribution:'fixture-trusted-partner'};
  window.complete = () => {if(token !== generation || !busy) return; busy = false; records.push(record); $('result').textContent = 'Request received';};
});
window.fixture = {resetContext, records, isBusy: () => busy};
'''

class IntegrationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pw = sync_playwright().start()
        cls.browser = cls.pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None, args=['--no-sandbox'])

    @classmethod
    def tearDownClass(cls):
        cls.browser.close(); cls.pw.stop()

    def setUp(self):
        self.page = self.browser.new_page(viewport={'width':390,'height':844})
        self.page.set_content(HTML)
        self.page.add_script_tag(type='module', content=MODULES + SCRIPT)
        self.page.wait_for_function('!!window.fixture')

    def tearDown(self):
        self.page.close()

    def fill(self):
        self.page.click('#enquire'); self.page.get_by_label('Name', exact=True).fill('Synthetic User')
        self.page.get_by_label('Mobile', exact=True).fill('9999999999')

    def test_drawer_keyboard_and_restore(self):
        self.page.click('#menu'); self.assertEqual(self.page.evaluate('document.activeElement.id'), 'closeDrawer')
        for _ in range(5):
            self.page.keyboard.press('Tab'); self.assertNotIn(self.page.evaluate('document.activeElement.id'), ('menu','enquire','main'))
        self.page.keyboard.press('Escape'); self.assertEqual(self.page.evaluate('document.activeElement.id'), 'menu')
        self.assertEqual(self.page.get_attribute('#menu','aria-expanded'), 'false')

    def test_scroll_style_restored_on_route(self):
        self.page.evaluate("document.body.style.overflow = 'auto'"); self.page.click('#menu')
        self.assertEqual(self.page.evaluate('document.body.style.overflow'), 'hidden')
        self.page.click('#route'); self.assertEqual(self.page.evaluate('document.body.style.overflow'), 'auto')
        self.assertEqual(self.page.evaluate('document.activeElement.id'), 'main')

    def test_breakpoint_closes_drawer(self):
        self.page.click('#menu'); self.page.set_viewport_size({'width':1280,'height':800})
        self.page.wait_for_function("!document.querySelector('#drawer').open")
        self.assertEqual(self.page.evaluate('document.body.style.overflow'), '')

    def test_dialog_widths(self):
        for width in (320,390,768,1280):
            self.page.set_viewport_size({'width':width,'height':844}); self.page.click('#enquire')
            rect = self.page.locator('#enquiry').bounding_box()
            self.assertGreaterEqual(rect['x'], 0); self.assertLessEqual(rect['x'] + rect['width'], width)
            self.page.click('#closeForm')

    def test_labels_and_validation(self):
        self.page.click('#enquire'); self.page.get_by_label('Name', exact=True).fill('Synthetic User')
        mobile = self.page.get_by_label('Mobile', exact=True); mobile.fill('123'); self.page.click('#submit')
        self.assertEqual(mobile.get_attribute('aria-invalid'), 'true')
        for ident in mobile.get_attribute('aria-describedby').split(): self.assertTrue(self.page.evaluate('(id) => !!document.getElementById(id)', ident))
        mobile.fill('9999999999'); self.assertIsNone(mobile.get_attribute('aria-invalid'))
        self.assertEqual(self.page.evaluate('fixture.records.length'), 0)

    def test_consent_and_busy_and_attribution(self):
        self.fill(); self.page.click('#submit'); self.assertFalse(self.page.evaluate('fixture.isBusy()'))
        self.page.check('#consent'); self.page.click('#submit'); self.assertTrue(self.page.evaluate('fixture.isBusy()'))
        self.page.keyboard.press('Escape'); self.assertTrue(self.page.evaluate("document.querySelector('#enquiry').open"))
        self.page.evaluate('complete(); complete()'); self.assertEqual(self.page.evaluate('fixture.records'), [{'name':'Synthetic User','phone':'9999999999','consent':True,'attribution':'fixture-trusted-partner'}])
        self.assertEqual(self.page.get_by_role('status').inner_text(), 'Request received')

    def test_account_change_discards_pending_and_form(self):
        self.fill(); self.page.check('#consent'); self.page.click('#submit')
        self.page.evaluate('fixture.resetContext(); complete()'); self.assertEqual(self.page.evaluate('fixture.records.length'), 0)
        self.assertFalse(self.page.evaluate("document.querySelector('#enquiry').open")); self.page.click('#enquire')
        self.assertEqual(self.page.get_by_label('Name', exact=True).input_value(), ''); self.assertFalse(self.page.is_checked('#consent'))

if __name__ == '__main__':
    unittest.main(verbosity=2)
