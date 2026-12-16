export function isAdministrator(role: string | undefined): boolean {
  return role === 'admin' || role === 'superadmin';
}

export function canAssignRole(actorRole: string, targetRole: string): boolean {
  if (!isAdministrator(actorRole)) return false;
  if (targetRole === 'student' || targetRole === 'teacher') return true;
  return actorRole === 'superadmin' && targetRole === 'admin';
}

export function canManageAccount(actorRole: string, targetRole: string): boolean {
  if (targetRole === 'superadmin') return false;
  return canAssignRole(actorRole, targetRole);
}
