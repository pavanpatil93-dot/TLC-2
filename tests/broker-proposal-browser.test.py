"""Real React proposal dashboard; isolated localhost Vite fixture, synthetic transport only."""
import json
import unittest
from playwright.sync_api import sync_playwright, expect

URL = "http://127.0.0.1:4179/tests/broker-proposal-browser/"
PID = "00000000-0000-4000-8000-000000000001"
EID = "00000000-0000-4000-8000-000000000002"
STAMP = "2026-01-01T00:00:00.000Z"
RECEIPT = {"ok": True, "receipt": {"proposalId": PID, "status": "Prepared for review", "createdAt": STAMP}}

class DashboardTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pw = sync_playwright().start()
        cls.browser = cls.pw.chromium.launch(args=["--no-sandbox"])
    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.pw.stop()
    def setUp(self):
        self.page = self.browser.new_page(viewport={"width":390,"height":844})
        self.errors = []
        self.page.on("pageerror", lambda e: self.errors.append(str(e)))
        self.page.route("**/*", lambda route: route.continue_() if route.request.url.startswith("http://127.0.0.1:4179/") else route.abort())
        self.page.goto(URL)
        expect(self.button("Verify selected pair")).to_be_enabled()
    def tearDown(self):
        self.page.close()
        self.assertEqual(self.errors, [])
    def button(self, name):
        return self.page.get_by_role("button", name=name, exact=True)
    def calls(self):
        return self.page.evaluate("proposalFixture.calls()")
    def count(self,n):
        self.page.wait_for_function("n => proposalFixture.calls().length === n",arg=n)
    def respond(self,i,data,status=200):
        self.page.evaluate("([i,s,d]) => proposalFixture.respond(i,s,d)",[i,status,data])
    def candidate(self,i=0,ttl=120000,rid="req-a",pid="prop-a",code="REQ-1"):
        now=self.page.evaluate("Date.now()")
        self.respond(i,{"ok":True,"candidate":{"requirementId":rid,"propertyId":pid,"requirementCode":code,"propertyCode":"PROP-1","requirementVersion":7,"propertyVersion":9,"observedAt":now,"expiresAt":now+ttl}})
    def verify(self):
        self.button("Verify selected pair").click()
        self.count(1)
        self.candidate()
        expect(self.button("Create for internal review")).to_be_enabled()
    def create(self):
        self.verify()
        self.button("Create for internal review").click()
        self.count(2)
        return json.loads(self.calls()[1]["body"])
    def load(self,i,revision=1,status="Prepared for review",events=None):
        self.respond(i,{"ok":True,"proposal":{"id":PID,"revision":revision,"status":status},"events":events or []})
    def test_create_read_review_refresh(self):
        cmd=self.create()
        self.assertEqual(cmd["expectedRequirementVersion"],7)
        self.assertEqual(cmd["expectedPropertyVersion"],9)
        self.assertEqual(set(cmd),{"operationId","requirementId","propertyId","expectedRequirementVersion","expectedPropertyVersion"})
        self.respond(1,RECEIPT)
        self.button("Load proposal status").click()
        self.count(3);self.load(2)
        self.button("Mark reviewed").click()
        self.count(4)
        self.assertEqual(json.loads(self.calls()[3]["body"]),{"status":"Reviewed","expectedRevision":1})
        event={"id":EID,"proposalId":PID,"revision":2,"previousRevision":1,"fromStatus":"Prepared for review","status":"Reviewed","occurredAt":STAMP}
        self.respond(3,{"ok":True,"event":event})
        expect(self.button("Mark reviewed")).to_have_count(0)
        self.button("Refresh current status").click()
        self.count(5);self.load(4,2,"Reviewed",[event])
        expect(self.page.get_by_text("Prepared for review → Reviewed",exact=True)).to_be_visible()
        expect(self.button("Withdraw")).to_be_enabled()
    def test_mobile_layout_keyboard_and_touch(self):
        for width in [320,390,768,1280]:
            self.page.set_viewport_size({"width":width,"height":844})
            self.assertTrue(self.page.evaluate("document.documentElement.scrollWidth <= innerWidth"))
            for button in self.page.get_by_role("region",name="Proposal management").get_by_role("button").all():
                self.assertGreaterEqual(button.bounding_box()["height"],44)
        self.button("Verify selected pair").focus()
        self.page.keyboard.press("Enter");self.count(1)
        self.candidate()
        expect(self.button("Create for internal review")).to_be_enabled()
        self.page.keyboard.press("Tab")
        expect(self.button("Create for internal review")).to_be_focused()
        self.page.keyboard.press("Enter");self.count(2)
    def test_candidate_expiry(self):
        self.page.clock.install()
        self.button("Verify selected pair").click();self.count(1)
        self.candidate(ttl=1000)
        expect(self.button("Create for internal review")).to_be_enabled()
        self.page.clock.fast_forward(2000)
        expect(self.button("Create for internal review")).to_be_disabled()
        self.assertEqual(len(self.calls()),1)
    def test_pair_change_invalidates_selection(self):
        self.verify()
        self.page.evaluate("proposalFixture.pair('req-b','prop-b')")
        expect(self.button("Create for internal review")).to_be_disabled()
        self.button("Verify selected pair").click();self.count(2)
        self.assertEqual(self.calls()[1]["path"],"/proposal-candidates/req-b/prop-b")
        self.candidate(1,rid="req-b",pid="prop-b",code="REQ-2")
        expect(self.button("Create for internal review")).to_be_enabled()
    def test_switch_account_drops_late_selection(self):
        self.button("Verify selected pair").click();self.count(1)
        self.page.evaluate("proposalFixture.account('staff-b','login-b')")
        expect(self.button("Verify selected pair")).to_be_enabled()
        self.page.wait_for_function("proposalFixture.calls()[0].aborted")
        self.candidate()
        expect(self.button("Create for internal review")).to_be_disabled()
        expect(self.page.get_by_text("REQ-1 · PROP-1",exact=False)).to_have_count(0)
    def test_same_account_new_login_drops_late_receipt(self):
        self.create()
        self.page.evaluate("proposalFixture.account('staff-a','login-new')")
        expect(self.button("Verify selected pair")).to_be_enabled()
        self.page.wait_for_function("proposalFixture.calls()[1].aborted")
        self.respond(1,RECEIPT)
        expect(self.page.get_by_text("Historical creation receipt",exact=True)).to_have_count(0)
        expect(self.page.get_by_text(PID,exact=True)).to_have_count(0)
    def test_permission_revocation_unmounts_pending_history(self):
        self.page.get_by_label("Proposal ID from a confirmed receipt").fill(PID)
        self.button("Load history").click();self.count(1)
        self.page.evaluate("proposalFixture.suspend()")
        expect(self.page.get_by_role("region",name="Proposal management")).to_have_count(0)
        self.page.wait_for_function("proposalFixture.calls()[0].aborted")
        self.load(0)
        expect(self.page.get_by_text("Protected activity history",exact=True)).to_have_count(0)
    def test_lost_response_recovery_read_only(self):
        cmd=self.create();self.page.evaluate("proposalFixture.lose(1)")
        expect(self.button("Check committed receipt")).to_be_enabled()
        self.button("Check committed receipt").click();self.count(3)
        self.assertEqual(self.calls()[2]["method"],"GET")
        self.assertEqual(self.calls()[2]["path"],"/proposal-operations/"+cmd["operationId"])
        self.respond(2,{"ok":False,"code":"NOT_FOUND"},404)
        expect(self.button("Retry identical submission")).to_be_enabled()
        expect(self.button("Create for internal review")).to_be_disabled()
        self.button("Retry identical submission").click();self.count(4)
        self.assertEqual(self.calls()[1]["body"],self.calls()[3]["body"])
        self.respond(3,RECEIPT)
        expect(self.page.get_by_text("Historical creation receipt",exact=True)).to_be_visible()
    def test_recovery_from_new_login_does_not_recreate(self):
        op=self.create()["operationId"];self.page.evaluate("proposalFixture.lose(1)")
        expect(self.button("Check committed receipt")).to_be_enabled()
        self.page.evaluate("proposalFixture.account('staff-a','login-new')")
        self.page.get_by_label("Original operation recovery ID (same authorized account)").fill(op)
        self.button("Look up committed receipt").click();self.count(3)
        self.respond(2,RECEIPT)
        expect(self.page.get_by_text("Historical creation receipt",exact=True)).to_be_visible()
        self.assertEqual([c["method"] for c in self.calls()],["GET","POST","GET"])
    def test_conflict_requires_reload(self):
        self.page.get_by_label("Proposal ID from a confirmed receipt").fill(PID)
        self.button("Load history").click();self.count(1);self.load(0)
        self.button("Reject").click();self.count(2)
        self.respond(1,{"ok":False,"code":"STALE_REVISION"},409)
        expect(self.button("Reject")).to_have_count(0)
        expect(self.page.get_by_role("status")).to_contain_text("STALE_REVISION")
        self.button("Refresh current status").click();self.count(3)
        self.assertEqual(self.calls()[2]["method"],"GET")
    def test_long_reference_does_not_overflow_mobile(self):
        self.page.set_viewport_size({"width":320,"height":800})
        self.button("Verify selected pair").click();self.count(1)
        self.candidate(code="R"*128)
        expect(self.button("Create for internal review")).to_be_enabled()
        self.assertTrue(self.page.evaluate("document.documentElement.scrollWidth <= innerWidth"))

if __name__ == "__main__":
    unittest.main(verbosity=2)
