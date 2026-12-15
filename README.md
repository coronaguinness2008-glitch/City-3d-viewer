# AKARI — 都市散歩

C++17 と WebAssembly SIMD で生成した街を、Three.js / WebGL 2 で歩ける PWA です。街の単位はメートル、座標系は右手系で上が +Y です。初期シードは 2026、初期時刻は夕暮れの 17:30、太陽高度は 11° です。モデル、植生、看板、空、環境マップはすべてコードから生成します。

[GitHub Pages 公開先](https://coronaguinness2008-glitch.github.io/City-3d-viewer/)

## ビルド

Node.js 20.19 以降の 20 系または 22.12 以降、npm、Emscripten SDK が必要です。公式 [emsdk](https://emscripten.org/docs/getting_started/downloads.html) をインストールし、有効化してください。ビルドスクリプトは PATH 上の `em++`、次に `$EMSDK`、`/opt/emsdk`、`/workspace/emsdk`、`$HOME/emsdk` の順で探します。

```bash
bash cpp/build.sh
cd web
npm ci
npm run build
npm run preview
```

開発時は `web` で `npm run dev` を実行します。C++ を変更した場合は再度リポジトリ直下で `bash cpp/build.sh` を実行し、ページを再読み込みします。Wasm と配信用ファイルは生成物です。配布するときは `web/dist` の中身をまとめて HTTP サーバーに置いてください。

## 操作

- 左下のスティックで移動し、外周の 80% 以上でダッシュします。もう一方の指で画面をドラッグして視点を動かせます。PC では WASD、Shift、マウスドラッグを使います。
- 右上の設定で時間帯、太陽の高度と方位、光芒、路面の濡れ、3バウンス GI、4地点へのワープ、画質を選べます。Esc でも閉じられます。太陽を手動調整したときの時刻表示は選択中のプリセットです。
- 各画質の DPR 上限は最高 1.5、バランス 1.25、省電力 1.0 です。光芒は半解像度でそれぞれ 24、16、0 ステップです。静止中は広場の噴水を除いて同じフレームを再利用し、FPS 欄に「休止中」と表示します。非表示タブでは描画ループを止めます。
- Android Chrome から HTTPS で開き、ブラウザのメニューでホーム画面に追加できます。初回のキャッシュ完了後はオフラインでも起動できます。Service Worker は本番ビルドの HTTPS または localhost で有効です。

## 実装と計測

| 場所 | 役割 |
| --- | --- |
| `cpp/src/CityGenerator.cpp`, `Collision.cpp` | 約 880 m 四方の道路と広場、100 棟の基壇・タワー・屋上、8 種のインスタンス変換、空間ハッシュとスライド応答 |
| `cpp/src/Bvh.cpp`, `LightTransport.cpp` | 構造面の SAH 分割と装飾面の階層化、太陽遮蔽、空の可視率、指向性反射と拡散反射、RGB の L2 SH |
| `cpp/src/Exports.cpp`, `web/src/core` | Emscripten ABI。都市生成と GI は Worker、衝突判定はメインスレッドの小さな別インスタンスで実行。メモリ拡張後は最新のヒープを参照 |
| `web/src/render` | 48×16×48 の高さ非均等プローブ、RGBA16F 3D テクスチャ、PMREM、視差室内、平面反射、PCF と影付きレイマーチ、Kawase Bloom、AgX |
| `web/src/controls`, `web/src/ui` | Pointer Events による同時入力、地面に対して 1.65 m の視点、折りたたみ式 HUD |

GI は静的なサーフェル間の可視リンクをキャッシュし、光源が変わると 135 ms のデバウンス後に再計算します。薄い窓枠などは直射の遮蔽に使い、間接光は構造面で近似します。局所的な光漏れや、反射像と実際の形状の差が生じる場合があります。描画には WebGL 2、浮動小数点レンダーターゲット、Wasm SIMD が必要です。

`window.__CITY_DEBUG__` で `ready`、`vertexCount`、`instancedMeshCount`、`player.eyeHeight`、`gi`、`fps`、`drawCalls` を参照できます。`gi.buildMs` は BVH・パッチ・リンク構築、`gi.solveMs` は照明計算と SH 投影、`gi.energy` は面積加重の 0 次から 3 次の輝度です。これらの時間には GPU 描画やシェーダーのコンパイルは含みません。端末のフレームレートは移動中に確認してください。

## テスト

```bash
# リポジトリ直下。ネイティブ C++17 コンパイラで実行
bash cpp/test.sh
SANITIZE=1 bash cpp/test.sh

# 本番ビルド後に実行
cd web
npx playwright install chromium
npm test
```

システム Chromium がある場合は `CHROMIUM_PATH` で指定でき、`/usr/bin/chromium` は自動検出します。Playwright は専用のプレビューサーバーで `/City-3d-viewer/` を開き、Wasm、GI、4時間帯、ワープ、マルチタッチ、PC 操作、オフライン再起動、描画エラーを確認します。画像は `web/test-results` または `CITY_TEST_OUTPUT` の指定先に保存します。SwiftShader は機能検証用です。実機の 60 fps 維持や長時間使用時の温度は実機での計測が必要です。

## 公開

リポジトリの **Settings → Pages → Build and deployment → Source** に **GitHub Actions** を選択します。`.github/workflows/deploy.yml` が `main` への push と手動実行時に Emscripten と Node.js 20 でビルドし、`web/dist` を Pages にデプロイします。ローカルでのビルドだけでは公開されません。
