"""Full built React app in Chromium, with intercepted synthetic HTTP only.
No live services, credentials, database, analytics or real booking.
"""
import unittest
from urllib.parse import urlparse, parse_qs, unquote
from playwright.sync_api import sync_playwright, expect

ORIGIN = 'http://127.0.0.1:4173'
TOKEN = 'synthetic-signed-referral'
def listing(i, **overrides):
    item = dict(id=f'fixture-{i}', propertyCode=f'LO-{i:04d}', dateAdded='2026-12-01',
        lastUpdated='2026-12-01', tab='Off Lease', portfolio='Commercial',
        transactionType='Lease', projectName=f'Synthetic Office {i:04d}', location='Kharadi',
        unitNumber='', floor='2', propertyType='Office', subType='Office',
        carpetAreaSqFt=700, builtUpAreaSqFt=1000, priceOrRent=60000+i, priceSale=None,
        rent=60000+i, deposit=None, roiPercent=None, possession='Ready', furnishing='Furnished',
        availabilityStatus='Available', verificationStatus='Verified', archiveStatus='Active',
        lastVerifiedDate='2026-12-01', verifiedBy='TLC', ownerName='TLC Protected Owner',
        ownerPhone='', source='TLC Verified Inventory', remarks='', images=[], approvalStatus='Approved',
        workstations=20, googleMapsUrl='https://www.google.com/maps/search/?api=1&query=18.55%2C73.95')
    item.update(overrides)
    return item

class PublicBrowserTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pw = sync_playwright().start()
        cls.browser = cls.pw.chromium.launch(args=['--no-sandbox'])

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.pw.stop()

    def setUp(self):
        self.rows = [listing(i) for i in range(1, 61)]
        self.rows += [listing(801,projectName='PRIVATE FIXTURE',ownerName='PRIVATE FIXTURE',ownerPhone='PRIVATE'),
                      listing(802,projectName='UNPUBLISHED FIXTURE',approvalStatus='Draft'),
                      listing(803,projectName='RESIDENTIAL FIXTURE',portfolio='Residential'),
                      listing(804,projectName='SOLD FIXTURE',availabilityStatus='Sold'),
                      listing(805,propertyCode='LO-0005',projectName='COLLISION FIXTURE')]
        self.context = self.browser.new_context(viewport={'width':390,'height':844},service_workers='block')
        self.page = self.context.new_page()
        self.errors = []
        self.mutations = []
        self.fail_inventory = False
        self.page.on('pageerror',lambda e:self.errors.append(str(e)))
        self.context.route('**/*',self.intercept)

    def tearDown(self):
        self.context.close()
        self.assertEqual(self.errors, [], 'uncaught React/browser errors')
        self.assertEqual(self.mutations, [], 'unexpected API mutations')

    def intercept(self, route):
        request = route.request
        u = urlparse(request.url)
        if u.netloc != '127.0.0.1:4173':
            route.abort()
            return
        path = u.path
        if not path.startswith('/api/'):
            route.continue_()
            return
        if path == '/api/auth/refresh':
            route.fulfill(status=401,json={'ok':False,'message':'Synthetic guest'})
        elif path == '/api/properties/public':
            route.fulfill(status=503 if self.fail_inventory else 200,
                json={'ok':False,'message':'Synthetic refresh failed'} if self.fail_inventory else {'ok':True,'items':self.rows,'count':len(self.rows)})
        elif path == '/api/projects':
            route.fulfill(json={'ok':True,'projects':[],'centralMediaLibrary':[],'count':0,'commercialCount':0,'residentialCount':0})
        elif path == '/api/referrals/resolve':
            valid = parse_qs(u.query).get('ref') == [TOKEN]
            route.fulfill(json={'ok':True,'valid':valid,'attribution':dict(valid=True,refToken=TOKEN,brokerId='synthetic-broker',name='Synthetic Partner',company='Fixture',roleLabel='Broker',contactSharingEnabled=False) if valid else None})
        elif path.startswith('/api/public/properties/'):
            # A detail lookup can fail even if inventory was visible earlier.
            route.fulfill(status=404,json={'ok':False,'message':'Synthetic listing unavailable'})
        elif path.startswith('/api/analytics') or path.startswith('/api/traffic'):
            route.fulfill(json={'ok':True})
        else:
            if request.method not in ('GET','HEAD','OPTIONS'):
                self.mutations.append((request.method,path))
            route.fulfill(status=404,json={'ok':False,'message':'Fixture endpoint not implemented'})

    def open_inventory(self, query=''):
        self.page.goto(ORIGIN+'/properties'+query)
        self.page.get_by_role('navigation',name='Property search results').wait_for()
        expect(self.page.get_by_role('navigation',name='Property search results')).to_contain_text('1–24 of 59')
        if 'ref='+TOKEN in query:
            self.page.wait_for_function("sessionStorage.getItem('tlc_active_referral_v1') !== null")
        self.assert_private_absent()

    def assert_private_absent(self):
        body=self.page.locator('body')
        for forbidden in ('PRIVATE FIXTURE','UNPUBLISHED FIXTURE','RESIDENTIAL FIXTURE','SOLD FIXTURE','COLLISION FIXTURE'):
            expect(body).not_to_contain_text(forbidden)

    def nav(self):
        return self.page.get_by_role('navigation',name='Property search results')

    def test_grid_table_pagination_keyboard_filter_reset(self):
        self.open_inventory()
        expect(self.page.get_by_role('button',name='Add to compare',exact=True)).to_have_count(24)
        self.nav().get_by_role('button',name='Next page: Property search results').focus()
        self.page.keyboard.press('Enter')
        expect(self.nav()).to_contain_text('25–48 of 59')
        self.assertEqual(self.page.evaluate("document.activeElement.getAttribute('role')"),'status')
        self.nav().get_by_role('button',name='Last page: Property search results').click()
        expect(self.nav()).to_contain_text('49–59 of 59')
        expect(self.page.get_by_role('button',name='Add to compare',exact=True)).to_have_count(11)
        self.page.get_by_role('button',name='Table view',exact=True).click()
        expect(self.nav()).to_contain_text('1–24 of 59')
        expect(self.page.locator('table tbody tr')).to_have_count(24)
        self.nav().get_by_role('button',name='Next page: Property search results').click()
        self.page.get_by_role('searchbox',name='Search commercial properties').fill('LO-0060')
        expect(self.nav()).to_contain_text('1–1 of 1')
        expect(self.page.locator('table tbody tr')).to_have_count(1)
        self.assert_private_absent()

    def test_url_restore_and_referral_detail_fail_closed(self):
        self.open_inventory('?ref='+TOKEN)
        self.page.get_by_role('button',name='Lease',exact=True).click()
        self.page.get_by_label('Sort results').select_option('PriceHighLow')
        self.page.wait_for_function("location.hash.includes('PriceHighLow')")
        self.assertEqual(parse_qs(urlparse(self.page.url).query).get('ref'),[TOKEN])
        self.page.get_by_role('button',name='Table view',exact=True).click()
        self.page.get_by_role('button',name='LO-0060',exact=True).click()
        expect(self.page.get_by_role('heading',name='Listing Unavailable or Under Verification')).to_be_visible()
        self.assertEqual(urlparse(self.page.url).path,'/properties/lo-0060')
        self.assertEqual(parse_qs(urlparse(self.page.url).query).get('ref'),[TOKEN])
        self.page.go_back()
        self.nav().wait_for()
        expect(self.page.get_by_label('Sort results')).to_have_value('PriceHighLow')
        self.assertEqual(parse_qs(urlparse(self.page.url).query).get('ref'),[TOKEN])

    def test_shortlist_and_compare_across_pages(self):
        self.open_inventory('?ref='+TOKEN)
        self.page.get_by_role('button',name='Add to shortlist',exact=True).first.click()
        self.page.get_by_role('button',name='Add to compare',exact=True).first.click()
        self.nav().get_by_role('button',name='Next page: Property search results').click()
        self.page.get_by_role('button',name='Add to shortlist',exact=True).first.click()
        self.page.get_by_role('button',name='Add to compare',exact=True).first.click()
        self.page.get_by_role('button',name='Compare (2/4)',exact=True).click()
        expect(self.page.get_by_role('heading',name='Comparing 2 of 4 Properties')).to_be_visible()
        mobile=self.page.get_by_role('region',name='Mobile comparison focus')
        expect(mobile).to_be_visible()
        mobile.get_by_role('button',name='Next',exact=True).click()
        expect(mobile).to_contain_text('2 of 2')
        link=self.page.get_by_role('link',name='WhatsApp comparison').get_attribute('href')
        self.assertIn('?ref='+TOKEN,unquote(link))
        self.assertNotIn('PRIVATE',unquote(link))
        self.page.get_by_role('button',name='Browse inventory',exact=True).click()
        self.page.get_by_role('button',name='Review shortlist (2)',exact=True).click()
        expect(self.page.get_by_role('heading',name='Saved properties & shortlists')).to_be_visible()
        expect(self.page.get_by_text('Combined submission is not yet enabled.',exact=False)).to_be_visible()
        link=self.page.get_by_role('link',name='WhatsApp shortlist').get_attribute('href')
        self.assertIn('?ref='+TOKEN,unquote(link))
        self.assertNotIn('PRIVATE',unquote(link))
        self.assert_private_absent()

    def test_geography_and_recommendation_pages(self):
        self.open_inventory()
        self.page.get_by_role('button',name='Locations — geographic discovery',exact=True).click()
        geo=self.page.get_by_role('region',name='Geographic property discovery')
        expect(geo.get_by_role('navigation',name='Project groups')).to_contain_text('1–12 of 59')
        expect(geo.locator('article')).to_have_count(12)
        expect(geo.locator('details button')).to_have_count(0)
        geo.locator('summary').first.click()
        expect(geo.locator('details button').first).to_be_visible()
        geo.get_by_role('navigation',name='Project groups').get_by_role('button',name='Next page: Project groups').click()
        expect(geo.get_by_role('navigation',name='Project groups')).to_contain_text('13–24 of 59')
        self.page.get_by_role('button',name='Find matches',exact=True).click()
        matcher=self.page.get_by_role('region',name='Public requirement recommendations')
        matcher.get_by_label('Maximum asking rent (₹/month)',exact=True).fill('75000')
        matcher.get_by_role('button',name='Find matching properties').click()
        expect(matcher.get_by_role('navigation',name='Requirement matches')).to_contain_text('1–12 of 59')
        expect(matcher.locator('article')).to_have_count(12)
        matcher.get_by_role('navigation',name='Requirement matches').get_by_role('button',name='Next page: Requirement matches').click()
        expect(matcher.get_by_role('navigation',name='Requirement matches')).to_contain_text('13–24 of 59')
        matcher.get_by_label('Maximum asking rent (₹/month)',exact=True).fill('1')
        expect(matcher.locator('article')).to_have_count(0)
        matcher.get_by_role('button',name='Find matching properties').click()
        expect(matcher.get_by_text('No eligible match.',exact=False)).to_be_visible()
        self.assert_private_absent()

    def test_large_project_group_and_filter_reset(self):
        # 60 eligible rows in one project. Nested pages must not mount all rows.
        for row in self.rows:
            if row['id'].startswith('fixture-') and int(row['id'].split('-')[-1]) <= 60:
                row['projectName'] = 'Synthetic Large Project'
        self.open_inventory()
        self.page.get_by_role('button',name='Locations — geographic discovery',exact=True).click()
        geo=self.page.get_by_role('region',name='Geographic property discovery')
        expect(geo.locator('article')).to_have_count(1)
        expect(geo.locator('details button')).to_have_count(0)
        geo.locator('summary').click()
        nested=geo.get_by_role('navigation',name='Listings in Synthetic Large Project')
        expect(nested).to_contain_text('1–12 of 59')
        expect(geo.locator('details div.space-y-1 > button')).to_have_count(12)
        nested.get_by_role('button',name='Next page: Listings in Synthetic Large Project').click()
        expect(nested).to_contain_text('13–24 of 59')
        self.page.get_by_role('searchbox',name='Search commercial properties').fill('LO-0060')
        expect(nested).to_contain_text('1–1 of 1')
        expect(geo.locator('details div.space-y-1 > button')).to_have_count(1)
        geo.locator('summary').click()
        expect(geo.locator('details button')).to_have_count(0)
        self.assert_private_absent()

    def test_invalid_referral_not_forwarded(self):
        self.open_inventory('?ref=untrusted-raw-id')
        # Wait for the intercepted resolve response and clear invalid storage.
        self.page.wait_for_function("sessionStorage.getItem('tlc_active_referral_v1') === null")
        self.page.get_by_role('button',name='Table view',exact=True).click()
        self.page.get_by_role('button',name='LO-0001',exact=True).click()
        expect(self.page.get_by_role('heading',name='Listing Unavailable or Under Verification')).to_be_visible()
        self.assertNotIn('ref',parse_qs(urlparse(self.page.url).query))

    def test_stale_compare_collision_quarantined(self):
        # Old browser preferences may still refer to a now-ambiguous code.
        # Select through the existing UI, then introduce an identity collision
        # on reload. The comparison must not substitute either row.
        self.rows=[row for row in self.rows if row['id']!='fixture-805']
        self.page.goto(ORIGIN+'/properties')
        expect(self.nav()).to_contain_text('1–24 of 60')
        self.page.get_by_role('button',name='Add to compare',exact=True).first.click()
        self.page.get_by_role('button',name='Add to compare',exact=True).first.click()
        # Determine selected IDs from the legacy browser preferences, not a
        # fabricated API response. First selected row becomes ambiguous.
        ids=self.page.evaluate("JSON.parse(localStorage.getItem('tlc_ui_prefs_v2')).compareIds")
        self.assertEqual(len(ids),2)
        chosen=next(row for row in self.rows if row['id']==ids[0])
        self.rows.append(dict(chosen,id='fixture-collision',projectName='COLLISION FIXTURE',ownerPhone='PRIVATE'))
        self.page.reload()
        expect(self.nav()).to_contain_text('1–24 of 59')
        self.page.get_by_role('button',name='Compare (2/4)',exact=True).click()
        expect(self.page.get_by_role('heading',name='Comparing 1 of 4 Properties')).to_be_visible()
        expect(self.page.locator('body')).not_to_contain_text(chosen['projectName'])
        self.assert_private_absent()
        link=self.page.get_by_role('link',name='WhatsApp comparison').get_attribute('href')
        self.assertNotIn('/properties/'+chosen['propertyCode'].lower(),unquote(link))

    def test_initial_refresh_error_and_recovery(self):
        self.fail_inventory=True
        self.page.goto(ORIGIN+'/properties')
        expect(self.page.get_by_text('Live inventory database temporarily unavailable')).to_be_visible()
        self.fail_inventory=False
        self.page.get_by_role('button',name='Retry Live Inventory').click()
        expect(self.nav()).to_contain_text('1–24 of 59')
        self.assert_private_absent()

    def test_responsive_pagination_controls(self):
        self.open_inventory()
        for width in (320,390,768,1280):
            self.page.set_viewport_size({'width':width,'height':844})
            nav=self.nav()
            nav.scroll_into_view_if_needed()
            box=nav.bounding_box()
            self.assertGreaterEqual(box['x'],0)
            self.assertLessEqual(box['x']+box['width'],width+1)
            for button in nav.get_by_role('button').all():
                b=button.bounding_box()
                self.assertGreaterEqual(b['height'],44)
                self.assertGreaterEqual(b['width'],44)

if __name__=='__main__':
    unittest.main(verbosity=2)
