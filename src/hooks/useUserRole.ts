import { useAuthStore } from '@/stores/authStore';
import { isAdminRole } from '@/constants/roles';

export function useUserRole() {
  const { user } = useAuthStore();

  const isStaff = isAdminRole(user?.role);
  const isOrganizer = user?.role === 'EVENT_ORGANIZER';
  const isDj = user?.role === 'DJ' || isOrganizer || isStaff || Boolean(user?.djProfile);

  return { isStaff, isDj, isOrganizer, role: user?.role };
}
