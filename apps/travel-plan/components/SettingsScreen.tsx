import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';

import type { PlaceRef } from '../types/place';
import type { Trip } from '../types/trip';
import { colors, fonts } from '../theme';
import {
  apiKeySourceLabel,
  describeResolvedApiKey,
  getApiAccessSnapshot,
  updateBuiltInAccessEnabled,
  updateUserApiKeys,
  type ApiAccessSnapshot,
} from '../utils/apiAccess';
import { getAppVersionInfo } from '../utils/appVersion';
import {
  diagnoseGooglePlacesKey,
  formatGooglePlacesDiagnose,
} from '../utils/googlePlacesDiagnose';
import { loadHomePlace, saveHomePlace } from '../utils/homePlaceStorage';
import { exportTripsBackup, pickAndReadTripBackup } from '../utils/tripBackup';
import { mergeTripsForSync } from '../utils/tripSync';
import { describeGoogleMapsApiKeyProblem } from '../utils/userApiKeysStorage';
import { PlaceSearchField } from './PlaceSearchField';
import { Text } from './typography';
import {
  Card,
  FieldInput,
  FieldLabel,
  Hint,
  LabeledSwitch,
  PrimaryButton,
  Screen,
  SecondaryButton,
} from './ui';

type SettingsScreenProps = {
  trips: Trip[];
  onBack: () => void;
  onReplaceTrips: (trips: Trip[]) => Promise<void>;
  /** Persist merged trips without leaving Settings (cloud sync). */
  onReplaceTripsData: (trips: Trip[]) => Promise<void>;
  onOpenPreTripChecklist: () => void;
  onOpenPrivateDocuments: () => void;
  onApiAccessChanged?: () => void;
};

function openUrl(url: string) {
  void Linking.openURL(url).catch(() => {
    Alert.alert('無法開啟連結', url);
  });
}

