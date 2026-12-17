"""Real TLC provider + real API client; all HTTP responses synthetic and no network."""
import pathlib, sys, unittest
from playwright.sync_api import sync_playwright
BUNDLE = pathlib.Path(sys.argv.pop(1)).read_text()

class StoreSessionTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pw = sync_playwright().start()
        cls.browser = cls.pw.chromium.launch(args=['--no-sandbox'])
    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.pw.stop()
    def setUp(self):
        self.page = self.browser.new_page()
        self.errors = []
        self.page.on('pageerror', lambda e: self.errors.append(str(e)))
        self.page.route('**/*', lambda r: r.abort())
        self.page.set_content('<div id="root"></div>')
        self.page.add_script_tag(content=BUNDLE)
        self.page.locator('#ready').wait_for()
        self.page.wait_for_function("fixture.count('GET /api/projects')>=1")
    def tearDown(self):
        self.page.close()
        self.assertEqual(self.errors, [])
    def js(self, expression, arg=None):
        return self.page.evaluate(expression, arg)
    def wait(self, expression, arg=None):
        self.page.wait_for_function(expression, arg=arg)
    def login(self, id):
        result=self.js("id=>fixture.login(id)",id)
        self.assertTrue(result['ok'])
        self.wait("id=>fixture.read().account===id",id)
    def hold(self,key):
        return self.js("key=>fixture.hold(key)",key)
    def pending(self,index):
        self.wait("i=>fixture.pending(i)",index)
    def complete(self,index,body,status=200):
        self.js("([i,b,s])=>fixture.complete(i,b,s)",[index,body,status])
    def result(self,id):
        self.wait("id=>fixture.result(id)!==null",id)
        return self.js("id=>fixture.result(id)",id)
    def read(self):
        return self.js("fixture.read()")
    def test_old_editor_cannot_submit_after_account_change(self):
        self.login('staff-a')
        self.js("fixture.rememberEditor()")
        self.login('staff-b')
        self.js("fixture.edit('old', true)")
        self.assertEqual(self.result('old'), {'saved': False})
        self.assertEqual(self.js("fixture.count('PATCH /api/properties/fixture-unit')"), 0)

    def test_delayed_save_does_not_enter_new_account(self):
        self.login('staff-a')
        index = self.hold('PATCH /api/properties/fixture-unit')
        self.js("fixture.edit('delayed')")
        self.pending(index)
        self.login('staff-b')
        self.complete(index, {'ok': True, 'item': {'id':'fixture-unit', 'portfolio':'Commercial', 'approvalStatus':'Draft'}})
        self.assertEqual(self.result('delayed'), {'saved': False})
        self.assertNotIn('fixture-unit', self.js("fixture.propertyIds()"))

    def test_current_editor_receives_confirmed_save(self):
        self.login('staff-a')
        index = self.hold('PATCH /api/properties/fixture-unit')
        self.js("fixture.edit('current')")
        self.pending(index)
        self.complete(index, {'ok': True, 'item': {'id':'fixture-unit', 'portfolio':'Commercial', 'projectName':'Synthetic Project', 'approvalStatus':'Draft'}})
        self.assertEqual(self.result('current'), {'saved': True})
        self.wait("fixture.propertyIds().includes('fixture-unit')")

    def test_authenticated_share_response_after_account_switch_silent(self):
        self.login('a')
        i=self.hold('POST /api/enquiries/public')
        self.js("fixture.public('old')")
        self.pending(i)
        self.login('b')
        self.complete(i,{'ok':True,'enquiryId':'OLD'},201)
        self.assertFalse(self.result('old')['ok'])
        self.assertNotIn('OLD',self.read()['enquiries'])
        self.assertFalse(any('Advisory Desk' in t or 'Unable to submit enquiry' in t for t in self.read()['toasts']))
    def test_authenticated_a_b_a_no_old_write_or_notification(self):
        self.login('a')
        i=self.hold('POST /api/enquiries')
        self.js("fixture.auth('old')")
        self.pending(i)
        self.login('b')
        self.login('a')
        self.complete(i,{'ok':True,'enquiry':{'id':'OLD'}},201)
        self.assertFalse(self.result('old')['ok'])
        self.assertNotIn('OLD',self.read()['enquiries'])
        self.assertFalse(any('Site visit request submitted' in t or 'Unable to save enquiry' in t for t in self.read()['toasts']))
        self.js("fixture.auth('current')")
        self.assertTrue(self.result('current')['ok'])
        self.wait("fixture.read().enquiries.includes('CURRENT-AUTH')")
    def test_staff_nested_refresh_after_logout_discarded(self):
        self.login('staff-a')
        summary=self.hold('GET /api/admin/dashboard-summary')
        enquiries=self.hold('GET /api/enquiries')
        self.js("fixture.public('current')")
        self.pending(summary)
        self.pending(enquiries)
        self.assertTrue(self.result('current')['ok'])
        self.js("fixture.logout()")
        self.wait("fixture.read().account==='GUEST'")
        self.complete(summary,{'ok':True,'stats':{},'projectsSource':'OLD-SUMMARY','masterSheetSync':None})
        self.complete(enquiries,{'ok':True,'items':[{'id':'OLD'}]})
        self.page.wait_for_timeout(100)
        self.assertNotIn('OLD',self.read()['enquiries'])
        self.assertIsNone(self.read()['summary'])
    def test_retained_guest_callback_cannot_dispatch_as_authenticated_account(self):
        self.js("fixture.retain()")
        self.login('a')
        before=self.js("fixture.count('POST /api/enquiries/public')")
        self.js("fixture.retained('old')")
        self.assertFalse(self.result('old')['ok'])
        self.assertEqual(self.js("fixture.count('POST /api/enquiries/public')"),before)
    def test_guest_cannot_submit_either_enquiry_route(self):
        before_public=self.js("fixture.count('POST /api/enquiries/public')")
        before_auth=self.js("fixture.count('POST /api/enquiries')")
        self.js("fixture.public('guest-public')")
        self.js("fixture.auth('guest-auth')")
        self.assertFalse(self.result('guest-public')['ok'])
        self.assertFalse(self.result('guest-auth')['ok'])
        self.assertEqual(self.js("fixture.count('POST /api/enquiries/public')"),before_public)
        self.assertEqual(self.js("fixture.count('POST /api/enquiries')"),before_auth)
        self.assertEqual(self.read()['enquiries'],[])

    def test_current_authenticated_share_success_not_suppressed(self):
        self.login('a')
        self.js("fixture.public('current')")
        self.assertTrue(self.result('current')['ok'])
        self.wait("fixture.read().toasts.some(t=>t.includes('Advisory Desk'))")

    def test_stale_status_update_after_switch_does_not_notify(self):
        self.login('staff-a')
        i=self.hold('PATCH /api/enquiries/OLD')
        self.js("fixture.status('old')")
        self.pending(i)
        self.login('staff-b')
        self.complete(i,{'ok':True,'enquiry':{'id':'OLD','status':'In Progress'}})
        self.result('old')
        self.assertFalse(any('Enquiry status updated' in t or 'Unable to update enquiry status' in t for t in self.read()['toasts']))

    def test_selection_reset_on_account_switch_and_logout(self):
        self.login('a')
        self.js("fixture.select('synthetic-a')")
        self.wait("fixture.read().shortlist.includes('synthetic-a') && fixture.read().compare.includes('synthetic-a')")
        self.login('b')
        self.assertEqual(self.read()['shortlist'], [])
        self.assertEqual(self.read()['compare'], [])
        self.js("fixture.select('synthetic-b')")
        self.wait("fixture.read().shortlist.includes('synthetic-b')")
        self.js("fixture.logout()")
        self.wait("fixture.read().account==='GUEST'")
        self.assertEqual(self.read()['shortlist'], [])
        self.assertEqual(self.read()['compare'], [])

if __name__ == '__main__':
    unittest.main(verbosity=2)
