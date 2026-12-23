"""Mounted candidate bundle; deterministic synthetic inventory and approved photo, no production requests."""
import json, time, urllib.request
from playwright.sync_api import sync_playwright, expect

LOCAL = 'http://127.0.0.1:4173'
from mobile_browser_fixtures import inventory, projects, gia
assert gia.get('ok') and gia.get('properties')
base_property = next(p for p in gia['properties'] if p.get('tab') == 'Off Lease')
# Approved, fixture-bound unit photo; exercises the real gallery, without scraping live media.
photo = dict(id='synthetic-unit-photo', url='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZs0AAAAASUVORK5CYII=',
             category='Actual Office Interiors', scope='UNIT', propertyId=base_property['id'], propertyCode='CLI-0068',
             projectId=base_property['projectId'], isCover=True, approvedForPublic=True, approvalStatus='Approved',
             watermarked=False, addedAt='2026-12-01')
fixture_property = dict(base_property, propertyCode='CLI-0068', mediaItems=[photo])
detail = {'ok': True, 'property': fixture_property, 'project': gia['project'], 'centralMediaLibrary': []}
inventory = dict(inventory, items=[fixture_property] + [p for p in inventory['items'] if p['id'] != base_property['id']])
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
        detail_calls = []
        session = {'active': False}
        def intercept(route):
            path = route.request.url.split('?')[0]
            if '/api/' in path:
                if route.request.method == 'GET' and path.endswith('/api/properties/public'):
                    route.fulfill(json=inventory)
                elif route.request.method == 'GET' and path.endswith('/api/projects'):
                    route.fulfill(json=projects)
                elif path.endswith('/api/auth/login'):
                    session['active'] = True
                    route.fulfill(json={'ok':True,'data':{'accessToken':'synthetic-only','principal':principal}})
                elif path.endswith('/api/auth/refresh'):
                    route.fulfill(status=200 if session['active'] else 401, json={'ok':True,'data':{'accessToken':'synthetic-only','principal':principal}} if session['active'] else {'ok':False})
                elif path.endswith('/api/enquiries') or path.endswith('/api/properties/mine'):
                    route.fulfill(json={'ok':True,'items':[]})
                elif route.request.method == 'GET' and path.endswith('/api/public/properties/cli-0068'):
                    authorized = route.request.headers.get('authorization') == 'Bearer synthetic-only'
                    detail_calls.append(authorized)
                    route.fulfill(status=200 if authorized else 401, json=detail if authorized else {'ok':False})
                elif route.request.method == 'GET' and path.endswith('/api/developers'):
                    route.fulfill(json={'ok': True, 'developers': []})
                else:
                    route.fulfill(status=401, json={'ok': False})
            elif route.request.url.startswith(LOCAL + '/'):
                route.continue_()
            else:
                route.abort()
        page.route('**/*', intercept)
        page.goto(LOCAL + '/properties/cli-0068', wait_until='domcontentloaded')
        expect(page.get_by_role('heading', name='Sign in to view property details', exact=True)).to_be_visible(timeout=20000)
        expect(page.get_by_role('heading', name='Verified Specifications & Commercial Terms')).to_have_count(0)
        assert not detail_calls, 'Guest unexpectedly requested full property detail'
        page.get_by_role('button',name='Sign in to view details',exact=True).click()
        modal=page.get_by_role('dialog',name='Welcome to TLC')
        modal.get_by_label('Email address',exact=True).fill('fixture@example.invalid')
        modal.get_by_role('button',name='Continue with email',exact=True).click()
        modal=page.get_by_role('dialog',name='Enter your password')
        modal.get_by_label('Password',exact=True).fill('fixture-only-password')
        modal.locator('form').get_by_role('button',name='Sign in',exact=True).click()
        expect(page.get_by_role('heading', name='Gera Imperium Alpha', exact=True).first).to_be_visible(timeout=20000)
        assert detail_calls and all(detail_calls), 'Full detail request lacked verified-session authorization'
        expect(page.get_by_text('Monthly asking rent', exact=True).first).to_be_visible()
        expect(page.get_by_text('Built-up basis', exact=True).first).to_be_visible()
        expect(page.get_by_text('TLC Verified', exact=True).first).to_be_visible()
        expect(page.get_by_role('heading', name='Property & building photos')).to_be_visible()
        lightbox = page.get_by_role('button', name='Open fullscreen gallery lightbox')
        expect(lightbox).to_be_visible()
        lightbox.click()
        expect(page.get_by_role('button', name='Close lightbox')).to_be_visible()
        page.get_by_role('button', name='Close lightbox').click()
        expect(page.get_by_role('button', name='Close lightbox')).not_to_be_visible()
        expect(page.get_by_role('heading', name='Verified Specifications & Commercial Terms')).to_be_visible()
        page.get_by_role('button', name='Share on WhatsApp', exact=True).first.click()
        expect(page.get_by_role('heading', name='Executive WhatsApp Share')).to_be_visible()
        expect(page.get_by_role('link', name='Send via WhatsApp')).to_be_visible()
        page.get_by_role('button', name='Close share dialog').click()
        expect(page.get_by_role('heading',name='Arrange Inspection or Enquiry')).to_be_visible()
        assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'), 'Property page overflow'
        page.set_viewport_size({'width':320,'height':720})
        assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'), '320px property page overflow'
        print(device, 'mobile property details passed; gallery controls, share and authenticated enquiry gate')
        browser.close()