export function SettingsScreen({
  trips,
  onBack,
  onReplaceTrips,
  onReplaceTripsData,
  onOpenPreTripChecklist,
  onOpenPrivateDocuments,
  onApiAccessChanged,
}: SettingsScreenProps) {
  const versionInfo = getAppVersionInfo();
  const [busy, setBusy] = useState<'export' | 'import' | 'keys' | 'cloud' | null>(null);
  const [exportPhase, setExportPhase] = useState<'preparing' | 'sharing'>('preparing');
  const [homePlace, setHomePlace] = useState<PlaceRef | null>(null);
  const [homeReady, setHomeReady] = useState(false);
  const [shareCloudSyncEnabled, setShareCloudSyncEnabledState] = useState(false);
  const [snapshot, setSnapshot] = useState<ApiAccessSnapshot>(() =>
    getApiAccessSnapshot(),
  );
  const [googleDraft, setGoogleDraft] = useState(snapshot.userKeys.googleMaps);
  const [aeroDraft, setAeroDraft] = useState(snapshot.userKeys.aeroDataBox);
  const [openAiDraft, setOpenAiDraft] = useState(snapshot.userKeys.openAi);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const saved = await loadHomePlace();
      const { loadShareCloudSyncEnabled } = await import('../utils/shareCloudSyncSettings');
      const shareSync = await loadShareCloudSyncEnabled();
      if (!cancelled) {
        setHomePlace(saved);
        setHomeReady(true);
        setShareCloudSyncEnabledState(shareSync);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const applySnapshot = (next: ApiAccessSnapshot) => {
    setSnapshot(next);
    setGoogleDraft(next.userKeys.googleMaps);
    setAeroDraft(next.userKeys.aeroDataBox);
    setOpenAiDraft(next.userKeys.openAi);
    onApiAccessChanged?.();
  };

  const handleHomeChange = (place: PlaceRef | null) => {
    setHomePlace(place);
    void saveHomePlace(place).catch(() => {
      Alert.alert('無法儲存住家', '請稍後再試');
    });
  };

  const persistKeys = async (patch: {
    googleMaps?: string;
    aeroDataBox?: string;
    openAi?: string;
  }) => {
    const next = await updateUserApiKeys({
      googleMaps: patch.googleMaps ?? googleDraft,
      aeroDataBox: patch.aeroDataBox ?? aeroDraft,
      openAi: patch.openAi ?? openAiDraft,
      supabaseUrl: snapshot.userKeys.supabaseUrl,
      supabaseAnonKey: snapshot.userKeys.supabaseAnonKey,
    });
    applySnapshot(next);
    return next;
  };

  const handleSaveKeys = () => {
    if (busy) return;
    const googleProblem = describeGoogleMapsApiKeyProblem(googleDraft);
    if (googleProblem) {
      Alert.alert('Google Key 格式不對', googleProblem);
      return;
    }
    const openAiTrimmed = openAiDraft.trim();
    if (openAiTrimmed && !/^sk-/i.test(openAiTrimmed)) {
      Alert.alert('OpenAI Key 格式不對', 'OpenAI Key 應為 sk-… 或 sk-proj-… 開頭。');
      return;
    }
    void (async () => {
      setBusy('keys');
      try {
        await persistKeys({
          googleMaps: googleDraft,
          aeroDataBox: aeroDraft,
          openAi: openAiDraft,
        });
        Alert.alert('已儲存', 'API Key 已更新，可立即使用。');
      } catch {
        Alert.alert('無法儲存', '請稍後再試');
      } finally {
        setBusy(null);
      }
    })();
  };

  const handleClearGoogleKey = () => {
    if (busy) return;
    void (async () => {
      setBusy('keys');
      try {
        setGoogleDraft('');
        await persistKeys({ googleMaps: '' });
        Alert.alert('已清除', '已清除自備 Google Key。若已開啟內建 Key，會改用內建。');
      } catch {
        Alert.alert('無法清除', '請稍後再試');
      } finally {
        setBusy(null);
      }
    })();
  };

  const handleClearAeroKey = () => {
    if (busy) return;
    void (async () => {
      setBusy('keys');
      try {
        setAeroDraft('');
        await persistKeys({ aeroDataBox: '' });
        Alert.alert('已清除', '已清除自備 AeroDataBox Key。');
      } catch {
        Alert.alert('無法清除', '請稍後再試');
      } finally {
        setBusy(null);
      }
    })();
  };

  const handleClearOpenAiKey = () => {
    if (busy) return;
    void (async () => {
      setBusy('keys');
      try {
        setOpenAiDraft('');
        await persistKeys({ openAi: '' });
        Alert.alert('已清除', '已清除自備 OpenAI Key。');
      } catch {
        Alert.alert('無法清除', '請稍後再試');
      } finally {
        setBusy(null);
      }
    })();
  };

  const handleTestGoogleKey = () => {
    if (busy) return;
    const googleProblem = describeGoogleMapsApiKeyProblem(googleDraft);
    if (googleProblem) {
      Alert.alert('Google Key 格式不對', googleProblem);
      return;
    }
    void (async () => {
      setBusy('keys');
      try {
        // Persist drafts first — otherwise Test still uses the previously saved (often invalid) key.
        await persistKeys({ googleMaps: googleDraft, aeroDataBox: aeroDraft });
        const result = await diagnoseGooglePlacesKey();
        const detail = formatGooglePlacesDiagnose(result);
        const anyOk = result.attempts.some((attempt) => attempt.ok);
        Alert.alert(anyOk ? 'Google Key 可用' : 'Google Key 測試失敗', detail);
      } catch (error) {
        const message = error instanceof Error ? error.message : '測試失敗';
        Alert.alert('Google Key 測試失敗', `${describeResolvedApiKey('googleMaps')}\n${message}`);
      } finally {
        setBusy(null);
      }
    })();
  };

  const handleBuiltInToggle = (enabled: boolean) => {
    void (async () => {
      try {
        const next = await updateBuiltInAccessEnabled(enabled);
        const { resetSupabaseClient } = await import('../utils/supabaseClient');
        resetSupabaseClient();
        applySnapshot(next);
        if (enabled && next.supabase.missingBuiltinCredentials) {
          Alert.alert(
            '內建 Key 已開啟，但雲端憑證缺失',
            '此建置未包含 EXPO_PUBLIC_SUPABASE_URL／ANON_KEY。請確認 .env 後重新 prebuild／用 Xcode Archive。',
          );
        }
      } catch {
        Alert.alert('無法更新', '請稍後再試');
      }
    })();
  };

  const handleExport = async () => {
    if (busy) return;
    if (trips.length === 0) {
      Alert.alert('無法匯出', '目前沒有行程可匯出');
      return;
    }
    setBusy('export');
    setExportPhase('preparing');
    await new Promise<void>((resolve) => setTimeout(resolve, 50));
    try {
      const result = await exportTripsBackup(trips, {
        onProgress: setExportPhase,
      });
      Alert.alert(
        '已匯出 JSON',
        `已匯出 ${result.tripCount} 筆／${result.fileName}。可在剛選的位置找到 JSON，之後用「匯入 JSON」還原。`,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : '匯出失敗，請稍後再試';
      Alert.alert('無法匯出', message);
    } finally {
      setBusy(null);
    }
  };

  const runJsonImport = (mode: 'merge' | 'replace') => {
    void (async () => {
      setBusy('import');
      try {
        const imported = await pickAndReadTripBackup();
        if (imported == null) {
          return;
        }
        if (mode === 'replace') {
          await onReplaceTrips(imported);
          Alert.alert('已匯入', `已覆蓋匯入 ${imported.length} 筆行程。`);
          return;
        }
        const merged = mergeTripsForSync(trips, imported);
        await onReplaceTripsData(merged);
        Alert.alert(
          '已合併匯入',
          `JSON ${imported.length} 筆與本機合併後共 ${merged.length} 筆（同 ID 以較新為準）。`,
        );
      } catch (error) {
        const message = error instanceof Error ? error.message : '匯入失敗，請確認檔案格式';
        Alert.alert('無法匯入', message);
      } finally {
        setBusy(null);
      }
    })();
  };

  const handleImport = () => {
    if (busy) return;
    Alert.alert('從 JSON 檔同步', '選擇匯入方式：', [
      { text: '取消', style: 'cancel' },
      {
        text: '合併匯入',
        onPress: () => runJsonImport('merge'),
      },
      {
        text: '覆蓋匯入',
        style: 'destructive',
        onPress: () => runJsonImport('replace'),
      },
    ]);
  };

  return (
    <Screen title="設定" onBack={onBack}>
      <Card>
        <Text style={styles.title}>住家</Text>
        <Text style={styles.body}>
          {homeReady
            ? homePlace
              ? `目前：${homePlace.label}`
              : '尚未設定'
            : '讀取中…'}
        </Text>
        <Hint>
          前往機場的上車／會合地點、離開機場的下車地點，可一鍵帶入隊家。比「目前位置」更適合行程規劃。
        </Hint>
        <PlaceSearchField
          label="住家地點"
          placeholder="搜尋住家地址"
          value={homePlace}
          onChange={handleHomeChange}
        />
      </Card>

      <Card>
        <Text style={styles.title}>API 金鑰（自備）</Text>
        <PrimaryButton
          label={busy === 'keys' ? '儲存中…' : '儲存 API Key'}
          onPress={handleSaveKeys}
          disabled={busy === 'keys'}
        />
        <Hint>
          個人使用建議自備 Google／RapidAPI／OpenAI 額度。金鑰只存在本機。貼上後請先按上方「儲存 API
          Key」。
        </Hint>

        <FieldLabel>Google Maps Platform（Places＋Routes）</FieldLabel>
        <Text style={styles.status}>{apiKeySourceLabel(snapshot.googleMaps.source)}</Text>
        <Text style={styles.status}>{describeResolvedApiKey('googleMaps')}</Text>
        <View style={styles.keyRow}>
          <FieldInput
            value={googleDraft}
            onChangeText={setGoogleDraft}
            placeholder="貼上 Google API Key（AIza…）"
            autoCapitalize="none"
            autoCorrect={false}
            secureTextEntry
            textContentType="none"
            autoComplete="off"
            importantForAutofill="no"
            passwordRules=""
            style={styles.keyInput}
          />
          {googleDraft.trim().length > 0 || snapshot.userKeys.googleMaps.trim().length > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="清除自備 Google Key"
              onPress={handleClearGoogleKey}
              disabled={busy === 'keys'}
              style={styles.clearButton}
            >
              <Text style={styles.clearLabel}>清除</Text>
            </Pressable>
          ) : null}
        </View>
        <Hint>
          未儲存仍會用舊 Key。可「清除」後改開內建 Key。Console 測試時 Application restrictions
          建議先選 None；API 限制須含 Places API (New)。
        </Hint>
        <SecondaryButton
          label="開啟 Google Cloud Console"
          onPress={() => openUrl('https://console.cloud.google.com/google/maps-apis')}
        />
        <SecondaryButton
          label={busy === 'keys' ? '測試中…' : '測試 Google Key'}
          onPress={handleTestGoogleKey}
          disabled={busy === 'keys'}
        />

        <FieldLabel>AeroDataBox（RapidAPI，航班查詢）</FieldLabel>
        <Text style={styles.status}>{apiKeySourceLabel(snapshot.aeroDataBox.source)}</Text>
        <View style={styles.keyRow}>
          <FieldInput
            value={aeroDraft}
            onChangeText={setAeroDraft}
            placeholder="貼上 RapidAPI Key"
            autoCapitalize="none"
            autoCorrect={false}
            secureTextEntry
            textContentType="none"
            autoComplete="off"
            importantForAutofill="no"
            passwordRules=""
            style={styles.keyInput}
          />
          {aeroDraft.trim().length > 0 || snapshot.userKeys.aeroDataBox.trim().length > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="清除自備 AeroDataBox Key"
              onPress={handleClearAeroKey}
              disabled={busy === 'keys'}
              style={styles.clearButton}
            >
              <Text style={styles.clearLabel}>清除</Text>
            </Pressable>
          ) : null}
        </View>
        <Hint>
          到 RapidAPI 訂閱 AeroDataBox，複製 X-RapidAPI-Key。免費方案通常夠偶爾查航班。改完請再按上方「儲存
          API Key」。
        </Hint>
        <SecondaryButton
          label="開啟 AeroDataBox（RapidAPI）"
          onPress={() => openUrl('https://rapidapi.com/aedbx-aedbx/api/aerodatabox')}
        />

        <FieldLabel>OpenAI（預留）</FieldLabel>
        <Text style={styles.status}>{apiKeySourceLabel(snapshot.openAi.source)}</Text>
        <Text style={styles.status}>{describeResolvedApiKey('openAi')}</Text>
        <View style={styles.keyRow}>
          <FieldInput
            value={openAiDraft}
            onChangeText={setOpenAiDraft}
            placeholder="貼上 OpenAI API Key（sk-…）"
            autoCapitalize="none"
            autoCorrect={false}
            secureTextEntry
            textContentType="none"
            autoComplete="off"
            importantForAutofill="no"
            passwordRules=""
            style={styles.keyInput}
          />
          {openAiDraft.trim().length > 0 || snapshot.userKeys.openAi.trim().length > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="清除自備 OpenAI Key"
              onPress={handleClearOpenAiKey}
              disabled={busy === 'keys'}
              style={styles.clearButton}
            >
              <Text style={styles.clearLabel}>清除</Text>
            </Pressable>
          ) : null}
        </View>
        <Hint>
          金鑰可先存著；景點清單請從 Google Maps 分享進來後手動指定日／捨棄，暫不呼叫 OpenAI。
        </Hint>
        <SecondaryButton
          label="開啟 OpenAI API Keys"
          onPress={() => openUrl('https://platform.openai.com/api-keys')}
        />
      </Card>

      <Card>
        <Text style={styles.title}>不想自行申請？</Text>
        <Hint>
          之後可用月費方案直接使用 App 內建的 Google／AeroDataBox／雲端同步資源，免自己申請。正式訂閱（App
          Store／Google Play）尚未接上。
        </Hint>
        <SecondaryButton
          label="月費方案（即將開放）"
          onPress={() =>
            Alert.alert(
              '即將開放',
              '正式月費訂閱之後會接上 App Store／Google Play。開發測試可先用下方開關暫時啟用內建 Key。',
            )
          }
        />
        <LabeledSwitch
          label="暫時啟用內建 Key（開發／測試用）"
          value={snapshot.builtInAccessEnabled}
          onValueChange={handleBuiltInToggle}
        />
        <Hint>
          開啟後，若你尚未自填對應 Key，會改用 App 打包的內建 Key（需在建置環境設定
          EXPO_PUBLIC_*）。之後會改為正式訂閱狀態。
        </Hint>
      </Card>

      <Card>
        <Text style={styles.title}>行前待辦事項檢查表</Text>
        <Hint>
          編輯共用範本（證件、票券、行李、出發前確認）。新建行程時會複製到該行程，之後可在行程編輯頁再調整。
        </Hint>
        <SecondaryButton label="編輯行前待辦範本" onPress={onOpenPreTripChecklist} />
      </Card>

      <Card>
        <Text style={styles.title}>個人隱私</Text>
        <Hint>
          護照等個人證件電子檔僅存本機。之後行程分享／備份會排除此區，避免把隱私資料一併傳出。
        </Hint>
        <SecondaryButton label="個人證件電子檔" onPress={onOpenPrivateDocuments} />
      </Card>

      <Card>
        <Text style={styles.title}>用 JSON 檔同步（建議）</Text>
        <Text style={styles.body}>目前本機有 {trips.length} 筆行程</Text>
        <Hint>
          一般用戶免申請資料庫：裝置 A「匯出 JSON」→ AirDrop／雲端硬碟／訊息傳檔 → 裝置 B「匯入
          JSON」。可選合併（同行程取較新）或覆蓋。不含個人證件檔。
        </Hint>
        <View style={styles.buttonRow}>
          <SecondaryButton
            label={busy === 'export' ? '匯出中…' : '匯出 JSON'}
            onPress={() => void handleExport()}
          />
          <SecondaryButton
            label={busy === 'import' ? '匯入中…' : '匯入 JSON'}
            onPress={handleImport}
          />
        </View>
        {busy === 'export' || busy === 'import' ? (
          <View style={styles.busyRow}>
            <ActivityIndicator color={colors.blue} />
            <Text style={styles.busyLabel}>
              {busy === 'export'
                ? exportPhase === 'sharing'
                  ? '請在分享面板選擇儲存位置…'
                  : '正在準備 JSON 檔…'
                : '正在讀取 JSON…'}
            </Text>
          </View>
        ) : null}
      </Card>

      <Card>
        <Text style={styles.title}>分享雲端同步</Text>
        <LabeledSwitch
          label={shareCloudSyncEnabled ? '已開啟' : '已關閉'}
          value={shareCloudSyncEnabled}
          onValueChange={(enabled) => {
            void (async () => {
              const { setShareCloudSyncEnabled } = await import(
                '../utils/shareCloudSyncSettings'
              );
              await setShareCloudSyncEnabled(enabled);
              setShareCloudSyncEnabledState(enabled);
            })();
          }}
        />
        <Hint>
          與上方「內建 Key」獨立。開啟後以「單一已上傳行程」為單位同步：分享連結有效至行程結束日；僅在該行程編輯頁點「立即同步」時才與雲端合併／回寫同一組
          Checksum。App 啟動時若偵測到其他裝置上傳的更新，會提示你自行同步。不會一次同步全部行程。需系統雲端可用。
        </Hint>
      </Card>

      <Card>
        <Text style={styles.title}>系統雲端</Text>
        <Text style={styles.body}>
          狀態：
          {snapshot.supabase.source === 'builtin' && snapshot.supabase.configured
            ? '內建雲端可用'
            : snapshot.builtInAccessEnabled && snapshot.supabase.missingBuiltinCredentials
              ? '已開內建 Key，但此建置缺少 Supabase 憑證'
              : '需啟用內建資源（或之後月費方案）'}
        </Text>
        <Hint>
          僅供測試連線與維護。行程同步改為各行程單獨處理（上傳過的行程才會同步）。跨裝置完整備份仍可用上方
          JSON 檔。需開啟 Anonymous 登入（Authentication → Providers → Anonymous）。
        </Hint>
        <SecondaryButton
          label={busy === 'cloud' ? '測試中…' : '測試雲端連線（匿名登入）'}
          onPress={() => {
            if (busy) return;
            if (!(snapshot.supabase.configured && snapshot.supabase.source === 'builtin')) {
              Alert.alert(
                '尚未啟用系統雲端',
                '請先開啟「暫時啟用內建 Key」，並確認此建置含 Supabase 憑證。',
              );
              return;
            }
            void (async () => {
              setBusy('cloud');
              try {
                const { ensureSupabaseSession } = await import('../utils/supabaseClient');
                const { userId } = await ensureSupabaseSession();
                Alert.alert('連線成功', `匿名登入 OK\nuser: ${userId.slice(0, 8)}…`);
              } catch (error) {
                const message = error instanceof Error ? error.message : '連線失敗';
                Alert.alert('雲端連線失敗', message);
              } finally {
                setBusy(null);
              }
            })();
          }}
          disabled={busy != null}
        />
      </Card>

      <Card>
        <Text style={styles.title}>版本資訊</Text>
        <Text style={styles.body}>版本 {versionInfo.version}</Text>
        <Text style={styles.body}>建置 {versionInfo.build}</Text>
        <Hint>對應 app.config.ts 的 version／iOS buildNumber（或 Android versionCode）。</Hint>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: {
    fontSize: fonts.section,
    fontWeight: '700',
    color: colors.ink,
  },
  body: {
    fontSize: fonts.body,
    color: colors.text,
  },
  status: {
    fontSize: fonts.caption,
    color: colors.textMuted,
    marginBottom: 4,
  },
  keyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  keyInput: {
    flex: 1,
  },
  clearButton: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  clearLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textMuted,
  },
  buttonRow: {
    gap: 10,
    marginTop: 8,
  },
  busyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 8,
  },
  busyLabel: {
    fontSize: fonts.caption,
    color: colors.textMuted,
  },
});
