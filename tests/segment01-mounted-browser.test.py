"""Mount actual AppShell and StickyEnquiryBookingRail with an isolated synthetic store.
No TLC endpoint, real account, or real enquiry is accessed.
"""
import pathlib
import sys
import unittest
from playwright.sync_api import sync_playwright
BUNDLE = pathlib.Path(sys.argv.pop(1)).read_text()
CSS = pathlib.Path(sys.argv.pop(1)).read_text()

class MountedTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pw = sync_playwright().start()
        cls.browser = cls.pw.chromium.launch(args=['--no-sandbox'])
    @classmethod
    def tearDownClass(cls):
        cls.browser.close(); cls.pw.stop()
    def setUp(self):
        self.page = self.browser.new_page(viewport={'width':390,'height':844})
        self.errors = []
        self.page.on('pageerror', lambda e: self.errors.append(str(e)))
        self.page.route('**/*',lambda route: route.abort())
        self.page.route('https://localhost/fixture',lambda route: route.fulfill(status=200,content_type='text/html',body='<div id="root"></div>'))
        self.page.goto('https://localhost/fixture')
        self.page.add_style_tag(content=CSS)
        self.page.add_script_tag(content=BUNDLE)
        self.page.get_by_role('button',name='Open menu',exact=True).wait_for()
    def tearDown(self):
        self.page.close(); self.assertEqual(self.errors,[])
    def drawer(self):
        return self.page.get_by_role('dialog',name='Navigation menu')
    def menu(self):
        return self.page.get_by_role('button',name='Open menu',exact=True)
    def account(self,id,role):
        self.page.evaluate("([id,role]) => fixture.account(id,roles[role])",[id,role])
    def name(self):
        return self.page.get_by_label('Full Name *',exact=True)
    def phone(self):
        return self.page.get_by_label('10-Digit Mobile / WhatsApp *',exact=True)
    def consent(self):
        return self.page.get_by_role('checkbox',name='I agree that TLC may use my contact details',exact=False)
    def submit(self):
        return self.page.get_by_role('button',name='Request Guided Site Visit',exact=True)
    def fill(self,name):
        self.name().fill(name); self.phone().fill('9999999999'); self.consent().check()
    def test_drawer_focus_escape_and_pwa(self):
        self.menu().click(); self.drawer().wait_for()
        self.assertEqual(self.page.evaluate("document.activeElement.getAttribute('aria-label')"),'Close navigation menu')
        self.drawer().get_by_role('button',name='Install TLC App').wait_for()
        self.assertEqual(self.page.evaluate('document.body.style.overflow'),'hidden')
        self.page.keyboard.press('Escape'); self.drawer().wait_for(state='detached')
        self.assertEqual(self.page.evaluate('document.body.style.overflow'),'')
        self.assertEqual(self.page.evaluate("document.activeElement.getAttribute('aria-label')"),'Open menu')
    def test_auth_handoff_closes_native_top_layer(self):
        self.menu().click(); self.drawer().get_by_role('button',name='Sign In',exact=True).click()
        self.drawer().wait_for(state='detached')
        self.page.get_by_role('heading',name='Welcome to TLC',exact=True).wait_for()
        self.assertEqual(self.page.evaluate('fixture.authEvents()'),[{'mode':'signin','openDialogs':0}])
        email = self.page.get_by_placeholder('name@company.in',exact=True)
        email.click(); email.fill('synthetic@example.invalid')
        self.assertEqual(email.input_value(),'synthetic@example.invalid')
        self.page.get_by_role('button',name='Close sign in dialog').click()
        email.wait_for(state='detached')
        self.assertEqual(self.page.evaluate('document.body.style.overflow'),'')
    def test_public_desktop_menu_and_staff_breakpoint(self):
        self.menu().click(); self.page.set_viewport_size({'width':1280,'height':800})
        self.assertTrue(self.drawer().is_visible()); self.page.keyboard.press('Escape')
        self.drawer().wait_for(state='detached')
        self.page.set_viewport_size({'width':390,'height':844}); self.account('staff','SUPER_ADMIN')
        self.menu().click(); self.page.set_viewport_size({'width':1280,'height':800})
        self.drawer().wait_for(state='detached')
        self.assertEqual(self.page.evaluate('document.body.style.overflow'),'')
        self.assertEqual(self.page.evaluate('document.activeElement.tagName'),'MAIN')
    def test_account_and_route_reset(self):
        self.assertEqual(self.name().count(),0)
        self.account('A','CLIENT')
        self.name().wait_for(); self.assertEqual(self.name().input_value(),'Synthetic A'); self.assertFalse(self.consent().is_checked())
        self.name().fill('Private A draft'); self.account('B','CLIENT')
        self.assertEqual(self.name().input_value(),'Synthetic B')
        self.page.evaluate("fixture.route('projects')")
        self.assertEqual(self.name().input_value(),'Synthetic B'); self.assertFalse(self.consent().is_checked())
        self.account('guest','GUEST')
        self.page.get_by_role('button',name='Sign in to continue',exact=True).wait_for()
        self.assertEqual(self.name().count(),0); self.assertEqual(self.phone().count(),0)
    def test_stale_completion_and_duplicate_guard(self):
        self.account('A','CLIENT'); self.fill('Synthetic A')
        self.page.evaluate("() => {const f=document.querySelector('form');f.requestSubmit();f.requestSubmit();}")
        self.page.wait_for_function('fixture.calls().length===1')
        self.account('B','CLIENT'); self.fill('Synthetic B'); self.submit().click()
        self.page.wait_for_function('fixture.calls().length===2')
        self.page.evaluate('fixture.complete(0)')
        self.assertEqual(self.page.evaluate('fixture.leads().length'),0)
        self.assertTrue(self.page.get_by_role('button',name='Submitting...').is_disabled())
        self.page.evaluate('fixture.complete(1)')
        self.page.get_by_text('Site Visit request received (SYNTH-1)',exact=True).wait_for()
        self.assertEqual(self.page.evaluate('fixture.leads().length'),0)
        self.assertEqual(self.page.evaluate('fixture.calls()[1].payload.requesterId'),'B')
    def test_consent_label_mode_and_authenticated_share_payload(self):
        self.account('A','CLIENT')
        self.page.evaluate('fixture.referral(true)')
        self.name().fill('Synthetic A'); self.phone().fill('9999999999')
        self.assertTrue(self.submit().is_disabled())
        self.consent().check()
        self.page.get_by_role('button',name='Commercial Enquiry',exact=True).click()
        self.assertEqual(self.page.get_by_role('button',name='Commercial Enquiry',exact=True).get_attribute('aria-pressed'),'true')
        self.page.get_by_role('button',name='Submit Commercial Enquiry').click()
        self.page.wait_for_function('fixture.calls().length===1')
        payload=self.page.evaluate('fixture.calls()[0]')
        self.assertEqual(payload['kind'],'public'); self.assertTrue(payload['payload']['contactConsent'])
        self.assertNotIn('refToken',payload['payload'])
        self.page.evaluate('fixture.complete(0)')
        self.page.get_by_text('Property Enquiry request received (SYNTH-0)',exact=True).wait_for()

    def test_drawer_navigation_focuses_main(self):
        self.menu().click()
        self.drawer().get_by_role('button',name='Projects',exact=True).click()
        self.drawer().wait_for(state='detached')
        self.assertEqual(self.page.evaluate('document.activeElement.tagName'),'MAIN')
        self.assertEqual(self.page.evaluate('document.body.style.overflow'),'')
    def test_guest_signin_required_and_no_dispatch(self):
        self.assertEqual(self.name().count(),0)
        self.assertEqual(self.page.evaluate('fixture.calls().length'),0)
        self.page.get_by_role('button',name='Sign in to continue',exact=True).click()
        self.page.get_by_role('heading',name='Welcome to TLC',exact=True).wait_for()
        self.assertEqual(self.page.evaluate('fixture.calls().length'),0)
        self.account('A','CLIENT')
        self.fill('Synthetic A')
        self.submit().click()
        self.page.wait_for_function('fixture.calls().length===1')
        self.page.evaluate('fixture.complete(0)')
        self.page.get_by_text('Site Visit request received (SYNTH-0)',exact=True).wait_for()
        self.assertEqual(self.page.evaluate('fixture.leads().length'),0)
    def test_same_account_return_invalidates_prior_request(self):
        self.account('A','CLIENT'); self.fill('Synthetic A'); self.submit().click()
        self.page.wait_for_function('fixture.calls().length===1')
        self.account('B','CLIENT'); self.account('A','CLIENT')
        self.assertFalse(self.consent().is_checked())
        self.fill('New A Draft'); self.submit().click()
        self.page.wait_for_function('fixture.calls().length===2')
        self.page.evaluate('fixture.complete(0)')
        self.assertTrue(self.page.get_by_role('button',name='Submitting...').is_disabled())
        self.assertEqual(self.page.evaluate('fixture.leads().length'),0)
        self.page.evaluate('fixture.complete(1)')
        self.page.get_by_text('Site Visit request received (SYNTH-1)',exact=True).wait_for()
        self.assertEqual(self.page.evaluate('fixture.leads().length'),0)
    def test_receipt_does_not_assert_unverified_partner_attribution(self):
        self.account('A','CLIENT')
        self.fill('Synthetic Guest'); self.submit().click()
        self.page.wait_for_function('fixture.calls().length===1')
        self.page.evaluate('fixture.complete(0)')
        self.page.get_by_text('Site Visit request received (SYNTH-0)',exact=True).wait_for()
        self.assertEqual(self.page.get_by_text('Attributed to Partner',exact=False).count(),0)

    def open_auth_from_drawer(self):
        self.menu().click()
        self.drawer().get_by_role('button',name='Sign In',exact=True).click()
        self.drawer().wait_for(state='detached')
        dialog = self.page.get_by_role('dialog',name='Welcome to TLC',exact=True)
        dialog.wait_for()
        return dialog

    def test_auth_dialog_initial_focus_and_containment(self):
        dialog = self.open_auth_from_drawer()
        self.assertEqual(self.page.evaluate("document.activeElement.getAttribute('aria-label')"),'Close sign in dialog')
        for key in ['Tab'] * 14 + ['Shift+Tab'] * 14:
            self.page.keyboard.press(key)
            self.assertTrue(self.page.evaluate("document.activeElement === document.body || !!document.activeElement.closest('dialog[open]')"))
        self.page.evaluate("document.querySelector('[aria-label=\"Open menu\"]').focus()")
        self.assertNotEqual(self.page.evaluate("document.activeElement.getAttribute('aria-label')"),'Open menu')
        self.assertTrue(dialog.is_visible())
        self.assertEqual(self.page.evaluate('document.documentElement.style.overflow'),'hidden')
        self.page.keyboard.press('Escape')
        dialog.wait_for(state='detached')
        self.assertEqual(self.page.evaluate("document.activeElement.getAttribute('aria-label')"),'Open menu')
        self.assertEqual(self.page.evaluate('document.documentElement.style.overflow'),'')
        self.assertEqual(self.page.evaluate('document.body.style.overflow'),'')

    def test_auth_backdrop_and_inner_click(self):
        dialog = self.open_auth_from_drawer()
        self.page.get_by_placeholder('name@company.in',exact=True).click()
        self.assertTrue(dialog.is_visible())
        self.page.mouse.click(1,1)
        dialog.wait_for(state='detached')
        self.assertEqual(self.page.evaluate('document.documentElement.style.overflow'),'')
        self.assertEqual(self.page.evaluate("document.activeElement.getAttribute('aria-label')"),'Open menu')

    def test_auth_programmatic_close_restores_root_style(self):
        self.page.evaluate("document.documentElement.style.overflow = 'auto'")
        dialog = self.open_auth_from_drawer()
        self.page.evaluate('fixture.closeAuth()')
        dialog.wait_for(state='detached')
        self.assertEqual(self.page.evaluate('document.documentElement.style.overflow'),'auto')
        self.assertEqual(self.page.evaluate('document.body.style.overflow'),'')

    def test_auth_dialog_responsive_bounds(self):
        for width in (320,360,390,430,768,1024,1440):
            self.page.set_viewport_size({'width':width,'height':844})
            dialog = self.open_auth_from_drawer()
            box = dialog.bounding_box()
            self.assertGreaterEqual(box['x'],0)
            self.assertLessEqual(box['x']+box['width'],width+1)
            self.assertGreaterEqual(box['y'],0)
            self.assertLessEqual(box['y']+box['height'],845)
            dialog.get_by_role('button',name='Close sign in dialog').click()
            dialog.wait_for(state='detached')

    def test_mobile_navigation_role_matrix(self):
        for role, expected in [('GUEST',['Home','Explore','Shorts','Saved','Account']),
                               ('CLIENT',['Home','Explore','Shorts','Saved','Enquiries']),
                               ('BROKER',['Home','Explore','Shorts','Inventory','Enquiries']),
                               ('OWNER',['Home','Explore','Shorts','My Properties','Enquiries']),
                               ('DEVELOPER',['Home','Projects','Shorts','Listings','Enquiries']),
                               ('SUPER_ADMIN',['Home','Inventory','Enquiries','Review','Dashboard'])]:
            self.account('synthetic-'+role,role)
            for width in (320,360,390,430,768,1024,1440):
                with self.subTest(role=role,width=width):
                    self.page.set_viewport_size({'width':width,'height':844})
                    nav=self.page.get_by_role('navigation',name='Mobile navigation')
                    if width < 1024:
                        nav.wait_for(state='visible')
                        self.assertEqual(nav.get_by_role('button').all_inner_texts(),expected)
                        for button in nav.get_by_role('button').all():
                            self.assertGreaterEqual(button.bounding_box()['height'],44)
                    else:
                        nav.wait_for(state='hidden')
                    self.assertLessEqual(self.page.evaluate('document.documentElement.scrollWidth'),width+1)

    def test_auth_reopen_clears_email_and_password(self):
        dialog = self.open_auth_from_drawer()
        dialog.get_by_placeholder('name@company.in',exact=True).fill('draft@example.invalid')
        dialog.get_by_role('button',name='Continue with email',exact=True).click()
        dialog = self.page.get_by_role('dialog',name='Enter your password',exact=True)
        dialog.get_by_placeholder('Enter your password',exact=True).fill('synthetic-password')
        dialog.get_by_role('button',name='Close sign in dialog').click()
        dialog.wait_for(state='detached')
        dialog = self.open_auth_from_drawer()
        self.assertEqual(dialog.get_by_placeholder('name@company.in',exact=True).input_value(),'')
        dialog.get_by_placeholder('name@company.in',exact=True).fill('draft@example.invalid')
        dialog.get_by_role('button',name='Continue with email',exact=True).click()
        dialog = self.page.get_by_role('dialog',name='Enter your password',exact=True)
        self.assertEqual(dialog.get_by_placeholder('Enter your password',exact=True).input_value(),'')
        self.assertEqual(self.page.evaluate('fixture.loginCount()'),0)

    def test_pending_login_reopen_keeps_busy_and_drops_old_feedback(self):
        dialog = self.open_auth_from_drawer()
        dialog.get_by_placeholder('name@company.in',exact=True).fill('draft@example.invalid')
        dialog.get_by_role('button',name='Continue with email',exact=True).click()
        dialog = self.page.get_by_role('dialog',name='Enter your password',exact=True)
        dialog.get_by_placeholder('Enter your password',exact=True).fill('synthetic-password')
        dialog.locator('form button[type=submit]').click()
        self.page.wait_for_function('fixture.loginCount()===1')
        dialog.get_by_role('button',name='Close sign in dialog').click()
        dialog.wait_for(state='detached')
        dialog = self.open_auth_from_drawer()
        self.assertTrue(dialog.locator('form button[type=submit]').is_disabled())
        self.page.evaluate('fixture.completeLogin(0)')
        self.page.wait_for_function("!document.querySelector('dialog[open] form button[type=submit]').disabled")
        self.assertEqual(dialog.get_by_text('Synthetic previous sign-in failed',exact=True).count(),0)
        self.assertEqual(self.page.evaluate('fixture.loginCount()'),1)

    def test_auth_reopen_clears_registration_drafts(self):
        self.open_auth_from_drawer()
        dialog = self.page.locator('dialog[open]')
        self.assertEqual(dialog.get_by_text('Mobile OTP').count(),0)
        dialog.get_by_placeholder('name@company.in',exact=True).fill('new@example.invalid')
        dialog.get_by_role('button',name='Continue with email',exact=True).click()
        dialog.get_by_role('button',name='New to TLC? Create account',exact=True).click()
        dialog.get_by_placeholder('Minimum 8 characters',exact=True).fill('synthetic-password')
        dialog.get_by_role('button',name='Close sign in dialog').click()
        self.page.get_by_role('dialog').wait_for(state='detached')
        self.open_auth_from_drawer()
        dialog = self.page.locator('dialog[open]')
        self.assertEqual(dialog.get_by_placeholder('name@company.in',exact=True).input_value(),'')
        dialog.get_by_placeholder('name@company.in',exact=True).fill('new@example.invalid')
        dialog.get_by_role('button',name='Continue with email',exact=True).click()
        dialog.get_by_role('button',name='New to TLC? Create account',exact=True).click()
        self.assertEqual(dialog.get_by_placeholder('Minimum 8 characters',exact=True).input_value(),'')

    def test_enquiry_inline_validation_focus_and_error_link(self):
        self.account('A','CLIENT')
        self.fill('Synthetic Guest')
        self.phone().fill('12345')
        self.submit().click()
        self.page.get_by_text('Enter a valid 10-digit mobile number.',exact=True).wait_for()
        self.assertEqual(self.phone().get_attribute('aria-invalid'),'true')
        self.assertTrue(self.phone().evaluate("(el) => el === document.activeElement && el.getAttribute('aria-describedby').split(' ').some(id => document.getElementById(id)?.textContent === 'Enter a valid 10-digit mobile number.')"))
        self.assertEqual(self.page.evaluate('fixture.calls().length'),0)
        self.phone().fill('9999999999')
        self.assertIsNone(self.phone().get_attribute('aria-invalid'))
        self.submit().click()
        self.page.wait_for_function('fixture.calls().length===1')
        self.page.evaluate('fixture.complete(0)')
        self.page.get_by_text('Site Visit request received (SYNTH-0)',exact=True).wait_for()

    def test_enquiry_pending_fields_freeze_and_retry(self):
        self.account('A','CLIENT')
        self.fill('Synthetic Guest')
        self.submit().click()
        self.page.wait_for_function('fixture.calls().length===1')
        for field in (self.name(),self.phone(),self.consent(),self.page.get_by_label('Work Email (optional)'),self.page.get_by_label('Preferred Date'),self.page.get_by_label('Time Slot'),self.page.get_by_label('Requirement / Area Needed')):
            self.assertTrue(field.is_disabled())
        self.page.evaluate('fixture.complete(0,false)')
        self.page.wait_for_function("!document.querySelector('form[aria-busy] input').disabled")
        self.assertFalse(self.name().is_disabled())
        self.assertFalse(self.consent().is_disabled())
        self.assertEqual(self.page.evaluate('fixture.leads().length'),0)
        self.submit().click()
        self.page.wait_for_function('fixture.calls().length===2')
        self.assertEqual(self.page.evaluate('fixture.calls()[0].retryKey'),self.page.evaluate('fixture.calls()[1].retryKey'))
        self.assertTrue(self.page.evaluate('fixture.calls()[0].retryKey.length>=16'))
        self.page.evaluate('fixture.complete(1)')
        self.page.get_by_text('Site Visit request received (SYNTH-1)',exact=True).wait_for()

    def test_enquiry_receipt_focus_and_fresh_request(self):
        self.account('A','CLIENT')
        self.fill('Synthetic Guest')
        message = self.page.get_by_label('Requirement / Area Needed')
        message.fill('First request only')
        self.page.get_by_label('Time Slot').select_option('04:00 PM')
        self.submit().click()
        self.page.wait_for_function('fixture.calls().length===1')
        self.page.evaluate('fixture.complete(0)')
        receipt = self.page.get_by_role('status').filter(has_text='Site Visit request received (SYNTH-0)')
        receipt.wait_for()
        self.assertTrue(receipt.evaluate('(el) => document.activeElement === el'))
        self.page.get_by_role('button',name='Submit another request').click()
        self.assertTrue(self.name().evaluate('(el) => document.activeElement === el'))
        self.assertEqual(self.name().input_value(),'Synthetic Guest')
        self.assertFalse(self.consent().is_checked())
        self.assertEqual(message.input_value(),'')
        self.assertEqual(self.page.get_by_label('Time Slot').input_value(),'11:30 AM')
        self.assertEqual(self.page.get_by_label('Preferred Date').input_value(),'')
        self.assertTrue(self.submit().is_disabled())
        self.assertEqual(self.page.evaluate('fixture.calls().length'),1)

    def gia_unit(self, ident):
        return self.page.get_by_role('checkbox', name='SYN-'+ident+' · Office · Off Lease · 1,000 sq.ft. built-up', exact=True)

    def test_gia_authenticated_share_shortlist_limit_pending_and_fresh_request(self):
        self.account('A','CLIENT')
        self.page.evaluate('fixture.referral(true)')
        self.page.evaluate("fixture.gia(Array.from({length:21},(_,i)=>String(i+1)))")
        self.fill('Synthetic Guest')
        for i in range(1,21):
            self.gia_unit(str(i)).check()
        self.assertTrue(self.gia_unit('21').is_disabled())
        self.gia_unit('1').uncheck()
        self.gia_unit('21').check()
        self.submit().click()
        self.page.wait_for_function('fixture.calls().length===1')
        payload = self.page.evaluate('fixture.calls()[0]')
        self.assertEqual(payload['kind'],'public')
        self.assertEqual(payload['payload']['projectId'],'project-fixture-1')
        self.assertEqual(payload['payload']['projectShortlistIds'],[str(i) for i in range(2,22)])
        self.assertTrue(payload['payload']['contactConsent'])
        self.assertTrue(self.gia_unit('2').is_disabled())
        self.page.evaluate('fixture.complete(0)')
        self.page.get_by_text('Site Visit request received (SYNTH-0)',exact=True).wait_for()
        self.page.get_by_role('button',name='Submit another request').click()
        self.assertFalse(self.gia_unit('2').is_checked())
        self.assertFalse(self.consent().is_checked())

    def test_gia_removed_units_pruned_and_authenticated_payload(self):
        self.page.evaluate("fixture.gia(['1','2','3'])")
        self.account('A','CLIENT')
        self.fill('Synthetic A')
        self.gia_unit('1').check()
        self.gia_unit('2').check()
        self.page.evaluate("fixture.gia(['2','3'])")
        self.gia_unit('1').wait_for(state='detached')
        self.page.evaluate("fixture.gia(['1','2','3'])")
        self.assertFalse(self.gia_unit('1').is_checked())
        self.assertTrue(self.gia_unit('2').is_checked())
        self.submit().click()
        self.page.wait_for_function('fixture.calls().length===1')
        payload = self.page.evaluate('fixture.calls()[0]')
        self.assertEqual(payload['kind'],'auth')
        self.assertEqual(payload['payload']['requesterId'],'A')
        self.assertEqual(payload['payload']['projectShortlistIds'],['2'])

    def test_gia_account_reset_and_non_gia_no_shortlist(self):
        self.page.evaluate("fixture.gia(['1','2'])")
        self.account('A','CLIENT')
        self.gia_unit('1').check()
        self.account('B','CLIENT')
        self.assertFalse(self.gia_unit('1').is_checked())
        self.page.evaluate("fixture.gia(['1','2'],false)")
        self.gia_unit('1').wait_for(state='detached')
        self.fill('Synthetic B')
        self.submit().click()
        self.page.wait_for_function('fixture.calls().length===1')
        self.assertNotIn('projectShortlistIds', self.page.evaluate('fixture.calls()[0].payload'))

    def test_nullable_map_and_evidence_label(self):
        self.page.get_by_role('link',name='Google Maps',exact=True).wait_for()
        self.page.evaluate("fixture.map(null)")
        self.page.get_by_role('link',name='Google Maps',exact=True).wait_for(state='detached')
        self.page.evaluate("fixture.map('https://www.google.com/maps/search/?api=1&query=Pune','Open recorded location')")
        link = self.page.get_by_role('link',name='Open recorded location',exact=True)
        link.wait_for()
        self.assertEqual(link.get_attribute('href'),'https://www.google.com/maps/search/?api=1&query=Pune')

    def test_gia_unknown_area_omits_unverified_measurement(self):
        self.account('A','CLIENT')
        self.page.evaluate("fixture.gia(['null-area','zero-area','negative-area','invalid-area','valid-area'])")
        for ident in ('null-area','zero-area','negative-area','invalid-area'):
            unit = self.page.get_by_role('checkbox',name='SYN-'+ident+' · Office · Off Lease',exact=True)
            unit.wait_for()
            unit.check()
        self.gia_unit('valid-area').wait_for()
        self.fill('Synthetic Guest')
        self.submit().click()
        self.page.wait_for_function('fixture.calls().length===1')
        self.assertEqual(self.page.evaluate('fixture.calls()[0].payload.projectShortlistIds'),['null-area','zero-area','negative-area','invalid-area'])


    def check_posting(self,width,role):
        page=self.page
        page.set_viewport_size({'width':width,'height':844})
        page.set_default_timeout(5500)
        page.route('https://localhost/fixture',lambda route: route.fulfill(status=200,content_type='text/html',body='<div id="root"></div>'))
        page.goto('https://localhost/fixture')
        page.add_style_tag(content=CSS)
        page.add_script_tag(content=BUNDLE)
        page.evaluate("role=>{fixture.account('synthetic',roles[role]);fixture.route('upload-fixture')}",role)
        def choose(group,option):
            button=page.get_by_role('group',name=group,exact=True).get_by_role('button',name=option,exact=True)
            button.click()
        choose('Transaction type','Lease')
        choose('Property type','Office')
        place=page.get_by_label('Pune locality',exact=True)
        place.fill('Khar')
        choose('Matching localities','Kharadi')
        self.assertEqual(place.input_value(),'Kharadi')
        self.assertTrue(page.get_by_role('progressbar',name='Listing completeness').is_visible())
        choose('Create a second listing','Yes')
        price=page.get_by_label('Expected selling price',exact=False)
        price.fill('8500000')
        self.assertTrue(page.get_by_role('button',name='Submit 2 listings for review').is_visible())
        choose('Transaction type','Sale')
        self.assertEqual(price.count(),0)
        choose('Create a second listing','Yes')
        self.assertEqual(page.get_by_label('Monthly rent',exact=False).last.input_value(),'')
        self.assertLessEqual(page.evaluate('document.documentElement.scrollWidth'),width+1)
        png=page.evaluate("""()=>{const c=document.createElement('canvas');c.width=480;c.height=320;
            c.getContext('2d').fillRect(0,0,480,320);return c.toDataURL().split(',')[1]}""")
        import base64
        image={'name':'fixture.png','mimeType':'image/png','buffer':base64.b64decode(png)}
        page.locator('#tlc-upload-media input[type=file][multiple]').set_input_files([image,image])
        photos=page.locator('#tlc-upload-media img[src^="data:image"]')
        photos.first.wait_for(state='visible')
        self.assertEqual(photos.count(),1)
        self.assertEqual(self.errors,[])
    def test_owner_mobile_posting(self):
        self.check_posting(390,'OWNER')
    def test_broker_tablet_posting(self):
        self.check_posting(768,'BROKER')
    def test_owner_desktop_posting(self):
        self.check_posting(1440,'OWNER')

if __name__ == '__main__':
    unittest.main(verbosity=2)
