# AgentLens v0.3.6

AgentLens 是一个本地 macOS 客户端，用于管理 Codex 规则和本地记忆，并只读查看 Skills 和 MCP 配置。在同一窗口中浏览项目树、规则原文和加载地图。支持 Apple 芯片和 Intel Mac，最低系统版本为 macOS 12。

## 下载安装包

[**下载 AgentLens v0.3.6（macOS 通用版 DMG）**](https://github.com/tjubigben/AgentLens/releases/download/v0.3.6/AgentLens-0.3.6-universal.dmg) · [SHA-256 校验文件](https://github.com/tjubigben/AgentLens/releases/download/v0.3.6/AgentLens-0.3.6-universal.dmg.sha256)

下载 DMG 和同名校验文件后，在下载目录运行 `shasum -a 256 -c AgentLens-0.3.6-universal.dmg.sha256`。确认输出为 `OK` 后再安装。

[最新发布](https://github.com/tjubigben/AgentLens/releases/latest) · [全部版本](https://github.com/tjubigben/AgentLens/releases) · [v0.2.0 归档安装包](https://github.com/tjubigben/AgentLens/releases/tag/macos-installers-archive)

## 安装和首次使用

1. 双击 `AgentLens-0.3.6-universal.dmg`，将 AgentLens 拖进「应用程序」文件夹。推出磁盘映像，从「应用程序」打开 AgentLens。无需安装开发工具或运行 Web 服务。
2. 首页默认为「资源总览」。点击「全局扫描」，勾选类型和来源，使用「添加扫描目录」选择代码总目录。扫描完成后按项目和来源勾选要导入的内容。也可用「选择项目目录」直接添加单个项目。
3. 如果希望一起查看当前用户的 `~/.codex` 规则，点击「载入个人规则」。可以随时停用。首次运行没有预置项目，默认不载入个人规则。

本地构建默认使用临时签名，未经 Apple 公证，下载后可能受到 macOS 拦截。请只使用来源可信、可核验的安装包。公开分发前建议使用 Developer ID 签名并完成公证。

## 浏览与发现

- 「资源总览」展示已载入的资源、修改时间、来源分布、重复技能和停用的服务。「项目管理」可添加、隐藏或重新显示项目，查看单个项目及关联工作树的规则和技能。「全部资源」可跨项目和个人来源搜索，按类型、资源归属和项目筛选。悬停「资源归属」表头可查看个人、项目、工作树、插件和系统的含义。悬停具体标签可查看该项说明。归属按位置和来源划分，不能据此判断当前会话是否已加载资源。⌘ K 搜索文件正文、服务名称、路径和分支。
- 全局扫描只遍历勾选的来源。可添加多个目录、取消扫描、筛选结果和批量导入。默认候选来源包括本机现有的常用代码目录及 Codex 工作树。按相同 Git 公共目录归组，非仓库规则以所在目录归组。导入后登记目录及资源类型，已隐藏的项目默认不勾选。调整扫描范围不影响此前导入的内容。
- 「记忆」可以编辑已导入的 `~/.codex/memories` Markdown 文件，也可新建应用数据目录下的独立笔记。笔记仅供 AgentLens 使用。悬停或用键盘聚焦「隐藏」可查看说明。单击即可从看板隐藏记忆，本地文件保持不变。可在「修改历史」的「已隐藏的记忆」中点击「重新显示」。勾选记忆来源进行扫描时，仅统计本机可识别的 Codex 内部数据库记录数，不导入数据库正文或写回数据库。
- 「Skills」展示 `.agents/skills`、`.codex/skills` 和所选插件缓存内的技能说明及目录结构。按技能目录名和完整 SKILL.md 文本识别重复项，文件数包含工作树和插件缓存副本，不能据此判断当前会话实际启用的技能。
- 「MCP 服务」读取 `~/.codex/config.toml` 中的服务名、配置状态和传输方式。界面不接收命令、参数、地址或环境变量值。不会测试网络、执行技能脚本或启动服务。两类资源只读。
- 在「设置」停止载入某一来源或移除自定义扫描目录。文件发生外部变化时可点击顶栏刷新。修改历史只列出 AgentLens 保存前的备份。

## 扫描性能

v0.3.1 并行遍历项目目录，最多同时使用 8 个线程。父目录已完整覆盖的子目录只扫描一次。添加或移出自定义扫描目录只更新来源列表。

确认导入后的首次载入会复用预览中找到的项目路径，重新校验并读取文件。若此次选择的资源类型未覆盖项目原有类型，该项目仍会完整扫描。预览后新建的文件可以通过顶栏刷新发现。再次扫描、手动刷新和重启时均重新遍历对应目录。

## 管理规则

- 点击项目名可打开项目。点击「项目快捷入口」、规则树或「项目管理」中的斜线眼睛图标即可隐藏项目及关联工作树。悬停或用键盘聚焦可查看说明。本地文件保持不变。要重新显示项目，请在「项目管理」中打开「已隐藏」，点击项目旁的「重新显示」。应用重启后保留隐藏状态。
- 切换到「规则」会保留主菜单的展开或折叠状态。顶部的「切换项目栏」单独控制规则文件树。使用规则页顶部的搜索框筛选正文、路径或分支。按 Esc 返回文件树。结果按项目、相对路径和全文去重，点击可定位首个命中行。
- 在加载地图中选择模拟工作目录。点击上层节点检查原文，模拟目录保持不变。组合规则包含当前草稿。地图按默认规则估算同级非空 override 优先和 32 KiB 项目预算，未读取自定义配置或会话日志。
- 「工作树」按 Git 公共目录和规则相对路径聚合，优先用主工作树做基准。只对比已扫描文件。
- 编辑后按 ⌘ S 核对差异和目标路径，点击「确认保存」才写回。应用会校验磁盘原文，备份到 SQLite，再用同目录临时文件替换。外部变动与草稿冲突时需要手动合并。保留文件权限位，不保证保留扩展属性或硬链接关系。
- 「历史」展示最近 50 次保存前的内容。恢复会先把旧内容放入草稿，确认后写回。未保存的草稿仅在当前窗口内保留。

## 数据与隐私

从 v0.2.0、v0.3.0、v0.3.1、v0.3.2、v0.3.3、v0.3.4 或 v0.3.5 升级时先退出旧版，再替换应用。v0.3.6 使用相同的应用标识和数据库，保留 v0.2.0 已登记项目、个人规则开关、隐藏状态和历史。原有目录默认仅载入规则，可通过全局扫描添加项目技能。重启时从登记目录重新扫描。文件变化会触发刷新，也可以手动刷新。扫描会跳过符号链接、依赖、构建目录及各层级的 outputs 历史输出目录。每份规则须为不超过 4 MiB 的 UTF-8 普通文件。

数据库在 `~/Library/Application Support/app.agentlens.desktop/agentlens.sqlite3`，保存目录、隐藏状态、来源开关和未加密的历史原文。新增本地笔记保存在同级的 `notes/` 目录。隐藏项目后仍保留历史。分享时只需发送 DMG，请勿分享数据库。

应用不上传规则，不执行 Markdown 中的代码，不主动加载外链图片。「关于 AgentLens」中可填写发布方提供的公开 GitHub 仓库名。仅在手动检查更新时请求该仓库的最新正式版本，不发送规则和本地路径，不自动下载安装。默认没有更新源。

详见[隐私说明](PRIVACY.md)。如发现安全问题，请按[安全反馈指南](SECURITY.md)私下报告。

## 本地开发与打包

使用 Apple Command Line Tools、Node.js 22.23 或更新版本、npm 和 Rust stable。界面测试默认使用已安装的 Google Chrome，可通过 `CHROME_BIN` 指定 Chromium 可执行文件。测试使用模拟的桌面接口。Rust 数据层测试运行在临时目录。

```sh
npm ci
npm test
npm run test:ui
npm run desktop
```

构建通用 DMG 还需要 Python 3、librsvg 提供的 `rsvg-convert` 和两个 Rust 目标。若使用项目内的 Rust 工具链，请确保 rustup 和 desktop.sh 使用相同的 CARGO_HOME 和 RUSTUP_HOME。

```sh
rustup target add aarch64-apple-darwin x86_64-apple-darwin
python3 -m pip install --target .local/dmgtools -r packaging/requirements.txt
npm run package
cd release && shasum -a 256 -c AgentLens-0.3.6-universal.dmg.sha256
```

打包脚本检查版本、架构、标识和签名，在 `release/` 生成 DMG 和 SHA-256 文件。设置 `AGENTLENS_SIGN_IDENTITY` 可使用钥匙串里的 Developer ID Application 证书签名。同时提供 `AGENTLENS_NOTARY_PROFILE` 时，脚本会把签名后的映像提交给 Apple 公证并附加公证票据。请只在已获发布授权的环境配置这两项。

## 许可证

AgentLens 源码按 [MIT 许可证](LICENSE) 发布。第三方依赖沿用各自的许可证。
