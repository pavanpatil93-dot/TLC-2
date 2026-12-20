"""Mounted candidate bundle; read-only health check, deterministic synthetic property details."""
import json, time, urllib.request
from playwright.sync_api import sync_playwright, expect
from mobile_public_fixture import public_listing

LOCAL = 'http://127.0.0.1:4173'
LIVE = 'https://tlc-pune.onrender.com'
def read(path):
    with urllib.request.urlopen(LIVE + path, timeout=90) as r:
        return json.load(r)
live_inventory = read('/api/properties/public')
live_projects = read('/api/projects')
assert live_inventory.get('ok') and isinstance(live_inventory.get('items'), list)
assert live_projects.get('ok') and isinstance(live_projects.get('projects'), list)
# Production may intentionally be empty after the inventory restart. Exercise actual
# mounted detail UI with a complete, deterministic, browser-only authorized fixture.
project = {'id':'fixture-project-detail','officialName':'Fixture Commercial Building',
           'developerId':'fixture-developer','developerName':'Fixture Developer','division':'Commercial',
           'category':'Office','subcategory':'Office','zone':'East','locality':'Kharadi','reraNumber':'',
           'verificationStatus':'Developer Verified','constructionStatus':'Completed','expectedPossession':'Ready',
           'areaRange':'800 sq.ft.','priceRange':'','configurationsSummary':'Office'}
photo_url = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8+eXLfwAJqwP1P6W4nAAAAABJRU5ErkJggg=='
base_property = dict(public_listing('detail','Kharadi',project['officialName']),
                     propertyCode='CLI-0068',projectId=project['id'],gstApplicable=True,gstIncluded=False,
                     maintenanceText='Per sq.ft.: 8.5',maintenanceBasis='Per sq.ft.',maintenanceAmount=8.5)
media = {'id':'fixture-detail-photo','url':photo_url,'category':'Actual Office Interiors','scope':'UNIT',
         'propertyId':base_property['id'],'propertyCode':base_property['propertyCode'],'projectId':project['id'],
         'approvedForPublic':True,'approvalStatus':'Approved','isCover':True,'displayOrder':0}
base_property.update(images=[photo_url],mediaItems=[media])
inventory={'ok':True,'count':1,'items':[base_property]}
projects={'ok':True,'projects':[project]}
detail={'ok':True,'property':base_property,'project':project,'centralMediaLibrary':[]}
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
        modal=page.get_by_role('dialog',name='Sign In to The Leasing Company')
        modal.get_by_label('Email Address',exact=True).fill('fixture@example.invalid')
        modal.get_by_label('Password',exact=True).fill('fixture-only-password')
        modal.locator('form').get_by_role('button',name='Sign In',exact=True).click()
        expect(page.get_by_role('heading', name='Fixture Commercial Building', exact=True).first).to_be_visible(timeout=20000)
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
        expect(page.get_by_text('Applicable · excluded from asking amount',exact=True)).to_be_visible()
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
