"""Mounted TLC Shorts acceptance using only synthetic API responses, no provider requests or production writes."""
import os
import re
import time
import urllib.request
from playwright.sync_api import sync_playwright, expect

LOCAL = 'http://127.0.0.1:4173'
for _ in range(40):
    try:
        urllib.request.urlopen(LOCAL, timeout=2).close()
        break
    except Exception:
        time.sleep(1)
else:
    raise RuntimeError('Candidate server unavailable')

with sync_playwright() as p:
    engines = [(p.chromium, 'Pixel 7')]
    if not os.environ.get('TLC_CHROMIUM_ONLY'):
        engines.append((p.webkit, 'iPhone 13'))
    for engine, device in engines:
        launch = {'executable_path': os.environ['TLC_CHROMIUM_BINARY']} if engine == p.chromium and os.environ.get('TLC_CHROMIUM_BINARY') else {}
        browser = engine.launch(**launch)
        try:
            ctx = browser.new_context(**p.devices[device], service_workers='block')
            page = ctx.new_page()
            state = {'available':False, 'feed':0, 'playback':0, 'association':0}
            item = {'shortId':'fixture-short','provider':'youtube','sourceUrl':'https://www.youtube.com/watch?v=AbCdEf123_-','category':'property-tour','associations':[{'type':'property','publicRef':'cli-0068'}],'playback':{'mode':'external-link','url':'https://www.youtube.com/watch?v=AbCdEf123_-'}}
            headers = {'Cache-Control':'private, no-store'}
            def intercept(route):
                url = route.request.url
                path = url.split('?')[0]
                if path.endswith('/api/public/shorts/status'):
                    route.fulfill(json={'ok':True,'available':state['available']},headers=headers)
                elif path.endswith('/api/public/shorts'):
                    state['feed'] += 1
                    route.fulfill(json={'items':[item] if 'category=project-tour' not in url else [],'nextCursor':None},headers=headers)
                elif path.endswith('/api/public/shorts/fixture-short/playback'):
                    state['playback'] += 1
                    route.fulfill(json={'mode':'external-link','provider':'youtube','url':item['sourceUrl']},headers=headers)
                elif path.endswith('/api/public/shorts/fixture-short/association'):
                    state['association'] += 1
                    route.fulfill(json={'kind':'canonical-path','type':'property','publicRef':'cli-0068','path':'/properties/cli-0068'},headers=headers)
                elif path.endswith('/api/properties/public'):
                    route.fulfill(json={'ok':True,'items':[],'count':0},headers=headers)
                elif path.endswith('/api/projects'):
                    route.fulfill(json={'ok':True,'projects':[],'count':0,'centralMediaLibrary':[]},headers=headers)
                elif '/api/' in path:
                    route.fulfill(status=401,json={'ok':False})
                elif url.startswith(LOCAL + '/'):
                    route.continue_()
                else:
                    route.abort()
            page.route('**/*',intercept)
            page.goto(LOCAL,wait_until='domcontentloaded')
            mobile_nav=page.get_by_role('navigation',name='Mobile navigation')
            mobile_nav.get_by_role('button',name='Shorts',exact=True).click()
            expect(page).to_have_url(re.compile(r'/shorts
            expect(page.get_by_text('Video publication is not available yet.',exact=False)).to_be_visible(timeout=20000)
            assert state['feed']==0
            expect(page.locator('iframe')).to_have_count(0)
            state['available']=True
            page.get_by_role('button',name='Retry video availability').click()
            expect(page.get_by_role('button',name='Prepare original video')).to_be_visible(timeout=20000)
            assert state['playback']==0
            expect(page.locator('iframe')).to_have_count(0)
            sources=page.get_by_role('group',name='Filter Shorts by source')
            sources.get_by_role('button',name='Instagram',exact=True).click()
            expect(page.get_by_text('No visible videos from this source',exact=False)).to_be_visible()
            expect(page.get_by_role('button',name='Prepare original video')).to_have_count(0)
            sources.get_by_role('button',name='YouTube',exact=True).click()
            expect(page.get_by_role('button',name='Prepare original video')).to_be_visible()
            sources.get_by_role('button',name='All sources',exact=True).click()
            assert state['playback']==0
            page.get_by_role('button',name='Prepare original video').click()
            expect(page.get_by_role('link',name='Watch on YouTube',exact=False)).to_have_attribute('href',item['sourceUrl'])
            assert state['playback']==1
            filters=page.get_by_role('navigation',name='Filter Shorts by category')
            filters.get_by_role('button',name='Projects',exact=True).click()
            expect(page.get_by_text('No Shorts available',exact=False)).to_be_visible(timeout=20000)
            assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1')
            filters.get_by_role('button',name='All',exact=True).click()
            page.get_by_role('button',name='Explore property 1').click()
            expect(page).to_have_url(re.compile(r'/properties/cli-0068$'))
            expect(page.get_by_role('heading',name='Sign in to view property details')).to_be_visible()
            assert state['association']==1
            page.go_back(wait_until='domcontentloaded')
            expect(page.get_by_role('heading',name='TLC Shorts',exact=True)).to_be_visible(timeout=20000)
            print(device,'Shorts unavailable, approved playback, filters, canonical links, login gate and browser history: PASS')
        finally:
            browser.close()
))
            expect(mobile_nav.get_by_role('button',name='Shorts',exact=True)).to_have_attribute('aria-current','page')
            expect(page.get_by_text('Video publication is not available yet.',exact=False)).to_be_visible(timeout=20000)
            assert state['feed']==0
            expect(page.locator('iframe')).to_have_count(0)
            state['available']=True
            page.get_by_role('button',name='Retry video availability').click()
            expect(page.get_by_role('button',name='Prepare original video')).to_be_visible(timeout=20000)
            assert state['playback']==0
            expect(page.locator('iframe')).to_have_count(0)
            page.get_by_role('button',name='Prepare original video').click()
            expect(page.get_by_role('link',name='Watch on YouTube',exact=False)).to_have_attribute('href',item['sourceUrl'])
            assert state['playback']==1
            filters=page.get_by_role('navigation',name='Filter Shorts by category')
            filters.get_by_role('button',name='Projects',exact=True).click()
            expect(page.get_by_text('No Shorts available',exact=False)).to_be_visible(timeout=20000)
            assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1')
            filters.get_by_role('button',name='All',exact=True).click()
            page.get_by_role('button',name='Explore property 1').click()
            expect(page).to_have_url(re.compile(r'/properties/cli-0068$'))
            expect(page.get_by_role('heading',name='Sign in to view property details')).to_be_visible()
            assert state['association']==1
            page.go_back(wait_until='domcontentloaded')
            expect(page.get_by_role('heading',name='TLC Shorts',exact=True)).to_be_visible(timeout=20000)
            print(device,'Shorts unavailable, approved playback, filters, canonical links, login gate and browser history: PASS')
        finally:
            browser.close()
