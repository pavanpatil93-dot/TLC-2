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
        nav = page.get_by_role('navigation', name='Mobile navigation')
        nav.get_by_role('button', name='Explore', exact=True).click()
        expect(nav.get_by_role('button', name='Explore', exact=True)).to_have_attribute('aria-current','page')
        filters = page.get_by_role('region', name='Commercial property filters')
        expect(filters.get_by_role('heading', name='Explore properties')).to_be_visible(timeout=20000)
        expect(page.get_by_role('status').filter(has_text='properties').first).to_contain_text(str(len(inventory['items'])), timeout=20000)
        office = filters.get_by_role('button', name='Office', exact=True)
        office.click()
        expect(office).to_have_attribute('aria-pressed','true')
        lease = filters.get_by_role('button', name='Lease', exact=True)
        lease.click()
        expect(lease).to_have_attribute('aria-pressed','true')
        more = filters.get_by_role('button', name='More filters', exact=True)
        expect(filters.get_by_role('button', name='Warehouse', exact=True)).not_to_be_visible()
        more.click()
        expect(more).to_have_attribute('aria-expanded','true')
        expect(filters.get_by_role('button', name='Warehouse', exact=True)).to_be_visible()
        expect(filters.get_by_role('heading', name='Maximum budget')).to_be_visible()
        expect(filters.get_by_role('heading', name='Built-up area')).to_be_visible()
        expect(filters.get_by_role('link', name='Share filters on WhatsApp')).to_be_visible()
        filters.get_by_role('button', name='Clear all', exact=True).click()
        expect(office).to_have_attribute('aria-pressed','false')
        expect(lease).to_have_attribute('aria-pressed','false')
        expect(more).to_have_attribute('aria-expanded','false')
        expect(page.get_by_role('status').filter(has_text='properties').first).to_contain_text(str(len(inventory['items'])))
        search = filters.get_by_role('searchbox')
        search.fill('Gera Imperium Alpha')
        expect(search).to_have_value('Gera Imperium Alpha')
        expect(page.get_by_role('status').filter(has_text='properties').first).not_to_contain_text(str(len(inventory['items'])))
        filters.get_by_role('button', name='Clear all', exact=True).click()
        expect(search).to_have_value('')
        assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'), 'Explore page overflow'
        page.set_viewport_size({'width':320,'height':720})
        assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'), '320px Explore page overflow'
        print(device, 'mobile Explore passed; filter reset and verified inventory snapshot:', len(inventory['items']))
        browser.close()
