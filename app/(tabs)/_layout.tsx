import { Tabs } from 'expo-router';
import { StyleSheet } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTheme, fontSize, fontFamily } from '../../src/theme';

export default function TabsLayout() {
  const { colors } = useTheme();
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textFaint,
        tabBarStyle: {
          borderTopColor: colors.border,
          backgroundColor: colors.surface,
          borderTopWidth: StyleSheet.hairlineWidth,
        },
        tabBarLabelStyle: {
          fontSize: fontSize.micro,
          fontFamily: fontFamily.bodySemiBold,
          letterSpacing: 0.2,
        },
        headerStyle: {
          backgroundColor: colors.surface,
          shadowColor: 'transparent',
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: colors.border,
        },
        headerTitleStyle: {
          fontSize: fontSize.bodyLarge,
          fontFamily: fontFamily.bodyBold,
          color: colors.text,
          letterSpacing: -0.2,
        },
        sceneStyle: { backgroundColor: colors.bg },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Today',
          tabBarLabel: 'Today',
          tabBarIcon: ({ color, size }) => <Feather name="sun" size={size - 2} color={color} />,
          headerShown: false,
        }}
      />
      <Tabs.Screen
        name="decks"
        options={{
          title: 'Decks',
          tabBarLabel: 'Decks',
          tabBarIcon: ({ color, size }) => <Feather name="layers" size={size - 2} color={color} />,
          headerShown: false,
        }}
      />
      <Tabs.Screen
        name="import"
        options={{
          title: 'Import',
          tabBarLabel: 'Import',
          tabBarIcon: ({ color, size }) => (
            <Feather name="download" size={size - 2} color={color} />
          ),
          headerShown: false,
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: 'Settings',
          tabBarLabel: 'Settings',
          tabBarIcon: ({ color, size }) => (
            <Feather name="settings" size={size - 2} color={color} />
          ),
          headerShown: false,
        }}
      />
    </Tabs>
  );
}
