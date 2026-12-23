"""Mounted candidate bundle; deterministic synthetic inventory, no production requests."""
import json, time, urllib.request
from playwright.sync_api import sync_playwright, expect

LOCAL = 'http://127.0.0.1:4173'
from mobile_browser_fixtures import inventory, projects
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
        principal = {'id':'fixture-client','email':'client@example.invalid','name':'Synthetic Client','phone':'9999999999','role':'Registered Client','status':'Active','division':'Commercial','authProvider':'email','tokenVerified':True}
        enquiry = {'id':'fixture-request','kind':'Site Visit','projectName':'Synthetic requested visit','location':'Kharadi','requesterId':principal['id'],'requesterName':'Synthetic Client','requesterRole':'Registered Client','message':'Fixture only','status':'New','createdAt':'2026-12-17','updatedAt':'2026-12-17'}
        confirmed = dict(enquiry,id='fixture-confirmed',projectName='Synthetic scheduled visit',status='Site Visit Scheduled')
        foreign = dict(enquiry,id='fixture-foreign',requesterId='other-account',projectName='Foreign private enquiry')
        def intercept(route):
            path = route.request.url.split('?')[0]
            if '/api/' in path:
                if path.endswith('/api/auth/login'):
                    route.fulfill(json={'ok':True,'data':{'accessToken':'synthetic-only','principal':principal}})
                elif path.endswith('/api/enquiries'):
                    route.fulfill(json={'ok':True,'items':[enquiry,confirmed,foreign]})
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
        modal = page.get_by_role('dialog', name='Welcome to TLC')
        modal.get_by_label('Email address', exact=True).fill('client@example.invalid')
        modal.get_by_role('button', name='Continue with email', exact=True).click()
        modal = page.get_by_role('dialog', name='Enter your password')
        modal.get_by_label('Password', exact=True).fill('fixture-only-password')
        modal.locator('form').get_by_role('button', name='Sign in', exact=True).click()
        expect(modal).not_to_be_visible(timeout=20000)
        expect(page.get_by_role('heading', name='Welcome back, Synthetic Client')).to_be_visible(timeout=20000)
        expect(page.get_by_role('button', name='Visit Requests 1', exact=True)).to_be_visible()
        expect(page.get_by_role('button', name='Scheduled Visits 1', exact=True)).to_be_visible()
        expect(page.get_by_role('button', name='Open Enquiries 2', exact=True)).to_be_visible()
        expect(page.get_by_text('Foreign private enquiry', exact=True)).to_have_count(0)
        page.get_by_role('button', name='My requirements', exact=True).click()
        expect(page.get_by_role('heading', name='Find properties that fit your requirement')).to_be_visible()
        requirement = page.get_by_role('region', name='Public requirement recommendations')
        requirement.get_by_label('Property type (required)').select_option(label='Office')
        requirement.get_by_role('button',name='Kharadi',exact=True).click()
        requirement.get_by_role('button',name='Find matching properties').click()
        assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'), 'Matcher overflow'
        page.get_by_role('button', name='Open menu', exact=True).click()
        page.get_by_role('dialog', name='Navigation menu').get_by_role('button', name='Client Dashboard', exact=True).click()
        page.get_by_role('button', name='Saved properties', exact=True).click()
        expect(page.get_by_role('heading', name='Saved properties & shortlists')).to_be_visible()
        page.get_by_role('button', name='Open menu', exact=True).click()
        page.get_by_role('dialog', name='Navigation menu').get_by_role('button', name='Client Dashboard', exact=True).click()
        page.get_by_role('button', name='Compare properties', exact=True).click()
        expect(page.get_by_role('heading', name='No properties selected for comparison')).to_be_visible()
        print(device, 'client navigation, requested vs scheduled visits and account isolation passed')
        browser.close()
