"""Mounted candidate bundle: validates live response, empty-state UX and synthetic populated UX only."""
import json, time, urllib.request
from playwright.sync_api import sync_playwright, expect
from mobile_public_fixture import populated_inventory

LOCAL = 'http://127.0.0.1:4173'
LIVE = 'https://tlc-pune.onrender.com'
def read(path):
    with urllib.request.urlopen(LIVE + path, timeout=90) as r:
        return json.load(r)
live_inventory = read('/api/properties/public')
projects = read('/api/projects')
assert live_inventory.get('ok') and isinstance(live_inventory.get('items'), list)
print('Live public inventory count:', len(live_inventory['items']))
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
        inventory = live_inventory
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
        expect(page.locator('#home-property-results [role=status]')).to_contain_text(str(len(live_inventory['items'])), timeout=20000)
        # Exercise an empty API result without changing production, even if live inventory is populated later.
        if live_inventory['items']:
            inventory = {'ok':True,'count':0,'items':[]}
            page.reload(wait_until='domcontentloaded')
        expect(page.get_by_text('No listings available.',exact=True)).to_be_visible(timeout=20000)
        expect(page.get_by_text('No properties match your current filters',exact=True)).to_be_visible()
        expect(page.get_by_role('group',name='Step 1: Property type').get_by_role('button',name='All',exact=True)).to_be_disabled()
        expect(page.get_by_role('region',name='Property assistance')).to_be_visible()
        assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'), 'Empty-inventory layout overflow'
        # Keep every populated-search assertion; data below is browser-intercepted, never published.
        inventory = populated_inventory()
        page.reload(wait_until='domcontentloaded')
        expect(page.locator('#home-property-results [role=status]')).to_contain_text(str(len(inventory['items'])), timeout=20000)
        filters = page.get_by_role('region', name='Property search and filters')
        expect(filters.get_by_role('searchbox')).to_be_visible()
        step1 = filters.get_by_role('group',name='Step 1: Property type')
        step2 = filters.get_by_role('group',name='Step 2: Transaction type')
        step3 = filters.get_by_role('group',name='Step 3: Location')
        step4 = filters.get_by_role('group',name='Step 4: Furnishing')
        expect(step1.get_by_role('button',pressed=True)).to_have_count(0)
        for hidden in [step2,step3,step4]:
            expect(hidden).to_have_count(0)
        expect(filters.get_by_role('button',name='More filters')).to_have_count(0)
        step1.get_by_role('button',name='All',exact=True).click()
        expect(step2).to_be_visible()
        expect(step2.get_by_role('button',pressed=True)).to_have_count(0)
        expect(step3).to_have_count(0)
        step2.get_by_role('button',name='All',exact=True).click()
        expect(step3).to_be_visible()
        expect(step3.get_by_role('button',pressed=True)).to_have_count(0)
        expect(step4).to_have_count(0)
        step3.get_by_role('button',name='All Pune',exact=True).click()
        expect(step4).to_be_visible()
        expect(step4.get_by_role('button',pressed=True)).to_have_count(0)
        step4.get_by_role('button',name='All fit-outs',exact=True).click()
        filters.get_by_role('button', name='More filters').click()
        expect(filters.get_by_role('heading', name='Built-up area', exact=True)).to_be_visible()
        step1.get_by_role('button', name='Office', exact=True).click()
        expect(step1.get_by_role('button',name='Office',exact=True)).to_have_attribute('aria-pressed','true')
        expect(step2.get_by_role('button',pressed=True)).to_have_count(0)
        expect(step3).to_have_count(0)
        expect(step4).to_have_count(0)
        expect(filters.get_by_role('button',name='More filters')).to_have_count(0)
        step2.get_by_role('button',name='All',exact=True).click()
        step3.get_by_role('button',name='All Pune',exact=True).click()
        office_options = step4.get_by_role('button').evaluate_all("(buttons)=>buttons.map(b=>b.getAttribute('aria-label'))")
        assert set(office_options) <= {'All fit-outs','Bare Shell','Warm Shell','Fully Furnished','Co-working'}, office_options
        step4.get_by_role('button',name='All fit-outs',exact=True).click()
        step3.get_by_role('button').nth(1).click()
        expect(step4.get_by_role('button',pressed=True)).to_have_count(0)
        filters.get_by_role('button',name='Clear all',exact=True).click()
        expect(step1.get_by_role('button',pressed=True)).to_have_count(0)
        expect(step2).to_have_count(0)
        expect(page.get_by_role('heading', name='Featured commercial properties', exact=True)).to_be_visible()
        expect(page.get_by_role('region', name='Property assistance')).to_be_visible()
        assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'), 'Horizontal page overflow'
        assert page.locator('#home-property-results').evaluate('(e) => e.compareDocumentPosition(document.querySelector("[aria-label=\\\"Property assistance\\\"]")) & Node.DOCUMENT_POSITION_FOLLOWING'), 'Assistance precedes results'
        print(device, 'mobile homepage: empty and populated synthetic UI passed; live count:', len(live_inventory['items']))
        nav = page.get_by_role('navigation', name='Mobile navigation')
        for label in ['Home','Explore','Shorts','Saved','Account']:
            expect(nav.get_by_role('button', name=label, exact=True)).to_be_visible()
        expect(nav.get_by_role('button', name='Home', exact=True)).to_have_attribute('aria-current','page')
        nav.get_by_role('button', name='Account', exact=True).click()
        expect(page.get_by_role('dialog', name='Navigation menu')).to_be_visible()
        expect(page.get_by_role('dialog', name='Navigation menu').get_by_role('button', name='Projects', exact=True)).to_be_visible()
        page.get_by_role('button', name='Close navigation menu').click()
        expect(page.get_by_role('dialog', name='Navigation menu')).not_to_be_visible()
        nav.get_by_role('button', name='Explore', exact=True).click()
        expect(nav.get_by_role('button', name='Explore', exact=True)).to_have_attribute('aria-current','page')
        page.get_by_role('button',name='Locations — geographic discovery').click()
        geography = page.get_by_role('region',name='Geographic property discovery')
        geography.get_by_role('button',name='Recorded locations',exact=True).click()
        plot = geography.get_by_role('group',name='Recorded geographic locations')
        expect(plot.get_by_role('button')).to_have_count(1)
        expect(geography.get_by_role('heading',name='Fixture Office West',exact=True)).to_be_visible()
        plot.get_by_role('button').click()
        expect(geography.get_by_role('heading',name='Fixture Office East',exact=True)).to_be_visible()
        expect(geography.get_by_role('heading',name='Fixture Office West',exact=True)).to_have_count(0)
        geography.get_by_role('button',name='Show all matching locations').click()
        expect(geography.get_by_role('heading',name='Fixture Office West',exact=True)).to_be_visible()
        assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'), 'Geographic discovery overflow'
        nav.get_by_role('button', name='Home', exact=True).click()
        expect(nav.get_by_role('button', name='Home', exact=True)).to_have_attribute('aria-current','page')
        page.set_viewport_size({'width':320,'height':720})
        header = page.locator('header').first
        expect(header.get_by_role('button', name='List Property Free')).to_be_visible()
        assert header.evaluate('(e) => e.scrollWidth <= e.clientWidth + 1'), 'Compact header overflow'
        assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'), '320px page overflow'
        print(device, 'mobile shell passed, including 320px header and navigation')
        browser.close()
