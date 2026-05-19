import React, { useEffect, useMemo } from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet, Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useDeckStore } from '../../src/stores/deckStore';
import type { Deck } from '../../src/types';
import { useTheme, space, radius, fontSize, lineHeight } from '../../src/theme';
import { parseDeckName } from '../../src/utils/deckName';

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

  function renderRow({ item }: { item: Deck }) {
    const due = item.dueCount + item.newCount;
    const { leaf, ancestors } = parseDeckName(item.name);
    return (
      <View style={s.row}>
        <TouchableOpacity
          style={s.rowMain}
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
        <TouchableOpacity
          onPress={() => confirmDelete(item)}
          hitSlop={{ top: 12, left: 12, right: 12, bottom: 12 }}
          style={s.rowDelete}
        >
          <Feather name="trash-2" size={16} color={colors.textFaint} />
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={s.container}>
      {/* Hero — today's load */}
      <View style={s.hero}>
        {totalDue > 0 ? (
          <>
            <Text style={s.heroEyebrow}>Today</Text>
            <View style={s.heroNumberRow}>
              <Text style={s.heroCount}>{totalDue}</Text>
              <View style={s.heroBreakdown}>
                {totalNew > 0 && (
                  <View style={s.breakdownRow}>
                    <View style={[s.metaDot, { backgroundColor: colors.primary }]} />
                    <Text style={s.breakdownText}>
                      {totalNew} <Text style={s.breakdownLabel}>new</Text>
                    </Text>
                  </View>
                )}
                {totalReview > 0 && (
                  <View style={s.breakdownRow}>
                    <View style={[s.metaDot, { backgroundColor: colors.warning }]} />
                    <Text style={s.breakdownText}>
                      {totalReview} <Text style={s.breakdownLabel}>review</Text>
                    </Text>
                  </View>
                )}
              </View>
            </View>
            <Text style={s.heroLabel}>
              across {dueDecks.length} {dueDecks.length === 1 ? 'deck' : 'decks'}
            </Text>
          </>
        ) : (
          <View style={s.heroEmpty}>
            <View style={s.heroDoneCircle}>
              <Feather name="check" size={32} color="#FFF" strokeWidth={2.5} />
            </View>
            <Text style={s.heroDoneText}>All caught up</Text>
            <Text style={s.heroLabel}>Come back tomorrow for new cards.</Text>
          </View>
        )}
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

    hero: {
      paddingTop: 64,
      paddingBottom: space.xl,
      paddingHorizontal: space.xl,
      backgroundColor: c.surface,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.border,
      gap: space.xs,
    },
    heroEyebrow: {
      fontSize: fontSize.caption,
      fontWeight: '700',
      letterSpacing: 1.8,
      textTransform: 'uppercase',
      color: c.textFaint,
      marginBottom: space.sm,
    },
    heroNumberRow: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      gap: space.lg,
    },
    heroCount: {
      fontSize: fontSize.hero,
      fontWeight: '800',
      color: c.text,
      lineHeight: fontSize.hero,
      letterSpacing: -1.5,
      fontVariant: ['tabular-nums'],
    },
    heroBreakdown: {
      paddingBottom: 6,
      gap: 4,
    },
    breakdownRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    breakdownText: {
      fontSize: fontSize.small,
      fontWeight: '600',
      color: c.text,
      fontVariant: ['tabular-nums'],
    },
    breakdownLabel: {
      fontWeight: '500',
      color: c.textMuted,
    },
    heroLabel: {
      fontSize: fontSize.body,
      color: c.textMuted,
      marginTop: 6,
    },

    heroEmpty: {
      alignItems: 'center',
      paddingVertical: space.md,
      gap: 6,
    },
    heroDoneCircle: {
      width: 72,
      height: 72,
      borderRadius: 36,
      backgroundColor: c.success,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: space.sm,
      shadowColor: c.success,
      shadowOpacity: 0.3,
      shadowRadius: 18,
      shadowOffset: { width: 0, height: 6 },
      elevation: 4,
    },
    heroDoneText: {
      fontSize: fontSize.title,
      fontWeight: '700',
      color: c.text,
      letterSpacing: -0.2,
    },

    list: {
      padding: space.lg,
      gap: space.sm,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'stretch',
      backgroundColor: c.surface,
      borderRadius: radius.md,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.border,
      overflow: 'hidden',
    },
    rowMain: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: space.lg,
      paddingVertical: space.md,
      gap: space.md,
    },
    rowDelete: {
      paddingHorizontal: space.md + 2,
      justifyContent: 'center',
      alignItems: 'center',
      borderLeftWidth: StyleSheet.hairlineWidth,
      borderLeftColor: c.border,
    },
    rowLeft: { flex: 1, gap: 4 },
    rowAncestors: {
      fontSize: fontSize.micro,
      color: c.textFaint,
      fontWeight: '500',
      letterSpacing: 0.2,
    },
    rowName: {
      fontSize: fontSize.body,
      fontWeight: '600',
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
      color: c.textMuted,
      fontWeight: '500',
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
      color: '#FFF',
      fontWeight: '700',
      fontSize: fontSize.small,
      fontVariant: ['tabular-nums'],
    },

    emptyHint: {
      textAlign: 'center',
      color: c.textFaint,
      marginTop: 40,
      fontSize: fontSize.small,
      lineHeight: fontSize.small * lineHeight.normal,
    },
  });
}
