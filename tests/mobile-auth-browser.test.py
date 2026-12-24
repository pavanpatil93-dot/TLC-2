"""Mounted candidate bundle; read-only public inventory snapshot, no production mutations."""
import json, time, urllib.request
from playwright.sync_api import sync_playwright, expect

LOCAL = 'http://127.0.0.1:4173'
LIVE = 'https://tlc-pune.onrender.com'
def read(path):
    with urllib.request.urlopen(LIVE + path, timeout=90) as r:
        return json.load(r)
inventory = read('/api/properties/public')
projects = read('/api/projects')
assert inventory.get('ok') and len(inventory.get('items', [])) > 0
assert projects.get('ok') and any(p.get('id') == 'prj-cp-0197' for p in projects.get('projects', []))
for _ in range(40):
    try:
        urllib.request.urlopen(LOCAL, timeout=2).close()
        break
    except Exception:
        time.sleep(1)
else:
    raise RuntimeError('Candidate server unavailable')
with sync_playwright() as p:
    for engine, device in [(p.chromium, 'Pixel 7'), (p.webkit, 'iPhone 13')]:
        browser = engine.launch()
        ctx = browser.new_context(**p.devices[device], service_workers='block')
        page = ctx.new_page()
        principal = {'id':'fixture-client','email':'fixture@example.invalid','name':'Synthetic Client','phone':'9999999999','role':'Registered Client','status':'Active','division':'Commercial','authProvider':'email','tokenVerified':True}
        new_principal = {'id':'fixture-new','email':'new@example.invalid','name':'new','phone':'','role':'Registered Client','status':'Active','division':'External Portal','authProvider':'email','needsOnboarding':True,'tokenVerified':True}
        session = {'active':False,'refreshes':0,'registration':None,'resends':0,'onboarding':None,'fail_register':True,'current':principal}
        def intercept(route):
            path = route.request.url.split('?')[0]
            if '/api/' in path:
                if path.endswith('/api/auth/register'):
                    session['registration'] = route.request.post_data_json
                    if session['fail_register']:
                        session['fail_register'] = False
                        route.fulfill(status=400, json={'ok':False,'message':'Registration rejected for test.'})
                    else:
                        route.fulfill(status=201, json={'ok':True,'message':'Check your email to confirm your account.'})
                elif path.endswith('/api/auth/resend-verification'):
                    session['resends'] += 1
                    route.fulfill(json={'ok':True,'message':'Verification email resent.'})
                elif path.endswith('/api/auth/onboarding'):
                    body = route.request.post_data_json
                    session['onboarding'] = body
                    updated = {
                        **new_principal,
                        'name': body['name'],
                        'phone': body['phone'],
                        'role': body['role'],
                        'status': 'Pending Approval' if body['role'] != 'Registered Client' else 'Active',
                        'company': body.get('company'),
                        'reraNumber': body.get('reraNumber'),
                        'needsOnboarding': False,
                    }
                    session['current'] = updated
                    route.fulfill(json={'ok':True,'message':'Profile saved.','data':{'principal':updated}})
                elif path.endswith('/api/auth/login'):
                    body = route.request.post_data_json or {}
                    session['active'] = True
                    session['current'] = new_principal if body.get('email') == 'new@example.invalid' else principal
                    route.fulfill(json={'ok':True,'data':{'accessToken':'synthetic-only','principal':session['current']}})
                elif path.endswith('/api/auth/refresh'):
                    session['refreshes'] += 1
                    route.fulfill(status=200 if session['active'] else 401,json={'ok':True,'data':{'accessToken':'synthetic-restored','principal':session['current']}} if session['active'] else {'ok':False})
                elif path.endswith('/api/auth/logout'):
                    session['active'] = False
                    route.fulfill(json={'ok':True})
                elif path.endswith('/api/auth/reset-password'):
                    route.fulfill(json={'ok':True,'message':'Check your email for a reset link.'})
                elif path.endswith('/api/enquiries'):
                    route.fulfill(json={'ok':True,'items':[]})
                elif route.request.method == 'GET' and path.endswith('/api/properties/public'):
                    route.fulfill(json=inventory)
                elif route.request.method == 'GET' and path.endswith('/api/projects'):
                    route.fulfill(json=projects)
                elif route.request.method == 'GET' and path.endswith('/api/developers'):
                    route.fulfill(json={'ok': True, 'developers': []})
                else:
                    route.fulfill(status=401, json={'ok': False})
            elif route.request.url.startswith(LOCAL + '/'):
                route.continue_()
            else:
                route.abort()
        page.route('**/*', intercept)
        page.goto(LOCAL, wait_until='domcontentloaded')
        page.get_by_role('navigation', name='Mobile navigation').get_by_role('button', name='Account', exact=True).click()
        page.get_by_role('dialog', name='Navigation menu').get_by_role('button', name='Sign In', exact=True).click()
        # Screen 01: unified email entry (no OTP, no role selection, no extra fields)
        modal = page.get_by_role('dialog', name='Welcome to TLC')
        expect(modal).to_be_visible()
        expect(modal.get_by_text('Mobile OTP')).to_have_count(0)
        expect(modal.get_by_label('Full name *')).to_have_count(0)
        modal.get_by_label('Email address', exact=True).fill('new@example.invalid')
        modal.get_by_role('button', name='Continue with email', exact=True).click()
        # Screen 01b: password step -> switch to Create account -> failed request stays on error
        modal = page.get_by_role('dialog', name='Enter your password')
        modal.get_by_role('button', name='New to TLC? Create account', exact=True).click()
        modal = page.get_by_role('dialog', name='Create your password')
        modal.get_by_label('Create password', exact=True).fill('fixture-only-password')
        modal.get_by_role('button', name='Show password', exact=True).click()
        expect(modal.get_by_label('Create password', exact=True)).to_have_attribute('type','text')
        modal.get_by_role('button', name='Hide password', exact=True).click()
        expect(modal.get_by_label('Create password', exact=True)).to_have_attribute('type','password')
        modal.get_by_role('button', name='Create account', exact=True).click()
        expect(modal.get_by_role('alert')).to_contain_text('Registration rejected for test.')
        expect(page.get_by_role('heading', name='Check your email')).to_have_count(0)
        # Valid deferred registration transitions immediately to Screen 02
        modal.get_by_role('button', name='Create account', exact=True).click()
        modal = page.get_by_role('dialog', name='Check your email')
        expect(modal).to_be_visible()
        expect(modal.get_by_text('new@example.invalid', exact=True)).to_be_visible()
        expect(modal.get_by_text('spam or junk folder', exact=False)).to_be_visible()
        expect(modal.get_by_role('button', name='Resend email (60s)')).to_be_disabled()
        assert session['registration'].get('deferredOnboarding') is True
        assert 'role' not in session['registration'] or not session['registration'].get('role')
        assert not session['active']
        # After verifying email, sign in triggers Screen 03 onboarding for new user
        modal.get_by_role('button', name='Back to sign in', exact=True).click()
        modal = page.get_by_role('dialog', name='Enter your password')
        modal.get_by_label('Password', exact=True).fill('fixture-only-password')
        modal.get_by_role('button', name='Sign in', exact=True).click()
        modal = page.get_by_role('dialog', name='Set up your profile')
        expect(modal).to_be_visible(timeout=20000)
        broker = modal.get_by_role('button', name='Broker / Channel Partner')
        broker.click()
        expect(broker).to_have_attribute('aria-pressed', 'true')
        modal.get_by_label('MahaRERA No. (Optional)').fill('A52100012345')
        owner = modal.get_by_role('button', name='Property Owner')
        owner.click()
        expect(owner).to_have_attribute('aria-pressed', 'true')
        expect(modal.get_by_label('MahaRERA No. (Optional)')).to_have_count(0)
        modal.get_by_label('Full name *').fill('Synthetic Owner')
        modal.get_by_label('Mobile number *').fill('9999999999')
        modal.get_by_role('button', name='Complete setup', exact=True).click()
        expect(modal).not_to_be_visible(timeout=20000)
        assert session['onboarding']['role'] == 'Property Owner'
        assert not session['onboarding'].get('reraNumber')
        # Logout then existing user login bypasses onboarding (Screen 04)
        page.get_by_role('button', name='Open menu', exact=True).click()
        page.get_by_role('dialog', name='Navigation menu').get_by_role('button', name='Sign out', exact=True).click()
        page.get_by_role('navigation', name='Mobile navigation').get_by_role('button', name='Account', exact=True).click()
        page.get_by_role('dialog', name='Navigation menu').get_by_role('button', name='Sign In', exact=True).click()
        modal = page.get_by_role('dialog', name='Welcome to TLC')
        modal.get_by_label('Email address', exact=True).fill('fixture@example.invalid')
        modal.get_by_role('button', name='Continue with email', exact=True).click()
        modal = page.get_by_role('dialog', name='Enter your password')
        modal.get_by_label('Password', exact=True).fill('fixture-only-password')
        modal.get_by_role('button', name='Sign in', exact=True).click()
        expect(modal).not_to_be_visible(timeout=20000)
        before = session['refreshes']
        page.reload(wait_until='domcontentloaded')
        expect(page.get_by_role('heading',name='Welcome back, Synthetic Client')).to_be_visible(timeout=20000)
        page.get_by_role('button', name='Open menu', exact=True).click()
        drawer = page.get_by_role('dialog', name='Navigation menu')
        expect(drawer.get_by_text('Synthetic Client', exact=True)).to_be_visible(timeout=20000)
        assert session['refreshes'] > before
        drawer.get_by_role('button', name='Sign out', exact=True).click()
        page.get_by_role('navigation', name='Mobile navigation').get_by_role('button', name='Account', exact=True).click()
        expect(drawer.get_by_role('button', name='Sign In', exact=True)).to_be_visible(timeout=20000)
        assert not session['active']
        print(device, 'redesigned mobile login, verify screen, onboarding, existing bypass, session restore and logout passed')
        browser.close()
