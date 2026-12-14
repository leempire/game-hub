const { withAndroidStyles, withDangerousMod } = require('expo/config-plugins');
const fs = require('node:fs/promises');
const path = require('node:path');

// 复用自适应图标。直接把模板位图设为窗口背景会按屏幕长宽拉伸。
const launch = `<?xml version="1.0" encoding="utf-8"?>
<layer-list xmlns:android="http://schemas.android.com/apk/res/android">
  <item android:drawable="@color/iconBackground" />
  <item android:width="104dp" android:height="104dp" android:gravity="center"
        android:drawable="@mipmap/ic_launcher_round" />
</layer-list>
`;

module.exports = function withGameHubLaunch(config) {
  config = withAndroidStyles(config, mod => {
    const splash = mod.modResults.resources.style.find(row => row.$.name === 'Theme.App.SplashScreen');
    const bg = splash?.item?.find(row => row.$.name === 'android:windowBackground');
    if (!bg) throw new Error('请检查 Android 启动主题，无法配置 GameHub 启动图标');
    bg._ = '@drawable/gamehub_launch';
    return mod;
  });

  return withDangerousMod(config, ['android', async mod => {
    const dir = path.join(mod.modRequest.platformProjectRoot, 'app/src/main/res/drawable');
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'gamehub_launch.xml'), launch);
    return mod;
  }]);
};
