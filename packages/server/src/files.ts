import { handleFileRequest as handleFileRequestImpl, type MediaOptimizer } from "@contfu/contfu";

// oxlint-disable-next-line typescript/no-redundant-type-constituents
type RouteRequest = Request & { params: Record<string, string> };

export async function handleFileRequest(
  request: RouteRequest,
  options?: { mediaOptimizer?: MediaOptimizer },
): Promise<Response> {
  return handleFileRequestImpl(request, decodeURIComponent(request.params.path), {
    mediaOptimizer: options?.mediaOptimizer,
  });
}
