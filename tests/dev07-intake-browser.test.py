"""Real intake screen and session client, synthetic HTTP only."""
import pathlib,sys,unittest
from playwright.sync_api import sync_playwright
BUNDLE=pathlib.Path(sys.argv.pop(1)).read_text()
CSS=pathlib.Path(sys.argv.pop(1)).read_text()
class IntakeBrowser(unittest.TestCase):
 @classmethod
 def setUpClass(cls):
  cls.pw=sync_playwright().start()
  cls.browser=cls.pw.chromium.launch(args=['--no-sandbox'])
 @classmethod
 def tearDownClass(cls):
  cls.browser.close()
  cls.pw.stop()
 def exercise(self,width):
  page=self.browser.new_page(viewport={'width':width,'height':850})
  errors=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  page.route('**/*',lambda r:r.abort())
  page.set_content('<meta name="viewport" content="width=device-width, initial-scale=1"><div id="root"></div>')
  page.add_style_tag(content=CSS)
  page.add_script_tag(content=BUNDLE)
  page.get_by_role('button',name='Sign in to continue').wait_for()
  self.assertTrue(page.evaluate("fixture.login('owner-a')")['ok'])
  page.get_by_label('Paste WhatsApp details or a note').fill('Office for lease')
  page.get_by_role('button',name='Extract & review details').click()
  page.get_by_label('What is the exact unit number?').fill('101')
  self.assertLessEqual(page.evaluate('document.documentElement.scrollWidth'),width+1)
  page.get_by_role('button',name='Save review draft').click()
  page.get_by_text('Review saved as an encrypted draft only.',exact=False).wait_for()
  self.assertEqual(page.get_by_label('What is the exact unit number?').count(),0)
  self.assertLessEqual(page.evaluate('document.documentElement.scrollWidth'),width+1)
  page.evaluate('fixture.logout()')
  page.get_by_role('button',name='Sign in to continue').wait_for()
  page.close()
  self.assertEqual(errors,[])
 def test_width_320(self):self.exercise(320)
 def test_width_390(self):self.exercise(390)
 def test_width_768(self):self.exercise(768)
 def test_width_1280(self):self.exercise(1280)
if __name__=='__main__':unittest.main(verbosity=2)
