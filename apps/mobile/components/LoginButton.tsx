import * as AuthSession from 'expo-auth-session';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text } from 'react-native';
import { loginTheme } from '@/constants/login-theme';
import { useMobileAuth } from '@/lib/auth-context';
import {
  discovery,
  exchangeMobileCode,
  mobileClientId,
  redirectUri,
  registrationDiscovery,
} from '@/lib/auth-session';

/**
 * Ba lối vào giống hệt web (`/auth/start?mode=…`): đăng nhập thường, tạo tài khoản (trang
 * `/registrations` của Keycloak), và Google (`kc_idp_hint=google` — bỏ qua form, đi thẳng sang Google).
 */
export type LoginMode = 'login' | 'register' | 'google';

const DEFAULT_LABEL: Record<LoginMode, string> = {
  login: 'Đăng nhập',
  register: 'Tạo tài khoản',
  google: 'Tiếp tục với Google',
};

/** `link`: dòng chữ nhỏ thay vì nút lớn — dùng ở màn đăng nhập nhân viên cho tài khoản email. */
export function LoginButton({
  variant = 'button',
  label,
  mode = 'login',
}: { variant?: 'button' | 'link' | 'secondary'; label?: string; mode?: LoginMode } = {}) {
  const { refresh } = useMobileAuth();
  const handledCode = useRef<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [request, response, promptAsync] = AuthSession.useAuthRequest(
    {
      clientId: mobileClientId,
      redirectUri,
      responseType: AuthSession.ResponseType.Code,
      scopes: ['openid', 'profile', 'email'],
      usePKCE: true,
      // Bắt Keycloak luôn hỏi tài khoản: phiên SSO còn sống (của app khác hoặc tài khoản vừa thoát)
      // không được tự đăng nhập vào app này.
      // Trang tạo tài khoản không nhận `prompt=login`; Google thì không cần form của Keycloak.
      prompt: mode === 'login' ? AuthSession.Prompt.Login : undefined,
      // Trang đăng nhập Keycloak luôn hiện tiếng Việt, kể cả khi điện thoại để tiếng Anh.
      extraParams: mode === 'google' ? { ui_locales: 'vi', kc_idp_hint: 'google' } : { ui_locales: 'vi' },
    },
    mode === 'register' ? registrationDiscovery : discovery,
  );

  useEffect(() => {
    if (response?.type !== 'success' || !request?.codeVerifier) return;
    const code = response.params.code;
    if (!code || handledCode.current === code) return;
    handledCode.current = code;
    setBusy(true);
    exchangeMobileCode(code, request.codeVerifier)
      .then(async () => {
        // Khách mua vé quay lại đúng màn đang xem. Các vai khác không cần điều hướng ở đây: root
        // layout đóng nhóm (customer) và tự chuyển sang nhóm màn hình của vai đó.
        if ((await refresh()) === 'customer') router.back();
      })
      .catch((error: unknown) => {
        const detail = error instanceof Error ? error.message : 'Không thể hoàn tất xác thực với Keycloak.';
        Alert.alert('Đăng nhập chưa thành công', detail);
      })
      .finally(() => setBusy(false));
  }, [response, request, refresh]);

  return (
    <Pressable
      accessibilityRole="button"
      disabled={!request || busy}
      onPress={() => {
        setBusy(true);
        void promptAsync({ preferEphemeralSession: true }).finally(() => setBusy(false));
      }}
      style={({ pressed }) => [
        variant === 'link' ? styles.link : variant === 'secondary' ? styles.secondary : styles.button,
        pressed && styles.pressed,
        (!request || busy) && styles.disabled,
      ]}>
      <Text style={variant === 'link' ? styles.linkText : variant === 'secondary' ? styles.secondaryText : styles.text}>
        {busy ? 'Đang mở trang đăng nhập…' : label ?? DEFAULT_LABEL[mode]}
      </Text>
    </Pressable>
  );
}

// Cùng kích thước và chữ với nút "Đăng nhập" trên trang Keycloak (theme nexaticket-lime).
const styles = StyleSheet.create({
  button: {
    minHeight: loginTheme.buttonHeight,
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: loginTheme.buttonRadius,
    backgroundColor: loginTheme.primary,
    paddingHorizontal: 24,
  },
  secondary: {
    minHeight: loginTheme.buttonHeight,
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: loginTheme.buttonRadius,
    borderWidth: 1,
    borderColor: loginTheme.secondaryBorder,
    backgroundColor: loginTheme.secondaryBg,
    paddingHorizontal: 24,
  },
  secondaryText: { color: loginTheme.secondaryText, fontSize: loginTheme.buttonFont, fontFamily: loginTheme.fontMedium },
  pressed: { opacity: 0.82 },
  disabled: { opacity: 0.55 },
  text: { color: loginTheme.primaryInk, fontSize: loginTheme.buttonFont, fontFamily: loginTheme.fontMedium },
  link: { minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  linkText: { color: loginTheme.link, fontSize: 14, fontFamily: loginTheme.fontSemiBold },
});