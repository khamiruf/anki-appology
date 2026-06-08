import React, { useEffect, useMemo, useCallback } from 'react';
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
import { useTheme, space, radius, fontSize, lineHeight, fontFamily } from '../../src/theme';
import { parseDeckName } from '../../src/utils/deckName';
import { StaggeredItem } from '../../src/components/StaggeredItem';

export default function DecksScreen() {
  const { decks, loading, loadDecks, deleteDeck } = useDeckStore();
  const router = useRouter();
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);

  useEffect(() => {
    loadDecks();
  }, []);

  const confirmDelete = useCallback((deck: Deck) => {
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
  }, [deleteDeck]);

  function renderDeck({ item, index }: { item: Deck; index: number }) {
    const due = item.dueCount + item.newCount;
    const totalDue = item.cardCount > 0 ? Math.min(due / item.cardCount, 1) : 0;
    const isDone = due === 0 && item.cardCount > 0;
    const { leaf, ancestors } = parseDeckName(item.name);

    return (
      <StaggeredItem index={index + 1}>
        <TouchableOpacity
          style={[s.item, isDone && s.itemDone]}
          onPress={() => router.push(`/review/${item.id}`)}
          onLongPress={() => confirmDelete(item)}
          activeOpacity={0.78}
          disabled={isDone}
        >
          <View style={s.itemContent}>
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

          {/* Badges row — only show if there's activity */}
          {(due > 0 || isDone) && (
            <View style={s.statRow}>
              {item.newCount > 0 && (
                <View style={[s.badge, { backgroundColor: colors.primarySoft }]}>
                  <View style={[s.dot, { backgroundColor: colors.primary }]} />
                  <Text style={[s.badgeText, { color: colors.primary }]}>{item.newCount} new</Text>
                </View>
              )}
              {item.dueCount > 0 && (
                <View style={[s.badge, { backgroundColor: colors.warningSoft }]}>
                  <View style={[s.dot, { backgroundColor: colors.warning }]} />
                  <Text style={[s.badgeText, { color: colors.warning }]}>{item.dueCount} review</Text>
                </View>
              )}
              {isDone && (
                <View style={[s.badge, { backgroundColor: colors.successSoft }]}>
                  <Feather name="check" size={11} color={colors.success} strokeWidth={3} />
                  <Text style={[s.badgeText, { color: colors.success }]}>caught up</Text>
                </View>
              )}
            </View>
          )}

          {/* Progress meter — only for decks with due cards */}
          {!isDone && item.cardCount > 0 && due > 0 && (
            <View style={s.meterRow}>
              <View style={s.meterTrack}>
                <View style={[s.meterFill, { width: `${totalDue * 100}%` }]} />
              </View>
              <Feather name="chevron-right" size={16} color={colors.textFaint} />
            </View>
          )}
        </TouchableOpacity>
      </StaggeredItem>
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
          <StaggeredItem index={0}>
            <View style={s.header}>
              <Text style={s.headerTitle}>Your decks</Text>
              <Text style={s.headerSub}>
                {decks.length} {decks.length === 1 ? 'deck' : 'decks'}
              </Text>
            </View>
          </StaggeredItem>
        ) : null
      }
      refreshControl={
        <RefreshControl refreshing={loading} onRefresh={loadDecks} tintColor={colors.primary} />
      }
      ListEmptyComponent={
        !loading ? (
          <View style={s.empty}>
            <View style={s.emptyIconWrap}>
              <Feather name="layers" size={28} color={colors.textFaint} strokeWidth={1.6} />
            </View>
            <Text style={s.emptyText}>No decks yet</Text>
            <Text style={s.emptySub}>Import an .apkg from the Import tab to get started.</Text>
          </View>
        ) : null
      }
      ListFooterComponent={
        decks.length > 0 ? (
          <Text style={s.footerHint}>Long press a deck to delete it.</Text>
        ) : null
      }
    />
  );
}

function makeStyles(c: ReturnType<typeof useTheme>['colors']) {
  return StyleSheet.create({
    list: {
      padding: space.lg,
      paddingTop: space.xxxl + space.sm,
      gap: space.lg,
      flexGrow: 1,
      backgroundColor: c.bg,
    },
    header: {
      marginBottom: space.sm,
      gap: 2,
    },
    headerTitle: {
      fontSize: fontSize.display,
      fontFamily: fontFamily.display,
      color: c.text,
      letterSpacing: -0.4,
    },
    headerSub: {
      fontSize: fontSize.small,
      fontFamily: fontFamily.body,
      color: c.textMuted,
    },

    item: {
      paddingVertical: space.lg,
      paddingHorizontal: space.lg,
      gap: space.md,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.border,
    },
    itemDone: {
      opacity: 0.7,
    },
    itemContent: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: space.md,
    },
    nameWrap: { flex: 1, gap: 2 },
    ancestors: {
      fontSize: fontSize.micro,
      fontFamily: fontFamily.bodyMedium,
      color: c.textFaint,
      letterSpacing: 0.2,
    },
    deckName: {
      fontSize: fontSize.bodyLarge,
      fontFamily: fontFamily.bodySemiBold,
      color: c.text,
      letterSpacing: -0.2,
      lineHeight: fontSize.bodyLarge * 1.3,
    },
    cardCount: {
      fontSize: fontSize.body,
      fontFamily: fontFamily.bodySemiBold,
      color: c.text,
      fontVariant: ['tabular-nums'],
    },
    cardCountLabel: {
      fontFamily: fontFamily.body,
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
    badgeText: {
      fontSize: fontSize.caption,
      fontFamily: fontFamily.bodySemiBold,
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

    empty: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingTop: 60,
      gap: space.sm,
    },
    emptyIconWrap: {
      width: 64,
      height: 64,
      borderRadius: 32,
      backgroundColor: c.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: space.md,
    },
    emptyText: {
      fontSize: fontSize.bodyLarge,
      fontFamily: fontFamily.bodySemiBold,
      color: c.text,
    },
    emptySub: {
      fontSize: fontSize.small,
      fontFamily: fontFamily.body,
      color: c.textMuted,
      textAlign: 'center',
      maxWidth: 280,
      lineHeight: fontSize.small * lineHeight.normal,
    },

    footerHint: {
      textAlign: 'center',
      fontSize: fontSize.caption,
      fontFamily: fontFamily.body,
      color: c.textFaint,
      paddingTop: space.lg,
      paddingBottom: space.xxl,
    },
  });
}
