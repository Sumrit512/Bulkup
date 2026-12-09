import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  StatusBar,
  TouchableOpacity,
  TextInput,
  KeyboardAvoidingView,
  Platform as RNPlatform,
  ScrollView,
} from 'react-native';
import { APP_CONFIG } from '@bulkup/shared';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { MIN_TOUCH, R, SP, TYPE, cardStyle } from '../theme/spacing';
import { LightningIcon } from '../components/AppIcons';
import { PrimaryButton } from '../components/Sheet';

const COUNTRY_CODES = [
  { code: '+91', label: '🇮🇳 +91' },
  { code: '+1', label: '🇺🇸 +1' },
  { code: '+44', label: '🇬🇧 +44' },
  { code: '+971', label: '🇦🇪 +971' },
];

export const AuthScreen: React.FC = () => {
  const { colors, isDark } = useTheme();
  const { requestOtp, verifyOtp } = useAuth();

  const [step, setStep] = useState<'phone' | 'otp'>('phone');
  const [countryCode, setCountryCode] = useState('+91');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [normalizedPhone, setNormalizedPhone] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [devOtpHint, setDevOtpHint] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [resendTimer, setResendTimer] = useState(0);

  useEffect(() => {
    if (resendTimer <= 0) return;
    const id = setTimeout(() => setResendTimer((t) => t - 1), 1000);
    return () => clearTimeout(id);
  }, [resendTimer]);

  const buildFullPhone = () => {
    const cleanCc = countryCode.trim().startsWith('+')
      ? countryCode.trim()
      : `+${countryCode.trim().replace(/\D/g, '')}`;
    const cleanNum = phoneNumber.replace(/\D/g, '');
    return `${cleanCc}${cleanNum}`;
  };

  const handleSendOtp = async () => {
    const cleanNum = phoneNumber.replace(/\D/g, '');
    if (cleanNum.length < 7) {
      setErrorMsg('Please enter a valid mobile number.');
      return;
    }

    setErrorMsg(null);
    setNoticeMsg(null);
    setDevOtpHint(null);
    setIsLoading(true);
    try {
      const fullPhone = buildFullPhone();
      const res = await requestOtp(fullPhone);
      setNormalizedPhone(res.phone);
      setStep('otp');
      setResendTimer(30);
      if (res.via === 'dev_fallback' && res.devOtp) {
        setDevOtpHint(res.devOtp);
        setNoticeMsg(res.notice || 'Dev fallback OTP generated (WhatsApp not linked yet).');
      } else {
        setNoticeMsg(`OTP sent to +${res.phone} on WhatsApp.`);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not send OTP. Check backend connection.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleVerifyOtp = async () => {
    const cleanCode = otpCode.replace(/\D/g, '');
    if (cleanCode.length !== 6) {
      setErrorMsg('Enter the 6-digit OTP from WhatsApp.');
      return;
    }

    setErrorMsg(null);
    setIsLoading(true);
    try {
      await verifyOtp(normalizedPhone || buildFullPhone(), cleanCode);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Invalid or expired OTP.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <StatusBar
        barStyle={isDark ? 'light-content' : 'dark-content'}
        backgroundColor={colors.background}
      />
      <KeyboardAvoidingView
        behavior={RNPlatform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Brand Header */}
          <View style={styles.brandBlock}>
            <View
              style={[
                styles.logoCircle,
                { backgroundColor: colors.sageSurface, borderColor: colors.sageBorder },
              ]}
            >
              <LightningIcon size={30} color={isDark ? colors.textPrimary : colors.accentText} />
            </View>
            <Text style={[styles.brandTitle, { color: colors.textPrimary }]}>
              {APP_CONFIG.appName}
            </Text>
            <Text style={[styles.brandTagline, { color: colors.textSecondary }]}>
              Combine quick-commerce carts with neighbors nearby &amp; waive delivery fees.
            </Text>
          </View>

          {/* Auth Card */}
          <View style={[styles.card, cardStyle(colors)]}>
            <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>
              {step === 'phone' ? 'Sign in with WhatsApp' : 'Enter WhatsApp Code'}
            </Text>
            <Text style={[styles.cardSubtitle, { color: colors.textSecondary }]}>
              {step === 'phone'
                ? 'Just enter your phone number. We will send a free OTP directly on WhatsApp.'
                : `Enter the 6-digit code sent to +${normalizedPhone}`}
            </Text>

            {step === 'phone' ? (
              <>
                <Text style={[styles.label, { color: colors.textSecondary }]}>COUNTRY CODE</Text>
                <View style={styles.ccRow}>
                  {COUNTRY_CODES.map((c) => {
                    const selected = countryCode === c.code;
                    return (
                      <TouchableOpacity
                        key={c.code}
                        onPress={() => setCountryCode(c.code)}
                        activeOpacity={0.75}
                        style={[
                          styles.ccChip,
                          {
                            backgroundColor: selected ? colors.sageSurface : colors.surfaceLight,
                            borderColor: selected ? colors.primaryAccent : colors.surfaceBorder,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.ccText,
                            { color: selected ? colors.accentText : colors.textSecondary },
                          ]}
                        >
                          {c.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <Text style={[styles.label, { color: colors.textSecondary }]}>WHATSAPP NUMBER</Text>
                <View style={styles.phoneInputRow}>
                  <TextInput
                    value={countryCode}
                    onChangeText={setCountryCode}
                    keyboardType="phone-pad"
                    style={[
                      styles.ccInput,
                      {
                        backgroundColor: colors.surfaceLight,
                        borderColor: colors.surfaceBorder,
                        color: colors.textPrimary,
                      },
                    ]}
                    maxLength={5}
                  />
                  <TextInput
                    value={phoneNumber}
                    onChangeText={(t) => {
                      setPhoneNumber(t);
                      setErrorMsg(null);
                    }}
                    placeholder="9876543210"
                    placeholderTextColor={colors.textMuted}
                    keyboardType="phone-pad"
                    maxLength={15}
                    style={[
                      styles.phoneInput,
                      {
                        backgroundColor: colors.surfaceLight,
                        borderColor: colors.surfaceBorder,
                        color: colors.textPrimary,
                      },
                    ]}
                  />
                </View>

                {errorMsg ? (
                  <Text style={[styles.errorText, { color: colors.status.declined }]}>
                    {errorMsg}
                  </Text>
                ) : null}

                <View style={styles.btnWrap}>
                  <PrimaryButton
                    label={isLoading ? 'Sending OTP...' : 'Send OTP on WhatsApp'}
                    onPress={handleSendOtp}
                    loading={isLoading}
                  />
                </View>
              </>
            ) : (
              <>
                {noticeMsg ? (
                  <View
                    style={[
                      styles.noticeBox,
                      { backgroundColor: colors.sageSurface, borderColor: colors.sageBorder },
                    ]}
                  >
                    <Text style={[styles.noticeText, { color: colors.accentText }]}>
                      {noticeMsg}
                    </Text>
                    {devOtpHint ? (
                      <TouchableOpacity
                        onPress={() => setOtpCode(devOtpHint)}
                        style={[styles.devFillBtn, { backgroundColor: colors.primaryAccent }]}
                        activeOpacity={0.8}
                      >
                        <Text style={[styles.devFillText, { color: colors.buttonText }]}>
                          Test OTP: {devOtpHint} (Tap to fill)
                        </Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                ) : null}

                <Text style={[styles.label, { color: colors.textSecondary }]}>6-DIGIT OTP CODE</Text>
                <TextInput
                  value={otpCode}
                  onChangeText={(t) => {
                    setOtpCode(t.replace(/\D/g, ''));
                    setErrorMsg(null);
                  }}
                  placeholder="••••••"
                  placeholderTextColor={colors.textMuted}
                  keyboardType="number-pad"
                  maxLength={6}
                  style={[
                    styles.otpInput,
                    {
                      backgroundColor: colors.surfaceLight,
                      borderColor: colors.surfaceBorder,
                      color: colors.textPrimary,
                    },
                  ]}
                />

                {errorMsg ? (
                  <Text style={[styles.errorText, { color: colors.status.declined }]}>
                    {errorMsg}
                  </Text>
                ) : null}

                <View style={styles.btnWrap}>
                  <PrimaryButton
                    label={isLoading ? 'Verifying...' : 'Verify & Continue'}
                    onPress={handleVerifyOtp}
                    loading={isLoading}
                  />
                </View>

                <View style={styles.otpFooterRow}>
                  <TouchableOpacity
                    onPress={() => {
                      setStep('phone');
                      setOtpCode('');
                      setErrorMsg(null);
                    }}
                    activeOpacity={0.7}
                  >
                    <Text style={[styles.linkText, { color: colors.textSecondary }]}>
                      ← Change number
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    disabled={resendTimer > 0 || isLoading}
                    onPress={handleSendOtp}
                    activeOpacity={0.7}
                  >
                    <Text
                      style={[
                        styles.linkText,
                        { color: resendTimer > 0 ? colors.textMuted : colors.accentText },
                      ]}
                    >
                      {resendTimer > 0 ? `Resend in ${resendTimer}s` : 'Resend OTP'}
                    </Text>
                  </TouchableOpacity>
                </View>
              </>
            )}
          </View>

          <Text style={[styles.footerNote, { color: colors.textMuted }]}>
            Name, profile picture &amp; UPI payment details can be added later inside your profile.
            Adding your name is required before creating requests.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    paddingTop: RNPlatform.OS === 'android' ? (StatusBar.currentHeight || 28) + 12 : 12,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: SP.lg,
    paddingVertical: SP.xl,
  },
  brandBlock: {
    alignItems: 'center',
    marginBottom: SP.xl,
  },
  logoCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SP.md,
  },
  brandTitle: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  brandTagline: {
    ...TYPE.body,
    textAlign: 'center',
    marginTop: SP.xs,
    maxWidth: 300,
    lineHeight: 20,
  },
  card: {
    padding: SP.lg,
  },
  cardTitle: {
    ...TYPE.title,
  },
  cardSubtitle: {
    ...TYPE.caption,
    marginTop: SP.xs,
    lineHeight: 18,
  },
  label: {
    ...TYPE.section,
    marginTop: SP.lg,
    marginBottom: SP.sm,
  },
  ccRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SP.sm,
  },
  ccChip: {
    paddingHorizontal: SP.md,
    paddingVertical: 7,
    borderRadius: R.pill,
    borderWidth: 1,
  },
  ccText: {
    fontSize: 12,
    fontWeight: '700',
  },
  phoneInputRow: {
    flexDirection: 'row',
    gap: SP.sm,
  },
  ccInput: {
    width: 68,
    minHeight: MIN_TOUCH,
    borderRadius: R.card,
    borderWidth: 1,
    paddingHorizontal: SP.md,
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
  },
  phoneInput: {
    flex: 1,
    minHeight: MIN_TOUCH,
    borderRadius: R.card,
    borderWidth: 1,
    paddingHorizontal: SP.md,
    fontSize: 16,
    fontWeight: '600',
  },
  otpInput: {
    minHeight: 52,
    borderRadius: R.card,
    borderWidth: 1,
    paddingHorizontal: SP.lg,
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: 10,
    textAlign: 'center',
  },
  noticeBox: {
    marginTop: SP.md,
    padding: SP.md,
    borderRadius: R.card,
    borderWidth: 1,
    gap: SP.sm,
  },
  noticeText: {
    ...TYPE.caption,
    fontWeight: '600',
  },
  devFillBtn: {
    alignSelf: 'flex-start',
    paddingHorizontal: SP.md,
    paddingVertical: 6,
    borderRadius: R.sm,
  },
  devFillText: {
    fontSize: 12,
    fontWeight: '800',
  },
  errorText: {
    ...TYPE.caption,
    fontWeight: '600',
    marginTop: SP.sm,
  },
  btnWrap: {
    marginTop: SP.lg,
  },
  otpFooterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: SP.md,
  },
  linkText: {
    fontSize: 13,
    fontWeight: '700',
  },
  footerNote: {
    ...TYPE.caption,
    textAlign: 'center',
    marginTop: SP.lg,
    lineHeight: 18,
  },
});
