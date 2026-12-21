import type { Access, ModuleKey, Role } from './types';

export const ROLES: readonly Role[] = ['owner', 'admin', 'professional', 'recep', 'financeiro'];

const PROFESSIONAL_ACCESS: Record<ModuleKey, Access> = {
  dashboard: 'read', agenda: 'full', pacientes: 'full', clinico: 'full', financeiro: 'read', crm: 'read', mensagens: 'read', relatorios: 'read', config: 'none',
};

export const ACCESS_MATRIX: Record<Role, Record<ModuleKey, Access>> = {
  owner: { dashboard: 'full', agenda: 'full', pacientes: 'full', clinico: 'read', financeiro: 'full', crm: 'full', mensagens: 'full', relatorios: 'full', config: 'full' },
  admin: { dashboard: 'full', agenda: 'full', pacientes: 'full', clinico: 'read', financeiro: 'full', crm: 'full', mensagens: 'full', relatorios: 'full', config: 'full' },
  professional: PROFESSIONAL_ACCESS,
  recep: { dashboard: 'none', agenda: 'full', pacientes: 'full', clinico: 'none', financeiro: 'full', crm: 'full', mensagens: 'full', relatorios: 'none', config: 'none' },
  financeiro: { dashboard: 'read', agenda: 'read', pacientes: 'read', clinico: 'none', financeiro: 'full', crm: 'read', mensagens: 'read', relatorios: 'read', config: 'none' },
};

export const isRole = (value: unknown): value is Role =>
  typeof value === 'string' && ROLES.includes(value as Role);

export const accessFor = (role: Role | null | undefined, module: ModuleKey): Access =>
  role ? ACCESS_MATRIX[role][module] : 'none';

export const isClinicManager = (role: Role | null | undefined): boolean =>
  role === 'owner' || role === 'admin';

export const isOperationalRole = (role: Role | null | undefined): boolean =>
  role === 'owner' || role === 'admin' || role === 'recep';

export const isClinicalRole = (role: Role | null | undefined): boolean => role === 'professional';

export const canTransitionClinicalAppointment = (
  role: Role | null | undefined,
  userId: string | null | undefined,
  professionalId: string | null | undefined,
): boolean =>
  isClinicalRole(role)
  && Boolean(userId)
  && userId === professionalId;

export const canManagePatientFunnel = (role: Role | null | undefined): boolean =>
  role === 'owner' || role === 'admin' || role === 'recep';

/**
 * Module access is intentionally coarse-grained. Financial reads and mutations
 * have narrower server contracts and must use these operation-level predicates.
 */
export const canViewFinancialPayables = (role: Role | null | undefined): boolean =>
  role === 'owner' || role === 'admin' || isClinicalRole(role) || role === 'financeiro';

export const canViewSusBilling = (role: Role | null | undefined): boolean =>
  role === 'owner' || role === 'admin' || role === 'financeiro';

export const canManageSusBilling = (role: Role | null | undefined): boolean =>
  canViewSusBilling(role);

export const canWriteFinancialTransaction = (
  role: Role | null | undefined,
  tipo: 'receber' | 'pagar',
): boolean =>
  role === 'owner'
  || role === 'admin'
  || role === 'financeiro'
  || (role === 'recep' && tipo === 'receber');

export const canSellSessionPackage = (role: Role | null | undefined): boolean =>
  role === 'owner' || role === 'admin' || role === 'recep' || role === 'financeiro';

export const canManagePackageCatalog = (role: Role | null | undefined): boolean =>
  role === 'owner' || role === 'admin';

export const canViewCommissions = (role: Role | null | undefined): boolean =>
  role === 'owner' || role === 'admin' || isClinicalRole(role) || role === 'financeiro';

export const canManageCommissions = (role: Role | null | undefined): boolean =>
  role === 'owner' || role === 'admin' || role === 'financeiro';

/**
 * Financial exception resolution is deliberately narrower than generic finance
 * module access. In particular, reception may create a generic receivable and a
 * professional may read finance, but neither may inspect/resolve this queue.
 */
export const canListFinancialExceptions = (role: Role | null | undefined): boolean =>
  role === 'owner' || role === 'admin' || role === 'financeiro';

export const canChargeFinancialException = (role: Role | null | undefined): boolean =>
  role === 'owner' || role === 'admin' || role === 'financeiro';

export const canWaiveFinancialException = (role: Role | null | undefined): boolean =>
  role === 'owner' || role === 'admin';
