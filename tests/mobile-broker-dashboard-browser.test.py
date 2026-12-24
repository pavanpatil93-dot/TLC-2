"""Mounted candidate bundle; read-only public inventory snapshot, no production mutations."""
import json, time, urllib.request
from playwright.sync_api import sync_playwright, expect
from mobile_public_fixture import public_listing

LOCAL = 'http://127.0.0.1:4173'
LIVE = 'https://tlc-pune.onrender.com'
def read(path):
    with urllib.request.urlopen(LIVE + path, timeout=90) as r:
        return json.load(r)
inventory = read('/api/properties/public')
projects = read('/api/projects')
assert inventory.get('ok') and isinstance(inventory.get('items'), list)
print('Live public inventory count:', len(inventory['items']))
# The broker's own draft is synthetic, independent of the public approval queue.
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
        principal = {'id':'fixture-broker','email':'broker@example.invalid','name':'Synthetic Broker','phone':'9999999999','role':'Broker','status':'Active','division':'Commercial','authProvider':'email','tokenVerified':True}
        lead = {'id':'fixture-consented-lead','kind':'Property Enquiry','projectName':'Synthetic routed lead','location':'Kharadi','requesterId':'','requesterName':'Fixture Client','requesterRole':'Registered Client','message':'','status':'New','createdAt':'2026-12-17','updatedAt':'2026-12-17'}
        req = {'id':'fixture-requirement','requirementCode':'REQ-FIXTURE','postedByAccountId':principal['id'],'segment':'Commercial','status':'Active','title':'Office requirement'}
        own = dict(public_listing(),id='fixture-broker-listing',propertyCode='BROKER-FIXTURE',projectName='Synthetic broker listing',submittedById=principal['id'],isLive=False,approvalStatus='Pending Review',verificationStatus='Pending')
        foreign = dict(own,id='foreign-listing',propertyCode='FOREIGN-FIXTURE',projectName='Foreign listing',submittedById='other-account',ownerName=principal['name'])
        def intercept(route):

            path = route.request.url.split('?')[0]
            if '/api/' in path:
                if path.endswith('/api/auth/login'):
                    route.fulfill(json={'ok':True,'data':{'accessToken':'synthetic-only','principal':principal}})
                elif path.endswith('/api/enquiries'):
                    route.fulfill(json={'ok':True,'items':[lead]})
                elif path.endswith('/api/broker-requirements'):
                    route.fulfill(json={'ok':True,'items':[req]})
                elif path.endswith('/api/properties/mine'):
                    route.fulfill(json={'ok':True,'items':[own,foreign]})
                elif path.endswith(('/api/properties/reverification','/api/brokers','/api/reverification-requests')):
                    route.fulfill(json={'ok':True,'items':[]})
                elif path.endswith('/api/brokers/me'):
                    route.fulfill(json={
                        'ok': True,
                        'profile': None,
                        'pendingClaim': None,
                        'membership': {
                            'tier': 'Free',
                            'priceInrMonthly': 0,
                            'activeListingLimit': 50,
                            'activeListingCount': 1,
                            'remainingListings': 49,
                            'contactCreditsBalance': 0,
                            'monthlyCreditsIncluded': 0,
                            'verificationStatus': 'Pending',
                            'paidActivationEnabled': False,
                            'creditLedger': [],
                        },
                    })
                elif path.endswith('/api/brokers/membership/me'):
                    route.fulfill(json={
                        'ok': True,
                        'membership': {
                            'tier': 'Free',
                            'priceInrMonthly': 0,
                            'activeListingLimit': 50,
                            'activeListingCount': 1,
                            'remainingListings': 49,
                            'contactCreditsBalance': 0,
                            'monthlyCreditsIncluded': 0,
                            'verificationStatus': 'Pending',
                            'paidActivationEnabled': False,
                            'creditLedger': [],
                        },
                    })
                elif path.endswith('/api/referrals/my-token'):
                    route.fulfill(json={'ok':True})
                elif route.request.method == 'GET' and path.endswith('/api/properties/public'):
                    route.fulfill(json=inventory)
                elif route.request.method == 'GET' and path.endswith('/api/projects'):
                    route.fulfill(json=projects)
                elif route.request.method == 'GET' and path.endswith('/api/developers'):
                    route.fulfill(json={'ok': True, 'developers': []})
                elif route.request.method == 'GET' and ('/api/intake/' in path or path.endswith('/api/beta/feedback') or path.endswith('/api/brokers')):
                    route.fulfill(json={'ok': True, 'data': {'items': []}, 'items': [], 'count': 0})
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
        modal.get_by_label('Email address', exact=True).fill('broker@example.invalid')
        modal.get_by_role('button', name='Continue with email', exact=True).click()
        modal = page.get_by_role('dialog', name='Enter your password')
        modal.get_by_label('Password', exact=True).fill('fixture-only-password')
        modal.locator('form').get_by_role('button', name='Sign in', exact=True).click()
        expect(modal).not_to_be_visible(timeout=20000)
        expect(page.locator('dialog[open]')).to_have_count(0,timeout=20000)
        page.get_by_role('button', name='Open menu', exact=True).click()
        page.get_by_role('dialog', name='Navigation menu').get_by_role('button', name='Broker Dashboard', exact=True).click()
        expect(page.get_by_role('heading', name='Welcome, Synthetic Broker')).to_be_visible()
        expect(page.get_by_role('button', name='My Posted Listings 1')).to_be_visible()
        expect(page.get_by_role('button', name='My Active Requirements 1')).to_be_visible()
        expect(page.get_by_role('button', name='Active Enquiries 1')).to_be_visible()
        expect(page.get_by_text('Synthetic routed lead', exact=True)).to_be_visible()
        expect(page.get_by_text('Received lead', exact=False)).to_be_visible()
        expect(page.get_by_role('button', name='Post Property', exact=True)).to_be_visible()
        page.get_by_role('button', name='My listings', exact=True).click()
        expect(page.get_by_text('Synthetic broker listing',exact=True)).to_be_visible()
        expect(page.get_by_text('Foreign listing',exact=True)).to_have_count(0)
        expect(page.get_by_role('link',name='Request edit')).to_be_visible()
        expect(page.get_by_role('button',name='Share',exact=True)).to_have_count(0)
        page.get_by_role('button',name='Open menu',exact=True).click()
        page.get_by_role('dialog',name='Navigation menu').get_by_role('button',name='Broker Dashboard',exact=True).click()
        page.get_by_role('button', name='Lead management', exact=True).click()
        expect(page.get_by_text('Synthetic routed lead', exact=True)).to_be_visible()
        assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'), 'Broker workspace overflow'
        print(device, 'broker workspace and server-authorized lead visibility passed')
        browser.close()
