import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTheme, fontFamily, fontSize, space, radius } from '../../src/theme';
import { useThemeStore, ThemePreference } from '../../src/stores/themeStore';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const THEME_OPTIONS: { value: ThemePreference; label: string; icon: string }[] = [
  { value: 'system', label: 'System', icon: 'smartphone' },
  { value: 'light', label: 'Light', icon: 'sun' },
  { value: 'dark', label: 'Dark', icon: 'moon' },
];

export default function SettingsScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const preference = useThemeStore((s) => s.preference);
  const setPreference = useThemeStore((s) => s.setPreference);

  return (
    <View style={[styles.container, { backgroundColor: colors.bg, paddingTop: insets.top + space.xl }]}>
      <Text style={[styles.header, { color: colors.text }]}>Settings</Text>

      <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>Appearance</Text>
      <View style={[styles.optionGroup, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        {THEME_OPTIONS.map((opt) => (
          <Pressable
            key={opt.value}
            style={[
              styles.option,
              preference === opt.value && { backgroundColor: colors.primarySoft },
            ]}
            onPress={() => setPreference(opt.value)}
          >
            <Feather
              name={opt.icon as any}
              size={18}
              color={preference === opt.value ? colors.primary : colors.textMuted}
            />
            <Text
              style={[
                styles.optionLabel,
                { color: preference === opt.value ? colors.primary : colors.text },
              ]}
            >
              {opt.label}
            </Text>
            {preference === opt.value && (
              <Feather name="check" size={16} color={colors.primary} style={styles.check} />
            )}
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: space.xl,
  },
  header: {
    fontFamily: fontFamily.bodyBold,
    fontSize: fontSize.display,
    marginBottom: space.xxl,
    letterSpacing: -0.5,
  },
  sectionLabel: {
    fontFamily: fontFamily.bodySemiBold,
    fontSize: fontSize.caption,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginBottom: space.sm,
    marginLeft: space.xs,
  },
  optionGroup: {
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: space.lg,
    paddingHorizontal: space.lg,
    gap: space.md,
  },
  optionLabel: {
    fontFamily: fontFamily.bodyMedium,
    fontSize: fontSize.body,
    flex: 1,
  },
  check: {
    marginLeft: 'auto',
  },
});
