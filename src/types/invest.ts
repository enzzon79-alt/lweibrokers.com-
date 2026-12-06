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
  | 'CONCLUSAO_PLANO';

export type OperationStatus = 'CONCLUÍDO' | 'REGISTADO' | 'CREDITADO';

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

export interface UserAccountPublic {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  createdAtIso: string;
  tzOffsetMinutes: number;
  walletAvailableKz: number;
  totalSimulatedGainsKz: number;
  activeVirtualInvestmentKz: number;
  activePlansCount?: number;
  completedPlansCount?: number;
  plans: UserVipPlan[];
  dailyTasks: DailyTaskState;
  history: ActivityRecord[];
}

export interface AdminUserSummary {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  createdAtIso: string;
  walletAvailableKz: number;
  totalSimulatedGainsKz: number;
  activeVirtualInvestmentKz: number;
  activePlansCount: number;
  completedPlansCount: number;
  tasksCompletedToday: number;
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
  reference?: string;
}

export type AppRoute =
  | 'inicio'
  | 'classes'
  | 'tarefas'
  | 'carteira'
  | 'historico'
  | 'perfil'
  | 'admin';
