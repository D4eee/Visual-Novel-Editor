# 发布作品：体积、itch.io 与 Steam

[English](publishing.md)

## 体积报告与压缩

**导出 › 体积与压缩** 可以查看游戏体积来自哪里，并以更小的文件发布。项目里的原文件始终保持不变。

- **体积报告：** 按类型（图片、音频、视频、字体）统计导出后的体积，列出最大的文件，以及没有被使用的文件（这些文件本来就不会导出）。**从项目中移除未使用的文件** 会把它们移出项目（文件仍保留在磁盘上，可以撤销）。
- **图片转为 WebP：** 导出的游戏中，PNG 和 JPEG 图片按设定的质量转为 WebP。**最长边** 可以把大图缩小；如果有元素是按图片原尺寸摆放的，请保持 *保持原尺寸*。
- **音频转为 Opus：** WAV、FLAC、AIFF、MP3、AAC 和 Ogg 按设定的码率转为 Ogg Opus（音乐 96 kbps，语音 48–64 kbps）。只有明显变小时才会替换。
- **试算压缩** 会立即编码并显示结果。编码好的文件会被保留，之后导出会很快。
- **保留原文件：** 文件旁的 🔒（或在素材中右键 › **导出时保留原文件**）会让它原样导出，适合像素画或需要无损的音频。

编码在编辑器窗口中进行；音频需要能编码 Opus 的环境（桌面版，以及较新的 Chrome 或 Edge）。否则音频会原样导出，导出日志中会说明。较旧版本的 Safari 可能无法播放 Ogg Opus，请在目标浏览器中测试网页版。

## 发布

**🎮 游戏系统 › 发布**（或在命令面板中搜索“发布”）。构建输出到导出对话框中设置的导出文件夹。

### itch.io

使用 itch.io 的上传工具 [butler](https://itch.io/docs/butler/)。安装后先登录一次（`butler login`）；如果它不在 PATH 中，请在 **设置 › 工具** 中填写路径（**检查** 会显示版本）。

1. **itch.io 页面：** 用户名和游戏网址名，例如 `alice/my-game`。
2. 勾选平台。每个平台有一个**渠道**（默认 `html5`、`mac`、`windows`）；itch.io 会为每个渠道提供一个下载，`html5` 可以直接在浏览器中游玩。
3. **导出并推送。** 会先导出每个平台，再以游戏的版本号推送，只上传有变化的文件。

### Steam

**生成 Steam 上传包** 会导出 macOS 和 Windows 版本，并在旁边生成 `<标题>-steam/`：

| 内容 | 说明 |
| --- | --- |
| `content/mac/`、`content/win/` | 各平台的游戏，每个平台一个 depot |
| `scripts/app_build_<app id>.vdf`、`scripts/depot_build_<depot>.vdf` | 使用你填写的 **App ID** 和 **Depot ID** 的 SteamPipe 构建脚本 |
| `achievements.csv` | 成就的 API 名称、名称、说明和隐藏标记，用于填写 Steamworks 后台 |
| `README.txt` | 上传命令 |

用 Steamworks SDK 中的 SteamCMD 上传：

```
steamcmd +login <账号> +run_app_build "<文件夹>/scripts/app_build_<app id>.vdf" +quit
```

**保存 achievements.csv** 可以单独保存成就列表。

#### Steam 成就

导出的桌面版游戏中放入 [steamworks.js](https://github.com/ceifa/steamworks.js)，并且项目填写了 Steam App ID 时，成就会同步到 Steam：

- macOS：`<游戏>.app/Contents/Resources/app/node_modules/steamworks.js`
- Windows：`resources/app/node_modules/steamworks.js`

此后游戏中每解锁一个成就，都会按它的 **Steam API 名称** 在 Steam 上解锁。没有放入时游戏照常运行，成就记录在游戏内部。请在 Steamworks 后台按相同的 API 名称创建成就（见 `achievements.csv`）。
