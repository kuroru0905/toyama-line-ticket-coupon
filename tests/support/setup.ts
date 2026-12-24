// すべてのテストの前に読む設定。LINE と Stripe は模擬で、それ以外の外への通信はエラーにする
import { afterEach, beforeEach } from 'vitest';
import { fakeOutside, resetDb } from './helpers';

process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role';
process.env.LINE_LOGIN_CHANNEL_ID = '1234567890';
process.env.STRIPE_SECRET_KEY = 'sk_test_dummy';
delete process.env.STRIPE_WEBHOOK_SECRET;
delete process.env.NEXT_PUBLIC_APP_URL;

const realFetch = globalThis.fetch;
beforeEach(() => {
  resetDb();
  globalThis.fetch = async (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url.startsWith(process.env.NEXT_PUBLIC_SUPABASE_URL!)) return realFetch(input, init);
    return fakeOutside(url, init);
  };
});
afterEach(() => {
  globalThis.fetch = realFetch;
});
