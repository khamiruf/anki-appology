import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  ScrollView,
  KeyboardAvoidingView,
  Alert,
  Platform,
} from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { Feather } from '@expo/vector-icons';
import { importApkgFromUri, importApkgFromUrl } from '../../src/lib/apkg';
import { useDeckStore } from '../../src/stores/deckStore';
import { useTheme, space, radius, fontSize, lineHeight, fontFamily } from '../../src/theme';

export default function ImportScreen() {
  const [url, setUrl] = useState('');
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const loadDecks = useDeckStore((st) => st.loadDecks);
  const clearAllDecks = useDeckStore((st) => st.clearAllDecks);
  const decks = useDeckStore((st) => st.decks);
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);

  function resetAllDecks() {
    const msg = `Delete all ${decks.length} decks and their cards?\nSeeded decks will re-import on next launch.`;
    const doIt = async () => {
      try {
        await clearAllDecks();
        setStatus('All decks cleared. Restart the app to re-seed.');
        setError(null);
      } catch (e: any) {
        setError(e?.message ?? String(e));
      }
    };
    if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
      if (window.confirm(msg)) doIt();
      return;
    }
    Alert.alert('Reset all decks?', msg, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Reset', style: 'destructive', onPress: doIt },
    ]);
  }

  async function pickFile() {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['application/octet-stream', 'application/zip', '.apkg', '*/*'],
        copyToCacheDirectory: Platform.OS !== 'web',
      });
      if (result.canceled) return;
      const asset = result.assets[0];
      if (!asset.uri.endsWith('.apkg') && !asset.name?.endsWith('.apkg')) {
        setError('Pick an .apkg file exported from Anki.');
        return;
      }
      await run(() => importApkgFromUri(asset.uri, undefined, handleProgress));
    } catch (e: any) {
      setError(e?.message ?? String(e));
    }
  }

  async function importFromUrl() {
    if (!url.trim()) return;
    await run(() => importApkgFromUrl(url.trim(), undefined, handleProgress));
  }

  async function run(fn: () => Promise<{ deckId: string; cardCount: number }>) {
    setBusy(true);
    setStatus('Importing…');
    setError(null);
    setProgress(0);
    try {
      const { cardCount } = await fn();
      await loadDecks();
      setStatus(`Imported ${cardCount} cards`);
      setUrl('');
    } catch (e: any) {
      setStatus(null);
      setError(e?.message ?? String(e));
      console.error('[import] failed:', e);
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  function handleProgress(done: number, total: number) {
    setProgress(done / total);
    setStatus(`Importing… ${done} / ${total}`);
  }

  return (
    <KeyboardAvoidingView
      style={s.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={s.container} keyboardShouldPersistTaps="handled">
        <View style={s.header}>
          <Text style={s.heading}>Import deck</Text>
          <Text style={s.sub}>
            Accepts .apkg files exported from Anki. Imports happen on-device.
          </Text>
        </View>

        {/* File picker */}
        <TouchableOpacity
          style={[s.primaryBtn, busy && s.disabled]}
          onPress={pickFile}
          disabled={busy}
          activeOpacity={0.85}
        >
          <Feather name="upload" size={18} color={colors.onPrimary} />
          <Text style={s.primaryBtnText}>Choose .apkg file</Text>
        </TouchableOpacity>

        <View style={s.divider}>
          <View style={s.line} />
          <Text style={s.orText}>or paste a URL</Text>
          <View style={s.line} />
        </View>

        {/* URL input */}
        <View style={s.inputWrap}>
          <Feather name="link" size={16} color={colors.textFaint} style={s.inputIcon} />
          <TextInput
            style={s.input}
            placeholder="https://example.com/deck.apkg"
            placeholderTextColor={colors.textFaint}
            value={url}
            onChangeText={setUrl}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            editable={!busy}
          />
        </View>
        <TouchableOpacity
          style={[s.secondaryBtn, (!url.trim() || busy) && s.disabled]}
          onPress={importFromUrl}
          disabled={!url.trim() || busy}
          activeOpacity={0.85}
        >
          <Text style={s.secondaryBtnText}>Import from URL</Text>
        </TouchableOpacity>

        {/* Progress / status */}
        {busy && (
          <View style={s.progressRow}>
            <ActivityIndicator color={colors.primary} />
            {progress !== null && (
              <View style={s.progressBarOuter}>
                <View style={[s.progressBarInner, { width: `${progress * 100}%` }]} />
              </View>
            )}
            {status && <Text style={s.statusBusyText}>{status}</Text>}
          </View>
        )}
        {status && !busy && !error && (
          <View style={s.statusOk}>
            <Feather name="check-circle" size={16} color={colors.success} />
            <Text style={s.statusOkText}>{status}</Text>
          </View>
        )}
        {error && (
          <View style={s.statusErr}>
            <Feather name="alert-circle" size={16} color={colors.danger} />
            <Text style={s.statusErrText}>{error}</Text>
          </View>
        )}

        {/* Danger zone */}
        {decks.length > 0 && (
          <View style={s.danger}>
            <View style={s.dangerHeader}>
              <Feather name="alert-triangle" size={14} color={colors.textMuted} />
              <Text style={s.dangerTitle}>Reset</Text>
            </View>
            <Text style={s.dangerSub}>
              Delete every deck and card. Bundled seed decks re-import on next
              app launch.
            </Text>
            <TouchableOpacity
              style={s.dangerBtn}
              onPress={resetAllDecks}
              disabled={busy}
              activeOpacity={0.85}
            >
              <Feather name="trash-2" size={15} color={colors.danger} />
              <Text style={s.dangerBtnText}>Delete all decks</Text>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function makeStyles(c: ReturnType<typeof useTheme>['colors']) {
  return StyleSheet.create({
    flex: { flex: 1, backgroundColor: c.bg },
    container: {
      padding: space.xl,
      paddingTop: 64,
      gap: space.lg,
    },
    header: {
      gap: space.xs,
      marginBottom: space.sm,
    },
    heading: {
      fontSize: fontSize.display,
      fontFamily: fontFamily.display,
      color: c.text,
      letterSpacing: -0.4,
    },
    sub: {
      fontSize: fontSize.body,
      fontFamily: fontFamily.body,
      color: c.textMuted,
      lineHeight: fontSize.body * lineHeight.normal,
      maxWidth: 380,
    },

    primaryBtn: {
      backgroundColor: c.primary,
      borderRadius: radius.md,
      paddingVertical: space.md + 4,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: space.sm,
    },
    primaryBtnText: {
      color: c.onPrimary,
      fontFamily: fontFamily.bodySemiBold,
      fontSize: fontSize.body,
      letterSpacing: 0.1,
    },
    secondaryBtn: {
      borderRadius: radius.md,
      paddingVertical: space.md + 2,
      alignItems: 'center',
      borderWidth: 1,
      borderColor: c.borderStrong,
      backgroundColor: c.surface,
    },
    secondaryBtnText: {
      color: c.text,
      fontFamily: fontFamily.bodySemiBold,
      fontSize: fontSize.body,
    },
    disabled: { opacity: 0.45 },

    divider: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.md,
      marginVertical: space.xs,
    },
    line: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: c.border },
    orText: {
      color: c.textFaint,
      fontSize: fontSize.caption,
      fontFamily: fontFamily.body,
      letterSpacing: 0.2,
    },

    inputWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: c.surface,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: c.border,
      paddingHorizontal: space.md,
    },
    inputIcon: { marginRight: space.sm },
    input: {
      flex: 1,
      paddingVertical: space.md + 2,
      fontSize: fontSize.body,
      fontFamily: fontFamily.body,
      color: c.text,
    },

    progressRow: {
      gap: space.md,
      alignItems: 'center',
      marginTop: space.xs,
    },
    progressBarOuter: {
      width: '100%',
      height: 6,
      backgroundColor: c.surfaceAlt,
      borderRadius: radius.pill,
      overflow: 'hidden',
    },
    progressBarInner: {
      height: '100%',
      backgroundColor: c.primary,
      borderRadius: radius.pill,
    },
    statusBusyText: {
      fontSize: fontSize.small,
      fontFamily: fontFamily.body,
      color: c.textMuted,
      fontVariant: ['tabular-nums'],
    },

    statusOk: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: space.sm,
      paddingVertical: space.sm,
      backgroundColor: c.successSoft,
      borderRadius: radius.md,
    },
    statusOkText: {
      color: c.success,
      fontFamily: fontFamily.bodySemiBold,
      fontSize: fontSize.small,
    },
    statusErr: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: space.sm,
      paddingVertical: space.sm + 2,
      paddingHorizontal: space.md,
      backgroundColor: c.dangerSoft,
      borderRadius: radius.md,
    },
    statusErrText: {
      flex: 1,
      color: c.danger,
      fontFamily: fontFamily.bodyMedium,
      fontSize: fontSize.small,
      lineHeight: fontSize.small * lineHeight.normal,
    },

    danger: {
      marginTop: space.xxl,
      padding: space.lg,
      borderRadius: radius.md,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.border,
      backgroundColor: c.surfaceAlt,
      gap: space.sm,
    },
    dangerHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    dangerTitle: {
      fontSize: fontSize.caption,
      fontFamily: fontFamily.bodyBold,
      letterSpacing: 1.4,
      textTransform: 'uppercase',
      color: c.textMuted,
    },
    dangerSub: {
      fontSize: fontSize.small,
      fontFamily: fontFamily.body,
      color: c.textMuted,
      lineHeight: fontSize.small * lineHeight.normal,
    },
    dangerBtn: {
      marginTop: space.sm,
      alignSelf: 'flex-start',
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.sm,
      paddingHorizontal: space.md + 2,
      paddingVertical: space.sm + 2,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: c.danger,
      backgroundColor: c.dangerSoft,
    },
    dangerBtnText: {
      color: c.danger,
      fontFamily: fontFamily.bodySemiBold,
      fontSize: fontSize.small,
    },
  });
}
