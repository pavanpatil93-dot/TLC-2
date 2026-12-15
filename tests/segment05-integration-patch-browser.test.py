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

class CandidateBrowserTests(unittest.TestCase):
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
        self.detail = None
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
            route.fulfill(json={'ok':True,'property':self.detail,'project':None,'centralMediaLibrary':[]} if self.detail else {'ok':False,'message':'Synthetic listing unavailable'},status=200 if self.detail else 404)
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

    def test_public_detail_canonical_and_related(self):
        self.detail=listing(1,googleMapsUrl='https://evil.invalid/PRIVATE')
        self.rows[0]=self.detail
        self.page.goto(ORIGIN+'/properties/lo-0001')
        expect(self.page.get_by_role('heading',name=self.detail['projectName'],exact=True)).to_be_visible()
        expect(self.page.get_by_role('heading',name='Similar properties in Kharadi')).to_be_visible()
        self.assert_private_absent()
        expect(self.page.locator('a[href*="evil.invalid"]')).to_have_count(0)
        expect(self.page.get_by_role('link',name='Search micro-market in Google Maps (not building location)').first).to_be_visible()

    def test_public_detail_mismatched_and_private_response(self):
        self.detail=listing(2)
        self.page.goto(ORIGIN+'/properties/lo-0001')
        expect(self.page.get_by_role('heading',name='Listing Unavailable or Under Verification')).to_be_visible()
        self.detail=listing(1,ownerPhone='PRIVATE',projectName='PRIVATE FIXTURE')
        self.page.reload()
        expect(self.page.get_by_role('heading',name='Listing Unavailable or Under Verification')).to_be_visible()
        self.assert_private_absent()

    def test_legacy_public_matcher_route(self):
        self.page.goto(ORIGIN+'/segment05-integration-fixture.html')
        self.page.get_by_role('button',name='Fixture open legacy matcher').click()
        matcher=self.page.get_by_role('region',name='Public requirement recommendations')
        expect(matcher).to_be_visible()
        matcher.get_by_label('Maximum asking rent (₹/month)',exact=True).fill('75000')
        matcher.get_by_role('button',name='Find matching properties').click()
        expect(matcher.get_by_role('navigation',name='Requirement matches')).to_contain_text('1–12 of 59')
        self.assert_private_absent()

if __name__=='__main__':
    unittest.main(verbosity=2)
