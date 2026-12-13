# PortfolioSite — 実装レビュー版

HTML/CSS/JavaScriptとJSONで構成したポートフォリオサイトの実装レビュー版です。

## 開き方

- 作業フォルダで `py -m http.server 8000` を実行し、Edge または Chrome で `http://localhost:8000/` を開きます。停止は Ctrl+C。
- 単体で開くプレビューが必要な場合は `py make-preview.py` を実行します。画像と保存済みコンテンツを埋め込んだHTMLが親フォルダに生成されます。
- 上記の方法で閲覧するときは、外部ライブラリやビルドは不要です。ブラウザーでの自動テストには Playwright と Chromium を使います。

## GitHub Pages 用のビルド

- Node.js 24 で `npm ci` を実行します。Vite で開発する場合は `npm run dev` で起動し、`http://localhost:5173/` を開きます。
- `npm run build` で `dist/` を生成します。`npm run preview` を起動して `http://localhost:4173/PortfolioSite/` を開くと、公開時と同じパスで確認できます。
- `main` への push 後に GitHub Actions がビルドとデプロイを実行します。公開先は [GitHub Pages](https://simpleman-041.github.io/PortfolioSite/) です。

## レビューの順序

1. 黒背景の中央で白いバーが伸び、静止中に光が強まることを確認する。光が左右、上下の順に広がった後、青空とタイトルが一緒に現れる。スクロールを始め、タイトルが粒子になる途中で上へ戻すと文字が復元する。
2. ホイールまたは縦スワイプを一度操作し、雲を抜けて海岸へ着地するまでの速度と、名前が出るタイミングを見る。海岸では5種類のサービスアイコンを操作できる。
3. 海岸の終盤に設けた50svhの区間を進み、薄い砂が濃くなってAboutへ切り替わるかを見る。Aboutの写真が一枚ずつ配置され、往復しても配置済みの状態を保つか確かめる。PROJECTでは各画像の斜め下に背面が見えることを確認する。
4. Let's Talk! のメールボタンでGmailの宛先を確認する。最下部の約200px手前まで下にスクロールし、波が文字を覆って約3.2秒で海岸プロフィールに戻るかを見る。
5. スマホはタッチで同じ順序を確認する。動きを減らす設定では縦スクロールと「プロフィールに戻る」で閲覧できる。

## 自分で調整する場所

| 変えたいこと | 触るところ |
|---|---|
| 文章・外部リンク・連絡先 | 掲載するURLは `docs/URL.txt` を参照し、実際の表示データは `src/content.json` で更新する。更新後は `py build_content.py` でHTMLの保存版へ反映する。 |
| 海岸のアイコン | `src/content.json` の `profile.links` にある `icon` が表示画像、`label` が読み上げ名。アイコンを省略するとサービス名を表示する。 |
| 導入の時間 | `src/styles.css` の `--intro-*`。バーの伸長1.3秒、停止0.5秒、左右への拡大0.1秒、上下への拡大0.2秒、フェード0.5秒。 |
| 場面移動の入力と時間 | `src/animation.js` の `TUNE`。ホイール48px相当または縦スワイプ36pxで開始し、冒頭から海岸へ2.7秒、海岸からAboutへ1.45秒かけて移動する。 |
| 雲を抜けるまでのスクロール距離 | `src/styles.css` の `--flight-length`（PC 280svh、スマホ235svh）。 |
| 海岸で留まる距離、カードの位置 | `src/styles.css` の `--profile-offset`、`--landing-hold`、`--handoff-length` と `.project-picture`。 |
| 粒子・雲・波の動き | `src/animation.js` の `TUNE` と各演出の描画関数。文字粒子の区間は150svh、波は全体3.2秒。 |
| 写真を貼り付ける間隔と枠の色 | 開始間隔は `src/animation.js` の `TUNE.photoIntervalMs`（0.34秒）。通常の写真は0.20秒で貼り付け、最後の写真の完了直後に本人の切り抜きを1.34秒で配置する。貝と石は初めから表示する。動作の長さと共通配色は `src/styles.css` の変数。 |
| 砂浜の写真配置とVolunteerの差し替え | 配置は `src/styles.css` の `.collage-*`。Volunteer画像は `src/content.json` の `position: "volunteer"` の `src` を更新し、`py build_content.py` を実行する。 |
| 波の見た目 | `img/web/wave.webp` の水面部分を使用し、波頭と泡はCanvasで描画する。 |

冒頭のMontserratは同梱のフォントを先読みし、それ以外の指定フォントはGoogle Fontsから読み込み、読み込めない場合はブラウザの汎用フォントを使います。スマホは砂や文字の粒子数、雲の移動量、波面の描画解像度を抑えています。

## 演出とデータの構成

- `src/motion.js` が描画前に導入の有無を決め、フォントが確定したら場面側に通知します。
- `src/journey.js` がホイール、タッチ、キーを処理します。冒頭のスクロール案内は標準のページ内リンクです。自動移動と描画は同じフレームで行います。途中で反転しても海岸から空へは2.2秒、海岸とAboutの間は1.45秒で移動します。
- `src/particles.js` が文字の形と砂の濃淡を計算します。文字の座標はスクロール開始後に取得し、書体や固定領域の寸法が変わるまで再利用します。
- `src/wave.js` が終幕を担当します。水面全体はCanvasごと移動し、通常は波頭と泡だけを描き直します。終了時に描画領域を解放します。
- `src/portfolio.js` は取得したJSONを保存版のSHA-256と照合します。一致すれば写真やリンクのDOMを保持します。内容が異なる場合や照合機能がない場合は、検証済みのJSONから各欄を組み立てて更新します。
- `index.html` を直接開く場合も動くよう、演出用スクリプトは `defer` で記載順に実行します。Viteの公開用ビルドと単体プレビューも同じ順序で読み込みます。

## 自動テスト

`py build_content.py --check` で保存版とJSONの整合性を確認できます。ブラウザーテストは以下の順で実行します。

```powershell
py -m pip install playwright
py -m playwright install chromium
py make-preview.py
py tests/smoke.py
py tests/quality.py
```

インストール済みのChromeを使う場合は、Chromiumのインストールを省き、環境変数 `CHROMIUM` に実行ファイルのパスを指定できます。`py make-preview.py --output-dir <フォルダ>` で出力先を変えた場合は、生成したHTMLのパスを `PORTFOLIO_PREVIEW` に設定してください。

## 第2版
リポジトリ内の画面設計 `img/Portfolio.png` を参照し、冒頭の文字の組み方、海岸の見出し位置、About の写真、PROJECT の番号・ラベル・タグ、Let’s Talk! の構成と掲載文言を揃えました。PNGだけではフォント名を特定できないため、前版のフォント指定を変更していません。作品のリンクの見た目は原案どおりですが、URLが未設定のボタンは操作できません。当時の波は覆う動き約1.45秒と復帰フェード約0.55秒でした。

## 第3版：表示と操作の保守
- 掲載データを読み込めない場合やJavaScriptを無効にした場合にも、保存済みの自己紹介・写真・作品・連絡先を表示します。保存内容の基準は引き続き `src/content.json` です。納品ファイルを更新するときは `py build_content.py` でHTMLに反映します。
- 波の最中は背景のUIを操作対象から外し、終了時はキーボード利用者の操作位置を海岸に戻します。
- 作品リンクが未設定の場合は操作できないリンクとして扱います。リンク先は推測で追加していません。

## 今回のブラッシュアップ

- 海岸とPROJECTに登録済みの外部リンクのみ表示します。Let's Talk! からは、宛先を入力済みのGmailのメール作成画面を開きます。
- Figmaの書き出しPNGを参考に、砂浜になじむ写真枠、プロジェクト画像の背面、Let's Talk! の左右の装飾を調整しました。
- 演出の要件と確認項目は [要件定義書](docs/spec.md) と [アニメーション仕様書](docs/animation-spec.md) に記載しています。
