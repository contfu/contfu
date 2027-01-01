import {
  contfu as createContfu,
  createDatabaseClient,
  getFileStore,
  getMediaOptimizer,
  type MediaOptimizer,
} from "@contfu/contfu";

/** Create an isolated Contfu runtime instance for one Server process. */
export async function createServerContfu(
  database?: Awaited<ReturnType<typeof createDatabaseClient>>,
  mediaOptimizerOption?: MediaOptimizer,
) {
  const [fileStore, mediaOptimizer] = await Promise.all([
    getFileStore(),
    getMediaOptimizer({ mediaOptimizer: mediaOptimizerOption }),
  ]);
  return createContfu({ fileStore, mediaOptimizer, database });
}
