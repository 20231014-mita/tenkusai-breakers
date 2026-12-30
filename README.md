# 天空祭ブレイカーズ

空に浮かぶ祭りの島で戦う、オリジナルの3D対戦アクションです。ブラウザだけで無料で遊べます。

**遊ぶ: https://20231014-mita.github.io/tenkusai-breakers/**

- 16キャラ(うち6体は条件を満たすと仲間になる)
- 対戦、勝ち抜き祭(最終戦は龍神)、ミニゲーム3種、練習場
- スマホのタッチ操作、キーボード、ゲームパッドに対応

## 手元で動かす

`python3 -m http.server` を実行して、表示されたアドレスをブラウザで開きます。

## 使用ライブラリ

[three.js](https://threejs.org/) r159(MIT License)をCDNから読み込みます。

## 音源

- 曲: すべてオリジナル。演奏の音色に [FluidR3 GM](https://packages.debian.org/fluid-soundfont-gm) (Copyright © 2000-2002, 2008 Frank Wen, MIT License) を使用
- 効果音: プログラムで合成したオリジナル (一部の打楽器の音色は FluidR3 GM)
- 掛け声: HTS Voice "Mei" (Copyright © 2009-2013 Nagoya Institute of Technology, MMDAgent Project Team, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)) で合成し、高さや声質を加工
