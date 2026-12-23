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
        session = {'active':False,'refreshes':0,'registration':None}
        def intercept(route):
            path = route.request.url.split('?')[0]
            if '/api/' in path:
                if path.endswith('/api/auth/register'):
                    session['registration'] = route.request.post_data_json
                    route.fulfill(json={'ok':True,'message':'Check your email to confirm your account.'})
                elif path.endswith('/api/auth/login'):
                    session['active'] = True
                    route.fulfill(json={'ok':True,'data':{'accessToken':'synthetic-only','principal':principal}})
                elif path.endswith('/api/auth/refresh'):
                    session['refreshes'] += 1
                    route.fulfill(status=200 if session['active'] else 401,json={'ok':True,'data':{'accessToken':'synthetic-restored','principal':principal}} if session['active'] else {'ok':False})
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
        modal = page.get_by_role('dialog', name='Sign In to The Leasing Company')
        expect(modal).to_be_visible()
        modal.get_by_role('button', name='Create Account', exact=True).click()
        modal = page.get_by_role('dialog', name='Create Your Account')
        broker = modal.get_by_role('button', name='Channel Broker', exact=True)
        broker.click()
        expect(broker).to_have_attribute('aria-pressed','true')
        modal.get_by_label('MahaRERA Registration No.').fill('A52100012345')
        owner = modal.get_by_role('button', name='Property Owner', exact=True)
        owner.click()
        expect(owner).to_have_attribute('aria-pressed','true')
        expect(modal.get_by_label('MahaRERA Registration No.')).to_have_count(0)
        modal.get_by_label('Full Name *').fill('Synthetic Owner')
        modal.get_by_label('Mobile Number *').fill('9999999999')
        modal.get_by_label('Email Address *').fill('fixture@example.invalid')
        modal.get_by_label('Create Password *').fill('fixture-only-password')
        modal.get_by_role('button', name='Show password', exact=True).click()
        expect(modal.get_by_label('Create Password *')).to_have_attribute('type','text')
        modal.get_by_role('button', name='Hide password', exact=True).click()
        expect(modal.get_by_label('Create Password *')).to_have_attribute('type','password')
        modal.locator('form').get_by_role('button', name='Create Account', exact=True).click()
        expect(modal.get_by_role('status')).to_contain_text('Check your email')
        assert session['registration']['role']=='Property Owner'
        assert not session['registration'].get('reraNumber')
        assert not session['active']
        modal.get_by_role('button', name='Sign In', exact=True).click()
        modal = page.get_by_role('dialog', name='Sign In to The Leasing Company')
        modal.get_by_label('Email Address', exact=True).fill('fixture@example.invalid')
        modal.get_by_label('Password', exact=True).fill('fixture-only-password')
        modal.locator('form').get_by_role('button', name='Sign In', exact=True).click()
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
        print(device, 'mobile registration, sign-in, simulated session restore and logout passed')
        browser.close()
