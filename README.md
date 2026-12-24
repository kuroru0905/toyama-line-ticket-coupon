# toyama-line-ticket-coupon

「まちきっぷ」の LINE アプリ（LIFF）。公式LINEのリッチメニューから開き、次のことができる。

- ライブのチケットの購入と入場
- 協賛店のクーポンの利用
- 地元企業の求人（AIの3行要約、言葉の解説、匿名の質問）と、見学・体験の案内

協賛の申込、マイページ、管理画面、AI の呼び出し、Stripe の通知の受け取りは [toyama-sponsor-hub](https://github.com/kuroru0905/toyama-sponsor-hub) が受け持つ。

## 仕組み

- ユーザー識別：LIFF の IDトークンをサーバーで LINE の verify API に送って検証し、`sub`（LINEユーザーID）を確定する。
- DB：Supabase（toyama-sponsor-hub と共通）。構造の正本は [toyama-sponsor-hub の supabase/schema.sql](https://github.com/kuroru0905/toyama-sponsor-hub/blob/main/supabase/schema.sql)
  - `live_events` … 公演（価格・定員・販売期間）
  - `ticket_orders` … チケットの注文。`pending → paid → used`。取り消しは `canceled`、返金は `refunded`。1人1公演1枚
  - `sponsor_coupons`、`coupon_uses` … クーポンと利用の記録
  - `job_postings`、`job_questions` … 求人と質問
  - `workplace_visits` … 見学・体験
  - `line_user_settings` … 求人のお知らせを受け取るか、求人の読み方
- 席：購入を始めると、データベースの関数が残りの席を数えて35分間押さえる。同時に買っても定員を超えない
- 決済：Stripe Checkout。戻ってきた画面で `/api/tickets/confirm` が Stripe に問い合わせて確定する。画面を閉じた場合と返金は、toyama-sponsor-hub が受ける Stripe の通知で処理する

## クーポンの利用ルール（入場特典）

実装は `lib/couponEntitlement.ts`。

1. チケットで「入場済み」になった人だけが使える（購入だけでは使えない）
2. 入場1回につき、そのライブに協賛したお店のクーポンを、各店1回ずつ使える
3. 期限は、ライブの3か月後の同じ日の 23:59（日本時間）。同じ日がない月は月末
4. 前のライブの権利も、期限までは使える。使える入場が複数あるときは、期限が先に来るものから使う
5. カード会社が支払いを確認している間（異議申し立て中）のチケットでは使えない

`coupon_uses` の `(ticket_order_id, coupon_id)` を一意にして、「1入場につき各店1回」をデータベースでも守る。

## API

| メソッド | パス | 内容 |
| --- | --- | --- |
| GET | `/api/tickets` | 公開中の公演と、自分のチケット |
| POST | `/api/tickets/checkout` | 購入開始。Stripe の決済画面のURLを返す（要ログイン） |
| POST | `/api/tickets/confirm` | 決済結果の確定（要ログイン） |
| POST | `/api/tickets/[id]/use` | 入場（要ログイン） |
| GET | `/api/coupons` | クーポンの一覧（ログイン時は、使えるかどうかと期限つき） |
| POST | `/api/coupons/[id]/use` | クーポンを使う（要ログイン） |
| GET | `/api/jobs`、`/api/jobs/[id]` | 公開中の求人と詳細 |
| POST | `/api/jobs/[id]/questions` | 匿名の質問 |
| POST | `/api/jobs/[id]/report` | 求人の問題の報告 |
| POST | `/api/jobs/track` | 閲覧と応募ボタンの記録 |
| GET | `/api/visits`、`/api/visits/[id]` | 見学・体験の一覧と詳細 |
| GET、PUT | `/api/settings` | お知らせと読み方の設定（要ログイン） |
| POST | `/api/sponsor-link` | 協賛者のLINE連携（要ログイン） |
| GET | `/api/partners` | 協賛者のロゴの掲示 |
| POST | `/api/stripe/webhook` | 使っていない（`STRIPE_WEBHOOK_SECRET` が無いので 404 を返す） |

ログインが必要なAPIは `Authorization: Bearer <LIFF IDトークン>` を付ける。

## 環境変数（Vercel）

| 変数 | 値 |
| --- | --- |
| `NEXT_PUBLIC_LIFF_ID` | LIFF ID |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://wfqngezeppfkoxvzccmw.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase の service_role キー（秘密） |
| `LINE_LOGIN_CHANNEL_ID` | LIFFアプリが属する LINEログインチャネルの「チャネルID」 |
| `STRIPE_SECRET_KEY` | Stripe テストモードのシークレットキー `sk_test_...`（秘密） |
| `NEXT_PUBLIC_SPONSOR_SITE_URL` | 任意。toyama-sponsor-hub のURL |
| `NEXT_PUBLIC_APP_URL` | 任意。決済後の戻り先。未設定ならリクエストのドメイン |

変更後は Redeploy が必要。

## Stripe（テストモード）

1. ダッシュボード右上を「テストモード」にして、開発者 → APIキー から `sk_test_...` を取得。
2. 通知（Webhook）は toyama-sponsor-hub だけに設定する。
3. テストカード：`4242 4242 4242 4242`、有効期限は未来の日付、CVCは任意の3桁。

## LINE公式アカウントからの配信

1. LINE Developers → LINEログインチャネル → LIFF：Endpoint URL を本番URLにする。Scope は `profile`, `openid`。
2. LINE Official Account Manager → リッチメニュー：
   - 「チケット」ボタン → リンク `https://liff.line.me/<LIFF ID>?tab=tickets`
   - 「クーポン」ボタン → リンク `https://liff.line.me/<LIFF ID>?tab=coupons`
   - （任意）「求人」ボタン → リンク `https://liff.line.me/<LIFF ID>/jobs`
3. 友だちへの告知は Official Account Manager のメッセージ配信で同じ LIFF URL を送る。

## 管理画面

管理画面はスポンサーハブ（`toyama-sponsor-hub`）の統合管理画面に移った。このアプリの `/admin` を開くと自動で移動する。

- `https://toyama-sponsor-hub.vercel.app/admin/events` … イベント・チケット（作成・編集・公開、販売・入場・売上・店舗送客・出演応募の集計、購入者一覧、出演者募集の設定）
- `https://toyama-sponsor-hub.vercel.app/admin/coupons` … クーポン（作成・編集、店舗申請の承認／差し戻しと結果メール）
- ログインはメール（スポンサーハブの `ADMIN_EMAILS`）

### 店舗からのクーポン申請

- 店舗ローカル枠・企業プレミアム枠で契約中のスポンサーは、スポンサーハブのマイページからクーポンを申請・編集できる。
- 申請されたクーポンは `review_status = 'pending'`。統合管理画面で承認すると LINE のクーポン画面に出る。
- ユーザー画面に出る条件：`is_published = true` かつ `review_status = 'approved'`。


## 販売期間・入場受付（lib/eventWindows.ts）

- 出演者募集（任意・いつからでも）→ スポンサー先行販売 → 一般販売 → 開演（販売終了）
- 先行販売（presale_start〜general_sale_start）は、マイページで「LINEと連携する」を済ませた有効なスポンサーのみ購入可
- 先行・一般の開始時刻が未設定なら、公開と同時に一般販売
- 入場ボタンは「開演3時間前〜開演日の23:59（日本時間）」だけ有効
- 入場前に見本として出すクーポンは、協賛中のスポンサーのものだけ

## スポンサーLINE連携（/link）

スポンサーマイページで発行した10分有効の連携コード付きURL（`https://liff.line.me/<LIFF_ID>/link?token=...`）を開くと、
`sponsor_line_links` にLINEアカウントが紐付きます。

## 自動テスト

購入（同時購入と定員を含む）、入場、クーポン、求人の表示を確かめる。LINE と Stripe は模擬で、本番にはつながらない。

GitHub では、プルリクエストのたびに自動で動く。手元で動かすときは、Linux（Windows は WSL）、Postgres、`psql` が要る。
データベースの構造は toyama-sponsor-hub のものを使うので、隣のフォルダに置いておく。

```bash
npm ci
TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5432/postgres npm test
```
