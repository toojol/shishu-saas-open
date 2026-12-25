package com.shishu.open.promo;

import com.shishu.open.core.Money;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;

/**
 * 单张已结小票的退货试算，按原单行序固定分摊，不重新判定活动、不退券。
 * 每次 refund 传本次各行退货件数。实例可变，供单线程模拟，不执行付款。
 */
public final class RefundPlan {
    public record Item(String unitPrice, int quantity) {
        public Item {
            RetailPricing.price(unitPrice);
            if (quantity < 1) throw new IllegalArgumentException("商品件数必须为正整数");
        }
    }

    public record Line(int quantity, BigDecimal gross, BigDecimal discount, BigDecimal voucher, BigDecimal paid) {
        private BigDecimal refunded(int count) {
            return share(paid, BigDecimal.valueOf(count), BigDecimal.valueOf(quantity));
        }
    }

    private final List<Line> lines;
    private final int[] returned;
    private BigDecimal remaining;

    public RefundPlan(List<Item> items, String discount, String voucher) {
        if (items.isEmpty()) throw new IllegalArgumentException("原单不能为空");
        var gross = items.stream().map(item -> Money.lineAmount(
                RetailPricing.price(item.unitPrice()), BigDecimal.valueOf(item.quantity()))).toList();
        var afterDiscount = allocate(gross, RetailPricing.price(discount));
        var paid = allocate(afterDiscount, RetailPricing.price(voucher));
        var allocated = new ArrayList<Line>();
        for (int i = 0; i < items.size(); i++) {
            allocated.add(new Line(items.get(i).quantity(), gross.get(i),
                    gross.get(i).subtract(afterDiscount.get(i)), afterDiscount.get(i).subtract(paid.get(i)), paid.get(i)));
        }
        lines = List.copyOf(allocated);
        returned = new int[items.size()];
        remaining = paid.stream().reduce(Money.zero(), BigDecimal::add);
    }

    public List<Line> lines() {
        return lines;
    }

    public BigDecimal remaining() {
        return remaining;
    }

    public BigDecimal refund(int... counts) {
        if (counts.length != lines.size()) throw new IllegalArgumentException("请按原单逐行传入本次件数");
        BigDecimal amount = Money.zero();
        boolean any = false;
        for (int i = 0; i < counts.length; i++) {
            Line line = lines.get(i);
            if (counts[i] < 0 || counts[i] > line.quantity() - returned[i]) {
                throw new IllegalArgumentException("退货件数越界");
            }
            if (counts[i] > 0) {
                any = true;
                amount = amount.add(line.refunded(returned[i] + counts[i]).subtract(line.refunded(returned[i])));
            }
        }
        // 全部校验通过后才记账，避免部分行已退、后续行失败。
        if (!any) throw new IllegalArgumentException("本次至少退一件");
        for (int i = 0; i < counts.length; i++) returned[i] += counts[i];
        remaining = remaining.subtract(amount);
        return amount;
    }

    // 对累计基数四舍五入，再取相邻差额。最后一个累计值恰为优惠总额。
    private static List<BigDecimal> allocate(List<BigDecimal> bases, BigDecimal off) {
        BigDecimal total = bases.stream().reduce(Money.zero(), BigDecimal::add);
        if (off.compareTo(total) > 0) throw new IllegalArgumentException("优惠不能超过剩余金额");
        var net = new ArrayList<BigDecimal>();
        BigDecimal prefix = Money.zero();
        BigDecimal previous = Money.zero();
        for (var base : bases) {
            prefix = prefix.add(base);
            var current = share(off, prefix, total);
            net.add(base.subtract(current.subtract(previous)));
            previous = current;
        }
        return net;
    }

    private static BigDecimal share(BigDecimal amount, BigDecimal part, BigDecimal total) {
        return total.signum() == 0 ? Money.zero()
                : amount.multiply(part).divide(total, Money.SCALE, Money.ROUNDING);
    }
}
