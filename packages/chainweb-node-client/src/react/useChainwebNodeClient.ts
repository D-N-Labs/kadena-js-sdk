import {
  useMutation,
  type UseMutationResult,
  useQuery,
  type UseQueryResult,
} from '@tanstack/react-query';
import type {
  Cut,
  GetChainByChainHeaderData,
  GetCutData,
  GetHealthCheckData,
  GetInfoData,
  NodeInfo,
  Options,
  Page,
  PostMakeBackupData,
} from '../../.generated';
import {
  getChainByChainHeaderOptions,
  getCutOptions,
  getHealthCheckOptions,
  getInfoOptions,
  postMakeBackupMutation,
} from '../../.generated/@tanstack/react-query.gen';

/**
 * Fetch the current cut status
 */
export function useCut(
  options?: Options<GetCutData>,
): UseQueryResult<NoInfer<Cut>, Error> {
  return useQuery(getCutOptions(options));
}

/**
 * Health check query
 */
export function useHealthCheck(
  options?: Options<GetHealthCheckData>,
): UseQueryResult<string, Error> {
  return useQuery(getHealthCheckOptions(options));
}

/**
 * Node info query
 */
export function useNodeInfo(
  options?: Options<GetInfoData>,
): UseQueryResult<NoInfer<NodeInfo>, Error> {
  return useQuery(getInfoOptions(options));
}

/**
 * Query block header for a specific chain
 */
export function useChainHeader(
  params: GetChainByChainHeaderData,
): UseQueryResult<
  NoInfer<
    {
      items?: string[] | undefined;
    } & Page
  >,
  {
    reason?: string | undefined;
    key?: string | undefined;
  }
> {
  return useQuery(getChainByChainHeaderOptions(params));
}

/**
 * Mutation to trigger node backup
 */
export function useMakeBackup(): UseMutationResult<
  string,
  Error,
  Options<PostMakeBackupData>
> {
  return useMutation(postMakeBackupMutation());
}
