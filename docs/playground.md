# 市枢零售实验室 · 运行与发布

## 直接体验

保留整个 `playground/` 目录，双击 `index.html`。也可用任意静态服务器托管这个目录，不需要后端、构建工具或环境变量。页面没有统计脚本，不上传购物车数据。

三个入口均可离线使用。收银体验比较「不参加活动、第二件半价、第二件 1 元」三种结果。商品行小计是原价，优惠在整单下方单列；试算按价格排序展示单件实付。自定义促销与退款分摊使用各自独立的模拟订单。

「商业产品」使用本地图片，可点选场景或用左右键切换。桌面先看收银台，窄屏先看同笔交易的会员小票。图集为商业版真实界面，使用虚构数据，开源包不含商业版应用。点「项目咨询」可查看飞书名片，访问飞书或 GitHub 才需要联网。请不要在公开问题中上传真实订单和个人信息。

## 自定义促销

可填写 1–6 款商品，每款 1–99 件。金额为 0–9999.99 元，最多两位小数。同款同价请合并件数，规格不同请使用不同名称。「参加」只影响优惠资格，未参加的商品仍按原价计入应收。

- `everyNthFor(n, price)`、`everySecondHalfOff()`：参加商品按单价降序跨款组队，每组最后一件享优惠。固定价不超过原单价；半价按每件优惠四舍五入到分。
- `buyTwoGetOne()`、`bundle(n, price)`：按同款同价独立组队。买二赠一须在购物车放入 3 件，N 件 M 元不对不足一组的件数打折。
- `spendAndSave(threshold, minus)`：只按参加商品合计判断门槛，只减一次，减免不超过参加商品合计。
- `cart.add(sku, price, qty, false)` 排除本行。活动 `.membersOnly()` 配合购物车 `.member(true)` 使用。一次只算一种活动。

<a id="allocation"></a>

## 退款分摊

录入已成交的原单、实际满减与实际抵券额。点每行的「＋」选定本次退货件数，然后点「模拟退款」。可同时退多行，或把同一行拆成多笔。首笔确认后锁定原单，撤销至零笔可改；「重置样例」清除本页模拟记录。

1. 按原单行序分摊。每行优惠 = 四舍五入到分的累计应摊额 − 前一行累计应摊额。满减按原金额分，券按扣除满减后的行余额分。满减和券合计超过原价时拒绝试算。
2. 每次按行计算 `累计应退 = 行实付 × 累计退货件数 ÷ 原件数`，四舍五入到分。本次退款为新旧累计应退之差。整行退完恰好退回行实付。零实付商品也可退件，不产生资金流。
3. 示例：原单 33.33、33.33、33.34 元。10 元满减分为 3.33、3.34、3.33 元，5 元券分为 1.67、1.66、1.67 元，最终实付 28.33、28.33、28.34 元。

本约定固定原成交价，不重新判断活动、不返券、不处理运费、不同支付方式或并发退款。`RefundPlan` 是单张小票的内存试算，非支付或记账服务。

## 复现算例

点「分享算例」。静态网站使用带 `#` 片段的链接；从文件、localhost 或本机预览打开时生成算例码，不暴露本地目录。接收方可在同一入口粘贴链接或算例码，点「打开粘贴的算例」。收银体验保留扫码顺序，促销保留活动和会员设置，退款保留已确认的每笔件数，不含尚未确认的选择。

片段是可读的版本化 JSON，不是加密数据。请用虚构数据；不要把真实信息放入浏览器历史、剪贴板或公开链接。刷新会重新载入链接携带的算例或默认样例，不在服务器保存草稿。

<a id="jshell"></a>

## 运行「本单 Java 示例」

在源码仓根目录用 JDK 17 和 Maven 3.9+ 执行 `mvn -f java/pom.xml -pl saas-promo -am compile`，然后启动 JShell：

```powershell
# Windows PowerShell
jshell --class-path "java/saas-promo/target/classes;java/saas-core/target/classes"
```

```sh
# Linux / macOS
jshell --class-path "java/saas-promo/target/classes:java/saas-core/target/classes"
```

在实验室点「本单 Java 示例」或「复制 Java 示例」→「复制代码」，粘贴到 JShell 执行。若浏览器不允许写剪贴板，代码会自动选中，可手动复制。默认一罐饮料加一袋饼干，第二件 1 元，最后应输出 `9.00`。退款示例依次输出各笔已确认的退款额，最后输出剩余可退。退出使用 `/exit`。

## 生成与校验

下列命令从仓库根目录执行，要求 JDK 17、Maven 3.9+。只运行浏览器样例不需要这些工具。

