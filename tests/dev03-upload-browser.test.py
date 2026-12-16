"""Disposable Chromium + real TLC API + PostgreSQL upload acceptance."""
import os
import subprocess
import time
import unittest
import urllib.request
from playwright.sync_api import sync_playwright

PNG = bytes.fromhex('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c63f8cfc0f01f00050001ff89993d1d0000000049454e44ae426082')
BASE = 'http://127.0.0.1:4179'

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
        page.get_by_role('heading',name='Property Upload & Media Studio').wait_for()
        return browser,page

    def test_photo_failure_retry_save_and_browser_restart_recovery(self):
        browser,page=self.open_browser()
        try:
            page.get_by_role('button',name='Lease',exact=True).click()
            page.get_by_role('button',name='Office',exact=True).click()
            page.get_by_label('Pune locality').fill('Kharadi')
            page.get_by_label('Search or enter project name').fill('DEV03 Disposable Building')
            price=page.get_by_text('Monthly Rent (INR) *',exact=True).locator('..').locator('input')
            price.fill('40000')
            upload=page.locator('[aria-label="Photo gallery upload"] input[type=file]')
            upload.set_input_files({'name':'broken.png','mimeType':'image/png','buffer':b'not an image'})
            page.get_by_text('Corrupted or unreadable image file.',exact=True).wait_for()
            upload.set_input_files({'name':'retry.png','mimeType':'image/png','buffer':PNG})
            page.locator('img[alt="DEV03 Disposable Building Actual Office Interiors"]').wait_for()
            with page.expect_response(lambda r: r.url.endswith('/api/properties') and r.request.method=='POST',timeout=8000) as saved:
                page.get_by_role('button',name='Save as Draft',exact=True).click()
            response=saved.value
            self.assertEqual(response.status,201,response.text())
            page.get_by_test_id('fixture-notice').filter(has_text='saved as draft').wait_for()
            self.assertEqual(page.errors_seen,[])
        finally:
            browser.close()
        # New browser process and context, with no browser storage carried over.
        browser,page=self.open_browser()
        try:
            page.get_by_role('button',name='Review & Photo Audit',exact=False).click()
            page.get_by_text('DEV03 Disposable Building',exact=True).wait_for()
            page.get_by_role('button',name='Edit / Add Photos',exact=True).click()
            self.assertEqual(page.get_by_label('Search or enter project name').input_value(),'DEV03 Disposable Building')
            self.assertEqual(page.get_by_text('Monthly Rent (INR) *',exact=True).locator('..').locator('input').input_value(),'40000')
            page.locator('img[alt="DEV03 Disposable Building Actual Office Interiors"]').wait_for()
            self.assertEqual(page.get_by_role('button',name='WhatsApp / Smart Intake').count(),0)
            self.assertEqual(page.errors_seen,[])
        finally:
            browser.close()

if __name__=='__main__':
    unittest.main()
