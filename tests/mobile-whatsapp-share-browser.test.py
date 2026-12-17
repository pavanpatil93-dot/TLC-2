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
gia = read('/api/public/projects/prj-cp-0197')
assert detail.get('ok') and gia.get('ok')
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
                elif route.request.method == 'GET' and path.endswith('/api/public/projects/prj-cp-0197'):
                    route.fulfill(json=gia)
                else:
                    route.fulfill(status=401, json={'ok': False})
            elif route.request.url.startswith(LOCAL + '/'):
                route.continue_()
            else:
                route.abort()
        page.route('**/*', intercept)
        for kind, slug, title in [('properties','cli-0068','Executive WhatsApp Share'),('projects','prj-cp-0197','Executive Project WhatsApp Share')]:
            page.goto(LOCAL+'/'+kind+'/'+slug, wait_until='domcontentloaded')
            page.get_by_role('button', name='Share on WhatsApp', exact=True).first.click(timeout=20000)
            modal = page.get_by_role('dialog', name=title)
            expect(modal).to_be_visible()
            msg = modal.get_by_label('Preview message')
            expect(msg).to_have_value(__import__('re').compile('https://www.theleasingcompany.in/'+kind+'/'+slug))
            send = modal.get_by_role('link', name='Send via WhatsApp')
            expect(send).to_have_attribute('href', __import__('re').compile(r'^https://wa\.me/\?text='))
            recipient = modal.get_by_label('Optional client WhatsApp number')
            recipient.fill('abc')
            expect(modal.get_by_text('Enter a valid number', exact=False)).to_be_visible()
            expect(modal.locator('[aria-label="Send via WhatsApp"]')).to_have_attribute('aria-disabled','true')
            recipient.fill('')
            expect(send).to_have_attribute('aria-disabled','false')
            assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'), 'Share modal overflow'
            modal.get_by_role('button', name='Close share dialog').click()
            expect(modal).not_to_be_visible()
        print(device, 'property and project sharing passed, no messages sent')
        browser.close()
