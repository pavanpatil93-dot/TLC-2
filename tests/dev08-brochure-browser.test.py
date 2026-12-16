"""Actual TLC React components, provider and API client; network calls simulated."""
import pathlib, sys, unittest
from playwright.sync_api import sync_playwright
BUNDLE=pathlib.Path(sys.argv.pop(1)).read_text()
class BrowserTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pw=sync_playwright().start()
        cls.browser=cls.pw.chromium.launch(args=['--no-sandbox'])
    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.pw.stop()
    def setUp(self):
        self.page=self.browser.new_page(viewport={'width':390,'height':844})
        self.errors=[]
        self.page.on('pageerror',lambda e:self.errors.append(str(e)))
        self.page.route('**/*',lambda r:r.abort())
        self.page.set_content('<meta name="viewport" content="width=device-width, initial-scale=1"><div id="root"></div>')
        self.page.add_script_tag(content=BUNDLE)
        self.page.locator('#ready').wait_for()
        self.page.get_by_role('button',name='Download brochure',exact=True).wait_for()
    def tearDown(self):
        self.page.close()
        self.assertEqual(self.errors,[])
    def test_guest_signin_continues_once(self):
        self.page.get_by_role('button',name='Download brochure',exact=True).click()
        self.page.wait_for_function("document.querySelector('#modal').textContent==='open'")
        self.assertEqual(self.page.evaluate('fixture.read().posted'),0)
        self.assertTrue(self.page.evaluate("fixture.login('client-a')")['ok'])
        self.page.wait_for_function('fixture.read().downloads===1')
        result=self.page.evaluate('fixture.read()')
        self.assertEqual(result['posted'],1)
        self.assertEqual(result['lastAuth'],'Bearer synthetic-client-a')
        self.assertEqual(result['lastBody'],{'contactConsent':True})
    def test_guest_cancel_does_not_capture(self):
        self.page.get_by_role('button',name='Download brochure',exact=True).click()
        self.page.evaluate('fixture.close()')
        self.page.wait_for_function("document.querySelector('#modal').textContent==='closed'")
        self.assertEqual(self.page.evaluate('fixture.read().posted'),0)
        self.assertTrue(self.page.evaluate("fixture.login('client-a')")['ok'])
        self.page.wait_for_function("fixture.read().account==='client-a'")
        self.assertEqual(self.page.evaluate('fixture.read().posted'),0)
    def test_seven_widths_and_admin_control(self):
        self.assertTrue(self.page.evaluate("fixture.login('super-a')")['ok'])
        self.page.get_by_role('region',name='Brochure administration').wait_for()
        for width in [320,360,390,430,768,1024,1440]:
            self.page.set_viewport_size({'width':width,'height':844})
            self.assertTrue(self.page.get_by_role('button',name='Download brochure',exact=True).is_visible())
            self.assertTrue(self.page.get_by_role('button',name='Enable downloads',exact=True).is_visible())
        self.page.get_by_role('button',name='Enable downloads',exact=True).click()
        self.page.get_by_role('button',name='Disable downloads',exact=True).wait_for()
        self.assertEqual(self.page.evaluate('fixture.read().adminWrites'),1)
if __name__=='__main__':unittest.main(verbosity=2)
