"""Mounted candidate with deterministic public-shaped data, independent of archived production inventory."""
import json, time, urllib.request
from playwright.sync_api import sync_playwright, expect

LOCAL = 'http://127.0.0.1:4173'
project = dict(id='prj-cp-0197', officialName='Gera Imperium Alpha', locality='Kharadi',
               division='Commercial', developerName='Fixture developer', constructionStatus='Ready to Move',
               verificationStatus='Developer Verified', expectedPossession='', category='Commercial', subcategory='Office Space', zone='Pune',
               reraNumber='', developerId='fixture-dev', areaRange='', priceRange='', configurationsSummary='')
unit = dict(id='unit-1', propertyCode='CP-FIXTURE', projectId=project['id'], projectName=project['officialName'],
            location='Kharadi', portfolio='Commercial', propertyType='Office', transactionType='Lease',
            tab='Off Lease', approvalStatus='Approved', verificationStatus='Verified', availabilityStatus='Available',
            archiveStatus='Active', carpetAreaSqFt=600, builtUpAreaSqFt=850, priceOrRent=42500, rent=42500,
            images=[], mediaItems=[], furnishing='Furnished', dateAdded='2026-12-01',
            unitNumber='', floor='', subType='', priceSale=None, deposit=None, roiPercent=None,
            possession='', lastVerifiedDate='2026-12-01', verifiedBy='', ownerName='', ownerPhone='',
            source='Direct Owner', remarks='', lastUpdated='2026-12-01')
media = dict(id='cover-1', projectId=project['id'], projectName=project['officialName'], scope='PROJECT',
             category='Building Exterior', isProjectCover=True, approvalStatus='Approved', approvedForPublic=True,
             url=LOCAL+'/fixture-cover.png', displayOrder=1)
inventory = dict(ok=True, items=[unit], count=1)
projects = dict(ok=True, projects=[project,dict(project,id='prj-fixture-2',officialName='Second Fixture Park')],
                centralMediaLibrary=[media], count=2)
gia = dict(ok=True, project=project, properties=[unit], centralMedia=[media])
assert gia.get('ok') and gia.get('project', {}).get('id') == 'prj-cp-0197' and gia.get('properties') and gia.get('centralMedia')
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
        def intercept(route):
            path = route.request.url.split('?')[0]
            if path == LOCAL + '/fixture-cover.png':
                import base64
                route.fulfill(content_type='image/png', body=base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='))
            elif '/api/' in path:
                if route.request.method == 'GET' and path.endswith('/api/properties/public'):
                    route.fulfill(json=inventory)
                elif route.request.method == 'GET' and path.endswith('/api/projects'):
                    route.fulfill(json=projects)
                elif route.request.method == 'GET' and path.endswith('/api/public/projects/prj-cp-0197'):
                    route.fulfill(json=gia)
                else:
                    route.fulfill(status=401, json={'ok': False})
            elif route.request.url.startswith(LOCAL + '/'):
                route.continue_()
            else:
                route.abort()
        page.route('**/*', intercept)
        page_errors = []
        page.on('pageerror', lambda error: page_errors.append(str(error)))
        page.goto(LOCAL, wait_until='domcontentloaded')
        nav = page.get_by_role('navigation', name='Mobile navigation')
        try:
            nav.get_by_role('button', name='Projects', exact=True).click()
        except Exception as error:
            raise AssertionError(f'Mobile navigation failed; browser errors: {page_errors}; URL: {page.url}') from error
        expect(page.get_by_role('heading', name='Commercial projects', exact=True)).to_be_visible(timeout=20000)
        # Verify equal row heights and bottom-aligned actions at a desktop breakpoint.
        original_viewport = page.viewport_size
        page.set_viewport_size({'width':1440,'height':1000})
        cards = page.locator('[data-card-kind="project"]')
        expect(cards.nth(1)).to_be_visible(timeout=20000)
        page.wait_for_function("""() => {
            const cards = [...document.querySelectorAll('[data-card-kind="project"]')];
            return cards.length >= 2 && Math.abs(cards[0].getBoundingClientRect().top - cards[1].getBoundingClientRect().top) < 2;
        }""")
        geometry = cards.evaluate_all("""cards => {
            const firstTop = cards[0].getBoundingClientRect().top;
            return cards.filter(card => Math.abs(card.getBoundingClientRect().top-firstTop)<2).map(card => ({
                bottom:card.getBoundingClientRect().bottom,
                actionBottom:card.querySelector('[data-card-footer]').getBoundingClientRect().bottom
            }));
        }""")
        assert len(geometry)>=2, 'Expected at least two desktop cards in a row'
        assert max(g['bottom'] for g in geometry)-min(g['bottom'] for g in geometry)<=2, 'Card bottom alignment'
        assert max(g['actionBottom'] for g in geometry)-min(g['actionBottom'] for g in geometry)<=2, 'Card action alignment'
        page.set_viewport_size(original_viewport)
        expect(cards.first).to_be_visible()
        assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'), 'Mobile card overflow'
        search = page.get_by_role('searchbox', name='Search projects and developers')
        search.fill('Gera Imperium Alpha')
        cover = page.get_by_role('button', name='View Gera Imperium Alpha project details', exact=True)
        expect(cover).to_be_visible()
        expect(page.get_by_role('status').filter(has_text='matching projects')).to_contain_text('1 matching projects')
        page.get_by_role('button', name='Clear filters', exact=True).click()
        expect(search).to_have_value('')
        search.fill('Gera Imperium Alpha')
        cover.click()
        expect(page.get_by_role('heading', name='Gera Imperium Alpha', exact=True)).to_be_visible(timeout=20000)
        expect(page.get_by_text('TLC Leasing Mandate', exact=True)).to_be_visible()
        expect(page.get_by_role('heading', name='Project & tower gallery')).to_be_visible()
        expect(page.get_by_role('heading', name='Building Specifications & Campus Profile')).to_be_visible()
        page.get_by_role('link', name='View properties', exact=True).click()
        matrix = page.locator('#tlc-project-units')
        expect(matrix.get_by_role('heading')).to_contain_text('Project listings')
        expect(matrix.get_by_role('status')).to_contain_text(str(len(gia['properties']))+' matching listings')
        lease = matrix.get_by_role('button', name='Lease', exact=True)
        lease.click()
        expect(lease).to_have_attribute('aria-pressed','true')
        matrix.get_by_role('button', name='Clear filters', exact=True).click()
        expect(matrix.get_by_role('status')).to_contain_text(str(len(gia['properties']))+' matching listings')
        page.get_by_role('link', name='Enquire / site visit').click()
        expect(page.locator('#tlc-project-enquiry').get_by_role('heading', name='Enquire or Schedule Project Visit')).to_be_visible()
        assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'), 'Project detail overflow'
        page.set_viewport_size({'width':320,'height':720})
        assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'), '320px project detail overflow'
        print(device, 'commercial project directory and GIA detail passed; public listings:', len(gia['properties']), 'public media:', len(gia['centralMedia']))
        browser.close()
