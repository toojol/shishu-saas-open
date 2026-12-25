package com.shishu.open.promo;

import com.shishu.open.promo.RefundPlan.Item;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class RefundPlanTest {
    @Test
    void twoDiscountsAndThreeReturnsCloseToTheCent() {
        var plan = new RefundPlan(List.of(
                new Item("33.33", 1), new Item("33.33", 1), new Item("33.34", 1)), "10", "5");
        assertEquals(new BigDecimal("85.00"), plan.remaining());
        assertEquals(new BigDecimal("3.34"), plan.lines().get(1).discount());
        assertEquals(new BigDecimal("1.66"), plan.lines().get(1).voucher());
        assertEquals(new BigDecimal("28.34"), plan.refund(0, 0, 1));
        assertEquals(new BigDecimal("28.33"), plan.refund(1, 0, 0));
        assertEquals(new BigDecimal("28.33"), plan.refund(0, 1, 0));
        assertEquals(new BigDecimal("0.00"), plan.remaining());
        assertThrows(IllegalArgumentException.class, () -> plan.refund(1, 0, 0));
    }

    @Test
    void splittingAndMergingReturnsHaveTheSameTotal() {
        var items = List.of(new Item("10", 3));
        var plan = new RefundPlan(items, "1", "0");
        assertEquals(new BigDecimal("9.67"), plan.refund(1));
        assertEquals(new BigDecimal("9.66"), plan.refund(1));
        assertEquals(new BigDecimal("9.67"), plan.refund(1));
        var merged = new RefundPlan(items, "1", "0");
        assertEquals(new BigDecimal("19.33"), merged.refund(2));
        assertEquals(new BigDecimal("9.67"), merged.refund(1));
    }

    @Test
    void rejectedRequestNeverCommitsEarlierLines() {
        var items = List.of(new Item("1", 1), new Item("2", 2));
        var plan = new RefundPlan(items, "1", "0");
        assertThrows(IllegalArgumentException.class, () -> plan.refund(1, 3));
        assertThrows(IllegalArgumentException.class, () -> plan.refund(0, 0));
        assertThrows(IllegalArgumentException.class, () -> plan.refund(-1, 1));
        assertThrows(IllegalArgumentException.class, () -> plan.refund(1));
        assertEquals(new BigDecimal("4.00"), plan.refund(1, 2));
        assertThrows(IllegalArgumentException.class, () -> new RefundPlan(items, "2", "3.01"));
        assertThrows(IllegalArgumentException.class, () -> new RefundPlan(items, "-1", "0"));
        assertThrows(IllegalArgumentException.class, () -> new Item("1", 0));
    }

    @Test
    void zeroPaidAndOneCentLinesNeverGoNegative() {
        var items = List.of(new Item("0", 1), new Item("0.01", 2), new Item("0.01", 1));
        for (int off = 0; off <= 3; off++) {
            for (int coupon = 0; coupon <= 3 - off; coupon++) {
                var plan = new RefundPlan(items, "0.0" + off, "0.0" + coupon);
                var total = plan.remaining();
                for (var line : plan.lines()) {
                    assertEquals(line.gross(), line.discount().add(line.voucher()).add(line.paid()));
                    assertTrue(line.paid().signum() >= 0);
                }
                var refunded = plan.refund(0, 1, 1).add(plan.refund(1, 1, 0));
                assertEquals(total, refunded);
                assertEquals(new BigDecimal("0.00"), plan.remaining());
            }
        }
    }
}
