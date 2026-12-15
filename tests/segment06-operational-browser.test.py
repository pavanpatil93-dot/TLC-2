"""Mounted React browser regression against isolated Vite fixture; no real API/account."""
import os
import subprocess
import time
import urllib.request
import unittest
from playwright.sync_api import sync_playwright, expect

URL='http://127.0.0.1:41783/tests/fixtures/segment06-operational-browser.html'

class OperationalDashboardBrowser(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server=subprocess.Popen(['node','node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','41783','--strictPort'],
                                    stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        try:
            for _ in range(100):
                if cls.server.poll() is not None: raise RuntimeError('Vite exited')
                try:
                    with urllib.request.urlopen(URL,timeout=1) as response:
                        if response.status==200: break
                except OSError: time.sleep(.2)
            else: raise RuntimeError('Vite fixture unavailable')
            cls.pw=sync_playwright().start()
            cls.browser=cls.pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox'])
        except BaseException:
            cls.server.terminate();cls.server.wait(timeout=10);raise

    @classmethod
    def tearDownClass(cls):
        cls.browser.close();cls.pw.stop();cls.server.terminate();cls.server.wait(timeout=10)

    def setUp(self):
        self.page=self.browser.new_page(viewport={'width':390,'height':844})
        self.errors=[]
        self.page.on('pageerror',lambda e:self.errors.append(str(e)))
        self.page.goto(URL)
        expect(self.page.get_by_role('heading',name='Daily Operational Action Centre')).to_be_visible()
        self.pending()

    def tearDown(self):
        self.page.close();self.assertEqual(self.errors,[])

    def pending(self):
        self.page.wait_for_function("window.operationalFixture && operationalFixture.pending().some(p=>!p.aborted)")
        rows=self.page.evaluate('operationalFixture.pending()')
        active=[p for p in rows if not p['aborted']]
        self.assertEqual(len(active),1)
        self.assertEqual(active[0]['cache'],'no-store')
        return active[0]['id']

    def complete(self,ident,kind='empty'):
        self.assertTrue(self.page.evaluate('([id,kind])=>operationalFixture.complete(id,kind)',[ident,kind]))

    def change(self,mode):
        self.page.evaluate('(mode)=>operationalFixture.change(mode)',mode)

    def ready(self,kind='empty'):
        self.complete(self.pending(),kind)
        expect(self.page.get_by_role('heading',name='Inventory snapshot')).to_be_visible()

    def no_finance(self):
        expect(self.page.get_by_text('₹1,234.56',exact=False)).to_have_count(0)
        self.assertNotIn('invoice-fixture',self.page.locator('body').inner_text())

    def test_initial_loading_and_strict_mode_obsolete_request(self):
        expect(self.page.get_by_text('Loading operational data…')).to_be_visible()
        active=self.pending()
        aborted=[p for p in self.page.evaluate('operationalFixture.pending()') if p['aborted']]
        self.assertGreaterEqual(len(aborted),1)
        self.complete(active,'empty')
        expect(self.page.get_by_text('No actions in the observed sources.')).to_be_visible()
        for p in aborted:self.complete(p['id'],'finance')
        self.no_finance()

    def test_delayed_admin_response_after_manager_switch(self):
        old=self.pending();self.change('manager');new=self.pending();self.assertNotEqual(old,new)
        self.complete(new,'finance')
        expect(self.page.get_by_text('Financial access restricted.')).to_be_visible()
        self.complete(old,'finance');self.no_finance()
        expect(self.page.get_by_text('Financial access restricted.')).to_be_visible()

    def test_loaded_finance_cleared_on_logout_and_late_refresh(self):
        self.ready('finance')
        expect(self.page.get_by_text('₹1,234.56',exact=False).first).to_be_visible()
        self.page.get_by_role('button',name='Refresh').click()
        old=self.pending();self.change('logout')
        expect(self.page.get_by_role('alert')).to_contain_text('Operational access unavailable')
        self.complete(old,'finance');self.no_finance()
        expect(self.page.get_by_role('heading',name='Inventory snapshot')).to_have_count(0)

    def test_permission_downgrade_removes_loaded_data(self):
        self.ready('finance');self.change('readonly')
        expect(self.page.get_by_role('alert')).to_contain_text('Operational access unavailable')
        self.no_finance()
        expect(self.page.get_by_role('button',name='Refresh')).to_have_count(0)

    def test_same_account_new_generation_clears_and_reloads(self):
        self.ready('finance');self.change('same')
        expect(self.page.get_by_text('Loading operational data…')).to_be_visible();self.no_finance()
        self.complete(self.pending(),'empty')
        expect(self.page.get_by_text('No actions in the observed sources.')).to_be_visible()
        self.no_finance()

    def test_partial_and_failure_states_never_reuse_previous_totals(self):
        self.ready('finance')
        self.page.get_by_role('button',name='Refresh').click();self.complete(self.pending(),'partial')
        expect(self.page.get_by_text('Reconciled financial totals unavailable.')).to_be_visible()
        expect(self.page.get_by_text('Source unavailable',exact=True)).to_be_visible();self.no_finance()
        for kind,message in [('unavailable','Operational sources unavailable'),('malformed','Could not validate operational data'),('denied','Operational access unavailable')]:
            self.page.get_by_role('button',name='Refresh').click();self.complete(self.pending(),kind)
            expect(self.page.get_by_role('alert')).to_contain_text(message);self.no_finance()
            expect(self.page.get_by_role('heading',name='Inventory snapshot')).to_have_count(0)

    def test_responsive_real_tailwind_layout_and_keyboard_action(self):
        self.ready('many')
        for width in (320,390,768,1280):
            self.page.set_viewport_size({'width':width,'height':844})
            self.assertTrue(self.page.evaluate('document.documentElement.scrollWidth <= window.innerWidth'))
            card=self.page.get_by_text('Commercial inventory',exact=True).locator('..')
            box=card.bounding_box();self.assertGreaterEqual(box['x'],0);self.assertLessEqual(box['x']+box['width'],width+1)
        self.page.set_viewport_size({'width':390,'height':844})
        self.page.get_by_role('button',name='Refresh').focus()
        self.page.keyboard.press('Tab')
        self.assertIn('Open action',self.page.evaluate('document.activeElement.textContent'))
        self.page.keyboard.press('Enter')
        self.assertEqual(self.page.evaluate('operationalFixture.opened()'),[{'category':'receivable','recordId':'invoice-fixture'}])
        self.page.get_by_role('button',name='Show more actions').focus();self.page.keyboard.press('Enter')
        expect(self.page.get_by_text('Showing 25 of 25 available actions.')).to_be_visible()
        expect(self.page.get_by_role('button',name='Show more actions')).to_have_count(0)
        self.assertEqual(self.page.evaluate('document.activeElement.tagName'),'LI')
        self.assertEqual(self.page.evaluate('Array.from(document.activeElement.parentElement.children).indexOf(document.activeElement)'),20)
        self.assertNotIn('PRIVATE_',self.page.locator('body').inner_text())

if __name__=='__main__':
    unittest.main(verbosity=2)
