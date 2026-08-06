import {
  type DefaultError,
  useMutation,
  type UseMutationResult,
} from '@tanstack/react-query';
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
} from '../../.generated/@tanstack/react-query.gen';

/**
 * Submit a local command execution (dirty read / dry run)
 */
export function useLocal(): UseMutationResult<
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
export function useSend(): UseMutationResult<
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
export function usePoll(): UseMutationResult<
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
export function useListen(): UseMutationResult<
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
export function usePrivate(): UseMutationResult<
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
export function useSpv(): UseMutationResult<
  PostSpvResponse,
  PostSpvError,
  Options<PostSpvData>,
  unknown
> {
  return useMutation(postSpvMutation());
}
