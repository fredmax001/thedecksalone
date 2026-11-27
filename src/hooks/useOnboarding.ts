import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '@/lib/api';
import { useAuthStore } from '@/stores/authStore';

export type SupportedOnboardingRole = 'USER' | 'DJ' | 'EVENT_ORGANIZER';

export interface OnboardingChecklistItem {
  id: string;
  title: string;
  description: string;
  completed: boolean;
  optional?: boolean;
  actionUrl: string;
  actionLabel: string;
}

export interface RoleOnboardingChecklist {
  role: SupportedOnboardingRole;
  label: string;
  primaryGoal: string;
  isActivated: boolean;
  activatedAt: string | null;
  progressPercent: number;
  completedRequiredCount: number;
  totalRequiredCount: number;
  completedTotalCount: number;
  totalCount: number;
  items: OnboardingChecklistItem[];
}

export interface ComputedOnboardingStatus {
  version: number;
  primaryRole: SupportedOnboardingRole;
  roles: SupportedOnboardingRole[];
  isOnboardingComplete: boolean;
  isPrimaryRoleActivated: boolean;
  completedRoles?: Record<SupportedOnboardingRole, boolean>;
  overallProgressPercent: number;
  canCreateEvents: boolean;
  listenerActivatedAt: string | null;
  djFirstMixPublishedAt: string | null;
  organiserProfileCompletedAt: string | null;
  onboardingStartedAt: string | null;
  onboardingCompletedAt: string | null;
  activeChecklist: RoleOnboardingChecklist;
  checklistsByRole: Record<SupportedOnboardingRole, RoleOnboardingChecklist>;
  organiserValidation: {
    isComplete: boolean;
    missingFields: string[];
    missingFieldLabels: string[];
    completedFields: string[];
    percentComplete: number;
  };
  djValidation: {
    isComplete: boolean;
    missingFields: string[];
    missingFieldLabels: string[];
    completedFields: string[];
    percentComplete: number;
  };
  state: Record<string, any>;
}

export function useOnboardingStatus() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const user = useAuthStore((s) => s.user);

  return useQuery<ComputedOnboardingStatus>({
    queryKey: ['onboarding-status', user?.id],
    queryFn: async () => {
      const { data } = await api.get('/onboarding/status');
      return data.data;
    },
    enabled: isAuthenticated && Boolean(user?.id),
    staleTime: 20_000,
    initialData: user?.onboardingStatus || undefined,
  });
}

export function useSelectOnboardingRoles() {
  const queryClient = useQueryClient();
  const fetchMe = useAuthStore((s) => s.fetchMe);

  return useMutation({
    mutationFn: async (payload: {
      roles: SupportedOnboardingRole[];
      primaryRole?: SupportedOnboardingRole;
      stageName?: string;
      organizationName?: string;
    }) => {
      const { data } = await api.post('/onboarding/roles', payload);
      return data.data as ComputedOnboardingStatus;
    },
    onSuccess: async (status) => {
      queryClient.setQueryData(['onboarding-status', useAuthStore.getState().user?.id], status);
      await fetchMe();
      queryClient.invalidateQueries({ queryKey: ['onboarding-status'] });
    },
  });
}

export function useSaveListenerPreferences() {
  const queryClient = useQueryClient();
  const fetchMe = useAuthStore((s) => s.fetchMe);

  return useMutation({
    mutationFn: async (payload: { favoriteGenres: string[]; followDjIds?: string[] }) => {
      const { data } = await api.post('/onboarding/listener/preferences', payload);
      return data.data as ComputedOnboardingStatus;
    },
    onSuccess: async (status) => {
      queryClient.setQueryData(['onboarding-status', useAuthStore.getState().user?.id], status);
      await fetchMe();
      queryClient.invalidateQueries({ queryKey: ['onboarding-status'] });
      queryClient.invalidateQueries({ queryKey: ['discover'] });
      queryClient.invalidateQueries({ queryKey: ['mixes'] });
    },
  });
}

