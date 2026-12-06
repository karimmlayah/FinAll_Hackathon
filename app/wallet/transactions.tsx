import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowDownLeft, ArrowUpRight, Search } from 'lucide-react-native';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ResponsiveContainer } from '@/components/ui/ResponsiveContainer';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { useMizenStore } from '@/stores/useMizenStore';
import { Colors, FontFamilies, Radii, Spacing } from '@/theme/tokens';
import { formatShortDate, formatTND } from '@/utils/format';

export default function TransactionsHistoryScreen() {
  const transactions = useMizenStore((s) => s.transactions);
  const language = useMizenStore((s) => s.language);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'income' | 'expense'>('all');

  const filtered = transactions.filter((tx) => {
    if (filter !== 'all' && tx.type !== filter) return false;
    if (!query.trim()) return true;
    const q = query.toLowerCase();
    return (
      tx.description.toLowerCase().includes(q) ||
      tx.counterparty.toLowerCase().includes(q) ||
      tx.referenceCode.toLowerCase().includes(q)
    );
  });

  return (
    <SafeAreaView style={styles.safe}>
      <ScreenHeader title="Historique des transactions" />
      <ScrollView contentContainerStyle={styles.scroll}>
        <ResponsiveContainer>
          <View style={styles.searchBox}>
            <Search size={18} color={Colors.secondaryText} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Rechercher par description, client, référence..."
              placeholderTextColor={Colors.mutedText}
              style={styles.searchInput}
            />
          </View>

          <View style={styles.filters}>
            {(['all', 'income', 'expense'] as const).map((f) => (
              <Pressable
                key={f}
                onPress={() => setFilter(f)}
                style={[styles.pill, filter === f && styles.pillActive]}
              >
                <Text
                  style={[
                    styles.pillText,
                    filter === f && styles.pillTextActive,
                  ]}
                >
                  {f === 'all' ? 'Tout' : f === 'income' ? 'Revenus' : 'Dépenses'}
                </Text>
              </Pressable>
            ))}
          </View>

          {filtered.length === 0 ? (
            <EmptyState
              icon={<Search size={24} color={Colors.deepEmerald} />}
              title="Aucun résultat"
              description="Aucune transaction ne correspond à votre recherche."
            />
          ) : (
            <Card padding="none">
              {filtered.map((tx, idx) => {
                const isIncome = tx.type === 'income';
                return (
                  <View
                    key={tx.id}
                    style={[
                      styles.row,
                      idx < filtered.length - 1 && styles.divider,
                    ]}
                  >
                    <View
                      style={[
                        styles.iconCircle,
                        {
                          backgroundColor: isIncome
                            ? Colors.softMintLight
                            : Colors.softGoldBg,
                        },
                      ]}
                    >
                      {isIncome ? (
                        <ArrowDownLeft size={16} color={Colors.emeraldDark} />
                      ) : (
                        <ArrowUpRight size={16} color="#9A7228" />
                      )}
                    </View>
                    <View style={styles.info}>
                      <Text style={styles.desc} numberOfLines={1}>
                        {tx.description}
                      </Text>
                      <Text style={styles.meta}>
                        {tx.counterparty} • {tx.paymentMethod.toUpperCase()} •{' '}
                        {formatShortDate(tx.date, language)}
                      </Text>
                    </View>
                    <Text
                      style={[
                        styles.amount,
                        {
                          color: isIncome
                            ? Colors.emeraldDark
                            : Colors.charcoal,
                        },
                      ]}
                    >
                      {formatTND(isIncome ? tx.amount : -tx.amount, {
                        decimals: 3,
                        showSign: isIncome,
                      })}
                    </Text>
                  </View>
                );
              })}
            </Card>
          )}
        </ResponsiveContainer>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  scroll: { padding: Spacing.base, paddingBottom: Spacing.xxl },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Colors.white,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: Spacing.md,
    height: 46,
    marginBottom: Spacing.md,
  },
  searchInput: {
    flex: 1,
    fontFamily: FontFamilies.regular,
    fontSize: 14,
    color: Colors.charcoal,
  },
  filters: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: Spacing.base,
  },
  pill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: Radii.full,
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  pillActive: {
    backgroundColor: Colors.deepEmerald,
    borderColor: Colors.deepEmerald,
  },
  pillText: {
    fontFamily: FontFamilies.medium,
    fontSize: 12,
    color: Colors.secondaryText,
  },
  pillTextActive: {
    color: Colors.white,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Spacing.base,
    gap: Spacing.md,
  },
  divider: {
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderLight,
  },
  iconCircle: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  info: { flex: 1 },
  desc: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 14,
    color: Colors.charcoal,
  },
  meta: {
    fontFamily: FontFamilies.regular,
    fontSize: 11,
    color: Colors.secondaryText,
    marginTop: 2,
  },
  amount: {
    fontFamily: FontFamilies.bold,
    fontSize: 14,
  },
});
