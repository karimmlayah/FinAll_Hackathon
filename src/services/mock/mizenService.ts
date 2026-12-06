import {
  CoachInsightCard,
  Document,
  StressTestScenario,
  TransactionCategory,
} from '@/types/models';
import { SAMPLE_SCAN_EXTRACTION } from '@/data/mockSeed';

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export interface StressTestResult {
  baselineRevenue: number;
  baselineExpenses: number;
  baselineCashFlow: number;
  baselineDebtPayments: number;
  baselineDscr: number;
  baselineRemainingCash: number;
  simulatedRevenue: number;
  adjustedMaterials: number;
  adjustedOperating: number;
  simulatedExpenses: number;
  availableCashFlow: number;
  totalDebtPayments: number;
  dscr: number;
  remainingCash: number;
  shortage: number;
  riskLevel: 'healthy' | 'caution' | 'critical';
}

export const BASELINE_STRESS_METRICS = {
  collectedSales: 2700,
  rawMaterials: 1200,
  otherExpenses: 600,
  existingLoanPayment: 300,
} as const;

export function calculateStressTest(scenario: StressTestScenario): StressTestResult {
  const { collectedSales, rawMaterials, otherExpenses, existingLoanPayment } =
    BASELINE_STRESS_METRICS;

  const baselineExpenses = rawMaterials + otherExpenses;
  const baselineCashFlow = collectedSales - baselineExpenses; // 900
  const baselineDscr = baselineCashFlow / existingLoanPayment; // 3.0
  const baselineRemainingCash = baselineCashFlow - existingLoanPayment; // 600

  const simulatedRevenue = collectedSales * (1 - scenario.salesDecreasePct / 100);
  const adjustedMaterials = rawMaterials * (1 + scenario.materialIncreasePct / 100);
  const adjustedOperating = otherExpenses * (1 + scenario.operatingIncreasePct / 100);
  const simulatedExpenses = adjustedMaterials + adjustedOperating;
  const availableCashFlow = simulatedRevenue - simulatedExpenses;
  const totalDebtPayments = existingLoanPayment + scenario.additionalLoanPayment;
  const dscr = totalDebtPayments > 0 ? availableCashFlow / totalDebtPayments : 9.99;
  const remainingCash = availableCashFlow - totalDebtPayments;
  const shortage = remainingCash < 0 ? Math.abs(remainingCash) : 0;

  let riskLevel: 'healthy' | 'caution' | 'critical' = 'healthy';
  if (dscr < 1 || remainingCash < 0) {
    riskLevel = 'critical';
  } else if (dscr < 1.5 || remainingCash < 250) {
    riskLevel = 'caution';
  }

  return {
    baselineRevenue: collectedSales,
    baselineExpenses,
    baselineCashFlow,
    baselineDebtPayments: existingLoanPayment,
    baselineDscr,
    baselineRemainingCash,
    simulatedRevenue,
    adjustedMaterials,
    adjustedOperating,
    simulatedExpenses,
    availableCashFlow,
    totalDebtPayments,
    dscr,
    remainingCash,
    shortage,
    riskLevel,
  };
}

