"""Executable Chromium fixture tests. Compile modalLifecycle.ts before running."""
import os
import pathlib
import sys
import unittest
from playwright.sync_api import sync_playwright

MODULE = pathlib.Path(sys.argv.pop(1)).read_text()
HTML = '''<button id="opener">Open</button><button id="outside">Outside</button>
<dialog id="modal" aria-label="Test dialog"><button id="first">Close</button>
<input id="field" aria-label="Name"><button id="disabled" disabled>Disabled</button>
<form method="dialog"><button id="last">Done</button></form></dialog>'''

class ModalTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pw = sync_playwright().start()
        cls.browser = cls.pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None, args=['--no-sandbox'])

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.pw.stop()

    def setUp(self):
        self.page = self.browser.new_page(viewport={'width': 390, 'height': 844})
        self.page.set_content(HTML)
        self.page.add_script_tag(type='module', content=MODULE + '''
window.openModal = openModal;
window.dialog = document.querySelector('#modal');
window.busy = false;
window.dismissals = [];
window.start = (initial) => openModal(dialog, {initialFocus: initial ? document.querySelector(initial) : undefined, canDismiss: () => !busy, onDismiss: reason => dismissals.push(reason)});
''')
        self.page.wait_for_function('typeof window.start === "function"')
        self.page.focus('#opener')

    def tearDown(self):
        self.page.close()

    def start(self, selector=None):
        self.page.evaluate('(selector) => { window.handle = start(selector); }', selector)

    def focused(self):
        return self.page.evaluate('document.activeElement.id')

    def is_open(self):
        return self.page.evaluate('dialog.open')

    def test_default_initial_focus(self):
        self.start(); self.assertEqual(self.focused(), 'first')

    def test_preferred_initial_focus(self):
        self.start('#field'); self.assertEqual(self.focused(), 'field')

    def test_external_initial_focus_ignored(self):
        self.start('#outside'); self.assertEqual(self.focused(), 'first')

    def test_tab_containment_and_disabled_skip(self):
        self.start()
        for key in ['Tab'] * 8 + ['Shift+Tab'] * 8:
            self.page.keyboard.press(key)
            self.assertIn(self.focused(), ('first', 'field', 'last', ''))
        self.page.evaluate("document.querySelector('#outside').focus()")
        self.assertNotEqual(self.focused(), 'outside')

    def test_escape_and_restore(self):
        self.start('#field'); self.page.keyboard.press('Escape')
        self.assertFalse(self.is_open()); self.assertEqual(self.focused(), 'opener')
        self.assertEqual(self.page.evaluate('dismissals'), ['escape'])

    def test_busy_blocks_escape_button_backdrop_and_dialog_form(self):
        self.start(); self.page.evaluate('busy = true'); self.page.keyboard.press('Escape')
        self.assertFalse(self.page.evaluate("handle.requestDismiss('button')"))
        self.assertFalse(self.page.evaluate("handle.requestDismiss('backdrop')"))
        self.page.click('#last'); self.assertTrue(self.is_open())
        self.assertEqual(self.page.evaluate('dismissals'), [])
        self.page.evaluate('busy = false'); self.page.click('#last')
        self.assertFalse(self.is_open()); self.assertEqual(self.page.evaluate('dismissals'), ['form'])

    def test_backdrop_request_and_single_callback(self):
        self.start(); self.assertTrue(self.page.evaluate("handle.requestDismiss('backdrop')"))
        self.assertFalse(self.page.evaluate('handle.requestDismiss()'))
        self.assertEqual(self.page.evaluate('dismissals'), ['backdrop'])

    def test_dispose_unconditional_and_idempotent(self):
        self.start(); self.page.evaluate('busy = true; handle.dispose(); handle.dispose()')
        self.assertFalse(self.is_open()); self.assertEqual(self.focused(), 'opener')
        self.assertEqual(self.page.evaluate('dismissals'), [])

    def test_duplicate_lifecycle_rejected(self):
        self.start(); self.assertTrue(self.page.evaluate('() => { try { start(); return false } catch { return true } }'))
        self.assertTrue(self.is_open())

    def test_native_close_cleanup_and_reopen(self):
        self.start(); self.page.evaluate('dialog.close()')
        self.page.wait_for_function('!dialog.open')
        self.page.wait_for_timeout(80)
        self.start(); self.page.keyboard.press('Escape')
        self.assertEqual(self.page.evaluate('dismissals'), ['escape'])

    def test_detached_opener_safe(self):
        self.start(); self.page.evaluate("document.querySelector('#opener').remove(); handle.dispose()")
        self.assertFalse(self.is_open())

    def test_detached_dialog_rejected(self):
        self.page.evaluate('dialog.remove()')
        self.assertTrue(self.page.evaluate('() => { try { start(); return false } catch { return true } }'))

if __name__ == '__main__':
    unittest.main(verbosity=2)
