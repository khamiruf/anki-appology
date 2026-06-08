import React, { useEffect, useMemo } from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet, Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useDeckStore } from '../../src/stores/deckStore';
import type { Deck } from '../../src/types';
import { useTheme, space, radius, fontSize, lineHeight, fontFamily } from '../../src/theme';
import { parseDeckName } from '../../src/utils/deckName';
import { StaggeredItem } from '../../src/components/StaggeredItem';

export default function TodayScreen() {
  const { decks, loadDecks, deleteDeck } = useDeckStore();
  const router = useRouter();
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);

  function confirmDelete(deck: Deck) {
    const { leaf } = parseDeckName(deck.name);
    if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
      if (window.confirm(`Delete "${leaf}"?\nRemoves all cards. Cannot be undone.`)) {
        deleteDeck(deck.id);
      }
      return;
    }
    Alert.alert(`Delete "${leaf}"?`, 'Removes all cards. Cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => deleteDeck(deck.id) },
    ]);
  }

  useEffect(() => {
    loadDecks();
  }, []);

  const dueDecks = decks.filter((d) => d.dueCount + d.newCount > 0);
  const totalDue = dueDecks.reduce((sum, d) => sum + d.dueCount + d.newCount, 0);
  const totalNew = dueDecks.reduce((sum, d) => sum + d.newCount, 0);
  const totalReview = dueDecks.reduce((sum, d) => sum + d.dueCount, 0);

  function renderRow({ item, index }: { item: Deck; index: number }) {
    const due = item.dueCount + item.newCount;
    const { leaf, ancestors } = parseDeckName(item.name);
    return (
      <StaggeredItem index={index + 1}>
        <TouchableOpacity
          style={s.row}
          onPress={() => router.push(`/review/${item.id}`)}
          activeOpacity={0.78}
        >
          <View style={s.rowLeft}>
            {ancestors.length > 0 && (
              <Text style={s.rowAncestors} numberOfLines={1}>
                {ancestors.join(' › ')}
              </Text>
            )}
            <Text style={s.rowName} numberOfLines={1}>
              {leaf}
            </Text>
            <View style={s.rowMetaWrap}>
              {item.newCount > 0 && (
                <View style={s.rowMetaItem}>
                  <View style={[s.metaDot, { backgroundColor: colors.primary }]} />
                  <Text style={s.rowMetaText}>{item.newCount} new</Text>
                </View>
              )}
              {item.dueCount > 0 && (
                <View style={s.rowMetaItem}>
                  <View style={[s.metaDot, { backgroundColor: colors.warning }]} />
                  <Text style={s.rowMetaText}>{item.dueCount} review</Text>
                </View>
              )}
            </View>
          </View>
          <View style={s.dueChip}>
            <Text style={s.dueChipText}>{due}</Text>
          </View>
          <Feather name="chevron-right" size={18} color={colors.textFaint} />
        </TouchableOpacity>
      </StaggeredItem>
    );
  }

  return (
    <View style={s.container}>
      <View style={s.greeting}>
        <StaggeredItem index={0}>
          {totalDue > 0 ? (
            <View style={s.greetingInner}>
              <Text style={s.greetingTitle}>
                {totalDue} {totalDue === 1 ? 'card is' : 'cards are'} waiting
              </Text>
              <View style={s.greetingMeta}>
                {totalNew > 0 && (
                  <View style={s.metaInline}>
                    <View style={[s.metaDot, { backgroundColor: colors.primary }]} />
                    <Text style={s.metaText}>{totalNew} new</Text>
                  </View>
                )}
                {totalReview > 0 && (
                  <View style={s.metaInline}>
                    <View style={[s.metaDot, { backgroundColor: colors.warning }]} />
                    <Text style={s.metaText}>{totalReview} review</Text>
                  </View>
                )}
                <Text style={s.metaSeparator}>·</Text>
                <Text style={s.metaText}>
                  {dueDecks.length} {dueDecks.length === 1 ? 'deck' : 'decks'}
                </Text>
              </View>
            </View>
          ) : (
            <View style={s.doneBlock}>
              <View style={s.doneCircle}>
                <Feather name="check" size={24} color={colors.onPrimary} strokeWidth={2.5} />
              </View>
              <View style={s.doneTextWrap}>
                <Text style={s.doneTitle}>All caught up</Text>
                <Text style={s.doneSub}>Come back tomorrow for new cards.</Text>
              </View>
            </View>
          )}
        </StaggeredItem>
      </View>

      <FlatList
        data={dueDecks}
        keyExtractor={(d) => d.id}
        renderItem={renderRow}
        contentContainerStyle={s.list}
        ListEmptyComponent={
          decks.length === 0 ? (
            <Text style={s.emptyHint}>
              Import a deck from the Import tab to get started.
            </Text>
          ) : null
        }
      />
    </View>
  );
}

