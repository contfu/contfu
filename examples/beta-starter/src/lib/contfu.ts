import { contfu } from "@contfu/contfu";
import type { Collections } from "../types/contfu";

// Reads CONTFU_KEY from the environment (Bun automatically loads .env).
// When CONTFU_KEY is omitted, the runtime reads the local SQLite store offline.
const { query: cq, events } = contfu<Collections>();

export { cq, events };
