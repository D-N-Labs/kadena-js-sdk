import {
  type DefaultError,
  useMutation,
  type UseMutationReturnType,
} from '@tanstack/vue-query';
import type {
  Options,
  PostListenData,
  PostListenResponse,
  PostLocalData,
  PostLocalError,
  PostLocalResponse,
  PostPollData,
  PostPollResponse,
  PostPrivateData,
  PostPrivateResponse,
  PostSendData,
  PostSendError,
  PostSendResponse,
  PostSpvData,
  PostSpvError,
  PostSpvResponse,
} from '../../.generated';
import {
  postListenMutation,
  postLocalMutation,
  postPollMutation,
  postPrivateMutation,
  postSendMutation,
  postSpvMutation,
} from '../../.generated/@tanstack/vue-query.gen';

/**
 * Submit a local command execution (dirty read / dry run)
 */
export function useLocal(): UseMutationReturnType<
  PostLocalResponse,
  PostLocalError,
  Options<PostLocalData>,
  unknown
> {
  return useMutation(postLocalMutation());
}

/**
 * Send transactions asynchronously to the blockchain
 */
export function useSend(): UseMutationReturnType<
  PostSendResponse,
  PostSendError,
  Options<PostSendData>,
  unknown
> {
  return useMutation(postSendMutation());
}

/**
 * Poll for command results by request key
 */
export function usePoll(): UseMutationReturnType<
  PostPollResponse,
  DefaultError,
  Options<PostPollData>,
  unknown
> {
  return useMutation(postPollMutation());
}

/**
 * Listen for a single command result
 */
export function useListen(): UseMutationReturnType<
  PostListenResponse,
  DefaultError,
  Options<PostListenData>,
  unknown
> {
  return useMutation(postListenMutation());
}

/**
 * Submit a private payload command
 */
export function usePrivate(): UseMutationReturnType<
  PostPrivateResponse,
  DefaultError,
  Options<PostPrivateData>,
  unknown
> {
  return useMutation(postPrivateMutation());
}

/**
 * Request SPV proof for cross-chain transactions
 */
export function useSpv(): UseMutationReturnType<
  PostSpvResponse,
  PostSpvError,
  Options<PostSpvData>,
  unknown
> {
  return useMutation(postSpvMutation());
}
