# Procedural Metropolis — 60秒の映像書き出し

このディレクトリは撮影とエンコード専用です。通常のウォークスルーには撮影ページも操作ボタンも追加しません。映像は無音で、タイトル、タイムコード、プログレスバー、最後の技術クレジットを直接焼き込みます。

## スマホでの生成と保存

1. GitHub で [Render breakdown video](https://github.com/coronaguinness2008-glitch/City-3d-viewer/actions/workflows/render_breakdown_video.yml) を開き、`Run workflow` をタップします。実行にはリポジトリの書き込み権限が必要です。
2. `main` を選び、横長 `16:9` または縦長 `9:16`、`30` または `60` fps、`1080p` または `720p` を指定して実行します。標準は横長 1920×1080、30 fps、1,800 フレームです。
3. `publish` が成功したら [最新の MP4 を直接ダウンロード](https://github.com/coronaguinness2008-glitch/City-3d-viewer/releases/download/video-latest/metropolis_breakdown.mp4) します。再生画面が開くときはリンクを長押しして保存できます。

実行のたびに公開リリース `video-latest` の同名ファイルを置き換えます。実行ごとのコピーは Actions の Artifacts にも残ります。撮影はサーバー側で行うため、スマホの画面を閉じても続きます。

## ローカル実行

Node.js 20.19 以降、Emscripten SDK、libx264 対応の FFmpeg と ffprobe を用意します。リポジトリ直下で実行します。

```bash
bash cpp/build.sh
npm ci --prefix video
(cd video && npx playwright install --with-deps --only-shell chromium)
npm run check --prefix video
npm test --prefix video
node video/scripts/render_mp4.mjs
```

出力は `video/output/metropolis_breakdown.mp4` です。H.264、yuv420p、BT.709、CRF 17、medium、faststart を使用します。`CHROMIUM_PATH` で実行ファイルを指定できます。Linux のローカル実行では `/usr/bin/chromium` があれば自動検出します。街の日本語の看板には Noto Sans CJK を推奨します。

```bash
# 縦長の60秒版
node video/scripts/render_mp4.mjs --aspect 9:16 --fps 60 --quality 1080p

# 最初の3秒だけをテスト。成功すると同じ出力ファイルを置き換えます
node video/scripts/render_mp4.mjs --duration 3 --fps 15 --quality 720p --workers 2

# 4、13、26、38、48、57.5秒の静止画を video/tmp/ に出力
node video/scripts/keyframes.mjs
node video/scripts/keyframes.mjs --portrait
```

## 仕組み

- `harness/Director.ts` がフレーム番号と fps からカメラ位置、注視点、太陽角度、ワイプを決めます。`window.__RENDER_FRAME__(frameIndex, fps, width, height)` を await すると、GPU 同期後の映像を `#film` から PNG として取得できます。
- `harness/City.ts` は Wasm の都市生成と BVH 構築を各ワーカーで一度だけ実行し、太陽が動くたびに 3 バウンス GI を解きます。`Studies.ts` は同じ L2 SH 係数を球体と路面で参照します。
- `harness/Renderer.ts` と `Composite.ts` は既存の建築シェーダー、鏡面反射、HDR スカイ、光芒、Bloom、AgX を使用します。比較用の画面分割と `Overlay.ts` の文字はこの映像専用です。
- `scripts/capture.mjs` はループバック上で撮影用の HTML、メモリ上のバンドル、Wasm だけを配信します。`web/dist` やサイトのサーバーは使いません。並列数は CPU 数から 2〜4 に設定します。
- Actions は 60 秒を 15 個の 4 秒区間に分割します。各区間で一時 PNG を連番順にエンコードし、最後に映像を再圧縮せず結合します。各区間と最終ファイルを ffprobe で検査してから公開します。連番 PNG は終了時に自動削除されます。`keyframes.mjs` で明示的に書き出した静止画は確認用に残ります。
