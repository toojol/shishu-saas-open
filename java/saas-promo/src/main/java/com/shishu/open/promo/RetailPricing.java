package com.shishu.open.promo;

import com.shishu.open.core.BizModes;
import com.shishu.open.core.Money;
import com.shishu.open.core.ProductTypes;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

/**
 * 按件商品的单活动试算。默认所有商品参加；可按行排除，并按顾客身份试算。
 * 每次调用 cart() 新建一单；复杂活动请直接用 DealMath。
 */
public final class RetailPricing {
    private RetailPricing() {}

    public static Cart cart() {
        return new Cart();
    }

    /** 金额单位为元，保留两位小数。 */
    public record Result(BigDecimal subtotal, BigDecimal discount, BigDecimal payable) {}

    public static final class Promotion {
        private enum Type { FIXED, HALF, BUY_TWO, BUNDLE, MINUS }
        private final Type type;
        private final BigDecimal n;
        private final BigDecimal amount;
        private final boolean memberOnly;

        private Promotion(Type type, BigDecimal n, BigDecimal amount, boolean memberOnly) {
            this.type = type;
            this.n = n;
            this.amount = amount;
            this.memberOnly = memberOnly;
        }

        public static Promotion everySecondFor(String yuan) {
            return everyNthFor(2, yuan);
        }

        public static Promotion everySecondHalfOff() {
            return new Promotion(Type.HALF, BigDecimal.valueOf(2), null, false);
        }

        public static Promotion everyNthFor(int n, String yuan) {
            if (n < 2) throw new IllegalArgumentException("每组至少 2 件");
            return new Promotion(Type.FIXED, BigDecimal.valueOf(n), price(yuan), false);
        }

        public static Promotion buyTwoGetOne() {
            return new Promotion(Type.BUY_TWO, BigDecimal.valueOf(2), null, false);
        }

        public static Promotion bundle(int n, String yuan) {
            if (n < 2) throw new IllegalArgumentException("每组至少 2 件");
            return new Promotion(Type.BUNDLE, BigDecimal.valueOf(n), price(yuan), false);
        }

        public static Promotion spendAndSave(String threshold, String minus) {
            BigDecimal base = price(threshold);
            if (base.signum() == 0) throw new IllegalArgumentException("满减门槛须大于零");
            return new Promotion(Type.MINUS, base, price(minus), false);
        }

        public Promotion membersOnly() {
            return new Promotion(type, n, amount, true);
        }

        private DealMath.Rule rule(Set<Long> productIds) {
            boolean half = type == Type.HALF;
            boolean buy = type == Type.BUY_TWO;
            boolean bundle = type == Type.BUNDLE;
            String kind = buy ? DealKinds.BUY_GET : bundle ? DealKinds.N_FOR_M : DealKinds.NTH_FIXED;
            return new DealMath.Rule(
                    1L, type.name(), kind, buy ? n : null, buy ? BigDecimal.ONE : null,
                    bundle ? n : null, bundle ? amount : null, half ? BigDecimal.valueOf(50) : null,
                    n, amount, half ? DealKinds.NTH_MODE_PERCENT : DealKinds.NTH_MODE_FIXED,
                    null, false, false, 0, memberOnly, productIds, Set.of(),
                    null, null, null, null, null, null);
        }
    }

    public static final class Cart {
        // DealMath 按件展开并排序。这里仅用于小票试算，不接收无限制的批量输入。
        private static final int MAX_ITEMS = 10_000;
        private final Map<String, Long> ids = new LinkedHashMap<>();
        private final List<DealMath.Line> eligibleLines = new ArrayList<>();
        private BigDecimal subtotal = Money.zero();
        private BigDecimal eligibleTotal = Money.zero();
        private boolean member;
        private int items;
        private Promotion promotion;

        private Cart() {}

        public Cart add(String sku, String unitPrice, int quantity) {
            return add(sku, unitPrice, quantity, true);
        }

        public Cart add(String sku, String unitPrice, int quantity, boolean eligible) {
            if (sku == null || sku.isBlank()) throw new IllegalArgumentException("商品标识不能为空");
            if (quantity < 1 || quantity > MAX_ITEMS - items) {
                throw new IllegalArgumentException("数量须为正整数，每单最多 " + MAX_ITEMS + " 件");
            }
            BigDecimal unit = price(unitPrice);
            BigDecimal qty = BigDecimal.valueOf(quantity);
            BigDecimal amount = Money.lineAmount(unit, qty);
            if (eligible) {
                long id = ids.computeIfAbsent(sku, ignored -> ids.size() + 1L);
                eligibleLines.add(new DealMath.Line(id, 1L, ProductTypes.STANDARD, BizModes.PURCHASE,
                        "RETAIL", qty, unit, amount));
                eligibleTotal = Money.add(eligibleTotal, amount);
            }
            subtotal = Money.add(subtotal, amount);
            items += quantity;
            return this;
        }

        public Cart member(boolean value) {
            member = value;
            return this;
        }

        /** 更换本单试算活动，不叠加，先前返回的 Result 不受影响。 */
        public Cart promotion(Promotion value) {
            promotion = Objects.requireNonNull(value, "活动不能为空");
            return this;
        }

        public Result calculate() {
            BigDecimal discount = Money.zero();
            if (promotion != null) {
                if (promotion.type == Promotion.Type.MINUS) {
                    var rule = new OfferMath.Rule(1L, "满减", promotion.n, promotion.amount, promotion.memberOnly);
                    discount = OfferMath.bestMinus(List.of(rule), eligibleTotal, member).amount();
                } else {
                    var rule = promotion.rule(Set.copyOf(ids.values()));
                    discount = DealMath.bestQtyDeal(List.of(rule), eligibleLines, member).amount();
                }
            }
            return new Result(subtotal, discount, Money.subtract(subtotal, discount));
        }
    }

    static BigDecimal price(String yuan) {
        if (yuan == null || !yuan.matches("[0-9]+(?:\\.[0-9]{1,2})?")) {
            throw new IllegalArgumentException("价格须为非负元金额，最多两位小数");
        }
        return Money.of(yuan);
    }
}
