'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createPromotion,
  deletePromotion,
  getPromotionUsage,
  listPromotions,
  updatePromotion,
} from '../api/promotions';
import { queryKeys } from '../query/keys';
import { useApiClient } from '../query/provider';
import type { PromotionRequest } from '../types/promotions';

export function usePromotions(organizationId: string | null | undefined) {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.promotions.list(organizationId ?? ''),
    queryFn: () => listPromotions(client, organizationId as string),
    enabled: Boolean(organizationId),
  });
}

export function usePromotionUsage(organizationId: string | null | undefined) {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.promotions.usage(organizationId ?? ''),
    queryFn: () => getPromotionUsage(client, organizationId as string),
    enabled: Boolean(organizationId),
  });
}

function useInvalidatePromotions(organizationId: string) {
  const queryClient = useQueryClient();
  return () =>
    queryClient.invalidateQueries({ queryKey: queryKeys.promotions.list(organizationId) });
}

export function useCreatePromotion(organizationId: string) {
  const client = useApiClient();
  const invalidate = useInvalidatePromotions(organizationId);
  return useMutation({
    mutationFn: (input: PromotionRequest & { idempotencyKey?: string }) => {
      const { idempotencyKey, ...request } = input;
      return createPromotion(client, organizationId, request, idempotencyKey);
    },
    retry: false,
    onSuccess: () => void invalidate(),
  });
}

export function useUpdatePromotion(organizationId: string) {
  const client = useApiClient();
  const invalidate = useInvalidatePromotions(organizationId);
  return useMutation({
    mutationFn: ({ id, request }: { id: string; request: PromotionRequest }) =>
      updatePromotion(client, organizationId, id, request),
    retry: false,
    onSuccess: () => void invalidate(),
  });
}

export function useDeletePromotion(organizationId: string) {
  const client = useApiClient();
  const invalidate = useInvalidatePromotions(organizationId);
  return useMutation({
    mutationFn: (id: string) => deletePromotion(client, organizationId, id),
    retry: false,
    onSuccess: () => void invalidate(),
  });
}
