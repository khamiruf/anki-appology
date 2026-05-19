import React, { useEffect, useMemo } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  Alert,
  RefreshControl,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useDeckStore } from '../../src/stores/deckStore';
import type { Deck } from '../../src/types';
import { useTheme, space, radius, fontSize, lineHeight } from '../../src/theme';
import { parseDeckName } from '../../src/utils/deckName';

export default function DecksScreen() {
  const { decks, loading, loadDecks, deleteDeck } = useDeckStore();
  const router = useRouter();
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);

  useEffect(() => {
    loadDecks();
  }, []);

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

  function renderDeck({ item }: { item: Deck }) {
    const due = item.dueCount + item.newCount;
    const totalDue = item.cardCount > 0 ? Math.min(due / item.cardCount, 1) : 0;
    const isDone = due === 0 && item.cardCount > 0;
    const { leaf, ancestors } = parseDeckName(item.name);

    return (
      <View style={s.card}>
        <TouchableOpacity
          style={s.cardTouchable}
          onPress={() => router.push(`/review/${item.id}`)}
          activeOpacity={0.78}
          disabled={isDone}
        >
          {/* Top row: name + count */}
          <View style={s.topRow}>
            <View style={s.nameWrap}>
              {ancestors.length > 0 && (
                <Text style={s.ancestors} numberOfLines={1}>
                  {ancestors.join(' › ')}
                </Text>
              )}
              <Text style={s.deckName} numberOfLines={2}>
                {leaf}
              </Text>
            </View>
            <Text style={s.cardCount}>
              {item.cardCount}
              <Text style={s.cardCountLabel}> cards</Text>
            </Text>
          </View>

          {/* Mid row: stat dots */}
          <View style={s.statRow}>
            {item.newCount > 0 && (
              <View style={[s.badge, s.badgeNew]}>
                <View style={[s.dot, { backgroundColor: colors.primary }]} />
                <Text style={[s.badgeText, { color: colors.primary }]}>{item.newCount} new</Text>
              </View>
            )}
            {item.dueCount > 0 && (
              <View style={[s.badge, s.badgeDue]}>
                <View style={[s.dot, { backgroundColor: colors.warning }]} />
                <Text style={[s.badgeText, { color: colors.warning }]}>{item.dueCount} review</Text>
              </View>
            )}
            {isDone && (
              <View style={[s.badge, s.badgeDone]}>
                <Feather name="check" size={11} color={colors.success} strokeWidth={3} />
                <Text style={[s.badgeText, { color: colors.success }]}>caught up</Text>
              </View>
            )}
          </View>

          {/* Bottom: due meter (only when something is due) */}
          {!isDone && item.cardCount > 0 && (
            <View style={s.meterRow}>
              <View style={s.meterTrack}>
                <View style={[s.meterFill, { width: `${totalDue * 100}%` }]} />
              </View>
              <Feather name="chevron-right" size={18} color={colors.textFaint} />
            </View>
          )}
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => confirmDelete(item)}
          hitSlop={{ top: 12, left: 12, right: 12, bottom: 12 }}
          style={s.deleteBtn}
        >
          <Feather name="trash-2" size={17} color={colors.textFaint} />
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <FlatList
      data={decks}
      keyExtractor={(d) => d.id}
      renderItem={renderDeck}
      contentContainerStyle={s.list}
      ListHeaderComponent={
        decks.length > 0 ? (
          <View style={s.header}>
            <Text style={s.headerTitle}>Your decks</Text>
            <Text style={s.headerSub}>
              {decks.length} {decks.length === 1 ? 'deck' : 'decks'} · tap to review
            </Text>
          </View>
        ) : null
      }
      refreshControl={
        <RefreshControl refreshing={loading} onRefresh={loadDecks} tintColor={colors.primary} />
      }
      ListEmptyComponent={
        !loading ? (
          <View style={s.empty}>
            <View style={s.emptyIconWrap}>
              <Feather name="layers" size={32} color={colors.textFaint} strokeWidth={1.6} />
            </View>
            <Text style={s.emptyText}>No decks yet</Text>
            <Text style={s.emptySub}>Import an .apkg from the Import tab to get started.</Text>
          </View>
        ) : null
      }
    />
  );
}

function makeStyles(c: ReturnType<typeof useTheme>['colors']) {
  return StyleSheet.create({
    list: {
      padding: space.lg,
      paddingTop: space.xxxl,
      gap: space.md,
      flexGrow: 1,
      backgroundColor: c.bg,
    },
    header: {
      marginBottom: space.lg,
      gap: 4,
    },
    headerTitle: {
      fontSize: fontSize.display,
      fontWeight: '700',
      color: c.text,
      letterSpacing: -0.4,
    },
    headerSub: {
      fontSize: fontSize.small,
      color: c.textMuted,
    },

    card: {
      backgroundColor: c.surface,
      borderRadius: radius.lg,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.border,
      flexDirection: 'row',
      alignItems: 'stretch',
      overflow: 'hidden',
      shadowColor: c.shadow,
      shadowOpacity: 1,
      shadowRadius: 12,
      shadowOffset: { width: 0, height: 4 },
      elevation: 2,
    },
    cardTouchable: {
      flex: 1,
      paddingHorizontal: space.lg,
      paddingVertical: space.md + 2,
      gap: space.md,
    },
    topRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: space.md,
    },
    nameWrap: { flex: 1, gap: 2 },
    ancestors: {
      fontSize: fontSize.micro,
      color: c.textFaint,
      fontWeight: '500',
      letterSpacing: 0.2,
    },
    deckName: {
      fontSize: fontSize.bodyLarge,
      fontWeight: '600',
      color: c.text,
      letterSpacing: -0.2,
      lineHeight: fontSize.bodyLarge * 1.3,
    },
    cardCount: {
      fontSize: fontSize.body,
      fontWeight: '600',
      color: c.text,
      fontVariant: ['tabular-nums'],
    },
    cardCountLabel: {
      fontWeight: '500',
      color: c.textFaint,
    },

    statRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
    },
    badge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      borderRadius: radius.pill,
      paddingHorizontal: 10,
      paddingVertical: 4,
    },
    badgeNew: { backgroundColor: c.primarySoft },
    badgeDue: { backgroundColor: c.warningSoft },
    badgeDone: { backgroundColor: c.successSoft },
    badgeText: {
      fontSize: fontSize.caption,
      fontWeight: '600',
      letterSpacing: 0.1,
    },
    dot: {
      width: 6,
      height: 6,
      borderRadius: 3,
    },

    meterRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.md,
    },
    meterTrack: {
      flex: 1,
      height: 4,
      backgroundColor: c.surfaceAlt,
      borderRadius: radius.pill,
      overflow: 'hidden',
    },
    meterFill: {
      height: '100%',
      backgroundColor: c.primary,
      borderRadius: radius.pill,
    },

    deleteBtn: {
      paddingHorizontal: space.lg,
      justifyContent: 'center',
      alignItems: 'center',
      borderLeftWidth: StyleSheet.hairlineWidth,
      borderLeftColor: c.border,
    },

    empty: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingTop: 60,
      gap: space.sm,
    },
    emptyIconWrap: {
      width: 72,
      height: 72,
      borderRadius: 36,
      backgroundColor: c.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.border,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: space.md,
    },
    emptyText: {
      fontSize: fontSize.bodyLarge,
      fontWeight: '600',
      color: c.text,
      letterSpacing: -0.2,
    },
    emptySub: {
      fontSize: fontSize.small,
      color: c.textMuted,
      textAlign: 'center',
      maxWidth: 280,
      lineHeight: fontSize.small * lineHeight.normal,
    },
  });
}
