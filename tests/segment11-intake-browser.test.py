"""Actual mounted Chromium tests with synthetic transport, no production credentials."""
import subprocess,time,urllib.request,unittest
from playwright.sync_api import sync_playwright,expect
URL='http://127.0.0.1:41784/tests/fixtures/segment11-intake-browser.html'
class IntakeBrowser(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server=subprocess.Popen(['node','node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','41784','--strictPort'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        try:
            for _ in range(100):
                if cls.server.poll() is not None: raise RuntimeError('Vite exited')
                try:
                    with urllib.request.urlopen(URL,timeout=1) as r:
                        if r.status==200: break
                except OSError: time.sleep(.2)
            else: raise RuntimeError('Vite unavailable')
            cls.pw=sync_playwright().start()
            cls.browser=cls.pw.chromium.launch(args=['--no-sandbox'])
        except BaseException:
            cls.server.terminate();cls.server.wait(timeout=10);raise
    @classmethod
    def tearDownClass(cls):
        cls.browser.close();cls.pw.stop();cls.server.terminate();cls.server.wait(timeout=10)
    def setUp(self):
        self.page=self.browser.new_page(viewport={'width':390,'height':844})
        self.errors=[];self.page.on('pageerror',lambda e:self.errors.append(str(e)))
        self.page.goto(URL)
        self.pending('load')
    def tearDown(self):
        self.page.close();self.assertEqual(self.errors,[])
    def pending(self,kind):
        self.page.wait_for_function("(kind)=>window.intakeFixture&&intakeFixture.pending().some(p=>p.kind===kind&&!p.aborted)",arg=kind)
        return [p for p in self.page.evaluate('intakeFixture.pending()') if p['kind']==kind and not p['aborted']][-1]['id']
    def complete(self,i,label='Sample Park'):
        self.assertTrue(self.page.evaluate('([i,label])=>intakeFixture.complete(i,label)',[i,label]))
    def test_strict_mode_obsolete_load_ignored(self):
        current=self.pending('load')
        for p in self.page.evaluate('intakeFixture.pending()'):
            if p['aborted']: self.complete(p['id'],'Obsolete Park')
        self.complete(current,'Current Park')
        expect(self.page.get_by_text('Current Park',exact=True)).to_be_visible()
        expect(self.page.get_by_text('Obsolete Park',exact=True)).to_have_count(0)
    def test_account_switch_clears_old_data_and_delayed_load(self):
        old=self.pending('load')
        self.page.get_by_role('button',name='Switch account').click()
        new=self.pending('load')
        self.complete(old,'Private Old Park');self.complete(new,'New Account Park')
        expect(self.page.get_by_text('New Account Park',exact=True)).to_be_visible()
        expect(self.page.get_by_text('Private Old Park',exact=True)).to_have_count(0)
    def test_logout_during_save_ignores_late_receipt(self):
        self.complete(self.pending('load'),'Private Park')
        self.page.get_by_role('button',name='Save private draft').click()
        save=self.pending('save')
        self.page.get_by_role('button',name='Logout').click()
        self.complete(save)
        expect(self.page.get_by_text('Sign in to review a private property draft.')).to_be_visible()
        expect(self.page.get_by_text('Private Park',exact=True)).to_have_count(0)
        expect(self.page.get_by_text('Private draft saved for review.')).to_have_count(0)
    def test_new_session_and_source_clear_visible_review(self):
        self.complete(self.pending('load'),'First Park')
        expect(self.page.get_by_text('First Park',exact=True)).to_be_visible()
        self.page.get_by_role('button',name='New session').click()
        expect(self.page.get_by_text('First Park',exact=True)).to_have_count(0)
        old=self.pending('load')
        self.page.get_by_role('button',name='Switch source').click()
        self.complete(old,'Stale Park');self.complete(self.pending('load'),'Second Park')
        expect(self.page.get_by_text('Second Park',exact=True)).to_be_visible()
        expect(self.page.get_by_text('Stale Park',exact=True)).to_have_count(0)
    def test_save_receipt_disables_repeat_action(self):
        self.complete(self.pending('load'))
        button=self.page.get_by_role('button',name='Save private draft')
        button.click()
        self.complete(self.pending('save'))
        expect(self.page.get_by_text('Private draft saved for review.')).to_be_visible()
        expect(self.page.get_by_role('button',name='Saving…')).to_be_disabled()
        self.assertEqual(len([p for p in self.page.evaluate('intakeFixture.pending()') if p['kind']=='save']),1)
if __name__=='__main__':unittest.main(verbosity=2)
