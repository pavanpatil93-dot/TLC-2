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
        # Deliberately cover legacy rows without lastUpdated, while keeping other fixtures canonical.
        legacy = dict(inventory['items'][1])
        legacy.pop('lastUpdated')
        fixture = dict(inventory, items=[inventory['items'][0], legacy])
        def intercept(route):
            path = route.request.url.split('?')[0]
            if '/api/' in path:
                if route.request.method == 'GET' and path.endswith('/api/properties/public'):
                    route.fulfill(json=fixture)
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
        nav = page.get_by_role('navigation', name='Mobile navigation')
        nav.get_by_role('button', name='Explore', exact=True).click()
        expect(nav.get_by_role('button', name='Explore', exact=True)).to_have_attribute('aria-current','page')
        filters = page.get_by_role('region', name='Commercial property filters')
        expect(filters.get_by_role('heading', name='Explore properties')).to_be_visible(timeout=20000)
        expect(page.get_by_role('status').filter(has_text='properties').first).to_contain_text(str(len(inventory['items'])), timeout=20000)
        # Verify equal row heights and bottom-aligned actions at a desktop breakpoint.
        original_viewport = page.viewport_size
        page.set_viewport_size({'width':1440,'height':1000})
        cards = page.locator('[data-card-kind="property"]')
        expect(cards.nth(1)).to_be_visible(timeout=20000)
        page.wait_for_function("""() => {
            const cards = [...document.querySelectorAll('[data-card-kind="property"]')];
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
        assert not page_errors, page_errors
        print(device, 'mobile Explore passed; filter reset and verified inventory snapshot:', len(inventory['items']))
        browser.close()
