import { runPuneNewsSync } from '../server/news/puneNewsPipeline.js';

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  console.log(`[news:sync] Starting Pune & Maharashtra real estate news sync (dryRun=${dryRun})...`);
  const result = await runPuneNewsSync({ maxArticles: 3, dryRun });
  console.log(
    JSON.stringify(
      {
        ok: true,
        fetched: result.fetched,
        selected: result.selected,
        publishedCount: result.published.length,
        publishedSlugs: result.published.map((a) => a.slug),
        errors: result.errors,
      },
      null,
      2
    )
  );
  if (result.errors.length > 0 && result.published.length === 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('[news:sync] Fatal error:', err);
  process.exit(1);
});
