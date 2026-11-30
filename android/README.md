# 岭足 Android

桌面队徽打开球队 App。安卓 7.0 及以上使用应用内的系统 WebView 加载 `https://lingnanunited.site/football/`。首次使用时，队员用原球队账号登录。首页、打卡、比赛和队歌都在本应用中打开；队员点开站外的 HTTPS 链接时，顶部会显示来源和返回球队的按钮。向下拉可刷新，系统返回手势或按键可回到上一页。

## 构建与更新

在此目录使用 JDK 17、Android SDK Platform 35 和 Build Tools 35.0.0。

```sh
./gradlew :app:assembleRelease
apksigner sign --ks /path/to/club.p12 --ks-key-alias lingzu \
  --out lingzu.apk app/build/outputs/apk/release/app-release-unsigned.apk
apksigner verify --verbose --print-certs lingzu.apk
```

将验签后的 `lingzu.apk` 放入 `static/downloads/`。官网登录页和账号设置里的「安装到手机」均提供此文件。`apksigner` 位于 Android SDK 的 `build-tools/35.0.0` 下。发布安卓端改动时递增 `versionCode`，用原密钥签名即可覆盖安装。网站内容直接从正式站加载。

## 官网与通行密钥

在 App 内登录后，关闭、从最近任务划走或重启手机均可继续使用原账号。登录有效期为最近一次使用后的七天。点击「退出」会结束这台设备的登录，修改密码会使原有登录失效。

通行密钥依赖支持 WebAuthn 的系统 WebView、设备凭据提供器，以及官网与签名证书之间的关联。在 HTTPS 域名根路径 `/.well-known/assetlinks.json` 发布 `static/android-assetlinks.json`，要求直接返回 HTTP 200 和 `application/json`。Nginx 路由见 `deploy/nginx-example.conf`。若域名已有其他应用声明，将条目合并。服务端对正式站同时校验网站来源和已签名安卓应用的来源。图片上传调用系统文件选择器，仅使用队员选中的文件。
