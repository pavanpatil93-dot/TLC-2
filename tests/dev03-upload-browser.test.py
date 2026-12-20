"""Disposable Chromium + real TLC API + PostgreSQL upload acceptance."""
import os
import struct
import zlib
import subprocess
import time
import unittest
import urllib.request
from playwright.sync_api import sync_playwright, expect

PNG = bytes.fromhex('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c63f8cfc0f01f00050001ff89993d1d0000000049454e44ae426082')
BASE = 'http://127.0.0.1:4179'

def colored_png(rgb):
    def chunk(kind, data):
        return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data) & 0xffffffff)
    raw = (b'\x00' + bytes(rgb) * 4) * 4
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', 4, 4, 8, 2, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b''))


class UploadAcceptance(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        if os.environ.get('TLC_SYNTHETIC_INVENTORY_DB') != '1' or not os.environ.get('DEV03_BROWSER_BUNDLE'):
            raise RuntimeError('Disposable database and browser bundle required')
        cls.server = subprocess.Popen(['node','--import','tsx','tests/fixtures/dev03-upload-server.ts'])
        for _ in range(100):
            if cls.server.poll() is not None:
                raise RuntimeError('Fixture server exited')
            try:
                urllib.request.urlopen(BASE+'/fixture/health',timeout=1).close()
                break
            except OSError:
                time.sleep(.1)
        else:
            cls.server.terminate()
            raise RuntimeError('Fixture server did not start')
        cls.pw=sync_playwright().start()

    @classmethod
    def tearDownClass(cls):
        cls.pw.stop()
        cls.server.terminate()
        cls.server.wait(timeout=15)

    def open_browser(self):
        options={'args':['--no-sandbox']}
        if os.environ.get('DEV03_CHROMIUM'):
            options['executable_path']=os.environ['DEV03_CHROMIUM']
        browser=self.pw.chromium.launch(**options)
        page=browser.new_page()
        page.errors_seen=[]
        page.on('pageerror',lambda error:page.errors_seen.append(str(error)))
        page.goto(BASE+'/fixture')
        page.get_by_role('heading',name='Property Management').wait_for()
        return browser,page

    def test_commercial_quick_choices_and_owner_permissions(self):
        browser, page = self.open_browser()
        try:
            page.set_viewport_size({'width': 360, 'height': 800})
            page.get_by_role('button', name='Lease', exact=True).click()
            page.get_by_role('button', name='Office', exact=True).click()
            for label in ['Pantry', 'Power backup', 'Water supply', 'Fire NOC',
                          'Occupancy certificate (OC)', 'Society NOC']:
                group = page.get_by_role('group', name=label, exact=True)
                expect(group).to_be_visible()
                expect(group.get_by_role('button', name='Verified by TLC')).to_have_count(0)
                option = group.get_by_role('button', name='Not confirmed', exact=True)
                expect(option).to_have_attribute('type', 'button')
                option.click()
                expect(option).to_have_attribute('aria-pressed', 'true')
                reset = group.get_by_role('button', name='Not recorded', exact=True)
                reset.press('Space')
                expect(reset).to_have_attribute('aria-pressed', 'true')
                expect(option).to_have_attribute('aria-pressed', 'false')
            self.assertEqual(page.errors_seen, [])
        finally:
            browser.close()

    def test_mobile_multi_photo_category_cover_and_owner_review_gate(self):
        browser, page = self.open_browser()
        try:
            page.set_viewport_size({'width': 390, 'height': 844})
            page.get_by_role('button', name='Lease', exact=True).click()
            page.get_by_role('button', name='Office', exact=True).click()
            page.get_by_label('Pune locality').fill('Kharadi')
            page.get_by_label('Search or enter project name').fill('DEV03 Mobile Photo Fixture')
            page.get_by_placeholder('e.g. 5% annually').fill('5% annually')
            page.get_by_label('Washroom count', exact=True).fill('2')
            page.get_by_label('Ceiling height (ft)').fill('10')
            page.get_by_label('Power load (kW)').fill('15')
            upload = page.get_by_label('Choose multiple property photos')
            expect(upload).to_have_attribute('multiple', '')
            upload.set_input_files([
                {'name': 'first.png', 'mimeType': 'image/png', 'buffer': colored_png((220, 30, 30))},
                {'name': 'second.png', 'mimeType': 'image/png', 'buffer': colored_png((30, 30, 220))}
            ])
            gallery = page.get_by_role('group', name='Staged property photos')
            expect(gallery.get_by_role('heading', name='2 photos · Choose your cover')).to_be_visible(timeout=15000)
            expect(gallery.get_by_text('SELECTED COVER', exact=True)).to_have_count(1)
            gallery.locator('details').nth(1).locator('summary').click()
            gallery.locator('details').nth(1).get_by_role('button', name='Cabin', exact=True).click()
            gallery.get_by_role('button', name='Make photo 2 the cover').click()
            expect(gallery.locator('img').first).to_have_attribute('alt', 'DEV03 Mobile Photo Fixture Cabin')
            expect(gallery.get_by_text('SELECTED COVER', exact=True)).to_have_count(1)
            expect(gallery.get_by_text('Pending Review', exact=True)).to_have_count(2)
            expect(page.get_by_role('button', name='Approve & Publish Verified Live')).to_have_count(0)
            expect(page.get_by_role('button', name='Submit for review', exact=True)).to_be_visible()
            self.assertEqual(page.errors_seen, [])
        finally:
            browser.close()

    def test_photo_failure_retry_save_and_browser_restart_recovery(self):
        browser,page=self.open_browser()
        try:
            page.get_by_role('button',name='Lease',exact=True).click()
            page.get_by_role('button',name='Office',exact=True).click()
            page.get_by_label('Pune locality').fill('Kharadi')
            page.get_by_label('Search or enter project name').fill('DEV03 Disposable Building')
            price=page.get_by_text('Monthly Rent (INR) *',exact=True).locator('..').locator('input')
            price.fill('40000')
            page.get_by_role('group',name='GST applicability').get_by_role('button',name='Applicable',exact=True).click()
            page.get_by_role('group',name='GST inclusion').get_by_role('button',name='Excluded',exact=True).click()
            page.get_by_role('group',name='Maintenance basis').get_by_role('button',name='Per sq.ft.',exact=True).click()
            page.get_by_label('Maintenance amount or details').fill('8.50')
            page.get_by_role('group',name='Car parking count').get_by_role('button',name='2',exact=True).click()
            page.get_by_role('group',name='Two-wheeler parking count').get_by_role('button',name='3',exact=True).click()
            page.get_by_role('group',name='Parking charges').get_by_role('button',name='Included',exact=True).click()
            upload=page.locator('[aria-label="Photo gallery upload"] input[type=file]')
            upload.set_input_files({'name':'broken.png','mimeType':'image/png','buffer':b'not an image'})
            page.get_by_text('Corrupted or unreadable image file.',exact=True).wait_for()
            upload.set_input_files({'name':'retry.png','mimeType':'image/png','buffer':PNG})
            page.locator('img[alt="DEV03 Disposable Building Actual Office Interiors"]').wait_for()
            with page.expect_response(lambda r: r.url.endswith('/api/properties') and r.request.method=='POST',timeout=8000) as saved:
                page.get_by_role('button',name='Save as Draft',exact=True).click()
            response=saved.value
            self.assertEqual(response.status,201,response.text())
            stored=page.request.get(BASE+'/fixture/properties').json()
            row=next(p for p in stored if p['projectName']=='DEV03 Disposable Building')
            self.assertEqual((row['gstApplicable'],row['gstIncluded'],row['maintenanceBasis'],row['maintenanceAmount'],
                row['carParkingCount'],row['twoWheelerParkingCount'],row['parkingCharges']),(True,False,'Per sq.ft.',8.5,2,3,'Included'))
            page.get_by_test_id('fixture-notice').filter(has_text='saved as draft').wait_for()
            self.assertEqual(page.errors_seen,[])
        finally:
            browser.close()
        # New browser process and context, with no browser storage carried over.
        browser,page=self.open_browser()
        try:
            page.get_by_role('button',name='Review & Photo Audit',exact=False).click()
            page.get_by_text('DEV03 Disposable Building',exact=True).wait_for()
            page.get_by_role('button',name='Resume draft',exact=True).click()
            self.assertEqual(page.get_by_label('Search or enter project name').input_value(),'DEV03 Disposable Building')
            expect(page.get_by_role('group',name='GST inclusion').get_by_role('button',name='Excluded',exact=True)).to_have_attribute('aria-pressed','true')
            self.assertEqual(float(page.get_by_label('Maintenance amount or details').input_value()),8.5)
            expect(page.get_by_role('group',name='Two-wheeler parking count').get_by_role('button',name='3',exact=True)).to_have_attribute('aria-pressed','true')
            self.assertEqual(page.get_by_text('Monthly Rent (INR) *',exact=True).locator('..').locator('input').input_value(),'40000')
            page.locator('img[alt="DEV03 Disposable Building Actual Office Interiors"]').wait_for()
            self.assertEqual(page.get_by_role('button',name='WhatsApp / Smart Intake').count(),0)
            self.assertEqual(page.errors_seen,[])
        finally:
            browser.close()

if __name__=='__main__':
    unittest.main()
