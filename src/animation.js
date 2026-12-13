// file:// で直接開く場合も同じ実装を使う。分割したスクリプト間で共有する名前は一つに限定する。
window.portfolioAnimation = (() => {
  "use strict";
  // 演出の調整値。名前が Ms で終わる値はミリ秒。進捗に使う小数は、その区間の開始を0、終了を1とした割合。
  const TUNE = Object.freeze({
    // 文字粒子の区間を画面高の何倍にするか。大きいほど消え切るまでのスクロール距離が長くなる。
    glyphDistance: 1.50,
    // ホイールとタッチに必要な入力距離。値を増やすと小さな入力では場面移動しにくくなる。
    sceneThreshold: 48,
    touchThreshold: 36,
    // 入力の間隔がこの時間を超えたら次の操作として扱う。長くすると短い間隔の入力がひと続きになりやすい。
    gestureGapMs: 180,
    // 空から海岸、海岸から空、海岸とAboutの間、ほかの区間の順に移動時間を指定する。長いほど移動がゆっくりになる。
    flightTravelMs: 2700,
    flightReturnMs: 2200,
    coastTravelMs: 1450,
    sectionTravelMs: 560,
    snapDistance: .35,
    // 粒子化の開始、元の文字との切り替え完了、主な拡散の完了、粒子が薄れ始める進捗。値を上げると対応する変化が後ろへずれる。
    glyphStart: .20,
    glyphBlendEnd: .50,
    glyphSpreadEnd: .60,
    glyphFadeStart: .57,
    // 奥・中間・手前の雲の移動量の倍率。手前を大きくすると遠近感が強まる。
    cloudSpeeds: [0.95, 1.55, 2.05],
    compactCloudDrift: .78,
    nameDistance: .19,
    nameRise: 24,
    // 砂煙が全面を覆った後に消える時間と、霞・砂粒の濃さが最大になる進捗、全面を覆い始める進捗。
    // 時間を増やすと長く残り、進捗のしきい値を増やすと各変化が遅くなる。
    dustFadeMs: 225,
    dustDensityEnd: .82,
    dustGrainDensityEnd: .51,
    dustCoverStart: .77,
    // Aboutの通常の写真が動き出す間隔。長くすると一枚ずつ現れる間が広がる。各写真の移動時間は styles.css。
    photoIntervalMs: 340,
    // 波の開始を基準にした装飾写真・文字の遅延。文字の間隔を長くすると、下から上へ動き始める時間差が広がる。
    // 押す力の立ち上がり時間を長くすると、揺れや傾きの目標がゆっくり大きくなる。
    waveDecorDelayMs: 1500,
    wavePushRampMs: 100,
    waveTextDelayMs: 1100,
    waveTextStaggerMs: 150,
    // 上昇量と横揺れの速度の倍率。値を増やすとそれぞれ高く浮き上がる、または左右に速く揺れる。
    waveLiftFactor: .70,
    waveSwaySpeed: .60,
    // 動き始めてから薄くなるまでの最短時間。長くすると浮遊を見せる時間が延びる。
    waveVisibleDriftMs: 250,
    // 波で覆うまでの時間と、波が消えるまでの総時間。差が海岸を見せながら波を薄くする時間になる。
    waveCoverMs: 2300,
    waveTotalMs: 3200,
    // 通常時と全面を覆った時の不透明度。veil の開始進捗を上げると、波が濃くなり始めるのが遅くなる。
    waveOpacity: .48,
    waveCoveredOpacity: .87,
    waveVeilStart: .83
  });

  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const compact = matchMedia("(max-width: 720px), (pointer: coarse)");
  const unit = value => value.toFixed(3);
  const css = (node, name, value) => node.style.setProperty(name, value);

  // value を0〜1に収め、phase は start〜end の位置を進捗に変換する。smooth は端で変化がゆるやかな曲線を返す。
  const clamp = value => Math.min(1, Math.max(0, value));
  const phase = (value, start, end) => clamp((value - start) / (end - start));
  const smooth = value => value * value * (3 - 2 * value);
  const easing = (value, start, end) => smooth(phase(value, start, end));

  // seed から0以上1未満の疑似乱数を順に返す関数を作る。同じ seed で描き直すと粒の配置を再現できる。
  function randomSequence(seed) {
    return () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  }

  return { TUNE, reduced, compact, unit, css, clamp, phase, smooth, easing, randomSequence };
})();
