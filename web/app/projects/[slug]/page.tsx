// Browser-safe preview stub for Canvas sandbox.
// Keep the NextResponse version committed in GitHub at web/app/api/public-properties/route.ts.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return new Response(
    JSON.stringify({
      listings: [],
      projects: [],
      status: "APPROVED_LISTINGS",
      updatedAt: new Date().toISOString()
    }),
    {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
        "X-Content-Type-Options": "nosniff"
      }
    }
  );
}
