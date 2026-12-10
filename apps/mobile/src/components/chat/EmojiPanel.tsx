import React, { useEffect, useMemo, useState } from 'react';
import { FlatList, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { MIN_TOUCH } from '../../theme/spacing';
import { EMOJI_CATEGORIES } from './emojiData';

const RECENT_KEY = '@cartpool_recent_emoji';
const RECENT_MAX = 24;
let recentMemory: string[] = [];

interface Props {
  height: number;
  onPick: (emoji: string) => void;
  onBackspace: () => void;
}

export const EmojiPanel: React.FC<Props> = ({ height, onPick, onBackspace }) => {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const [recent, setRecent] = useState<string[]>(recentMemory);
  const [tab, setTab] = useState<string>(recentMemory.length ? 'recent' : 'smileys');

  useEffect(() => {
    AsyncStorage.getItem(RECENT_KEY)
      .then((raw) => {
        if (!raw) return;
        const list = JSON.parse(raw);
        if (Array.isArray(list)) {
          recentMemory = list.slice(0, RECENT_MAX);
          setRecent(recentMemory);
        }
      })
      .catch(() => {});
  }, []);

  const pick = (e: string) => {
    recentMemory = [e, ...recentMemory.filter((x) => x !== e)].slice(0, RECENT_MAX);
    setRecent(recentMemory);
    AsyncStorage.setItem(RECENT_KEY, JSON.stringify(recentMemory)).catch(() => {});
    onPick(e);
  };

  const tabs = useMemo(
    () => [{ id: 'recent', label: 'Recent', icon: '🕘', emojis: recent }, ...EMOJI_CATEGORIES],
    [recent]
  );
  const current = tabs.find((t) => t.id === tab) || tabs[1];
  const cols = Math.max(5, Math.floor(width / MIN_TOUCH));
  const cell = width / cols;

  return (
    <View style={[styles.panel, { height, backgroundColor: colors.surface, borderTopColor: colors.surfaceBorder }]}>
      <View style={[styles.tabs, { borderBottomColor: colors.surfaceBorder }]}>
        {tabs.map((t) => (
          <TouchableOpacity
            key={t.id}
            onPress={() => setTab(t.id)}
            style={[styles.tab, tab === t.id && { borderBottomColor: colors.primaryAccent }]}
            accessibilityRole="button"
            accessibilityLabel={t.label}
            accessibilityState={{ selected: tab === t.id }}
          >
            <Text style={styles.tabIcon}>{t.icon}</Text>
          </TouchableOpacity>
        ))}
        <TouchableOpacity onPress={onBackspace} style={styles.tab} accessibilityRole="button" accessibilityLabel="Delete">
          <Ionicons name="backspace-outline" size={24} color={colors.textSecondary} />
        </TouchableOpacity>
      </View>
      {current.emojis.length === 0 ? (
        <View style={styles.empty}>
          <Text style={{ color: colors.textMuted, fontSize: 13 }}>No recent emoji yet</Text>
        </View>
      ) : (
        <FlatList
          key={`${current.id}_${cols}`}
          data={current.emojis}
          numColumns={cols}
          keyExtractor={(e, i) => `${e}_${i}`}
          keyboardShouldPersistTaps="always"
          renderItem={({ item }) => (
            <TouchableOpacity onPress={() => pick(item)} style={{ width: cell, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={styles.emoji}>{item}</Text>
            </TouchableOpacity>
          )}
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  panel: { borderTopWidth: StyleSheet.hairlineWidth },
  tabs: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth },
  tab: { flex: 1, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabIcon: { fontSize: 22 },
  emoji: { fontSize: 28 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
