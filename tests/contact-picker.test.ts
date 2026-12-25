import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isContactPickerSupported,
  normalizeIndianMobile,
  pickSinglePhoneContact,
} from '../src/utils/contactPicker.js';

test('normalizeIndianMobile normalizes Indian mobile formats to 10 digits', () => {
  assert.equal(normalizeIndianMobile('+91 98220 44112'), '9822044112');
  assert.equal(normalizeIndianMobile('098220-44112'), '9822044112');
  assert.equal(normalizeIndianMobile('9822044112'), '9822044112');
  assert.equal(normalizeIndianMobile('+91-98220-44112'), '9822044112');
  assert.equal(normalizeIndianMobile('   '), '');
  assert.equal(normalizeIndianMobile(null), '');
});

test('isContactPickerSupported and pickSinglePhoneContact fall back cleanly when unsupported', async () => {
  assert.equal(isContactPickerSupported(), false);
  const res = await pickSinglePhoneContact();
  assert.equal(res, null);
});

test('pickSinglePhoneContact returns normalized contact and handles cancel without throwing', async () => {
  const prevNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const prevWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');

  let mockImpl: () => Promise<Array<{ name?: string[]; tel?: string[]; email?: string[] }>> =
    async () => [
      {
        name: ['Rajesh Kulkarni'],
        tel: ['+91 98220 44112'],
        email: ['rajesh@example.com'],
      },
    ];

  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      contacts: {
        select: () => mockImpl(),
      },
    },
  });
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      ContactsManager: function ContactsManager() {},
    },
  });

  try {
    assert.equal(isContactPickerSupported(), true);

    const picked = await pickSinglePhoneContact();
    assert.deepEqual(picked, {
      name: 'Rajesh Kulkarni',
      phone: '9822044112',
      email: 'rajesh@example.com',
    });

    // Empty result (user cancelled) -> returns null cleanly
    mockImpl = async () => [];
    assert.equal(await pickSinglePhoneContact(), null);

    // Rejected promise (user dismissed / permission error) -> returns null cleanly
    mockImpl = async () => {
      throw new Error('User cancelled');
    };
    assert.equal(await pickSinglePhoneContact(), null);
  } finally {
    if (prevNavigator) {
      Object.defineProperty(globalThis, 'navigator', prevNavigator);
    } else {
      delete (globalThis as Record<string, unknown>).navigator;
    }
    if (prevWindow) {
      Object.defineProperty(globalThis, 'window', prevWindow);
    } else {
      delete (globalThis as Record<string, unknown>).window;
    }
  }
});
