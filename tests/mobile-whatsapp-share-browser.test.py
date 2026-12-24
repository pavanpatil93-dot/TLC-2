"""Mounted candidate bundle; isolated synthetic fixtures, no production requests."""
import json, time, urllib.request
from playwright.sync_api import sync_playwright, expect

LOCAL = 'http://127.0.0.1:4173'
from mobile_browser_fixtures import inventory, projects, detail, gia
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
        principal = {'id':'synthetic-client','email':'client@example.invalid','name':'Synthetic Client','phone':'9999999999','role':'Registered Client','status':'Active','division':'Commercial','authProvider':'email','tokenVerified':True}
        session = {'active': False}
        detail_calls = []
        property_slug = inventory['items'][0]['propertyCode'].lower()
        def intercept(route):
            path = route.request.url.split('?')[0]
            if '/api/' in path:
                if path.endswith('/api/auth/login') and route.request.method == 'POST':
                    assert route.request.post_data_json.get('requireStaff') is False
                    session['active'] = True
                    route.fulfill(json={'ok':True,'data':{'accessToken':'synthetic-only','principal':principal}})
                elif path.endswith('/api/auth/refresh'):
                    route.fulfill(status=200 if session['active'] else 401,json={'ok':True,'data':{'accessToken':'synthetic-only','principal':principal}} if session['active'] else {'ok':False})
                elif path.endswith(('/api/enquiries','/api/properties/mine')) and route.request.headers.get('authorization') == 'Bearer synthetic-only':
                    route.fulfill(json={'ok':True,'items':[]})
                elif route.request.method == 'GET' and path.endswith('/api/properties/public'):
                    route.fulfill(json=inventory)
                elif route.request.method == 'GET' and path.endswith('/api/projects'):
                    route.fulfill(json=projects)
                elif route.request.method == 'GET' and path.endswith('/api/public/properties/'+property_slug):
                    detail_calls.append(route.request.headers.get('authorization') == 'Bearer synthetic-only')
                    if detail_calls[-1]:
                        route.fulfill(json=detail)
                    else:
                        route.fulfill(status=401,json={'ok':False})
                elif route.request.method == 'GET' and path.endswith('/api/public/projects/prj-cp-0197'):
                    route.fulfill(json=gia)
                elif route.request.method == 'GET' and path.endswith('/api/developers'):
                    route.fulfill(json={'ok': True, 'developers': []})
                else:
                    route.fulfill(status=404 if session['active'] else 401, json={'ok': False})
            elif route.request.url.startswith(LOCAL + '/'):
                route.continue_()
            else:
                route.abort()
        page.route('**/*', intercept)
        for kind, slug, expected_share_url, title in [
            ('properties', property_slug, r'https://www\.theleasingcompany\.in/property/gera-imperium-alpha-office-for-lease-kharadi-' + property_slug, 'Executive WhatsApp Share'),
            ('projects', 'prj-cp-0197', r'https://www\.theleasingcompany\.in/projects/gera-imperium-alpha-kharadi', 'Executive Project WhatsApp Share'),
        ]:
            page.goto(LOCAL+'/'+kind+'/'+slug, wait_until='domcontentloaded')
            if kind == 'properties':
                expect(page.get_by_role('heading', name='Sign in to view property details')).to_be_visible(timeout=20000)
                expect(page.get_by_role('button', name='Share on WhatsApp', exact=True)).to_have_count(0)
                assert not detail_calls, 'Guest requested protected property details'
                page.get_by_role('button', name='Sign in to view details').click()
                modal = page.get_by_role('dialog', name='Welcome to TLC')
                modal.get_by_label('Email address', exact=True).fill('client@example.invalid')
                modal.get_by_role('button', name='Continue with email', exact=True).click()
                modal = page.get_by_role('dialog', name='Enter your password')
                modal.get_by_label('Password', exact=True).fill('synthetic-only')
                modal.locator('form').get_by_role('button', name='Sign in', exact=True).click()
                expect(page.get_by_role('heading', name='Verified Specifications & Commercial Terms')).to_be_visible(timeout=20000)
                assert detail_calls and all(detail_calls), 'Property details were requested without authenticated authorization'
                page.reload(wait_until='domcontentloaded')
                expect(page.get_by_role('heading', name='Verified Specifications & Commercial Terms')).to_be_visible(timeout=20000)
                assert all(detail_calls), 'Restored session requested details without authorization'
            page.get_by_role('button', name='Share on WhatsApp', exact=True).first.click(timeout=20000)
            modal = page.get_by_role('dialog', name=title)
            expect(modal).to_be_visible()
            msg = modal.get_by_label('Preview message')
            expect(msg).to_have_value(__import__('re').compile(expected_share_url))
            send = modal.get_by_role('link', name='Send via WhatsApp')
            expect(send).to_have_attribute('href', __import__('re').compile(r'^https://wa\.me/\?text='))
            recipient = modal.get_by_label('Optional client WhatsApp number')
            recipient.fill('abc')
            expect(modal.get_by_text('Enter a valid number', exact=False)).to_be_visible()
            expect(modal.locator('[aria-label="Send via WhatsApp"]')).to_have_attribute('aria-disabled','true')
            recipient.fill('')
            expect(send).to_have_attribute('aria-disabled','false')
            assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'), 'Share modal overflow'
            modal.get_by_role('button', name='Close share dialog').click()
            expect(modal).not_to_be_visible()
        print(device, 'property and project sharing passed, no messages sent')
        browser.close()
