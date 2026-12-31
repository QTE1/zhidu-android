# 知渡 3.22.1 开发指南

本仓库提供 Android 和 Web 同源工程。公开副本保留题库、测试、原生桥接和配套服务源码。正式签名材料、生产账号接入配置、在线语音客户端配置及本机运维工具不随源码分发。公开副本与已发布的正式安装包在配置上有差异。

## 获取源码

从仓库首页的 **Code → Download ZIP** 下载，或执行以下命令。

```sh
git clone https://github.com/QTE1/zhidu-android.git
cd zhidu-android
```

## 在本机运行

本次验证使用 Node.js 24 和 pnpm 11。请从仓库根目录运行命令。

```sh
pnpm install --frozen-lockfile
pnpm dev
```

打开终端显示的本机网址即可使用 Web 版。题库在 `src/data`，日常开发无需重新生成。可用下列命令进行类型检查和测试。

```sh
pnpm exec tsc -b --noEmit
pnpm exec vitest run --maxWorkers=4
```

## Android 调试

准备 JDK 17、Android SDK 34 和对应的构建工具，配置 `ANDROID_HOME` 或使用本机的 `android/local.properties`。生成网页资源并同步至 Android 工程。

```sh
pnpm build
pnpm exec cap sync android
pnpm exec cap open android
```

用 Android Studio 打开工程后选择测试设备并运行调试版本。在 Windows 上也可以进入 `android` 目录执行 `.\gradlew.bat :app:assembleDebug`。调试包与正式包签名不同，建议用独立测试设备，避免影响已安装的正式版和学习记录。

## 本地配置

- 基础本地练习无需云端账号。需要云端存档时，可在应用内设置自己的 Supabase 项目，或在项目根目录创建未纳入版本控制的 `.env.local`，设置 `VITE_SUPABASE_URL` 和 `VITE_SUPABASE_PUBLISHABLE_KEY`。
- 所有以 `VITE_` 开头的变量都可能出现在客户端中。仅使用可公开的客户端配置。服务端密钥、用户访问令牌和签名口令请勿写入前端。
- `supabase/functions/zhidu-mcp` 是可选服务端函数，`supabase/sql` 包含现存建表脚本。部署前请在自己的测试项目中核对表结构、权限与服务端环境变量。仓库不含线上数据库和用户存档。
- 在线语音客户端配置默认留空。未配置时会使用可用的兼容朗读服务或系统朗读，一项依赖特定客户端配置的测试会跳过。使用第三方服务时请按各自的授权和服务条款配置。
- AI 问答需在应用内配置自己的模型服务。调用服务可能产生费用。正式版的公开更新地址仍保留在源码中，开发测试时可在「设置 → 版本更新」关闭自动检查。

## 目录

| 路径 | 内容 |
| --- | --- |
| `src/` | React 页面、学习逻辑、题库与设置 |
| `android/` | Capacitor 原生项目、语音和更新桥接 |
| `public/` | 字体、壁纸、红宝书、3D 与 PDF 资源 |
| `tests/` | 单元、端到端与原生测试 |
| `scripts/` | 题库处理、校验与本地服务脚本 |
| `supabase/` | 配套云函数与建表脚本 |

若要重新生成题库，需自行准备符合 `scripts/build_question_bank.py` 格式的 34 份 Markdown 源文件，放入 `bank-md/` 或设置 `ZHIDU_BANK_MD`。运行脚本会重写生成的 JSON，建议先备份。

第三方组件、字体、图片及语音模型的署名和许可见各自目录的说明文件，包括 [外观资源](public/appearance/NOTICE.txt)、[字体](public/fonts/OFL.txt) 和 [语音模型](android/app/src/main/assets/mandarin/NOTICE.txt)。
