import { NextResponse } from 'next/server';
import { AuthError } from './lineAuth';

// 入力値の誤り（400）
export class ValidationError extends Error {}

// 権限なし（403）
export class ForbiddenError extends Error {}

export function errorResponse(err: unknown) {
  if (err instanceof AuthError) {
    return NextResponse.json({ error: err.message }, { status: 401 });
  }
  if (err instanceof ForbiddenError) {
    return NextResponse.json({ error: err.message }, { status: 403 });
  }
  if (err instanceof ValidationError) {
    return NextResponse.json({ error: err.message }, { status: 400 });
  }
  // 予期しないエラーの中身（DBや環境変数の名前など）は画面に出さず、サーバーの記録にだけ残す
  console.error('api error:', err);
  return NextResponse.json({ error: 'サーバーエラーが発生しました。少し待ってから、もう一度お試しください' }, { status: 500 });
}
