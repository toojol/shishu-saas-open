# 市枢零售实验室 · Shishu Retail Lab

[![Java 与离线浏览器测试](https://github.com/toojol/shishu-saas-open/actions/workflows/playground.yml/badge.svg?branch=main)](https://github.com/toojol/shishu-saas-open/actions/workflows/playground.yml)
[![Java 17](https://img.shields.io/badge/Java-17-155bb3)](#java)
[![MIT License](https://img.shields.io/badge/license-MIT-227456)](LICENSE)

用一张可操作的小票理解促销和退款。改商品、换规则、分次退货，复制能在 Java 17 里运行的算例。仓库还提供联营扣点、日结对账和电子秤条码模块。

**一罐 8 元的气泡水，一袋 6 元的苏打饼。第二件 1 元，先扫饼干能少付 2 元吗？**

[下载源码 ZIP](https://github.com/toojol/shishu-saas-open/archive/refs/heads/main.zip) · [自定义促销](#promo) · [分次退款](#refund) · [Java 接入](#java) · [商业版界面](#product) · [项目咨询](#contact)

解压后双击 **`playground/index.html`**。不用账号、JDK 或数据库。点「换个顺序」，再加一罐饮料，看看优惠落到了哪件商品上。

[![在收银台交换扫码顺序，切换第二件半价与 1 元，查看模拟小票](docs/assets/checkout.gif)](docs/assets/checkout.png)

## 这张小票怎么算

这里约定两款商品参加**同一个活动**，单价从高到低排列，每两件一组。第二件指组内的第二件，不是扫码枪读到的第二件。

- **8 + 6**：原价 14 元。第二件半价收 **11 元**；第二件 1 元收 **9 元**。调换扫码顺序，结果不变。
- **8 + 6 + 8**：重新排成 8、8、6。两罐饮料配成一组，饼干落单。第二件 1 元收 **15 元**，不是 17 元。

这只是其中一种促销约定。若商家要求同款才能凑单，或按扫码次序配对，需要另设规则。

收银体验的两款商品各选 0–3 件，三种活动共 **48 组**。[Java 生成器](java/saas-demo/src/main/java/com/shishu/open/demo/PlaygroundCases.java) 预先算好[金额（分）](playground/cases.js)，[回归测试](java/saas-demo/src/test/java/com/shishu/open/demo/PlaygroundCasesTest.java) 核对逆序加购和文件是否过期。以下两个实验支持自行输入，浏览器即时试算，不发起真实收退款。

<a id="promo"></a>

## 换成自己的商品，能不能凑单？

点「自定义促销」，修改名称、单价、件数，勾选参加活动的商品。第 N 件固定价、第二件半价可跨款配对；买二赠一、N 件 M 元则要求同款同价。满减仅看参加活动的商品金额。还可以勾选「仅限会员」，对比不同顾客的应收。

<details>
<summary>看自定义促销界面和算例</summary>

3 罐 8 元的气泡水、1 袋 6 元的饼干参加第二件 1 元，12.80 元的杯子不参加。两组分别省 7 元、5 元，最终收 **30.80 元**。

![编辑商品、指定活动范围，逐项核对优惠](docs/assets/promo.png)
</details>

<a id="refund"></a>

## 实付 29 元，分三次退，每次都退 9.67 元吗？

那会多退一分钱。点「退款分摊」→「试试同款分三次退」，每次选 1 件，依次退款 **9.67、9.66、9.67 元**。每次按累计应退减去已退计算，避免逐次独立舍入。

默认示例更复杂：三件合计 100 元，满减 10 元，用券 5 元。先看每行分摊，再任意选一件退掉，剩余商品不重新计价。[分摊规则与边界](docs/playground.md#allocation) · [Java 实现](java/saas-promo/src/main/java/com/shishu/open/promo/RefundPlan.java) · [测试](java/saas-promo/src/test/java/com/shishu/open/promo/RefundPlanTest.java)

![原单实付 85 元，第一笔已退 28.33 元，剩余可退 56.67 元](docs/assets/refund.png)

**把有争议的算例发给同事**：点「分享算例」，线上复制链接，离线复制算例码。对方可在同一入口粘贴复现。商品名、金额和已确认的退款记录可见，请只用虚构数据。

<a id="java"></a>

## 用 Java 复现这张小票

在实验室点「本单 Java 示例」可以复制当前购物车的代码。接入自己的项目时，先导入这两个类，再在方法里调用：

```java
import com.shishu.open.promo.RetailPricing;
import com.shishu.open.promo.RetailPricing.Promotion;
```

```java
var result = RetailPricing.cart()
    .add("青柚气泡水", "8.00", 1)
    .add("海盐苏打饼", "6.00", 1)
    .promotion(Promotion.everySecondFor("1.00"))
    .calculate();

result.subtotal(); // 14.00
result.discount(); //  5.00
result.payable();  //  9.00
```

换成 `Promotion.everySecondHalfOff()` 即第二件半价；省略 `promotion` 则按原价计算。[简化接口](java/saas-promo/src/main/java/com/shishu/open/promo/RetailPricing.java) 面向同一活动池的按件商品，金额以元传入，最多两位小数，每单至多 10,000 件。只试算一个活动，不叠加。[示例与边界测试](java/saas-promo/src/test/java/com/shishu/open/promo/RetailPricingTest.java)

退款使用同一模块。每个参数对应原单一行的本次退货件数，未退的行填 `0`：

```java
import com.shishu.open.promo.RefundPlan;
import java.util.List;
```

```java
var plan = new RefundPlan(List.of(new RefundPlan.Item("10.00", 3)), "1.00", "0.00");
plan.refund(1);   // 9.67
plan.refund(1);   // 9.66
plan.remaining(); // 9.67
```

<details>
<summary>安装到本地 Maven 仓库（Java 17，无需 Spring 或数据库）</summary>

在仓库根目录执行 `mvn -f java/pom.xml -pl saas-promo -am install`。这是本地快照版本，无需从 Maven Central 搜索市枢。然后在你的项目的 `pom.xml` 的 `dependencies` 中添加：

```xml
<dependency>
    <groupId>com.shishu.open</groupId>
    <artifactId>saas-promo</artifactId>
    <version>0.1.0-SNAPSHOT</version>
</dependency>
```

只想粘贴运行算例？见 [JShell 启动命令](docs/playground.md#jshell)。
</details>

## 更多零售规则

- **促销**：[买赠、N 件 M 元、跨商品第 N 件折扣](java/saas-promo/src/test/java/com/shishu/open/promo/DealMathTest.java)；[满减门槛、排除品类与会员限制](java/saas-promo/src/test/java/com/shishu/open/promo/OfferMathTest.java)。
- **联营**：月中调扣点，整月是否重算？[按销售行的扣点结算](docs/consign.md) · [测试](java/saas-consign/src/test/java/com/shishu/open/consign/ConsignSettlementTest.java)。
- **财务**：销售与收款相符，现金抽屉却少了 2 元。[日结与应付](docs/finance-payable.md) · [测试](java/saas-finance/src/test/java/com/shishu/open/finance/DayCloseReconcileTest.java)。
- **条码秤**：`2100018012502` 如何读出 PLU 18、重量 1.250 千克？[称重码解析与大华 TM 编帧](docs/scale-plu.md) · [测试](java/saas-device/src/test/java/com/shishu/open/device/barcode/ScaleBarcodeDecoderTest.java)。
- **金额**：[舍入与行金额约定](java/saas-core/src/main/java/com/shishu/open/core/Money.java)。

在仓库根目录使用 JDK 17 和 Maven 3.9+ 运行所有模块：

```sh
mvn -f java/pom.xml verify
```

另有 `web-demo/` 本地 Java 服务，可输入自己的联营、日结和秤协议参数。见[本地启动、重新生成算例与网页验证](docs/playground.md)。

<a id="product"></a>

## 从收银台到经营后台 · 市枢商业版

以下是**商业版真实界面，使用虚构的示例店数据**，不是开源样例的运行效果。这里换一笔订单：四件商品合计 18.71 元，整单优惠 1.71 元。可以对照[落秤收银台](playground/media/approved.webp)和[会员电子小票](playground/media/ticket.webp)逐项核对。

![落秤应收 17 元，会员小票显示同一单实付 17 元](docs/assets/commercial.png)

店员在[口袋](playground/media/today.webp)看缺货预警、做盘点，店长在[门里](playground/media/admin.webp)查看当天实收和待办。

<a href="playground/media/admin.webp"><img src="playground/media/admin.webp" width="79%" alt="门里经营工作台"></a>
<a href="playground/media/today.webp"><img src="playground/media/today.webp" width="16%" alt="口袋手机作业"></a>

<details>
<summary>查看联营对账与毛利分析</summary>

按联营商核对销售额、扣点与结算金额：

![门里 · 联营对账](playground/media/consign.webp)

对照销售与成本趋势，查看毛利额和毛利率：

![门里 · 毛利分析](playground/media/margin.webp)
</details>

<a id="contact"></a>

## 许可与合作

本仓库代码与文档按 [MIT](LICENSE) 开源，可按许可条款商用。截图仅展示产品，不包含商业版应用及其源码，也不授予商业产品授权。

**有一笔算不清的订单？** [公开讨论规则](https://github.com/toojol/shishu-saas-open/issues/new?template=rule-question.yml) · [报告程序错误](https://github.com/toojol/shishu-saas-open/issues/new?template=bug.yml)。请用虚构数据，不要上传真实订单、客户资料或支付信息。

**商业版源码授权、二次开发或项目接入**：[直接通过飞书联系市枢](https://www.feishu.cn/invitation/page/add_contact/?token=afchfa96-e928-4d09-952d-5e75c3a748cd&unique_id=2RkYpoSFMnW8ycrzwgaIOQ==)，请说明业务场景、已有系统和希望上线的时间。已有体验账号可[进入门里体验店](http://trial.tyinuo.com/login)。

<img src="docs/assets/feishu-card.jpg" width="190" alt="市枢飞书名片">
