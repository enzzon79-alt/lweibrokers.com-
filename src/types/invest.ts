export type VipClassId = 'primeira' | 'segunda' | 'terceira';

export interface VipPlanDefinition {
  id: string;
  classId: VipClassId;
  className: string;
  vipName: string;
  investmentKz: number;
  dailyGainKz: number;
  total45DaysKz: number;
  durationDays: number;
}

export interface VipClassDefinition {
  id: VipClassId;
  title: string;
  subtitle: string;
  rangeLabel: string;
  imagePath: string;
  accentTone: 'gold' | 'crimson' | 'obsidian';
  order?: number;
}

export interface PlatformStepItem {
  index: string;
  title: string;
  description?: string;
  body?: string;
}

export interface PlatformPillarItem {
  label: string;
  title: string;
  body: string;
}

export interface PlatformConfig {
  minRechargeKz: number;
  minWithdrawKz: number;
  withdrawFeeRate: number;
  dailyTaskClicksRequired: number;
  planDurationDays: number;
  brandName: string;
  domainLabel: string;
  heroTitle?: string;
  heroSubtitle?: string;
  welcomeTitle?: string;
  welcomeSubtitle?: string;
  landingSteps?: PlatformStepItem[];
  howItWorksSteps?: PlatformStepItem[];
  platformPillars?: PlatformPillarItem[];
  updatedAt?: unknown;
}

export interface PlatformStats {
  totalUsers: number;
  totalActivePlans: number;
  totalCompletedPlans: number;
  totalCapitalInvestedKz: number;
  totalGainsPaidKz: number;
  totalWalletBalanceKz: number;
  totalCreditsLogged: number;
  totalTasksClicksLogged: number;
  updatedAt?: unknown;
}

export type PlanStatus = 'ATIVO' | 'CONCLUIDO';

export interface UserVipPlan {
  instanceId: string;
  userId?: string;
  planId: string;
  classId: VipClassId;
  className: string;
  vipName: string;
  investmentKz: number;
  dailyGainKz: number;
  total45DaysKz: number;
  durationDays: number;
  activatedAtIso: string;
  activatedLocalDate: string;
  countedDates: string[];
  accumulatedGainKz: number;
  status: PlanStatus;
  completedAtIso?: string;
}

export type ActivityType =
  | 'RECARGA'
  | 'LEVANTAMENTO'
  | 'ATIVACAO_VIP'
  | 'TAREFA_CLIQUE'
  | 'CREDITO_DIARIO'
  | 'CONCLUSAO_PLANO'
  | 'BONUS_CONVITE'
  | 'AJUSTE_ADMIN';

export type OperationStatus =
  | 'CONCLUÍDO'
  | 'REGISTADO'
  | 'CREDITADO'
  | 'PENDENTE'
  | 'REJEITADO'
  | 'ANULADO';

export type AccountStatus = 'ATIVO' | 'SUSPENSO';
export type WalletRequestType = 'DEPOSITO' | 'SAQUE';
export type WalletRequestStatus = 'PENDENTE' | 'APROVADO' | 'REJEITADO';

export interface WalletRequest {
  id: string;
  userId: string;
  userEmail: string;
  userName: string;
  userPhone: string;
  type: WalletRequestType;
  amountKz: number;
  feeKz: number;
  netAmountKz: number;
  method: string;
  destination: string;
  receiptFileName?: string;
  receiptMimeType?: string;
  hasReceiptFile?: boolean;
  status: WalletRequestStatus;
  date: string;
  time: string;
  timestampIso: string;
  adminNote?: string;
  reviewedByUid?: string;
  reviewedByEmail?: string;
  reviewedAtIso?: string;
}

export interface WalletReceiptDocument {
  id: string;
  userId: string;
  fileName: string;
  mimeType: string;
  dataUrl: string;
  sizeBytes: number;
}

export interface ActivityRecord {
  id: string;
  userId?: string;
  userEmail?: string;
  date: string;
  time: string;
  timestampIso: string;
  type: ActivityType;
  typeLabel: string;
  vipLabel: string;
  amountKz: number;
  status: OperationStatus;
  details: string;
  receiptFileName?: string;
}

export interface DailyTaskState {
  trustedLocalDate: string;
  clicksToday: number;
  maxClicks: number;
  pendingTodayGainKz: number;
  creditedTodayGainKz: number;
  completedToday: boolean;
  lastClickAtIso?: string;
}

export interface ReferralRecord {
  invitedUid: string;
  referrerUid: string;
  invitedName: string;
  invitedEmail: string;
  joinedAtIso: string;
  totalInvestedKz: number;
  totalCommissionEarnedKz: number;
  vipActivationsCount: number;
  lastVipName?: string;
  lastActivityIso?: string;
}

export interface UserAccountPublic {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  accountStatus: AccountStatus;
  createdAtIso: string;
  tzOffsetMinutes: number;
  walletAvailableKz: number;
  totalSimulatedGainsKz: number;
  activeVirtualInvestmentKz: number;
  activePlansCount?: number;
  completedPlansCount?: number;
  referralCode: string;
  referredByUid?: string;
  referredByCode?: string;
  referredCount: number;
  referralEarningsKz: number;
  plans: UserVipPlan[];
  dailyTasks: DailyTaskState;
  history: ActivityRecord[];
}

export interface AdminUserSummary {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  accountStatus: AccountStatus;
  createdAtIso: string;
  walletAvailableKz: number;
  totalSimulatedGainsKz: number;
  activeVirtualInvestmentKz: number;
  activePlansCount: number;
  completedPlansCount: number;
  tasksCompletedToday: number;
  referralCode: string;
  referredCount: number;
  referralEarningsKz: number;
}

export interface AdminOverviewResponse {
  totalUsers: number;
  totalActivePlans: number;
  totalCompletedPlans: number;
  totalVirtualInvestedKz: number;
  totalSimulatedGainsPaidKz: number;
  totalWalletBalanceKz: number;
  totalCreditsLogged: number;
  totalTasksClicksLogged: number;
  users: AdminUserSummary[];
  recentActivities: Array<ActivityRecord & { userEmail: string }>;
}

export interface RechargeReceiptInfo {
  fileName: string;
  mimeType: string;
  dataUrl: string;
  sizeBytes: number;
  reference?: string;
}

export type AppRoute =
  | 'inicio'
  | 'classes'
  | 'tarefas'
  | 'carteira'
  | 'convidar'
  | 'historico'
  | 'perfil'
  | 'admin';
