import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { CheckCircle2, Circle, Mic, Send, Sparkles } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { ResponsiveContainer } from '@/components/ui/ResponsiveContainer';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { useMizenStore } from '@/stores/useMizenStore';
import { Colors, FontFamilies, Radii, Spacing } from '@/theme/tokens';

const SUGGESTED_QUESTIONS = [
  'Pourquoi mon score a diminué ?',
  'Combien ai-je gagné ce mois-ci ?',
  'Comment améliorer ma situation financière ?',
  'Puis-je supporter une nouvelle mensualité ?',
  '9adech rba7t chhar hedha ?',
  '3lech score mte3i tayeh ?',
];

export default function CoachScreen() {
  const { t } = useTranslation();
  const coachMessages = useMizenStore((s) => s.coachMessages);
  const coachActions = useMizenStore((s) => s.coachActions);
  const isCoachTyping = useMizenStore((s) => s.isCoachTyping);
  const sendCoachMessage = useMizenStore((s) => s.sendCoachMessage);
  const toggleCoachAction = useMizenStore((s) => s.toggleCoachAction);
  const language = useMizenStore((s) => s.language);

  const [input, setInput] = useState('');
  const [showChecklist, setShowChecklist] = useState(false);

  const completedCount = coachActions.filter((a) => a.completed).length;

  const handleSend = async (textToSend?: string) => {
    const clean = (textToSend ?? input).trim();
    if (!clean || isCoachTyping) return;
    if (!textToSend) setInput('');
    await sendCoachMessage(clean);
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScreenHeader
        title={t('coach.title')}
        subtitle={t('coach.subtitle')}
        rightAction={<Badge label="DÉMO IA" tone="gold" />}
      />

      <View style={styles.modeRow}>
        <Pressable
          onPress={() => setShowChecklist(false)}
          style={[styles.modePill, !showChecklist && styles.modePillActive]}
        >
          <Text
            style={[
              styles.modeText,
              !showChecklist && styles.modeTextActive,
            ]}
          >
            Discussion
          </Text>
        </Pressable>
        <Pressable
          onPress={() => setShowChecklist(true)}
          style={[styles.modePill, showChecklist && styles.modePillActive]}
        >
          <Text
            style={[
              styles.modeText,
              showChecklist && styles.modeTextActive,
            ]}
          >
            Plan d’action ({completedCount}/{coachActions.length})
          </Text>
        </Pressable>
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {showChecklist ? (
          <ScrollView contentContainerStyle={styles.scroll}>
            <ResponsiveContainer maxWidth={600}>
              <Card padding="lg" style={styles.progressCard}>
                <Text style={styles.progressTitle}>
                  {t('coach.checklistTitle')}
                </Text>
                <Text style={styles.progressSub}>
                  {completedCount} sur {coachActions.length} actions complétées
                </Text>
                <View style={styles.progressTrack}>
                  <View
                    style={[
                      styles.progressFill,
                      {
                        width: `${(completedCount / coachActions.length) * 100}%`,
                      },
                    ]}
                  />
                </View>
              </Card>

              <Card padding="none">
                {coachActions.map((item, idx) => (
                  <Pressable
                    key={item.id}
                    onPress={() => toggleCoachAction(item.id)}
                    style={[
                      styles.actionRow,
                      idx < coachActions.length - 1 && styles.divider,
                    ]}
                  >
                    {item.completed ? (
                      <CheckCircle2 size={22} color={Colors.emerald} />
                    ) : (
                      <Circle size={22} color={Colors.mutedText} />
                    )}
                    <View style={styles.actionInfo}>
                      <Text
                        style={[
                          styles.actionTitle,
                          item.completed && styles.actionDone,
                        ]}
                      >
                        {language === 'ar' ? item.titleAr : item.titleFr}
                      </Text>
                      <Text style={styles.actionImpact}>
                        {language === 'ar' ? item.impactAr : item.impactFr}
                      </Text>
                    </View>
                  </Pressable>
                ))}
              </Card>
            </ResponsiveContainer>
          </ScrollView>
        ) : (
          <>
            <ScrollView
              contentContainerStyle={styles.chatScroll}
              showsVerticalScrollIndicator={false}
            >
              <ResponsiveContainer maxWidth={640}>
                {coachMessages.map((msg) => {
                  const isCoach = msg.sender === 'coach';
                  return (
                    <View
                      key={msg.id}
                      style={[
                        styles.msgWrap,
                        isCoach ? styles.msgLeft : styles.msgRight,
                      ]}
                    >
                      {isCoach ? (
                        <View style={styles.coachAvatar}>
                          <Sparkles size={15} color={Colors.softGold} />
                        </View>
                      ) : null}
                      <View
                        style={[
                          styles.bubble,
                          isCoach ? styles.bubbleCoach : styles.bubbleUser,
                        ]}
                      >
                        <Text
                          style={[
                            styles.bubbleText,
                            !isCoach && styles.bubbleTextUser,
                          ]}
                        >
                          {msg.text}
                        </Text>

                        {msg.insightCard ? (
                          <View style={styles.insightBox}>
                            <Text style={styles.insightTitle}>
                              {msg.insightCard.title}
                            </Text>
                            <Text style={styles.insightMetric}>
                              {msg.insightCard.metric}
                            </Text>
                            <Text style={styles.insightDetail}>
                              {msg.insightCard.detail}
                            </Text>
                          </View>
                        ) : null}
                      </View>
                    </View>
                  );
                })}

                {isCoachTyping ? (
                  <View style={styles.typingRow}>
                    <ActivityIndicator size="small" color={Colors.deepEmerald} />
                    <Text style={styles.typingText}>
                      Mizen Coach rédige sa réponse...
                    </Text>
                  </View>
                ) : null}

                {/* Suggested Questions */}
                <Text style={styles.suggestedTitle}>
                  {t('coach.suggestedTitle')}
                </Text>
                <View style={styles.suggestedWrap}>
                  {SUGGESTED_QUESTIONS.map((q) => (
                    <Pressable
                      key={q}
                      onPress={() => handleSend(q)}
                      style={styles.suggestedChip}
                    >
                      <Text style={styles.suggestedText}>{q}</Text>
                    </Pressable>
                  ))}
                </View>
              </ResponsiveContainer>
            </ScrollView>

            <View style={styles.inputBar}>
              <Pressable
                onPress={() => router.push('/scan/voice')}
                style={styles.voiceBtn}
                accessibilityLabel="Dicter"
              >
                <Mic size={19} color={Colors.deepEmerald} />
              </Pressable>
              <TextInput
                value={input}
                onChangeText={setInput}
                placeholder={t('coach.placeholder')}
                placeholderTextColor={Colors.mutedText}
                style={styles.input}
                onSubmitEditing={() => handleSend()}
              />
              <Pressable
                onPress={() => handleSend()}
                style={styles.sendBtn}
                accessibilityLabel="Envoyer"
              >
                <Send size={18} color={Colors.white} />
              </Pressable>
            </View>
          </>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  flex: { flex: 1 },
  modeRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: Spacing.base,
    paddingBottom: Spacing.sm,
  },
  modePill: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: Radii.md,
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
  },
  modePillActive: {
    backgroundColor: Colors.deepEmerald,
    borderColor: Colors.deepEmerald,
  },
  modeText: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 13,
    color: Colors.secondaryText,
  },
  modeTextActive: { color: Colors.white },
  scroll: { padding: Spacing.base, paddingBottom: Spacing.xxl },
  chatScroll: { padding: Spacing.base, paddingBottom: Spacing.xl },
  msgWrap: {
    flexDirection: 'row',
    marginBottom: Spacing.md,
    alignItems: 'flex-end',
    gap: 8,
  },
  msgLeft: { justifyContent: 'flex-start' },
  msgRight: { justifyContent: 'flex-end' },
  coachAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: Colors.deepEmerald,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bubble: {
    maxWidth: '82%',
    borderRadius: Radii.xl,
    padding: Spacing.md,
  },
  bubbleCoach: {
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.borderLight,
  },
  bubbleUser: {
    backgroundColor: Colors.deepEmerald,
  },
  bubbleText: {
    fontFamily: FontFamilies.regular,
    fontSize: 14,
    lineHeight: 20,
    color: Colors.charcoal,
  },
  bubbleTextUser: { color: Colors.white },
  insightBox: {
    marginTop: Spacing.sm,
    backgroundColor: Colors.softMintLight,
    borderRadius: Radii.md,
    padding: Spacing.sm + 2,
    borderWidth: 1,
    borderColor: Colors.softMint,
  },
  insightTitle: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 11,
    color: Colors.deepEmerald,
  },
  insightMetric: {
    fontFamily: FontFamilies.bold,
    fontSize: 16,
    color: Colors.deepEmerald,
    marginVertical: 2,
  },
  insightDetail: {
    fontFamily: FontFamilies.regular,
    fontSize: 12,
    color: Colors.secondaryText,
  },
  typingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: Spacing.md,
  },
  typingText: {
    fontFamily: FontFamilies.medium,
    fontSize: 12,
    color: Colors.secondaryText,
  },
  suggestedTitle: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 12,
    color: Colors.secondaryText,
    marginTop: Spacing.sm,
    marginBottom: Spacing.sm,
  },
  suggestedWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  suggestedChip: {
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radii.full,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  suggestedText: {
    fontFamily: FontFamilies.medium,
    fontSize: 12,
    color: Colors.deepEmerald,
  },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: Spacing.sm + 4,
    backgroundColor: Colors.white,
    borderTopWidth: 1,
    borderTopColor: Colors.borderLight,
  },
  voiceBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.softMintLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    flex: 1,
    height: 42,
    borderRadius: Radii.full,
    backgroundColor: Colors.background,
    paddingHorizontal: Spacing.md,
    fontFamily: FontFamilies.regular,
    fontSize: 14,
    color: Colors.charcoal,
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.deepEmerald,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressCard: { marginBottom: Spacing.base },
  progressTitle: {
    fontFamily: FontFamilies.bold,
    fontSize: 16,
    color: Colors.charcoal,
  },
  progressSub: {
    fontFamily: FontFamilies.regular,
    fontSize: 13,
    color: Colors.secondaryText,
    marginVertical: 4,
  },
  progressTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: Colors.borderLight,
    marginTop: 6,
    overflow: 'hidden',
  },
  progressFill: {
    height: 8,
    backgroundColor: Colors.emerald,
    borderRadius: 4,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.base,
  },
  divider: {
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderLight,
  },
  actionInfo: { flex: 1 },
  actionTitle: {
    fontFamily: FontFamilies.semiBold,
    fontSize: 14,
    color: Colors.charcoal,
  },
  actionDone: {
    textDecorationLine: 'line-through',
    color: Colors.secondaryText,
  },
  actionImpact: {
    fontFamily: FontFamilies.regular,
    fontSize: 12,
    color: Colors.emeraldDark,
    marginTop: 2,
  },
});
