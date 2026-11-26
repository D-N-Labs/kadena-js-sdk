import {
  type DefaultError,
  useMutation,
  useQuery,
  type UseMutationReturnType,
  type UseQueryReturnType,
} from '@tanstack/vue-query';
import { computed, type MaybeRefOrGetter, toValue } from 'vue';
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
  PostMakeBackupResponse,
} from '../../.generated';
import {
  getChainByChainHeaderOptions,
  getCutOptions,
  getHealthCheckOptions,
  getInfoOptions,
  postMakeBackupMutation,
} from '../../.generated/@tanstack/vue-query.gen';

/**
 * Fetch the current cut status
 */
export function useCut(
  options?: Options<GetCutData>,
): UseQueryReturnType<Cut, Error> {
  return useQuery(getCutOptions(options));
}

/**
 * Health check query
 */
export function useHealthCheck(
  options?: Options<GetHealthCheckData>,
): UseQueryReturnType<string, Error> {
  return useQuery(getHealthCheckOptions(options));
}

/**
 * Node info query
 */
export function useNodeInfo(
  options?: Options<GetInfoData>,
): UseQueryReturnType<NodeInfo, Error> {
  return useQuery(getInfoOptions(options));
}

/**
 * Query block header for a specific chain
 */
export function useChainHeader(
  params: MaybeRefOrGetter<GetChainByChainHeaderData>,
): UseQueryReturnType<
  {
    items?: string[] | undefined;
  } & Page,
  {
    reason?: string | undefined;
    key?: string | undefined;
  }
> {
  return useQuery(
    computed(() => {
      const value = toValue(params);
      return getChainByChainHeaderOptions(value);
    }),
  );
}

/**
 * Mutation to trigger node backup
 */
export function useMakeBackup(): UseMutationReturnType<
  PostMakeBackupResponse,
  DefaultError,
  Options<PostMakeBackupData>,
  unknown
> {
  return useMutation(postMakeBackupMutation());
}
