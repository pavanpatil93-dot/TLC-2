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
        state = {'available':False,'playback':0}
        item = {'shortId':'fixture-short','provider':'youtube','sourceUrl':'https://www.youtube.com/watch?v=AbCdEf123_-','category':'property-tour','associations':[{'type':'property','publicRef':'cli-0068'}],'playback':{'mode':'external-link','url':'https://www.youtube.com/watch?v=AbCdEf123_-'}}
        def intercept(route):
            path = route.request.url.split('?')[0]
            if '/api/' in path:
                if path.endswith('/api/public/shorts/status'):
                    route.fulfill(json={'ok':True,'available':state['available']},headers={'Cache-Control':'private, no-store'})
                elif path.endswith('/api/public/shorts'):
                    route.fulfill(json={'items':[item] if 'category=project-tour' not in route.request.url else [],'nextCursor':None},headers={'Cache-Control':'private, no-store'})
                elif path.endswith('/api/public/shorts/fixture-short/playback'):
                    state['playback'] += 1
                    route.fulfill(json={'mode':'external-link','provider':'youtube','url':item['sourceUrl']},headers={'Cache-Control':'private, no-store'})
                elif route.request.method == 'GET' and path.endswith('/api/properties/public'):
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
        page.goto(LOCAL+'/shorts', wait_until='domcontentloaded')
        expect(page.get_by_text('Video publication is not available yet.',exact=False)).to_be_visible(timeout=20000)
        expect(page.locator('iframe')).to_have_count(0)
        expect(page.get_by_role('heading',name='Video moderation')).to_have_count(0)
        state['available']=True
        page.reload(wait_until='domcontentloaded')
        expect(page.get_by_role('heading',name='TLC Shorts',exact=True)).to_be_visible(timeout=20000)
        expect(page.get_by_role('button',name='Prepare original video')).to_be_visible(timeout=20000)
        assert state['playback']==0
        expect(page.locator('iframe')).to_have_count(0)
        page.get_by_role('button',name='Prepare original video').click()
        expect(page.get_by_role('link',name='Watch on YouTube',exact=False)).to_have_attribute('href',item['sourceUrl'])
        assert state['playback']==1
        page.get_by_role('navigation',name='Filter Shorts by category').get_by_role('button',name='Projects',exact=True).click()
        expect(page.get_by_text('No Shorts available',exact=False)).to_be_visible(timeout=20000)
        assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1')
        print(device,'Shorts unavailable and synthetic approved feed, playback gating and mobile filters passed')
        browser.close()
