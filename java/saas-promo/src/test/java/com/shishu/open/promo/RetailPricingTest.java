package com.shishu.open.promo;

import com.shishu.open.promo.RetailPricing.Promotion;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

class RetailPricingTest {
    @Test
    void readmeExample() {
        var result = RetailPricing.cart()
                .add("青柚气泡水", "8.00", 1)
                .add("海盐苏打饼", "6.00", 1)
                .promotion(Promotion.everySecondFor("1.00"))
                .calculate();
        assertEquals(new BigDecimal("14.00"), result.subtotal());
        assertEquals(new BigDecimal("5.00"), result.discount());
        assertEquals(new BigDecimal("9.00"), result.payable());
    }

    @Test
    void repricingDoesNotStackOrChangeEarlierQuotes() {
        var cart = RetailPricing.cart().add("A", "8", 1).add("B", "6", 1);
        var original = cart.calculate();
        var half = cart.promotion(Promotion.everySecondHalfOff()).calculate();
        var fixed = cart.promotion(Promotion.everySecondFor("1")).calculate();
        var third = cart.add("A", "8", 1).calculate();
        assertEquals(new BigDecimal("14.00"), original.payable());
        assertEquals(new BigDecimal("11.00"), half.payable());
        assertEquals(new BigDecimal("9.00"), fixed.payable());
        assertEquals(new BigDecimal("15.00"), third.payable());
    }

    @Test
    void halfOffRoundsDiscountAndFixedPriceNeverRaisesThePrice() {
        var cart = RetailPricing.cart().add("A", "0.03", 2);
        assertEquals(new BigDecimal("0.02"), cart.promotion(Promotion.everySecondHalfOff()).calculate().discount());
        assertEquals(new BigDecimal("0.06"), cart.promotion(Promotion.everySecondFor("1")).calculate().payable());
        assertEquals(new BigDecimal("0.03"), cart.promotion(Promotion.everySecondFor("0")).calculate().payable());
    }

    @Test
    void sameSkuOffersCombineOnlyMatchingPricesAndEligibleUnits() {
        var cart = RetailPricing.cart().add("A", "8", 2).add("A", "8.00", 1)
                .add("A", "7", 2).add("B", "8", 2).add("A", "8", 3, false);
        assertEquals(new BigDecimal("8.00"), cart.promotion(Promotion.buyTwoGetOne()).calculate().discount());
        assertEquals(new BigDecimal("4.00"), cart.promotion(Promotion.bundle(3, "20")).calculate().discount());
        assertEquals(new BigDecimal("0.00"), cart.promotion(Promotion.bundle(2, "30")).calculate().discount());
        assertThrows(IllegalArgumentException.class, () -> Promotion.bundle(1, "3"));
    }

    @Test
    void nthAndMemberRulesIgnoreExcludedItemsButStillChargeForThem() {
        var cart = RetailPricing.cart().add("A", "8", 1).add("B", "6", 2).add("C", "12", 1, false);
        cart.promotion(Promotion.everyNthFor(3, "1").membersOnly());
        assertEquals(new BigDecimal("32.00"), cart.calculate().payable());
        assertEquals(new BigDecimal("27.00"), cart.member(true).calculate().payable());
        assertEquals(new BigDecimal("32.00"), cart.promotion(Promotion.spendAndSave("20.01", "5")).calculate().payable());
        cart.promotion(Promotion.spendAndSave("20", "50").membersOnly());
        assertEquals(new BigDecimal("12.00"), cart.calculate().payable());
        assertEquals(new BigDecimal("32.00"), cart.member(false).calculate().payable());
        assertThrows(IllegalArgumentException.class, () -> Promotion.everyNthFor(1, "2"));
        assertThrows(IllegalArgumentException.class, () -> Promotion.spendAndSave("0", "2"));
    }

    @Test
    void rejectsInvalidLinesAndExcessiveQuantitiesWithoutChangingCart() {
        var cart = RetailPricing.cart().add("A", "2", 1);
        assertThrows(IllegalArgumentException.class, () -> cart.add(" ", "2", 1));
        assertThrows(IllegalArgumentException.class, () -> cart.add("A", "2.005", 1));
        assertThrows(IllegalArgumentException.class, () -> Promotion.everySecondFor("-1"));
        assertThrows(IllegalArgumentException.class, () -> cart.add("A", "1", 0));
        assertThrows(IllegalArgumentException.class, () -> cart.add("B", "1", 10_000));
        assertEquals(new BigDecimal("2.00"), cart.calculate().payable());
    }
}
