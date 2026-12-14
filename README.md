# 幸运大转盘

现场活动转盘：奖项可加权，扇区按均分或权重绘制，一次转动缓动停靠在指针正下方，
结果由浏览器加密随机决定并留档。纯前端、零依赖，数据要么在本机要么走你自己的接口。

- 官网入口：<https://studio.jevious.top/>
- 在线使用：<https://zhangshaohua12138.github.io/studio-wheel/>

## 功能

- **奖项与权重**：每行一个「奖项,权重」，2–12 项；不写权重按 1 算。
- **两种扇区模式**：「均分」扇区一样大、概率相同（忽略权重）；「按权重」扇区角度就是中奖概率，可在现场公示规则。
- **Canvas 绘制**：扇区文字沿半径排布，左半边自动翻转避免倒字；长文字按扇区宽度截断加省略号；外圈刻度、中心底座、顶部指针。
- **缓动停靠**：`requestAnimationFrame` + ease-out cubic，停在中奖扇区正中、指针正下方；转 4–5 圈后减速。
- **音效**：WebAudio 实时合成转动咔哒声（按扇区边界触发）与中奖三音；可静音，无外链音频。
- **抽中移除**：可从盘面移除已中奖项，支持「撤销上次移除」。
- **全屏投屏**：一键全屏，转盘按屏幕高度缩放，Esc 退出。
- **记录**：每次转动落一条（奖项、时间、种子、模式），可在页面看表格、导出 CSV、打印；记录来自数据层，多台设备可共用。
- **持久化**：奖项、模式、移除/静音开关、记录都存在数据层（本地前缀 `studio-wheel-*`）。

## 使用场景

年会抽奖、游园会摊位、门店转盘、直播间互动。奖项少、需要「看得见转动过程」的场合。

## 技术

- 单个 `index.html` + `assets/tool-wheel.js`；共享 `assets/style.css`、`assets/tool.css`、`assets/main.js`（只读复用）。
- Canvas 2D，按 `devicePixelRatio`（上限 2）缩放，窗口/全屏变化时重绘，手机不糊不溢出。
- 数据层 `assets/store-wheel.js`，业务代码不直接碰 `localStorage`。
- 无构建、无依赖、无 CDN、无外部字体与音频。

## 数据层

`window.WheelStore`，方法均返回 Promise：`get / set / list / push / remove / clear`。

- `local`（默认）：`localStorage`，前缀 `studio-wheel-`，记录在 `studio-wheel-records-winners`。
- `remote`：`fetch(`${window.STUDIO_API || '/api'}/wheel/...`)`
  - `GET  /wheel/state?key=<key>` → `{ value }`
  - `PUT  /wheel/state` body `{ key, value }`
  - `GET  /wheel/items?collection=winners` → 数组
  - `POST /wheel/items` body `{ collection, prize, weight, seed, ts, seq, mode }`
  - `DELETE /wheel/items/<id>?collection=winners`
  - `DELETE /wheel/items?collection=winners`

切换：`window.STUDIO_STORE_MODE = 'remote'`（或用 `?store=remote` 临时试）。remote 超时/非 2xx 自动回退 local，界面右上角标签会显示「本地模式（已回退）」。

## 本地运行

```bash
cd studio-wheel
python -m http.server 8000
```

打开 <http://localhost:8000/>。Service Worker 需要 http(s)，`file://` 下自动跳过。

## 部署

GitHub Pages：`main` 分支根目录，推送即自动更新。资源带 `?v=20261214a`，改完记得同步 `sw.js` 的 `CACHE` 名。

## 更新日志

### 2026-12-14

- 奖项支持权重；新增「均分 / 按权重」两种扇区模式。
- 转盘重绘：文字沿半径、长文字截断、中心按钮、指针、外圈刻度；暖调配色统一到编辑风。
- 缓动停靠（ease-out）精确停在中奖扇区；新增咔哒声与中奖音（WebAudio，可静音）。
- 抽中移除 + 撤销移除；新增全屏投屏。
- 记录表（时间/奖项/序号/种子）+ CSV + 打印；新增数据层 `assets/store-wheel.js`。
- 新增使用说明、`manifest.json`、`sw.js` 离线缓存。

### 2026-12-09

- 初始版本：奖项均分、加密随机、转动动画、记录导出。
