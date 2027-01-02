import { runAutoSyncInventory } from '../server/autoSyncInventory.js';

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  console.info(`[auto-sync-inventory] Starting Google Sheet -> PostgreSQL sync (dryRun=${dryRun})`);
  const summary = await runAutoSyncInventory({ dryRun });
  console.info(JSON.stringify(summary, null, 2));
  if (summary.source === 'none') {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('[auto-sync-inventory] Fatal error:', err instanceof Error ? err.message : err);
  process.exit(1);
});
