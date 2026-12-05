// Separate SQLite process, continuously connected before the native schema edit.
import { connect } from "../src/connect";
import { getCollectionSchemaByName } from "../src/features/collections/getCollectionSchemaByName";
import { EventType } from "@contfu/core";

const origin = process.env.CONTFU_INTERNAL_CLOUD_URL!;
for await (const event of connect({
  key: Buffer.alloc(32, 1),
  reconnect: false,
  localFiles: false,
})) {
  if (event.type !== EventType.COLLECTION_SCHEMA) continue;
  const schema = getCollectionSchemaByName("catalogCard");
  const phase =
    event.schema.accent !== undefined
      ? "recovered"
      : event.schema.tone === undefined
        ? "ready"
        : "result";
  await fetch(`${origin}/${phase}`, {
    method: "POST",
    body: JSON.stringify(schema),
  });
  if (event.schema.accent !== undefined) break;
}
