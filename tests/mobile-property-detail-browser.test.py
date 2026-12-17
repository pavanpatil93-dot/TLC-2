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
detail = read('/api/public/properties/cli-0068')
assert detail.get('ok') and detail.get('property', {}).get('propertyCode') == 'CLI-0068'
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
                elif route.request.method == 'GET' and path.endswith('/api/public/properties/cli-0068'):
                    route.fulfill(json=detail)
                else:
                    route.fulfill(status=401, json={'ok': False})
            elif route.request.url.startswith(LOCAL + '/'):
                route.continue_()
            else:
                route.abort()
        page.route('**/*', intercept)
        page.goto(LOCAL + '/properties/cli-0068', wait_until='domcontentloaded')
        expect(page.get_by_role('heading', name='Gera Imperium Alpha', exact=True).first).to_be_visible(timeout=20000)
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
        page.get_by_role('button', name='Share on WhatsApp', exact=True).first.click()
        expect(page.get_by_role('heading', name='Executive WhatsApp Share')).to_be_visible()
        expect(page.get_by_role('button', name='Send via WhatsApp')).to_be_visible()
        page.get_by_role('button', name='Close share dialog').click()
        action = page.get_by_role('link', name='WhatsApp enquiry', exact=True)
        expect(action).to_have_attribute('href', __import__('re').compile(r'^https://wa\.me/919766880099\?text='))
        page.get_by_role('link', name='Request site visit', exact=True).click()
        expect(page.locator('#tlc-property-enquiry').get_by_role('heading', name='Arrange Inspection or Enquiry')).to_be_visible()
        expect(page.locator('#tlc-property-enquiry').get_by_role('button', name='Sign in to continue')).to_be_visible()
        assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'), 'Property page overflow'
        page.set_viewport_size({'width':320,'height':720})
        assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'), '320px property page overflow'
        print(device, 'mobile property details passed; gallery controls, share and authenticated enquiry gate')
        browser.close()