export function useActivateListenerOnboarding() {
  const queryClient = useQueryClient();
  const fetchMe = useAuthStore((s) => s.fetchMe);

  return useMutation({
    mutationFn: async (payload: { mixId: string }) => {
      const { data } = await api.post('/onboarding/activate-listener', payload);
      return data.data as ComputedOnboardingStatus;
    },
    onSuccess: async (status) => {
      queryClient.setQueryData(['onboarding-status', useAuthStore.getState().user?.id], status);
      await fetchMe();
      queryClient.invalidateQueries({ queryKey: ['onboarding-status'] });
    },
  });
}

export function useSaveDjOnboardingProfile() {
  const queryClient = useQueryClient();
  const fetchMe = useAuthStore((s) => s.fetchMe);

  return useMutation({
    mutationFn: async (payload: FormData | Record<string, any>) => {
      const isFormData = payload instanceof FormData;
      const { data } = await api.put('/onboarding/dj/profile', payload, {
        headers: isFormData ? { 'Content-Type': 'multipart/form-data' } : undefined,
      });
      return data.data as ComputedOnboardingStatus;
    },
    onSuccess: async (status) => {
      queryClient.setQueryData(['onboarding-status', useAuthStore.getState().user?.id], status);
      await fetchMe();
      queryClient.invalidateQueries({ queryKey: ['onboarding-status'] });
    },
  });
}

export function useSaveOrganiserOnboardingProfile() {
  const queryClient = useQueryClient();
  const fetchMe = useAuthStore((s) => s.fetchMe);

  return useMutation({
    mutationFn: async (payload: FormData | Record<string, any>) => {
      const isFormData = payload instanceof FormData;
      const { data } = await api.put('/onboarding/organiser/profile', payload, {
        headers: isFormData ? { 'Content-Type': 'multipart/form-data' } : undefined,
      });
      return data.data as ComputedOnboardingStatus;
    },
    onSuccess: async (status) => {
      queryClient.setQueryData(['onboarding-status', useAuthStore.getState().user?.id], status);
      await fetchMe();
      queryClient.invalidateQueries({ queryKey: ['onboarding-status'] });
    },
  });
}

export function useUpdateOnboardingState() {
  const queryClient = useQueryClient();
  const fetchMe = useAuthStore((s) => s.fetchMe);

  return useMutation({
    mutationFn: async (payload: {
      currentStep?: string;
      activeRole?: SupportedOnboardingRole;
      tourCompleted?: boolean;
      coachMarksDismissed?: string[];
      checklistDismissedRole?: SupportedOnboardingRole;
      completeRoleOnboarding?: SupportedOnboardingRole;
      permissionPrimed?: boolean;
      mixUploadDraft?: Record<string, any> | null;
      skippedStep?: string;
      abandonedStep?: string;
      firstMixUploadStarted?: boolean;
    }) => {
      const { data } = await api.post('/onboarding/state', payload);
      return data.data as ComputedOnboardingStatus;
    },
    onSuccess: async (status) => {
      queryClient.setQueryData(['onboarding-status', useAuthStore.getState().user?.id], status);
      await fetchMe();
    },
  });
}

export async function trackOnboardingAnalyticsEvent(
  eventType:
    | 'user_onboarding_started'
    | 'user_role_selected'
    | 'listener_interests_completed'
    | 'listener_first_mix_played'
    | 'dj_profile_completed'
    | 'dj_first_mix_upload_started'
    | 'dj_first_mix_published'
    | 'organiser_profile_started'
    | 'organiser_profile_completed'
    | 'organiser_event_creation_unlocked'
    | 'onboarding_step_skipped'
    | 'onboarding_abandoned',
  metadata?: Record<string, any>
): Promise<void> {
  try {
    await api.post('/tracking/event', {
      eventType,
      entityType: 'ONBOARDING',
      metadata: metadata || {},
    });
  } catch {
    // Non-blocking telemetry
  }
}
