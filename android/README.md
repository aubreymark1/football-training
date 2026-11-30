# 岭足 Android

桌面队徽打开 `https://lingnanunited.site/football/`。训练打卡、图片选择、通行密钥和登录会话由正式网站及用户的浏览器处理。官网更新后，队员下次打开即可使用。

## 构建与更新

在此目录使用 JDK 17、Android SDK Platform 35 和 Build Tools 35.0.0。

```sh
./gradlew :app:assembleRelease
apksigner sign --ks /path/to/club.p12 --ks-key-alias lingzu \
  --out lingzu.apk app/build/outputs/apk/release/app-release-unsigned.apk
apksigner verify --verbose --print-certs lingzu.apk
```

将验签后的 `lingzu.apk` 放入 `static/downloads/`。官网登录页和账号设置里的「安装到手机」均提供此文件。

`apksigner` 在 Android SDK 的 `build-tools/35.0.0` 下。版本更新时递增 `app/build.gradle` 中的 `versionCode`，使用原有签名密钥，即可覆盖安装。

## 官网配置

将 Flask 静态资源与模板随站点一起部署。将 `static/android-assetlinks.json` 以 HTTP 200、`application/json` 发布在 `https://lingnanunited.site/.well-known/assetlinks.json`。Nginx 路由见 `deploy/nginx-example.conf`。若域名已有其他应用声明，合并数组中的条目。该文件记录这份 APK 的 SHA-256 签名证书指纹。

支持 Trusted Web Activity 的浏览器验证域名后会隐藏地址栏。验证前会显示带地址栏的官网。系统浏览器不支持自定义标签页时，队员仍可在浏览器中使用官网。启动链接固定指向球队首页，登录和重新验证沿用球队的规则。
