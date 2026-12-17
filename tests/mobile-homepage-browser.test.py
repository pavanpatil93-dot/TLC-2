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
        def intercept(route):
            path = route.request.url.split('?')[0]
            if '/api/' in path:
                if route.request.method == 'GET' and path.endswith('/api/properties/public'):
                    route.fulfill(json=inventory)
                elif route.request.method == 'GET' and path.endswith('/api/projects'):
                    route.fulfill(json=projects)
                else:
                    route.fulfill(status=401, json={'ok': False})
            elif route.request.url.startswith(LOCAL + '/'):
                route.continue_()
            else:
                route.abort()
        page.route('**/*', intercept)
        page.goto(LOCAL, wait_until='domcontentloaded')
        expect(page.get_by_role('heading', name='Commercial properties in Pune', exact=True)).to_be_visible(timeout=20000)
        expect(page.get_by_role('heading', name='Featured commercial properties', exact=True)).to_be_visible()
        expect(page.locator('#home-property-results [role=status]')).to_contain_text(str(len(inventory['items'])), timeout=20000)
        filters = page.get_by_role('region', name='Property search and filters')
        expect(filters.get_by_role('searchbox')).to_be_visible()
        expect(filters.get_by_role('button', name='Office', exact=True)).to_be_visible()
        filters.get_by_role('button', name='Office', exact=True).click()
        expect(filters.get_by_role('button', name='Office', exact=True)).to_have_attribute('aria-pressed','true')
        expect(page.get_by_role('heading', name='Matching commercial properties', exact=True)).to_be_visible()
        filters.get_by_role('button', name='More filters').click()
        expect(filters.get_by_role('heading', name='Built-up area', exact=True)).to_be_visible()
        filters.get_by_role('button', name='Clear all', exact=True).click()
        expect(page.get_by_role('heading', name='Featured commercial properties', exact=True)).to_be_visible()
        expect(page.get_by_role('region', name='Property assistance')).to_be_visible()
        assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'), 'Horizontal page overflow'
        assert page.locator('#home-property-results').evaluate('(e) => e.compareDocumentPosition(document.querySelector("[aria-label=\\\"Property assistance\\\"]")) & Node.DOCUMENT_POSITION_FOLLOWING'), 'Assistance precedes results'
        print(device, 'mobile homepage passed; public inventory count:', len(inventory['items']))
        browser.close()
