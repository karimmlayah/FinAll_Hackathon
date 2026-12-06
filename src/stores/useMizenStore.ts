import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import {
  Business,
  CoachActionItem,
  CoachMessage,
  CreditScore,
  Document,
  FinancialPassport,
  FinancialStatement,
  LanguageCode,
  Notification,
  PaymentMethod,
  StressTestScenario,
  Transaction,
  TransactionCategory,
  TransactionType,
  User,
  Wallet,
} from '@/types/models';
import {
  DEFAULT_STRESS_SCENARIO,
  SEED_BUSINESS,
  SEED_COACH_ACTIONS,
  SEED_COACH_MESSAGES,
  SEED_CREDIT_SCORE,
  SEED_DOCUMENTS,
  SEED_FINANCIAL_STATEMENTS,
  SEED_NOTIFICATIONS,
  SEED_TRANSACTIONS,
  SEED_USER,
  SEED_WALLET,
} from '@/data/mockSeed';
import i18n, { applyLanguageDirection } from '@/locales/i18n';
import { calculateStressTest, mizenMockService } from '@/services/mock/mizenService';

interface MizenState {
  isHydrated: boolean;
  hasSeenOnboarding: boolean;
  isAuthenticated: boolean;
  hasCompletedBusinessOnboarding: boolean;
  language: LanguageCode;
  appearance: 'light' | 'high_contrast';
  hideWalletBalance: boolean;
  privacyConsent: {
    analytics: boolean;
    passportSharing: boolean;
    voiceSimulation: boolean;
  };

  user: User;
  business: Business;
  wallet: Wallet;
  transactions: Transaction[];
  documents: Document[];
  statements: FinancialStatement;
  creditScore: CreditScore;
  coachMessages: CoachMessage[];
  coachActions: CoachActionItem[];
  isCoachTyping: boolean;
  stressScenario: StressTestScenario;
  passports: FinancialPassport[];
  notifications: Notification[];
  processedPaymentRequests: string[];

  setHydrated: (val: boolean) => void;
  setHasSeenOnboarding: (val: boolean) => void;
  loginDemoUser: () => void;
  loginWithPhone: (phone: string, fullName?: string) => void;
  logout: () => void;
  completeBusinessOnboarding: (data: Partial<Business>) => void;
  updateBusinessProfile: (data: Partial<Business>) => void;
  updateUserProfile: (data: Partial<User>) => void;
  toggleWalletBalance: () => void;
  setLanguage: (lang: LanguageCode) => void;
  setAppearance: (mode: 'light' | 'high_contrast') => void;
  setPrivacyConsent: (patch: Partial<MizenState['privacyConsent']>) => void;

  receiveSimulatedPayment: (params: {
    requestId: string;
    amount: number;
    description: string;
    counterparty?: string;
  }) => { ok: boolean; error?: string };

  paySimulatedSupplier: (params: {
    supplierName: string;
    amount: number;
    category: TransactionCategory;
    description: string;
  }) => { ok: boolean; error?: string };

  addManualTransaction: (params: {
    type: TransactionType;
    amount: number;
    description: string;
    counterparty?: string;
    category: TransactionCategory;
    paymentMethod: PaymentMethod;
    date?: string;
    documentId?: string;
  }) => Transaction;

  confirmScannedDocument: (
    doc: Omit<Document, 'id' | 'confirmed' | 'createdAt'>,
    allowDuplicate?: boolean
  ) => { ok: boolean; duplicate?: boolean; document?: Document };

  sendCoachMessage: (text: string) => Promise<void>;
  toggleCoachAction: (id: string) => void;

  setStressScenario: (patch: Partial<StressTestScenario>) => void;
  applyStressPreset: (preset: 'normal' | 'moderate' | 'severe') => void;

  createPassportSnapshot: (periodLabel: string, sharedWith?: string) => FinancialPassport;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  resetDemoData: () => void;
}

