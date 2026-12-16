import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTlcApiApp, type TlcServerDeps } from '../server/app';
import { DatabaseUnavailableError } from '../server/db';

const unavailable = () => new DatabaseUnavailableError('mock confidential DB diagnostic', 'CONNECTION_ERROR');
const project = { id: 'test-commercial', officialName: 'Fixture Commercial', locality: 'Pune', division: 'Commercial', builderPocName: 'private fixture', builderPocPhone: 'private fixture' };
const residential = { ...project, id: 'test-residential', division: 'Residential' };
const approved = { id: 'test-photo', projectId: project.id, scope:'PROJECT', url: 'https://example.invalid/approved.jpg', approvedForPublic: true, approvalStatus: 'Approved', uploadedBy: 'private fixture', sourceAttribution: 'private fixture' };
const pending = { ...approved, id: 'pending-photo', approvedForPublic: false, approvalStatus: 'Pending Review' };

async function requestProjects(overrides: { db?: Record<string, unknown>; masterSheet?: Record<string, unknown> } = {}) {
  const app = createTlcApiApp({
    config: { isProduction: true, isVercel: false, resolvedAllowedOrigins: [] },
    authService: {},
    db: { isConfigured: () => true, listProjects: async () => [project, residential], listCentralMedia: async () => [approved, pending, {...approved,projectId:residential.id},
      {...approved,propertyId:'wrong'}, {...approved,projectId:undefined}, {...approved,scope:'UNIT'}], applyProjectEdits: async (p: unknown) => p, ...overrides.db },
    masterSheet: { isConfigured: () => true, isAuthorizedSheet: () => true, fetchActiveProjects: async () => { throw new Error('Google OAuth token exchange failed: fixture'); }, ...overrides.masterSheet }
  } as unknown as TlcServerDeps);
  const server = app.listen(0, '127.0.0.1');
  try {
    await new Promise<void>((resolve, reject) => { server.once('listening', resolve); server.once('error', reject); });
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('No test listener');
    const response = await fetch('http://127.0.0.1:' + address.port + '/api/projects');
    return { status: response.status, body: await response.json(), cache: response.headers.get('cache-control') };
  } finally {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
}

test('stored commercial directory survives failed media query and Google OAuth failure', async () => {
  const { status, body, cache } = await requestProjects({ db: { listCentralMedia: async () => { throw unavailable(); } } });
  assert.equal(status, 200);
  assert.equal(body.source, 'supabase-postgres');
  assert.equal(body.directoryFreshness, 'stored');
  assert.equal(body.mediaAvailable, false);
  assert.equal(body.count, 1);
  assert.equal(body.projects[0].id, project.id);
  assert.equal(body.projects[0].builderPocName, undefined);
  assert.equal(body.projects[0].builderPocPhone, undefined);
  assert.deepEqual(body.centralMediaLibrary, []);
  assert.match(cache || '', /no-store/);
});

test('approved media is preserved and pending media and private metadata are omitted', async () => {
  const { status, body } = await requestProjects();
  assert.equal(status, 200);
  assert.equal(body.mediaAvailable, true);
  assert.equal(body.centralMediaLibrary.length, 1);
  assert.equal(body.centralMediaLibrary[0].id, approved.id);
  assert.equal(body.centralMediaLibrary[0].uploadedBy, undefined);
  assert.equal(body.centralMediaLibrary[0].sourceAttribution, undefined);
});

test('when no directory source is available return sanitized 503, not fake inventory', async () => {
  const { status, body } = await requestProjects({ db: { listProjects: async () => { throw unavailable(); } } });
  assert.equal(status, 503);
  assert.equal(body.ok, false);
  assert.equal(body.code, 'PROJECT_DIRECTORY_UNAVAILABLE');
  assert.doesNotMatch(JSON.stringify(body), /private key|JWT|fixture|TLC_GOOGLE/i);
});

test('unauthorized Master Sheet is never fetched', async () => {
  let called = false;
  const { status, body } = await requestProjects({ db: { listProjects: async () => [] }, masterSheet: { isAuthorizedSheet: () => false, fetchActiveProjects: async () => { called = true; throw new Error('must not call'); } } });
  assert.equal(status, 503);
  assert.equal(body.code, 'UNAUTHORIZED_MASTER_SHEET');
  assert.equal(called, false);
});
