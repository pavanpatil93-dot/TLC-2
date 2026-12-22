import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ResponsiveDataList } from '../src/components/ResponsiveDataList.js';
import { AdminProjectManagementWorkspace } from '../src/components/AdminProjectManagementWorkspace.js';
import { TlcProvider } from '../src/store/useTlcStore.js';

test('Cycle 1 governance table uses a compact fixed layout without nested scroll traps', () => {
  const html = renderToStaticMarkup(
    React.createElement(ResponsiveDataList<{ id: string; name: string }>, {
      items: [{ id: 'p1', name: '27 West' }],
      keyExtractor: (item) => item.id,
      renderMobileCard: (item) => React.createElement('article', null, item.name),
      stickyHeader: true,
      containedScroll: false,
      compact: true,
      tableLayout: 'fixed',
      desktopBreakpoint: 'lg',
      columns: [
        { key: 'project', header: 'Project', width: '70%', render: (item) => item.name },
        {
          key: 'actions',
          header: 'Actions',
          width: '30%',
          headerClassName: 'sticky right-0',
          cellClassName: 'sticky right-0',
          render: () => 'Edit',
        },
      ],
    })
  );

  assert.match(html, /table-fixed/);
  assert.match(html, /overflow-x-clip/);
  assert.match(html, /lg:hidden/);
  assert.match(html, /hidden lg:block/);
  assert.match(html, /sticky right-0/);
  assert.doesNotMatch(html, /max-h-\[70vh\]/);
});

test('Cycle 1 governance workspace exposes primary queues and progressive filters', () => {
  const html = renderToStaticMarkup(
    React.createElement(
      TlcProvider,
      null,
      React.createElement(AdminProjectManagementWorkspace, {
        onOpenPublicPreview: () => {},
      })
    )
  );

  assert.match(html, />Projects</);
  assert.match(html, /All Projects/);
  assert.match(html, /Needs Review/);
  assert.match(html, /Missing Media/);
  assert.match(html, /No Inventory/);
  assert.match(html, /Potential Duplicates/);
  assert.match(html, /More Filters/);
  assert.match(html, /All Statuses/);
  assert.doesNotMatch(html, /12 Live Governance/);
});