export const mizenMockService = {
  async sendOtp(_phone: string): Promise<{ success: boolean; demoCode: string }> {
    await delay(450);
    return { success: true, demoCode: '1234' };
  },

  async verifyOtp(code: string): Promise<boolean> {
    await delay(400);
    return code.trim().length === 4;
  },

  async scanDocument(
    imageUri?: string,
    existingDocuments: Document[] = []
  ): Promise<{
    extracted: Omit<Document, 'id' | 'confirmed' | 'createdAt'>;
    isDuplicate: boolean;
  }> {
    await delay(1100);
    const isDuplicate = existingDocuments.some(
      (doc) =>
        doc.invoiceNumber === SAMPLE_SCAN_EXTRACTION.invoiceNumber &&
        doc.supplierName === SAMPLE_SCAN_EXTRACTION.supplierName
    );
    return {
      extracted: {
        ...SAMPLE_SCAN_EXTRACTION,
        imageUri,
      },
      isDuplicate,
    };
  },

  async transcribeVoice(): Promise<{
    transcript: string;
    type: 'expense' | 'income';
    amount: number;
    category: TransactionCategory;
    paymentMethod: 'cash' | 'wallet';
    description: string;
  }> {
    await delay(1200);
    return {
      transcript: 'Elyoum chrit matière première b 150 dinars cash.',
      type: 'expense',
      amount: 150,
      category: 'raw_materials',
      paymentMethod: 'cash',
      description: 'Achat matières premières (dictée vocale)',
    };
  },

  async getCoachReply(
    query: string,
    context: {
      score: number;
      monthlyRevenue: number;
      netProfit: number;
      cashFlow: number;
      walletBalance: number;
      remainingDebt: number;
    }
  ): Promise<{ text: string; insightCard?: CoachInsightCard }> {
    await delay(750);
    const q = query.toLowerCase();

    if (q.includes('9adech') || q.includes('rba7t') || q.includes('combien') || q.includes('gagné')) {
      return {
        text:
          q.includes('9adech') || q.includes('rba7t')
            ? `Chhar hedha l'atelier mte3ek da5el ${context.monthlyRevenue.toFixed(0)} TND w rba7t net ${context.netProfit.toFixed(0)} TND ba3d ma khallast el matière première w el masarif. El cash flow el safi mte3ek +${context.cashFlow.toFixed(0)} TND. (Données de démonstration)`
            : `Ce mois-ci, Atelier Salma a enregistré ${context.monthlyRevenue.toFixed(0)} TND de chiffre d'affaires et un bénéfice net de ${context.netProfit.toFixed(0)} TND. Votre flux de trésorerie net est de +${context.cashFlow.toFixed(0)} TND.`,
        insightCard: {
          title: 'Résultat mensuel',
          metric: `${context.netProfit.toFixed(3)} TND`,
          detail: `Revenus ${context.monthlyRevenue.toFixed(0)} TND • Trésorerie +${context.cashFlow.toFixed(0)} TND`,
          tone: 'positive',
        },
      };
    }

    if (q.includes('3lech') || q.includes('score') || q.includes('diminué') || q.includes('tayeh')) {
      return {
        text:
          q.includes('3lech') || q.includes('tayeh')
            ? `El score mte3ek (${context.score}/100) behi barcha, ama fama 24% mel bi3at bel cash mazelou mouch mwathqin b fawetir. Ki tsawwer kol reçus w testa3mel Mizen Pay akther, el fiabilité tatla3. Hedha modèle expérimental, mouch mouwefaqa 3la qardh.`
            : `Votre score de démonstration est de ${context.score}/100 (Classe A). Le principal frein actuel est que 24% des ventes en espèces ne disposent pas encore de justificatifs numérisés, et vos ventes baissent légèrement en janvier-février. Note : ce modèle est indicatif et ne garantit pas l'octroi d'un crédit.`,
        insightCard: {
          title: 'Facteur clé du score',
          metric: `${context.score}/100`,
          detail: '76% de couverture documentaire — objectif recommandé : 90%+',
          tone: 'neutral',
        },
      };
    }

    if (q.includes('mensualité') || q.includes('supporter') || q.includes('crédit') || q.includes('prêt')) {
      return {
        text: `Avec un flux de trésorerie disponible de 900 TND/mois avant dette et une mensualité actuelle de 300 TND, il vous reste +600 TND/mois. Une nouvelle mensualité modérée (ex. 200 TND) reste absorbable en période normale, mais vérifiez votre résistance dans le simulateur Stress Test avant toute décision.`,
        insightCard: {
          title: 'Capacité de remboursement',
          metric: 'DSCR 3.0x',
          detail: 'Marge mensuelle actuelle : +600.000 TND après échéance.',
          tone: 'warning',
        },
      };
    }

    if (q.includes('améliorer') || q.includes('situation') || q.includes('conseil')) {
      return {
        text: `Voici 3 actions simples pour renforcer votre gestion : 1) Gardez vos dépenses personnelles hors du Business Wallet. 2) Scannez chaque reçu fournisseur supérieur à 50 TND. 3) Mettez de côté 1,500 TND de réserve avant la basse saison hivernale. Ces bonnes pratiques améliorent la lisibilité de votre activité sans garantie d'approbation bancaire.`,
        insightCard: {
          title: 'Plan d’action prioritaire',
          metric: '3 leviers',
          detail: 'Séparation pro/perso • Justificatifs • Réserve de trésorerie',
          tone: 'positive',
        },
      };
    }

    return {
      text: `Je suis Mizen Coach (mode démonstration). Votre Business Wallet affiche ${context.walletBalance.toFixed(3)} TND et votre dette restante est de ${context.remainingDebt.toFixed(0)} TND. Posez-moi une question sur votre bénéfice, votre score ou votre capacité à supporter une mensualité.`,
    };
  },
};
