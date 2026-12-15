import { createApiClient } from '@nexaticket/ts-sdk';
import { getMobileAccessToken } from './auth-session';

const baseUrl = process.env.EXPO_PUBLIC_API_BASE_URL ??
  // Chỉ máy dev mới có backend ở localhost. Bản release bỏ hẳn chuỗi này khỏi bundle (__DEV__ = false
  // được gấp hằng lúc build), và workflow android-release chặn build nếu thiếu biến.
  (__DEV__ ? 'http://localhost:8080' : '');

export const publicApi = createApiClient({ baseUrl });

export const api = createApiClient({
  baseUrl,
  getAccessToken: getMobileAccessToken,
});