function makeStyles(c: ReturnType<typeof useTheme>['colors']) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: c.bg },

    greeting: {
      paddingTop: 64,
      paddingBottom: space.xl,
      paddingHorizontal: space.xl,
      backgroundColor: c.surface,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.border,
    },
    greetingInner: {
      gap: space.sm,
    },
    greetingTitle: {
      fontSize: fontSize.title,
      fontFamily: fontFamily.displayMedium,
      color: c.text,
      letterSpacing: -0.3,
    },
    greetingMeta: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.md,
      flexWrap: 'wrap',
    },
    metaInline: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
    },
    metaText: {
      fontSize: fontSize.small,
      fontFamily: fontFamily.bodyMedium,
      color: c.textMuted,
    },
    metaSeparator: {
      fontSize: fontSize.small,
      color: c.textFaint,
    },

    doneBlock: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.lg,
      paddingVertical: space.sm,
    },
    doneCircle: {
      width: 56,
      height: 56,
      borderRadius: 28,
      backgroundColor: c.success,
      alignItems: 'center',
      justifyContent: 'center',
    },
    doneTextWrap: {
      flex: 1,
      gap: 2,
    },
    doneTitle: {
      fontSize: fontSize.bodyLarge,
      fontFamily: fontFamily.displayMedium,
      color: c.text,
    },
    doneSub: {
      fontSize: fontSize.small,
      fontFamily: fontFamily.body,
      color: c.textMuted,
    },

    list: {
      padding: space.lg,
      gap: space.sm,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: space.lg,
      paddingVertical: space.md + 2,
      gap: space.md,
      backgroundColor: c.surface,
      borderRadius: radius.md,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.border,
    },
    rowLeft: { flex: 1, gap: 4 },
    rowAncestors: {
      fontSize: fontSize.micro,
      fontFamily: fontFamily.bodyMedium,
      color: c.textFaint,
      letterSpacing: 0.2,
    },
    rowName: {
      fontSize: fontSize.body,
      fontFamily: fontFamily.bodySemiBold,
      color: c.text,
      letterSpacing: -0.1,
    },
    rowMetaWrap: {
      flexDirection: 'row',
      gap: space.md,
      flexWrap: 'wrap',
    },
    rowMetaItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
    },
    rowMetaText: {
      fontSize: fontSize.caption,
      fontFamily: fontFamily.bodyMedium,
      color: c.textMuted,
    },
    metaDot: {
      width: 6,
      height: 6,
      borderRadius: 3,
    },
    dueChip: {
      backgroundColor: c.primary,
      borderRadius: radius.pill,
      minWidth: 34,
      height: 34,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 10,
    },
    dueChipText: {
      color: c.onPrimary,
      fontFamily: fontFamily.bodyBold,
      fontSize: fontSize.small,
      fontVariant: ['tabular-nums'],
    },

    emptyHint: {
      textAlign: 'center',
      color: c.textFaint,
      marginTop: 40,
      fontSize: fontSize.small,
      fontFamily: fontFamily.body,
      lineHeight: fontSize.small * lineHeight.normal,
    },
  });
}