1. 改动 Java 促销规则后，用 `mvn -f java/pom.xml compile` 编译。
2. 按操作系统选择下面的命令，重新生成 `playground/cases.js`。不要手工调整金额。
3. 运行 `mvn -f java/pom.xml verify`。测试会同时校验活动结果、反向扫码与生成文件。

Windows PowerShell：

```powershell
$cp = (Get-Item java/saas-*/target/classes).FullName -join ';'
java -cp $cp com.shishu.open.demo.PlaygroundCases playground/cases.js
```

Linux / macOS：

```sh
cp=$(printf '%s:' java/saas-*/target/classes)
java -cp "${cp%:}" com.shishu.open.demo.PlaygroundCases playground/cases.js
```

固定样例中的价格均为整数分。页面先按单价降序排列，再用相邻两个前缀的应收差计算一件的实付。例如 `[8, 8, 6]` 的第二件 1 元活动，前缀应收分别是 8、9、15 元，对应展示 8、1、6 元。此方法只适用于当前「低价商品追加后不会改变已配对商品」的规则，不能直接拿去分摊整单满减或退款。

### 原有 Java 本地演示

完成编译后，沿用上面的 `cp` 变量，分别执行：

```powershell
java -cp $cp com.shishu.open.demo.DemoServer 8090 web-demo
```

```sh
java -cp "${cp%:}" com.shishu.open.demo.DemoServer 8090 web-demo
```

打开 <http://127.0.0.1:8090/>，可试算联营、核对日结、解析秤码以及预览 PLU 帧。此服务只供本机演示，不对公网开放。`web-demo/` 需要本地 Java 接口，不能作为独立静态站点。

### 浏览器回归

本机需要 Node.js 20+ 与 Chrome。先完成上面的 Maven 编译，供 Java 对照检查使用。Playwright 只用于测试：

```sh
npm install --no-save --no-package-lock --ignore-scripts playwright-core@1.56.1
node tools/check-playground.cjs
node tools/check-studio.cjs
```

测试通过 `file://` 打开页面，在 320、390、860 和 1280 像素宽度下分别验证 48 组算例，核对金额、单件合计、Java 代码与小票，覆盖清空、重置、换序、购物车上下限和再开一单。还会检查图集资源、键盘切换、咨询入口、复制成功和手动复制回退。若页面自动请求网络，测试失败。

自定义算例不能提前穷举，使用 `pricing.js` 在本机按整数分计算。`check-studio.cjs` 检查用户交互、非法输入、算例往返、分次退款与撤销，并用 JDK 17 执行浏览器导出的 Java 调用，逐笔比对实付、退款与余额。调整 Java 规则后须同步验证浏览器实现。

## 维护者发布清单

- `Retail playground` 工作流在合并请求与 `main` 推送时运行测试，产出含 `playground/` 和 `LICENSE` 的离线包。普通推送不会部署。
- 仓库 Settings → Pages 选择 GitHub Actions。确认没有需要保留的现有站点后，在 Actions 中手动运行 `Retail playground`，选择 `main` 并勾选 `publish`。部署内容只有 `playground/`。
- 在手机和桌面上验证工作流返回的公开地址、图集、Java 源码链接、CI 徽章和两类 Issue 表单。确认飞书名片仍可添加、链接和扫码指向同一联系人。再将实际地址填入仓库 Website 和 README 的首屏入口。未发布时保留下载入口，不展示未验证的网址。
- Settings → General → Social preview 上传 [分享封面](assets/social-preview.png)（1280 × 640）。替换截图时只用示例店，避免出现账号、真实订单和客户信息。
- About 建议：`Java 零售规则与可离线交互的收银样例：促销比价、联营扣点、日结对账、称重条码。MIT · Java 17`。Topics 建议：`java`、`pos`、`retail`、`promotion-engine`、`barcode`、`point-of-sale`。
- 首次发布时把 [更新记录](../CHANGELOG.md) 的「未发布」改为实际版本与日期。以验证通过的提交打 `v0.1.0` 标签，下载同一提交的 `shishu-playground` 构件，命名为 `shishu-playground-v0.1.0.zip`。完整解压，断网打开 `playground/index.html`，确认 `media/`、`README.txt` 和根目录 `LICENSE` 齐全，再作为 Release 附件。
- Release 标题建议：`市枢零售实验室 v0.1.0 · 第二件 1 元，先扫哪件？`。正文使用本版更新记录，区分离线包和 Java 源码；离线包不是可接支付的 POS，不含商业产品源码。
