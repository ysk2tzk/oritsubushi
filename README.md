# 降りつぶし

`降りつぶし.md` のフェーズ1設計に沿った Next.js + Supabase 実装です。

## セットアップ

1. `.env.example` を元に `.env.local` を作成
2. `NEXT_PUBLIC_SUPABASE_URL` と `SUPABASE_SERVICE_ROLE_KEY` を設定
3. SupabaseのSQL Editorで、次のSQLを実行（既存テーブル作成後）
   - [周辺駅検索のマイグレーション](supabase/migrations/202609220001_nearby_stations.sql)
4. ロックファイルを維持して依存関係をインストール
   - WSLのUbuntu内でNode.jsを利用できるシェルから `npx --yes pnpm@9 --ignore-workspace install --frozen-lockfile` を実行
   - このリポジトリは単一プロジェクト。既存の `pnpm-workspace.yaml` は `packages` を持たないため、pnpm 9では `--ignore-workspace` を指定する
5. `npm run dev`

## 実装範囲

- 現在地周辺の駅表示
- 会社種別 -> 会社 -> 路線 の記録導線
- 路線詳細兼記録画面
- 駅記録画面
- 区間記録画面

## 注意

- Supabase へのアクセスはサーバー側から行います
- 履歴テーブルは `is_deleted = false` を現行版として扱っています


## 周辺駅検索

- PostGISのGiSTインデックスで現在地・地図中心に近い駅を検索し、DB側で最大100件に制限します。
- 現行版かつ緯度・経度がある駅のみを対象とし、会社名と距離（メートル）を同じRPCで返します。
- 距離は球面距離です。全駅をアプリへ転送する処理はありません。
- 緯度・経度の更新はインデックスへ自動反映されます。
- SQLは再実行可能で、既存のPostGISがある場合はそのスキーマを利用します。
- SQLを先に適用してからアプリを反映してください。未適用の場合、周辺駅の取得は失敗します。
- 地図の表示数は従来どおり最大10地点です（取得する候補駅は最大100件）。

検証コマンド:

```sh
node --test scripts/check-records.cjs
```

SQLの回帰テストは、空の検証用DB（名前は oritsubushi_nearby_test）にマスタDDLと上記マイグレーションを適用した後、scripts/check-nearby.sql を psql で実行します。本番DBでは実行しないでください。最大100件・距離順・座標更新・会社名・GiSTインデックスの利用・RPC実行権限を検証し、テストデータはロールバックします。
