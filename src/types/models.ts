export type LanguageCode = 'fr' | 'ar';

export type CraftCategory =
  | 'pottery'
  | 'carpentry'
  | 'textile'
  | 'traditional_clothing'
  | 'jewelry'
  | 'leatherwork'
  | 'other';

export type TransactionType = 'income' | 'expense';

export type PaymentMethod = 'wallet' | 'cash' | 'bank_transfer';

export type TransactionCategory =
  | 'sales'
  | 'raw_materials'
  | 'operating_expenses'
  | 'equipment'
  | 'utilities'
  | 'transport'
  | 'packaging'
  | 'other';

export interface User {
  id: string;
  fullName: string;
  phone: string;
  email?: string;
  avatarInitials: string;
  preferredLanguage: LanguageCode;
  createdAt: string;
}

export interface Business {
  id: string;
  ownerId: string;
  businessName: string;
  artisanName: string;
  craftCategory: CraftCategory;
  governorate: string;
  yearsOfActivity: number;
  equipmentValue: number;
  initialStock: number;
  availableCash: number;
  existingLoans: number;
  monthlyLoanPayment: number;
  taxId?: string;
  verifiedDemo: boolean;
}

export interface Wallet {
  id: string;
  businessId: string;
  label: string;
  accountNumber: string;
  balance: number; // Professional wallet balance in TND
  currency: 'TND';
  monthlyInflow: number;
  monthlyOutflow: number;
  status: 'active';
}

export interface Transaction {
  id: string;
  walletId?: string;
  type: TransactionType;
  amount: number;
  currency: 'TND';
  description: string;
  counterparty: string;
  category: TransactionCategory;
  paymentMethod: PaymentMethod;
  date: string; // ISO string
  documentId?: string;
  referenceCode: string;
  status: 'completed' | 'pending';
  isSimulated: boolean;
}

export interface DocumentLineItem {
  label: string;
  amount: number;
}

export interface Document {
  id: string;
  documentType: 'receipt' | 'invoice';
  supplierName: string;
  invoiceNumber: string;
  date: string;
  totalAmount: number;
  currency: 'TND';
  transactionType: TransactionType;
  category: TransactionCategory;
  paymentMethod: PaymentMethod;
  confidence: number; // 0-100
  items: DocumentLineItem[];
  imageUri?: string;
  confirmed: boolean;
  createdAt: string;
}

export interface MonthlyIncomeStatement {
  month: string; // e.g. '2026-12'
  label: string; // e.g. 'Déc'
  revenue: number;
  rawMaterials: number;
  operatingExpenses: number;
  loanInterest: number;
  netProfit: number;
}

export interface MonthlyCashFlow {
  month: string;
  label: string;
  openingCash: number;
  operatingReceipts: number;
  operatingPayments: number;
  financingPayments: number;
  netCashMovement: number;
  closingCash: number;
}

export interface BalanceSheetSnapshot {
  month: string;
  equipment: number;
  inventory: number;
  receivables: number;
  cash: number;
  totalAssets: number;
  loans: number;
  equity: number;
}

export interface FinancialStatement {
  incomeStatements: MonthlyIncomeStatement[];
  cashFlows: MonthlyCashFlow[];
  balanceSheet: BalanceSheetSnapshot;
}

export interface ScoringPillar {
  id: 'repayment' | 'stability' | 'debt' | 'profitability' | 'reliability';
  titleKey: string;
  weight: number; // percentage e.g. 35
  score: number; // 0-100
  weightedContribution: number;
  summaryKey: string;
  status: 'strong' | 'moderate' | 'attention';
}

export interface ScoreFactor {
  id: string;
  type: 'positive' | 'negative';
  titleFr: string;
  titleAr: string;
  impact: string;
}

export interface CreditScore {
  overallScore: number; // 0-100
  riskClass: 'A' | 'B+' | 'B' | 'C';
  riskLabelFr: string;
  riskLabelAr: string;
  dataReliability: number; // percentage
  evidenceCoverage: number; // percentage
  lastCalculatedAt: string;
  isProvisionalDemo: true;
  pillars: ScoringPillar[];
  factors: ScoreFactor[];
  history12Months: { label: string; score: number }[];
}

export interface CoachInsightCard {
  title: string;
  metric: string;
  detail: string;
  tone: 'positive' | 'warning' | 'neutral';
}

export interface CoachMessage {
  id: string;
  sender: 'user' | 'coach';
  text: string;
  timestamp: string;
  insightCard?: CoachInsightCard;
}

export interface CoachActionItem {
  id: string;
  titleFr: string;
  titleAr: string;
  completed: boolean;
  impactFr: string;
  impactAr: string;
}

export interface StressTestScenario {
  id: string;
  name: 'normal' | 'moderate' | 'severe' | 'custom';
  salesDecreasePct: number; // 0-60
  materialIncreasePct: number; // 0-50
  operatingIncreasePct: number; // 0-50
  additionalLoanPayment: number; // 0-1000 TND
}

export interface FinancialPassport {
  id: string;
  passportCode: string;
  createdAt: string;
  periodLabel: string;
  artisanName: string;
  businessName: string;
  governorate: string;
  craftCategory: CraftCategory;
  score: number;
  riskClass: string;
  monthlyRevenue: number;
  netProfit: number;
  walletBalance: number;
  remainingDebt: number;
  evidenceCoverage: number;
  dscrBaseline: number;
  sharedWith?: string;
  isUnauditedDemo: true;
}

export interface Notification {
  id: string;
  titleFr: string;
  titleAr: string;
  bodyFr: string;
  bodyAr: string;
  type: 'wallet' | 'score' | 'coach' | 'system';
  read: boolean;
  createdAt: string;
}

export interface Supplier {
  id: string;
  name: string;
  category: TransactionCategory;
  governorate: string;
  phone: string;
}
