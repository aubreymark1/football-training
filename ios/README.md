# 岭足 iOS

首版面向 iOS 17 及以上。原生首页可打开训练任务、自主打卡、比赛、群聊、动态、球队资料和账号。训练计时器在离线时也可使用，支持暂停、继续和重置。从计时器返回首页或短暂切到后台，计时仍按原定结束时间计算。前台计时完成时会有触感反馈。

球队页面由同一个 `WKWebView` 加载，支持下拉刷新、网页后退和失败重试。队员使用现有球队账号和密码，登录后继续前往刚才选择的入口。站外链接交给系统打开。上传训练截图沿用网站表单和系统照片选择器。

## 构建与试用

### Windows 电脑与 GitHub Actions

GitHub Actions 的 `macos-26` 环境可以用 Xcode 编译 iPhone 版本。推送包含 `ios/` 或 iOS 构建配置变更的分支后，在仓库的 Actions 页面打开 **Build Lingzu for iPhone**。构建成功后，从该次运行的 Artifacts 下载 `lingzu-unsigned-iphone`，解压得到 `lingzu-unsigned.ipa`。工作流进入默认分支后，也可在 Actions 页面手动运行。 [GitHub 托管运行器](https://github.com/actions/runner-images) · [工作流触发条件](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/trigger-a-workflow)

在自己的 iPhone 上试装，可以用 Windows 版 AltServer 签名后安装。连接并解锁 iPhone，按住 Shift 点击托盘里的 AltServer，选择 **Sideload .ipa…** 并选取该文件，再按提示用自己的 Apple 账户签名。iOS 16 起需要在手机上开启开发者模式。用免费账户签名的版本有效期为 7 天。 [AltServer Windows 安装](https://faq.altstore.io/altstore-classic/how-to-install-altstore-windows) · [IPA 安装入口](https://faq.altstore.io/release-notes/altserver)

给队员分发测试版需要 Apple Developer Program 团队签名，然后经 App Store Connect 上传到 TestFlight。在没有实体 Mac 的情况下，签名和上传也可以放到云端 macOS 配置。 [Apple 签名文档](https://docs.github.com/en/actions/how-tos/deploy/deploy-to-third-party-platforms/sign-xcode-applications) · [TestFlight](https://developer.apple.com/testflight/)

### Mac 本机

在 Mac 上用 Xcode 打开 `Lingzu.xcodeproj`，选择 `Lingzu` scheme 和 iOS 模拟器后运行。也可在此目录执行以下无签名模拟器构建。

```sh
xcodebuild -project Lingzu.xcodeproj -scheme Lingzu \
  -destination 'generic/platform=iOS Simulator' \
  -derivedDataPath DerivedData CODE_SIGNING_ALLOWED=NO build
```

真机安装时在 Xcode 的 Signing & Capabilities 选有权限的 Team 后运行。给队员发 TestFlight 测试版，需要用球队持有或授权的开发者团队建立 App Store Connect 应用记录并上传已签名构建。 [个人设备测试](https://developer.apple.com/help/account/basics/about-your-developer-account/) · [TestFlight](https://developer.apple.com/testflight/)

## 官网与登录

应用连接 `https://lingnanunited.site/football/`。iOS 在 User-Agent 中保留服务器已经识别的 `LingzuApp/1.0` 后缀，让系统 WebKit 的持久会话可沿用官网已有的续期和注销逻辑。

首版用密码登录。启用通行密钥还需要签名团队的 Associated Domains 配置和正式域名根目录下的 `/.well-known/apple-app-site-association`。目前该地址返回 404。 [Apple 通行密钥文档](https://developer.apple.com/documentation/authenticationservices/supporting-passkeys)

## 目前进度

已新增 `ios/` 工程、队徽和 App 图标，文件尚未提交。已检查 Swift 语法及 Xcode 工程、scheme 和素材引用。隔离数据库测试通过 5 项，覆盖网站登录、会话恢复、页面访问和退出。正式站的 7 个 App 入口在未登录时均跳转到登录页。

当前环境是 Windows。GitHub Actions 构建配置已写入本地，首次云端构建待运行。构建完成后用 iPhone 验证冷启动、账号登录后的入口跳转、群聊、照片上传、断网重试，以及计时切到后台再返回的表现。
