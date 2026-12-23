"""Mounted candidate bundle; read-only public inventory snapshot, no production mutations."""
import json, re, time, urllib.request
from playwright.sync_api import sync_playwright, expect

LOCAL = 'http://127.0.0.1:4173'
# Fixed, version-controlled fixture (tests/fixtures/project-directory.fixture.json).
# No production requests: eligibility rules are exercised deterministically with
# positive (eligible) and negative (placeholder developer, residential, no media) projects.
import pathlib
FX = json.loads((pathlib.Path(__file__).parent / 'fixtures' / 'project-directory.fixture.json').read_text())
GIA_PROJECT = FX['giaProject']
POSITIVES = [p['officialName'] for p in FX['positives']]
NEGATIVES = [p['officialName'] for p in FX['negatives']]
ALL_PROPS = FX['giaProperties'] + FX['positiveProperties']
inventory = dict(ok=True, items=ALL_PROPS, count=len(ALL_PROPS))
projects = dict(ok=True, projects=[GIA_PROJECT, *FX['positives'], *FX['negatives']],
                count=1 + len(FX['positives']) + len(FX['negatives']), centralMediaLibrary=FX['mediaLibrary'])
gia = dict(ok=True, project=GIA_PROJECT, centralMedia=FX['giaMedia'], properties=FX['giaProperties'])
assert gia['project']['id'] == 'prj-cp-0197' and gia['properties'] and gia['centralMedia']
assert inventory['items'] and len(POSITIVES) >= 2 and len(NEGATIVES) >= 3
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
            if '/api/' in path:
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
        page.goto(LOCAL, wait_until='domcontentloaded')
        nav = page.get_by_role('navigation', name='Mobile navigation')
        nav.get_by_role('button', name='Account', exact=True).click()
        page.get_by_role('dialog', name='Navigation menu').get_by_role('button', name='Projects', exact=True).click()
        expect(page.get_by_role('heading', name='Commercial Projects in Pune', exact=True)).to_be_visible(timeout=20000)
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
        search = page.get_by_role('searchbox', name='Search project, developer, locality or RERA number')
        # Positive: eligible fixture projects are listed. Negative: incomplete/restricted ones never are.
        for name in POSITIVES:
            search.fill(name)
            expect(page.get_by_role('button', name='Open ' + name + ' project page', exact=True)).to_be_visible()
        for name in NEGATIVES:
            search.fill(name)
            expect(page.get_by_role('button', name='Open ' + name + ' project page', exact=True)).to_have_count(0)
            expect(page.get_by_role('heading', name='No matching commercial projects')).to_be_visible()
        search.fill('Gera Imperium Alpha')
        cover = page.get_by_role('button', name='Open Gera Imperium Alpha project page', exact=True)
        expect(cover).to_be_visible()
        expect(page.get_by_role('status').filter(has_text='available projects')).to_contain_text('1 available projects')
        page.get_by_role('button', name='Reset', exact=True).click()
        expect(search).to_have_value('')
        search.fill('Gera Imperium Alpha')
        cover.click()
        expect(page.get_by_role('heading', name='Gera Imperium Alpha', exact=True)).to_be_visible(timeout=20000)
        expect(page.get_by_text('TLC Leasing Mandate', exact=True)).to_be_visible()
        expect(page.get_by_role('heading', name='Project & tower gallery')).to_be_visible()
        expect(page.get_by_role('heading', name='Overview & Technical Specifications')).to_be_visible()
        page.get_by_role('button', name=re.compile(r'^View \d+ Propert(?:y|ies)$')).click()
        matrix = page.locator('#tlc-project-units')
        expect(matrix.get_by_role('heading')).to_contain_text('Live Inventory in Gera Imperium Alpha')
        expect(matrix.get_by_role('heading')).to_contain_text('of '+str(len(gia['properties']))+')')
        all_tab = matrix.get_by_role('tab', name=re.compile(r'^All Verified\b'))
        all_tab.click()
        expect(all_tab).to_have_attribute('aria-selected','true')
        expect(matrix.get_by_role('status')).to_contain_text(str(len(gia['properties']))+' matching verified listing')
        lease = matrix.get_by_role('tab', name=re.compile(r'^Lease\b'))
        lease.click()
        expect(lease).to_have_attribute('aria-selected','true')
        matrix.get_by_role('button', name='Clear filters', exact=True).click()
        expect(matrix.get_by_role('status')).to_contain_text('matching verified listing')
        # Hero CTA precedes the enquiry rail's same-named mode toggle in DOM order; target the CTA.
        page.get_by_role('button', name='Schedule Site Visit', exact=True).first.click()
        expect(page.locator('#tlc-project-enquiry').get_by_role('heading', name='Enquire or Schedule Project Visit')).to_be_visible()
        assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'), 'Project detail overflow'
        page.set_viewport_size({'width':320,'height':720})
        assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'), '320px project detail overflow'
        print(device, 'commercial project directory and GIA detail passed; public listings:', len(gia['properties']), 'public media:', len(gia['centralMedia']))
        browser.close()
