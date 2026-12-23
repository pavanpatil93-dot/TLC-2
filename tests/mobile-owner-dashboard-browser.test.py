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
assert inventory.get('ok') and isinstance(inventory.get('items'), list)
# Empty production inventory is valid after an intentional reset. Use a deterministic owner fixture.
owner_fixture = {'id':'fixture-base','propertyCode':'FIXTURE-BASE','portfolio':'Commercial','tab':'Off Lease','transactionType':'Lease','propertyType':'Office','projectName':'Fixture Building','location':'Kharadi','builtUpAreaSqFt':800,'carpetAreaSqFt':560,'priceOrRent':40000,'rent':40000,'priceSale':None,'priceMode':'public','archiveStatus':'Active','availabilityStatus':'Available','verificationStatus':'Verified','approvalStatus':'Approved','images':[]}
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
        principal = {'id':'fixture-owner','email':'owner@example.invalid','name':'Synthetic Owner','phone':'9999999999','role':'Property Owner','status':'Active','division':'Commercial','authProvider':'email','tokenVerified':True}
        listing = dict(owner_fixture,id='fixture-owner-listing',propertyCode='OWNER-FIXTURE',projectName='Synthetic owned property',submittedById=principal['id'],isLive=False,approvalStatus='Pending Review',verificationStatus='Pending',availabilityStatus='Not Confirmed')
        writes = []
        def intercept(route):
            path = route.request.url.split('?')[0]
            if '/api/' in path:
                if path.endswith('/api/auth/login'):
                    route.fulfill(json={'ok':True,'data':{'accessToken':'synthetic-only','principal':principal}})
                elif path.endswith('/api/properties/mine'):
                    route.fulfill(json={'ok':True,'items':[listing]})
                elif path.endswith('/api/properties/fixture-owner-listing'):
                    assert route.request.method == 'PATCH'
                    body=route.request.post_data_json
                    assert set(body) in ({'availabilityStatus'},{'priceOrRent','builtUpAreaSqFt'})
                    writes.append(body)
                    listing.update(body)
                    if 'priceOrRent' in body:
                        listing.update(approvalStatus='Pending Review',verificationStatus='Pending',isLive=False)
                    route.fulfill(json={'ok':True,'item':listing})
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
        modal = page.get_by_role('dialog', name='Welcome to TLC')
        modal.get_by_label('Email address', exact=True).fill('owner@example.invalid')
        modal.get_by_role('button', name='Continue with email', exact=True).click()
        modal = page.get_by_role('dialog', name='Enter your password')
        modal.get_by_label('Password', exact=True).fill('fixture-only-password')
        modal.locator('form').get_by_role('button', name='Sign in', exact=True).click()
        expect(modal).not_to_be_visible(timeout=20000)
        expect(page.get_by_role('heading', name='Welcome, Synthetic Owner')).to_be_visible(timeout=20000)
        expect(page.get_by_role('button', name='My Posted Listings 1')).to_be_visible()
        expect(page.get_by_role('button', name='Verified & Live 0')).to_be_visible()
        expect(page.get_by_role('button', name='Pending Review 1')).to_be_visible()
        expect(page.get_by_text('Synthetic owned property', exact=True)).to_be_visible()
        page.get_by_role('button', name='Manage Listings', exact=True).click()
        expect(page.get_by_role('heading', name='My Property Listings')).to_be_visible()
        expect(page.get_by_text('Synthetic owned property', exact=True)).to_be_visible()
        expect(page.get_by_role('link', name='Request edit')).to_be_visible()
        page.get_by_label('Availability for OWNER-FIXTURE').select_option(label='On Hold')
        expect(page.get_by_label('Availability for OWNER-FIXTURE')).to_have_value('On Hold')
        assert writes == [{'availabilityStatus':'On Hold'}]
        page.get_by_role('button',name='Edit price & specifications').click()
        page.get_by_label('New monthly rent (₹)' if listing['tab'] in ['Off Lease','Shop Lease'] else 'New asking sale price (₹)').fill('1234567')
        page.get_by_label('New built-up area (sq.ft)').fill('9876')
        page.get_by_role('button',name='Submit changes for review').click()
        expect(page.get_by_role('button',name='Submit changes for review')).to_have_count(0,timeout=20000)
        assert writes == [{'availabilityStatus':'On Hold'},{'priceOrRent':1234567,'builtUpAreaSqFt':9876}],writes
        expect(page.get_by_text('Not live',exact=False)).to_be_visible()
        assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'), 'Owner workspace overflow'
        print(device, 'owner summary, publication status and simulated availability update passed')
        browser.close()
