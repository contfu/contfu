import { cq, events } from "./lib/contfu";

async function runQuery() {
  const startedAt = performance.now();

  const posts = await cq("blogPosts", {
    limit: 10,
    sort: "-$changedAt",
  });

  const elapsedMs = (performance.now() - startedAt).toFixed(2);
  console.log(`Found ${posts.length} item(s) in ${elapsedMs}ms`);

  for (const post of posts) {
    console.log(`- [${post.$id}] ${post.title} (${post.slug})`);
  }
}

async function main() {
  const watchMode = process.argv.includes("--watch");

  if (!process.env.CONTFU_KEY) {
    console.log("CONTFU_KEY is not set — querying the local store in offline mode.");
    console.log("Set CONTFU_KEY in .env to synchronize live content from Contfu.\n");
  }

  await runQuery();

  if (!watchMode) {
    return;
  }

  console.log("\nListening for live sync events (Ctrl+C to exit)...");
  for await (const event of events) {
    console.log(`[sync] ${event.type}`);
    await runQuery();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
