# GitHub Legacy Browser Polyfill

中文 | [English](README.en.md)

一个只有两个文件的浏览器扩展，让较旧的 Chromium 内核浏览器重新能正常使用 github.com。

## 症状

如果你的浏览器在 2026 年 12 月上旬之后打开 GitHub 出现下面的情况，多半就是这个问题：

- 仓库主页显示「Something went wrong」
- 头像菜单点不开，绿色 Code 按钮点了不弹出克隆地址
- 点文件、点 issue 后地址栏变了，页面内容却不换
- 按 F12 打开控制台，能看到 `TypeError: Promise.withResolvers is not a function`

## 原因

GitHub 用自己的兼容库 [github/browser-support](https://github.com/github/browser-support) 给旧浏览器补上缺失的新函数（这种「替身函数」叫 polyfill）。
2026-12-09 该库合入 [PR #127](https://github.com/github/browser-support/pull/127)，删掉了一批 polyfill，
同时把最低支持线抬到 Chrome / Edge 132、Firefox 128、Safari 18。

此后 github.com 的前端直接调用这些新函数。旧浏览器里没有这些函数就会报错，页面上靠脚本激活的部件全部失效。
GitHub 官方[只支持最新版浏览器](https://docs.github.com/en/get-started/using-github/supported-browsers)，
低于最低线的浏览器也不在它的错误上报范围内，所以这个问题不太可能由 GitHub 修回来。

## 补了什么

每个补丁只在浏览器缺少该函数时才安装，浏览器自带的照常用自带的。

| 函数 | Chrome 原生支持起始版本 |
| --- | --- |
| `Promise.withResolvers` | 119 |
| `Object.groupBy`、`Map.groupBy` | 117 |
| `Set` 的 7 个集合运算：`union`、`intersection`、`difference`、`symmetricDifference`、`isSubsetOf`、`isSupersetOf`、`isDisjointFrom` | 122 |
| `Array.fromAsync` | 121 |
| `AbortSignal.any` | 116 |
| `URL.canParse` | 120 |
| `URL.parse` | 126 |
| `Request` / `Response` / `Blob` 的 `bytes()` | 132 |

`Promise.try` 和迭代器辅助方法（Iterator helpers）GitHub 仍然自己补，本扩展不重复。

## 安装

要求：Chromium 内核、版本 111 及以上。扩展用 `"world": "MAIN"` 把补丁注入页面自己的脚本环境，这个写法从 111 起才支持。

1. 下载本仓库（Code → Download ZIP 后解压，或 `git clone`），把其中的 `extension` 文件夹放到一个**长期不动**的位置。
   扩展直接从这个文件夹加载，文件夹删了扩展就失效。
2. 打开 `chrome://extensions`（其他 Chromium 内核浏览器在各自的扩展管理页），打开右上角的「开发者模式」。
3. 点「加载已解压的扩展程序」，选 `extension` 文件夹。
4. 刷新 GitHub 页面。

## 工作原理

`manifest.json` 只声明了一个内容脚本：仅在 `*.github.com` 上，在页面自己的脚本环境里、所有页面脚本之前（`document_start`）运行 `polyfills.js`。

扩展不申请任何额外权限，不联网，不读取也不上传页面内容。全部代码就是 `extension/polyfills.js` 这一个文件，装之前可以自己读一遍。

## 局限

- **这是在追 GitHub 的改动。** GitHub 以后如果再用到旧浏览器没有的函数，页面又会坏。欢迎提 issue，附上控制台里的报错。
- **新语法补不了。** 如果 GitHub 用了旧浏览器根本解析不了的新语法，补丁无能为力，只能升级浏览器。
- **它不解决安全问题。** 旧浏览器本身有已公开的安全漏洞，这个扩展只管 GitHub 能不能用。能升级浏览器的话，还是建议升级。

## 测试

```bash
node test/unit_polyfills.mjs
```

测试会建一个删掉了这些原生函数的独立 JS 环境，装上补丁后逐项和 Node 自带的原生实现对比结果。需要较新的 Node（要自带这些函数的原生实现）。

另外在旧版 Chromium 内核浏览器上做过装与不装扩展的对照：报错消失，菜单、Code 按钮、页内跳转都恢复正常。

## 许可

[MIT](LICENSE)
