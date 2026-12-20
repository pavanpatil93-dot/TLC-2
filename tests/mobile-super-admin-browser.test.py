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
        page_errors = []
        page.on('pageerror', lambda error: page_errors.append(str(error)))
        principal = {'id':'synthetic-admin','email':'fixture@theleasingcompany.in','name':'Synthetic Admin','phone':'9999999999','role':'Super Administrator','status':'Active','division':'Commercial','authProvider':'staff','tokenVerified':True}
        sample = inventory['items'][0]
        code = sample['propertyCode']
        pid = sample['id']
        vault_reads = []
        session = {'active': False}
        def auth_response(route):
            route.fulfill(json={'ok':True,'data':{'accessToken':'synthetic-only','principal':principal}})
        def intercept(route):
            path = route.request.url.split('?')[0]
            if '/api/' in path:
                if path.endswith('/api/auth/login') and route.request.method == 'POST':
                    assert route.request.post_data_json.get('requireStaff') is True
                    session['active'] = True
                    auth_response(route)
                elif path.endswith('/api/auth/refresh'):
                    if session['active']:
                        auth_response(route)
                    else:
                        route.fulfill(status=401,json={'ok':False})
                elif '/api/admin/' in path and route.request.headers.get('authorization') != 'Bearer synthetic-only':
                    route.fulfill(status=401,json={'ok':False})
                elif path.endswith('/api/admin/inventory/reconciliation-status'):
                    route.fulfill(json={'ok':True,'sheetConfirmedCodes':1,'storedRows':1,'publishableRows':1})
                elif path.endswith(('/api/intake/submissions','/api/intake/invitations','/api/beta/feedback')):
                    assert route.request.headers.get('authorization') == 'Bearer synthetic-only'
                    route.fulfill(json={'ok':True,'data':{'items':[]}})
                elif path.endswith('/api/admin/cards/'+pid):
                    assert route.request.headers.get('authorization') == 'Bearer synthetic-only', 'Private lookup requires authenticated request'
                    vault_reads.append(route.request.method)
                    assert route.request.method == 'GET'
                    route.fulfill(json={'ok':True,'vault':{'propertyId':pid,'unitNumber':'SYN-01','ownerName':'Synthetic Owner','ownerPhone':'9999999999','source':'Fixture only'}})
                elif path.endswith('/api/admin/dashboard-summary'):
                    route.fulfill(json={'ok':True,'stats':{},'projectsSource':'fixture','masterSheetSync':None})
                elif path.endswith('/api/admin/traffic'):
                    route.fulfill(json={'ok':True,'report':{'visitors':0,'live':0,'views':0,'seconds':0,'whatsapp':0,'calls':0,'trend':[],'sources':[],'listings':[]}})
                elif path.endswith('/api/admin/operational-dashboard'):
                    route.fulfill(status=503,json={'ok':False,'code':'OPERATIONAL_SOURCE_UNAVAILABLE'})
                elif path.endswith('/api/admin/users'):
                    route.fulfill(json={'ok':True,'users':[principal]})
                elif path.endswith(('/api/enquiries','/api/reverification-requests','/api/properties/reverification','/api/brokers','/api/broker-requirements','/api/admin/central-media','/api/admin/properties/source-missing')):
                    route.fulfill(json={'ok':True,'items':[]})
                elif path.endswith('/api/admin/incomplete-inventory'):
                    route.fulfill(json={'ok':True,'incompleteRecords':[],'duplicateRecords':[],'resolvedCount':0})
                elif path.endswith('/api/referrals/my-token'):
                    route.fulfill(json={'ok':True})
                elif route.request.method == 'GET' and path.endswith('/api/properties/public'):
                    route.fulfill(json=dict(inventory,items=[sample],count=1))
                elif route.request.method == 'GET' and path.endswith('/api/projects'):
                    route.fulfill(json=projects)
                else:
                    print('Unhandled synthetic API route:', route.request.method, path.replace(LOCAL,''),flush=True)
                    # An unsupported fixture endpoint isn't evidence of an invalid authenticated session.
                    route.fulfill(status=404 if session['active'] else 401, json={'ok': False})
            elif route.request.url.startswith(LOCAL + '/'):
                route.continue_()
            else:
                route.abort()
        page.route('**/*', intercept)
        page.goto(LOCAL, wait_until='domcontentloaded')
        expect(page.get_by_role('heading', name='Commercial properties in Pune', exact=True)).to_be_visible(timeout=20000)
        expect(page.get_by_role('button', name='Private contacts for '+code)).to_have_count(0)
        page.get_by_role('button', name='Team Portal', exact=True).last.click()
        page.get_by_label('Staff email (any provider)').fill('fixture@theleasingcompany.in')
        page.get_by_label('Team Password').fill('synthetic-only')
        page.get_by_role('button', name='Enter Admin Portal').click()
        expect(page.locator('dialog[open]')).to_have_count(0,timeout=20000)
        assert session['active'], 'Staff login never reached the synthetic API'
        nav = page.get_by_role('navigation', name='Mobile navigation')
        expect(nav.get_by_role('button', name='Inventory', exact=True)).to_be_visible(timeout=20000)
        page.get_by_role('button', name='Open menu').click()
        page.get_by_role('dialog',name='Navigation menu').get_by_role('button', name='Users & Access', exact=True).click()
        expect(page.get_by_role('heading',name='Workspace controls')).to_be_visible(timeout=20000)
        page.get_by_label('Show full contacts where already permitted').check()
        nav.get_by_role('button', name='Inventory', exact=True).click()
        row = page.get_by_role('list', name='Super Admin inventory').get_by_role('listitem').filter(has=page.get_by_role('button', name='Private contacts for '+code))
        expect(row).to_be_visible(timeout=20000)
        expect(row.get_by_role('button', name='Edit '+code)).to_be_visible()
        expect(row.get_by_role('button', name='Review publication for '+code)).to_be_visible()
        assert len(vault_reads)==0, 'Private lookup occurred before explicit request'
        row.get_by_role('button', name='Private contacts for '+code).click()
        expect(row.get_by_text('Synthetic Owner', exact=True)).to_be_visible(timeout=15000)
        expect(row.get_by_role('link', name='Call Owner')).to_have_attribute('href','tel:+919999999999')
        expect(row.get_by_role('button', name='Mark verified')).to_be_visible()
        assert len(vault_reads)==1
        row.get_by_role('button', name='Private contacts for '+code).click()
        expect(row.get_by_text('Synthetic Owner', exact=True)).to_have_count(0)
        assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'), 'Admin mobile overflow'
        assert not page_errors, page_errors
        print(device, 'Super Admin private contacts and review controls passed; no live writes')
        browser.close()
