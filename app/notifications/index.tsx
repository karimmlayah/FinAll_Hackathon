import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Bell, CheckCheck } from 'lucide-react-native';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ResponsiveContainer } from '@/components/ui/ResponsiveContainer';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { useMizenStore } from '@/stores/useMizenStore';
import { Colors, FontFamilies, Spacing } from '@/theme/tokens';
import { formatShortDate } from '@/utils/format';

export default function NotificationsScreen() {
  const notifications = useMizenStore((s) => s.notifications);
  const markNotificationRead = useMizenStore((s) => s.markNotificationRead);
  const markAllNotificationsRead = useMizenStore(
    (s) => s.markAllNotificationsRead
  );
  const language = useMizenStore((s) => s.language);

  return (
    <SafeAreaView style={styles.safe}>
      <ScreenHeader
        title="Notifications"
        rightAction={
          <Pressable onPress={markAllNotificationsRead} style={styles.markBtn}>
            <CheckCheck size={16} color={Colors.deepEmerald} />
            <Text style={styles.markText}>Tout lire</Text>
          </Pressable>
        }
      />
      <ScrollView contentContainerStyle={styles.scroll}>
        <ResponsiveContainer>
          {notifications.length === 0 ? (
            <EmptyState
              icon={<Bell size={24} color={Colors.deepEmerald} />}
              title="Aucune notification"
              description="Vous êtes à jour."
            />
          ) : (
            <Card padding="none">
              {notifications.map((n, idx) => (
                <Pressable
                  key={n.id}
                  onPress={() => markNotificationRead(n.id)}
                  style={[
                    styles.row,
                    !n.read && styles.unreadRow,
                    idx < notifications.length - 1 && styles.divider,
                  ]}
                >
                  <View
                    style={[
                      styles.dot,
                      {
                        backgroundColor: n.read
                          ? Colors.border
                          : Colors.emerald,
                      },
                    ]}
                  />
                  <View style={styles.info}>
                    <Text style={styles.title}>
                      {language === 'ar' ? n.titleAr : n.titleFr}
                    </Text>
                    <Text style={styles.body}>
                      {language === 'ar' ? n.bodyAr : n.bodyFr}
                    </Text>
                    <Text style={styles.date}>
                      {formatShortDate(n.createdAt, language)}
                    </Text>
                  </View>
                </Pressable>
              ))}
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
  markBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  markText: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 12,
    color: Colors.deepEmerald,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: Spacing.base,
    gap: Spacing.md,
  },
  unreadRow: { backgroundColor: Colors.softMintLight },
  divider: {
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderLight,
  },
  dot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    marginTop: 6,
  },
  info: { flex: 1 },
  title: {
    fontFamily: FontFamilies.bold,
    fontSize: 14,
    color: Colors.charcoal,
  },
  body: {
    fontFamily: FontFamilies.regular,
    fontSize: 13,
    lineHeight: 19,
    color: Colors.secondaryText,
    marginTop: 2,
  },
  date: {
    fontFamily: FontFamilies.regular,
    fontSize: 11,
    color: Colors.mutedText,
    marginTop: 4,
  },
});
