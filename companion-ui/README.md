# 岭足车友会

检出仓库后，可直接打开 [群聊预览](禁区影帝.html) 或 [训练首页预览](球队助手-设计预览.html)。预览将群消息与图文保存在本机。球队成员使用官网账号进入共享群聊。部署入口和服务配置见 [接入说明](../deploy/companion.md)。

## 页面和图库

- 页面模板、交互和样式在 [src](src/)。群聊里点名、引用、贴回应以及个人训练场联动都从这里构建。生成式卡片采用 DSH GenUI 0.17.0，分发文件与许可证在 [vendor](vendor/dsh-genui-0.17.0/)。
- [角色原画](artwork/sprites/) 包含头像、动作表、群图标和贴纸。[动态原画](artwork/moments/) 包含 20 张 PNG 与绘制提示。网站通过 [图库配置](../companion_art.json) 选图和配字。
- [产品和训练设计](../docs/companion/足球训练助手-功能与科学规格.md) 记录交互与训练依据。可以看 [全部 20 张图](../docs/companion/影帝-20张动态梗图总览.jpg)、[队员手机里的训练日记](../docs/companion/影帝-训练日记实机.png) 和 [群聊操作演示](../docs/companion/禁区影帝-交互演示.mp4)。

## 重新构建

安装仓库的 Python 依赖后，在仓库根目录执行 `python companion-ui/build.py`。命令生成官网入口 `agent.html`、可缓存的 `static/club-room.css` 和 `static/club-room.js`，以及两份可本地打开的预览。官网在互动卡片进入视野时加载 GenUI。两份预览仍内嵌运行时，与官网共用 `pet-assets`。本机构建不需要球队账号或模型密钥。

替换动态图文原画后，运行 `python companion-ui/artwork/render_moments.py` 编码高清图和缩略图，此步使用 WebP 编码器 `cwebp`。更新动作表后先运行页面构建生成动作条，再用 `python companion-ui/artwork/render_stickers.py` 更新贴纸，最后重新构建页面。
