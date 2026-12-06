import { LanguageCode } from '@/types/models';

const EQUIPMENT_NAME_MAP: Record<string, { fr: string; ar: string }> = {
  'air compressor': { fr: "Compresseur d'air", ar: 'ضاغط هواء (كمبريسور)' },
  jigsaw: { fr: 'Scie sauteuse', ar: 'منشار كهربائي' },
  'cordless drill': { fr: 'Perceuse-visseuse sans fil', ar: 'شنيور بدون خيط' },
  'orbital sander': { fr: 'Ponceuse orbitale', ar: 'آلة سنفرة' },
  'random orbital sander': { fr: 'Ponceuse excentrique', ar: 'آلة سنفرة دائرية' },
  bandsaw: { fr: 'Scie à ruban', ar: 'منشار شريطي' },
  'scroll saw': { fr: 'Scie à chantourner', ar: 'منشار أركت' },
  'drill press': { fr: 'Perceuse à colonne', ar: 'مثقاب عمودي' },
  'table saw': { fr: 'Scie sur table', ar: 'منشار طاولة' },
  'sliding table saw': { fr: 'Scie à format (table coulissante)', ar: 'منشار طاولة منزلقة' },
  'miter saw': { fr: 'Scie à onglet', ar: 'منشار زاوية' },
  'compound miter saw': { fr: 'Scie à onglet radiale', ar: 'منشار زاوية' },
  'sliding miter saw': { fr: 'Scie à onglet radiale', ar: 'منشار زاوية منزلق' },
  'sliding compound miter saw': { fr: 'Scie à onglet radiale', ar: 'منشار زاوية منزلق' },
  'dust collector': { fr: "Aspirateur d'atelier", ar: 'شفاط غبار' },
  'dust collection system': { fr: "Système d'aspiration", ar: 'جهاز شفط الغبار' },
  'try square': { fr: 'Équerre de menuisier', ar: 'زاوية نجار' },
  'measuring tape': { fr: 'Mètre ruban', ar: 'متر قياس' },
  'angle grinder': { fr: "Meuleuse d'angle", ar: 'صاروخ قص' },
  workbench: { fr: 'Établi de menuisier', ar: 'طاولة نجارة' },
  'bench vise': { fr: "Étau d'établi", ar: 'ملزمة طاولة' },
  planer: { fr: 'Raboteuse', ar: 'رابو كهربائي' },
  jointer: { fr: 'Dégauchisseuse', ar: 'آلة تسوية الخشب' },
};

export function localizeEquipmentName(
  name: string,
  lang: LanguageCode,
  nameTn?: string | null
): string {
  if (lang === 'ar' && nameTn && nameTn.trim()) return nameTn;
  const hit = EQUIPMENT_NAME_MAP[name.trim().toLowerCase()];
  if (hit) return lang === 'ar' ? hit.ar : hit.fr;
  return name;
}

export function localizeCondition(cond: string | undefined, lang: LanguageCode): string {
  const c = (cond || 'unknown').toLowerCase();
  if (lang === 'ar') {
    const map: Record<string, string> = {
      new: 'جديد',
      like_new: 'شبه جديد',
      good: 'حالة جيدة',
      fair: 'حالة متوسطة',
      poor: 'حالة مستهلكة',
      unknown: 'حالة غير محددة',
    };
    return map[c] || 'حالة غير محددة';
  }
  const map: Record<string, string> = {
    new: 'Neuf',
    like_new: 'Comme neuf',
    good: 'Bon état',
    fair: 'État correct',
    poor: 'État usé',
    unknown: 'État non précisé',
  };
  return map[c] || 'État non précisé';
}

export function localizeValuationStatus(status: string | undefined, lang: LanguageCode): string {
  const s = (status || 'insufficient_data').toLowerCase();
  if (lang === 'ar') {
    const map: Record<string, string> = {
      valued: 'مقدّر بالسوق',
      limited_reference: 'مرجع محدود',
      insufficient_data: 'في انتظار التقييم',
      manual_only: 'تقييم يدوي',
    };
    return map[s] || 'في انتظار التقييم';
  }
  const map: Record<string, string> = {
    valued: 'Valorisé (marché)',
    limited_reference: 'Référence limitée',
    insufficient_data: 'En attente de valorisation',
    manual_only: 'Valeur renseignée',
  };
  return map[s] || 'En attente de valorisation';
}

export function localizeConfidence(conf: string | undefined, lang: LanguageCode): string {
  const c = (conf || 'low').toLowerCase();
  if (lang === 'ar') {
    return c === 'high' ? 'ثقة عالية' : c === 'medium' ? 'ثقة متوسطة' : 'ثقة محدودة';
  }
  return c === 'high' ? 'Élevée' : c === 'medium' ? 'Moyenne' : 'Limitée';
}

export function localizeEvidenceType(ev: string | undefined, lang: LanguageCode): string {
  const e = (ev || 'none').toLowerCase();
  if (lang === 'ar') {
    const map: Record<string, string> = {
      documented_purchase_value: 'فاتورة شراء موثقة',
      market_estimated_value: 'تقدير سوق موثق',
      indicative_market_reference: 'مرجع سوق استرشادي',
      new_reference: 'سعر الجديد مرجعي',
      user_declared_value: 'قيمة مصرح بها (غير موثقة)',
      none: 'بدون إثبات قيمة',
    };
    return map[e] || 'بدون إثبات قيمة';
  }
  const map: Record<string, string> = {
    documented_purchase_value: 'Facture d’achat documentée',
    market_estimated_value: 'Estimation marché vérifiée',
    indicative_market_reference: 'Référence indicative',
    new_reference: 'Prix neuf de référence',
    user_declared_value: 'Valeur déclarée (non vérifiée)',
    none: 'Aucune preuve de valeur',
  };
  return map[e] || 'Aucune preuve de valeur';
}