const initialSeedState = {
  hasSeenOnboarding: false,
  isAuthenticated: false,
  hasCompletedBusinessOnboarding: false,
  language: 'fr' as LanguageCode,
  appearance: 'light' as const,
  hideWalletBalance: false,
  privacyConsent: {
    analytics: true,
    passportSharing: true,
    voiceSimulation: true,
  },
  user: SEED_USER,
  business: SEED_BUSINESS,
  wallet: SEED_WALLET,
  transactions: SEED_TRANSACTIONS,
  documents: SEED_DOCUMENTS,
  statements: SEED_FINANCIAL_STATEMENTS,
  creditScore: SEED_CREDIT_SCORE,
  coachMessages: SEED_COACH_MESSAGES,
  coachActions: SEED_COACH_ACTIONS,
  isCoachTyping: false,
  stressScenario: DEFAULT_STRESS_SCENARIO,
  passports: [] as FinancialPassport[],
  notifications: SEED_NOTIFICATIONS,
  processedPaymentRequests: [] as string[],
};

export const useMizenStore = create<MizenState>()(
  persist(
    (set, get) => ({
      isHydrated: false,
      ...initialSeedState,

      setHydrated: (val) => set({ isHydrated: val }),
      setHasSeenOnboarding: (val) => set({ hasSeenOnboarding: val }),

      loginDemoUser: () =>
        set({
          isAuthenticated: true,
          hasSeenOnboarding: true,
          hasCompletedBusinessOnboarding: true,
          user: SEED_USER,
          business: SEED_BUSINESS,
        }),

      loginWithPhone: (phone, fullName) =>
        set((state) => ({
          isAuthenticated: true,
          hasSeenOnboarding: true,
          user: {
            ...state.user,
            phone,
            fullName: fullName?.trim() || state.user.fullName,
            avatarInitials: (fullName?.trim() || state.user.fullName)
              .split(' ')
              .map((p) => p[0])
              .join('')
              .slice(0, 2)
              .toUpperCase(),
          },
        })),

      logout: () =>
        set({
          isAuthenticated: false,
        }),

      completeBusinessOnboarding: (data) =>
        set((state) => ({
          hasCompletedBusinessOnboarding: true,
          business: {
            ...state.business,
            ...data,
          },
        })),

      updateBusinessProfile: (data) =>
        set((state) => ({
          business: {
            ...state.business,
            ...data,
          },
        })),

      updateUserProfile: (data) =>
        set((state) => ({
          user: {
            ...state.user,
            ...data,
          },
        })),

      toggleWalletBalance: () =>
        set((state) => ({ hideWalletBalance: !state.hideWalletBalance })),

      setLanguage: (lang) => {
        i18n.changeLanguage(lang);
        applyLanguageDirection(lang);
        set((state) => ({
          language: lang,
          user: { ...state.user, preferredLanguage: lang },
        }));
      },

      setAppearance: (mode) => set({ appearance: mode }),

      setPrivacyConsent: (patch) =>
        set((state) => ({
          privacyConsent: { ...state.privacyConsent, ...patch },
        })),

      receiveSimulatedPayment: ({ requestId, amount, description, counterparty }) => {
        const state = get();
        if (state.processedPaymentRequests.includes(requestId)) {
          return { ok: false, error: 'Ce paiement simulé a déjà été confirmé.' };
        }
        if (amount <= 0) {
          return { ok: false, error: 'Le montant doit être supérieur à 0 TND.' };
        }

        const newTx: Transaction = {
          id: `tx_${Date.now()}`,
          walletId: state.wallet.id,
          type: 'income',
          amount,
          currency: 'TND',
          description: description || 'Paiement client QR Mizen Pay',
          counterparty: counterparty || 'Client QR Mizen Pay',
          category: 'sales',
          paymentMethod: 'wallet',
          date: new Date().toISOString(),
          referenceCode: `MZN-QR-${Math.floor(1000 + Math.random() * 9000)}`,
          status: 'completed',
          isSimulated: true,
        };

        set({
          wallet: {
            ...state.wallet,
            balance: Number((state.wallet.balance + amount).toFixed(3)),
            monthlyInflow: Number((state.wallet.monthlyInflow + amount).toFixed(3)),
          },
          transactions: [newTx, ...state.transactions],
          processedPaymentRequests: [...state.processedPaymentRequests, requestId],
          notifications: [
            {
              id: `notif_${Date.now()}`,
              titleFr: 'Paiement reçu sur Business Wallet',
              titleAr: 'تم استلام دفعة في المحفظة المهنية',
              bodyFr: `+${amount.toFixed(3)} TND — ${newTx.description} (simulé)`,
              bodyAr: `+${amount.toFixed(3)} د.ت — ${newTx.description} (محاكاة)`,
              type: 'wallet',
              read: false,
              createdAt: new Date().toISOString(),
            },
            ...state.notifications,
          ],
        });

        return { ok: true };
      },

      paySimulatedSupplier: ({ supplierName, amount, category, description }) => {
        const state = get();
        if (amount <= 0) {
          return { ok: false, error: 'Le montant doit être supérieur à 0 TND.' };
        }
        if (amount > state.wallet.balance) {
          return {
            ok: false,
            error: 'Solde du Business Wallet insuffisant pour ce paiement.',
          };
        }

        const newTx: Transaction = {
          id: `tx_${Date.now()}`,
          walletId: state.wallet.id,
          type: 'expense',
          amount,
          currency: 'TND',
          description: description || `Paiement fournisseur — ${supplierName}`,
          counterparty: supplierName,
          category,
          paymentMethod: 'wallet',
          date: new Date().toISOString(),
          referenceCode: `MZN-PAY-${Math.floor(1000 + Math.random() * 9000)}`,
          status: 'completed',
          isSimulated: true,
        };

        set({
          wallet: {
            ...state.wallet,
            balance: Number((state.wallet.balance - amount).toFixed(3)),
            monthlyOutflow: Number((state.wallet.monthlyOutflow + amount).toFixed(3)),
          },
          transactions: [newTx, ...state.transactions],
        });

        return { ok: true };
      },

      addManualTransaction: ({
        type,
        amount,
        description,
        counterparty,
        category,
        paymentMethod,
        date,
        documentId,
      }) => {
        const state = get();
        const newTx: Transaction = {
          id: `tx_${Date.now()}`,
          walletId: paymentMethod === 'wallet' ? state.wallet.id : undefined,
          type,
          amount,
          currency: 'TND',
          description,
          counterparty: counterparty || (type === 'income' ? 'Client atelier' : 'Fournisseur local'),
          category,
          paymentMethod,
          date: date || new Date().toISOString(),
          documentId,
          referenceCode: `MZN-MAN-${Math.floor(1000 + Math.random() * 9000)}`,
          status: 'completed',
          isSimulated: true,
        };

        set({
          transactions: [newTx, ...state.transactions],
        });

        return newTx;
      },

      confirmScannedDocument: (docInput, allowDuplicate = false) => {
        const state = get();
        const isDuplicate = state.documents.some(
          (d) =>
            d.invoiceNumber.trim().toLowerCase() === docInput.invoiceNumber.trim().toLowerCase() &&
            d.supplierName.trim().toLowerCase() === docInput.supplierName.trim().toLowerCase()
        );

        if (isDuplicate && !allowDuplicate) {
          return { ok: false, duplicate: true };
        }

        const savedDoc: Document = {
          ...docInput,
          id: `doc_${Date.now()}`,
          confirmed: true,
          createdAt: new Date().toISOString(),
        };

        // Recording a scanned receipt updates ledger & evidence coverage, NOT wallet balance automatically
        const newTx: Transaction = {
          id: `tx_${Date.now() + 1}`,
          type: savedDoc.transactionType,
          amount: savedDoc.totalAmount,
          currency: 'TND',
          description: `${savedDoc.supplierName} (${savedDoc.invoiceNumber})`,
          counterparty: savedDoc.supplierName,
          category: savedDoc.category,
          paymentMethod: savedDoc.paymentMethod,
          date: new Date(savedDoc.date).toISOString(),
          documentId: savedDoc.id,
          referenceCode: `MZN-SCN-${Math.floor(1000 + Math.random() * 9000)}`,
          status: 'completed',
          isSimulated: true,
        };

        const updatedCoverage = Math.min(98, state.creditScore.evidenceCoverage + 4);
        const updatedReliability = Math.min(96, state.creditScore.dataReliability + 2);

        set({
          documents: [savedDoc, ...state.documents],
          transactions: [newTx, ...state.transactions],
          creditScore: {
            ...state.creditScore,
            evidenceCoverage: updatedCoverage,
            dataReliability: updatedReliability,
            lastCalculatedAt: new Date().toISOString(),
          },
        });

        return { ok: true, document: savedDoc };
      },

      sendCoachMessage: async (text) => {
        const userMsg: CoachMessage = {
          id: `msg_${Date.now()}`,
          sender: 'user',
          text,
          timestamp: new Date().toISOString(),
        };
        set((state) => ({
          coachMessages: [...state.coachMessages, userMsg],
          isCoachTyping: true,
        }));

        const current = get();
        const latestIncome =
          current.statements.incomeStatements[current.statements.incomeStatements.length - 1];
        const latestCash =
          current.statements.cashFlows[current.statements.cashFlows.length - 1];

        const reply = await mizenMockService.getCoachReply(text, {
          score: current.creditScore.overallScore,
          monthlyRevenue: latestIncome.revenue,
          netProfit: latestIncome.netProfit,
          cashFlow: latestCash.netCashMovement,
          walletBalance: current.wallet.balance,
          remainingDebt: current.business.existingLoans,
        });

        const coachMsg: CoachMessage = {
          id: `msg_${Date.now() + 1}`,
          sender: 'coach',
          text: reply.text,
          timestamp: new Date().toISOString(),
          insightCard: reply.insightCard,
        };

        set((state) => ({
          coachMessages: [...state.coachMessages, coachMsg],
          isCoachTyping: false,
        }));
      },

      toggleCoachAction: (id) =>
        set((state) => ({
          coachActions: state.coachActions.map((a) =>
            a.id === id ? { ...a, completed: !a.completed } : a
          ),
        })),

      setStressScenario: (patch) =>
        set((state) => ({
          stressScenario: {
            ...state.stressScenario,
            ...patch,
            name: patch.name ?? 'custom',
          },
        })),

      applyStressPreset: (preset) => {
        if (preset === 'normal') {
          set({
            stressScenario: {
              id: 'stress_normal',
              name: 'normal',
              salesDecreasePct: 0,
              materialIncreasePct: 0,
              operatingIncreasePct: 0,
              additionalLoanPayment: 0,
            },
          });
        } else if (preset === 'moderate') {
          set({
            stressScenario: {
              id: 'stress_moderate',
              name: 'moderate',
              salesDecreasePct: 20,
              materialIncreasePct: 15,
              operatingIncreasePct: 10,
              additionalLoanPayment: 150,
            },
          });
        } else {
          set({
            stressScenario: {
              id: 'stress_severe',
              name: 'severe',
              salesDecreasePct: 40,
              materialIncreasePct: 30,
              operatingIncreasePct: 25,
              additionalLoanPayment: 300,
            },
          });
        }
      },

      createPassportSnapshot: (periodLabel, sharedWith) => {
        const state = get();
        const latestIncome =
          state.statements.incomeStatements[state.statements.incomeStatements.length - 1];
        const baselineStress = calculateStressTest(DEFAULT_STRESS_SCENARIO);

        const passport: FinancialPassport = {
          id: `psp_${Date.now()}`,
          passportCode: `MZN-PSP-${Math.floor(100000 + Math.random() * 900000)}`,
          createdAt: new Date().toISOString(),
          periodLabel,
          artisanName: state.business.artisanName,
          businessName: state.business.businessName,
          governorate: state.business.governorate,
          craftCategory: state.business.craftCategory,
          score: state.creditScore.overallScore,
          riskClass: state.creditScore.riskClass,
          monthlyRevenue: latestIncome.revenue,
          netProfit: latestIncome.netProfit,
          walletBalance: state.wallet.balance,
          remainingDebt: state.business.existingLoans,
          evidenceCoverage: state.creditScore.evidenceCoverage,
          dscrBaseline: baselineStress.baselineDscr,
          sharedWith,
          isUnauditedDemo: true,
        };

        set({ passports: [passport, ...state.passports] });
        return passport;
      },

      markNotificationRead: (id) =>
        set((state) => ({
          notifications: state.notifications.map((n) =>
            n.id === id ? { ...n, read: true } : n
          ),
        })),

      markAllNotificationsRead: () =>
        set((state) => ({
          notifications: state.notifications.map((n) => ({ ...n, read: true })),
        })),

      resetDemoData: () => {
        i18n.changeLanguage('fr');
        applyLanguageDirection('fr');
        set({
          ...initialSeedState,
          hasSeenOnboarding: true,
          isAuthenticated: true,
          hasCompletedBusinessOnboarding: true,
        });
      },
    }),
    {
      name: 'mizen-storage-v1',
      storage: createJSONStorage(() => AsyncStorage),
      onRehydrateStorage: () => (state) => {
        if (state) {
          state.setHydrated(true);
          if (state.language) {
            i18n.changeLanguage(state.language);
            applyLanguageDirection(state.language);
          }
        }
      },
    }
  )
);
