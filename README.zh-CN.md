<div align="center">

<img src="art/brand/doe-icon.svg" width="88" alt="">

# Doe

**给你和你的编程 agent 共用的 API 客户端。**

不用账号，不内嵌浏览器，只有 17 MB。

所有请求都是一个文件夹里的文本文件。你在原生窗口里打开，agent 在终端里使用，双方都能看到每一次请求。

[English](README.md) · 简体中文

[官网（英文）](https://jimnguyendev.github.io/doe/) · [安装](#安装) · [和 Postman 对比](#和-postman-对比) · [给 agent 用](#agent-和你在同一个地方工作) · [主题](#换成你喜欢的样子) · [还缺什么](#还缺什么)

![Doe 窗口中由 agent 创建的订单，主题为银鹿](docs/pictures/window.jpg)

</div>

## 和 Postman 对比

![显示响应时的内存峰值。50 MB 的 JSON：Doe 183 MB，Postman 4.4 GB](docs/pictures/memory.svg)

| | Doe | Postman |
| --- | --- | --- |
| 没有账号能做什么 | 全部功能 | 官方原话：“You can use the Lightweight API Client to send requests and view the responses. But that'll be all.”（只能发送请求、查看响应） |
| 安装后占用的磁盘 | 17 MB | 479 MB |
| 集合存在哪里 | 你仓库里的文本文件 | 他们的云端，或通过 Native Git 存为 YAML 文件 |
| 按 CSV 的每一行运行一次文件夹 | 免费 | 每月 9 美元起 |
| 在窗口中保存运行结果 | 免费 | 每月 9 美元起 |
| 50 MB 的响应 | 格式化、高亮、可折叠、可搜索 | 同样可以，但内存是 Doe 的 24 倍 |

你的集合、环境和 `pm` 脚本都能带过来：`doe import shop.postman_collection.json`。

如果你需要 mock 服务器、监控、在线发布的文档，或者团队角色，请继续用 Postman，Doe 没有这些。

数据测于 2027 年 1 月 1 日，Postman 版本为 12.42.3，价格取自当天的[官方页面](https://www.postman.com/pricing/)。[测量方法，以及 Doe 并非最小的地方](docs/performance.md#beside-other-clients)

## 安装

需要 Apple 芯片和 macOS 15 或更高版本的 Mac，或者 glibc 2.38 或更高版本的 [Linux](docs/linux.md)，用 [Homebrew](https://brew.sh) 安装：

```sh
brew install jimnguyendev/tap/doe
```

或者不用 Homebrew：

```sh
curl -fsSL https://raw.githubusercontent.com/jimnguyendev/doe/main/install.sh | sh
```

第二种方式的脚本会校验下载的文件，把 `Doe.app` 放进“应用程序”，把 `doe` 命令放进 `~/.local/bin`，不需要 sudo。Mac 版还没有经过 Apple 公证，所以用浏览器下载的 zip 会被 macOS 拦下，用以上两种方式安装则不会。

在 [Windows](docs/windows.md) 10 或 11 上，用 PowerShell 安装。Windows 版刚刚推出，暂时不能运行插件：

```powershell
irm https://raw.githubusercontent.com/jimnguyendev/doe/main/install.ps1 | iex
```

只有在你同意之后，Doe 才会检查新版本；只有在你点“更新”或运行 `doe update` 时才会安装。用 Homebrew 安装的，或者在 Windows 上，Doe 会给出要运行的命令。

## 开始使用

从 Postman、Insomnia 或 Bruno 迁移，或者剪贴板里正好有一条 curl 命令：

```sh
mkdir api && cd api && doe init
doe import ~/Downloads/shop.postman_collection.json
doe import "curl https://api.example.com/users -H 'Accept: application/json'"
doe open
```

也支持 OpenAPI、HAR 和 `.http` 文件。在窗口里，直接把 curl 命令粘贴到地址栏即可。

想先随便看看，可以用自带的示例商店：

```sh
git clone https://github.com/jimnguyendev/doe && cd doe
node examples/shop/server.mjs &
doe open -w examples/shop
```

## 一个请求就是一个文件

```toml
# orders/create.toml
method = "POST"
url = "{{base}}/orders"
expect = ["status == 201", "json.id exists"]

[body]
type = "json"
text = '''
{ "sku": "TEE-BLK-M", "quantity": 2 }
'''

[capture]
order_id = "json.id"
```

它就放在你的仓库里，挨着它所调用的代码。改接口和改请求可以在同一个 pull request 里完成。没有账号，也没有云端。

对于需要在网页上登录的 API（OAuth2），按“发送”就会打开浏览器，登录完成后请求自动发出。在终端里使用 `doe login ID`。

## agent 和你在同一个地方工作

```sh
claude mcp add doe -- doe mcp          # 作为 MCP 服务器
npx skills add jimnguyendev/doe        # 或者作为使用命令行的 skill
```

agent 新建的内容会立刻出现在你的窗口里，每次运行都会标明是谁发送的。agent 拿到的回答很短：状态、失败的部分，以及它要的那一段响应。

它拿不到你的密钥。密钥保存在系统钥匙串里，agent 只能看到 `••••`。密钥只会发往你亲自发送过的主机。在标记为谨慎的环境里，`doe` 不接受 agent 的写操作：它把请求展示给你，由你按下发送。[security.md](docs/security.md) 列出了每条规则、对应的测试，以及 Doe 拦不住的情况。发现漏洞？请[私下报告](SECURITY.md)。

## 测试：一行断言，或者 JavaScript

一条断言就是一行，例如 `json.items[0].price < 300000`。需要更多时，脚本使用测试人员熟悉的 Postman `pm` API，导入的脚本可以继续使用。

```js
pm.test('the voucher is taken off', () => {
  pm.expect(pm.response.json().total).to.eql(618300)
})
```

`doe run orders --data users.csv --report result.xml` 会为 CSV 的每一行运行一次文件夹，并为你的 CI 生成 JUnit 报告。

## 也支持 WebSocket、gRPC 和 GraphQL

![Doe 中的 WebSocket：发送的消息、收到的消息，以及正在编辑的下一条](docs/pictures/talk.jpg)

一次会话和其他请求一样是一个文件，有开场消息、断言和历史记录。3 秒内收到 20 万条消息，窗口也不会卡住。

对于 GraphQL 和 gRPC，窗口会询问服务器支持什么。勾选一个字段，它就进入查询；选择一个方法，就会生成一条示例消息。没有 reflection 时，从你的 `.proto` 文件读取 gRPC 定义。在终端里使用 `doe schema ID`；`doe schema openapi.yaml` 可以直接说明 REST API 的某一个操作，不必导入整个文件。

![GraphQL 服务器的 schema 树，查询中用到的字段已勾选](docs/pictures/schema.jpg)

## 压测，不用另装工具

右键点击文件夹，选择“压测”。你已有的请求和测试会由许多用户同时发送，每个用户都有自己的登录。

![300 个用户在 40 秒内逐步增加，p95 低于允许的上限](docs/pictures/load.jpg)

结果只有通过或不通过，“探测上限”会告诉你服务器能承受多少用户。在终端里是 `doe load orders --users 300 --p95 300ms`，不通过时以错误码退出。请只对你有权测试的服务器施压：发往其他电脑之前，Doe 会先询问你。

## 为等待响应的人而做

- 100 MB 的响应在 0.14 秒内完成排版，格式化视图只多占 5 MB。没有内嵌浏览器。[测量方法](docs/performance.md)
- Laravel 的 `dd()` 和 `dump()` 显示为数据，而不是一整页 HTML。
- “对比”显示和上次发送相比有什么变化。
- 格式化、折叠、查找，并可选中响应的任意部分进行复制。
- 界面支持英语、越南语和简体中文。字体、字号、行高和圆角都可以调整。

## 换成你喜欢的样子

![Doe 自带的六个主题，第一个是银鹿](docs/pictures/themes.jpg)

Doe 自带 11 个主题。默认是“银鹿”：幽暗森林里的一头白鹿。只要一张图片就能做出新主题，它会和其他主题一起出现在设置里：

```sh
doe theme new Sky --picture sky.jpg --top
```

分享你正在用的外观，或者使用别人的：

```sh
doe share ./my-look        # 生成可以推送到 GitHub 的文件夹
doe add you/my-look        # 别人这样安装
```

插件也用同样的方式分享。插件可以是任何能读写 JSON 行的程序。它在沙箱里运行，未经你同意，不能访问你的文件和网络。[examples/plugins](examples/plugins) 里有四个示例。

## 还缺什么

没有查看 cookie 的页面。Windows 上暂时没有插件。完整列表见 [limits.md](docs/limits.md)。如果其中某一项让你无法迁移，请[提交 issue](https://github.com/jimnguyendev/doe/issues)，说明你的用途。

## 构建

需要 [Blood](https://github.com/anomalyco/blood) 0.0.30 和 Node 18 或更高版本：

```sh
node tools/bundle.mjs      # 生成 build/Doe.app 和 build/doe
blood test doe.core        # 还有 doe.cli、doe.wire、doe.script、doe.load、doe.graph、doe.proto、doe.talk、doe.app
node cli/e2e.mjs build/doe
```

[AGENTS.md](AGENTS.md) 说明代码如何组织，[docs/decisions.md](docs/decisions.md) 说明原因。[我为什么做它，以及名字的由来](docs/blog/why-doe.md)。

文档其余部分目前只有英文。

Apache 2.0
