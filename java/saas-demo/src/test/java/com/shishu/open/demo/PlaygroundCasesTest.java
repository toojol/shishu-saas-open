package com.shishu.open.demo;

import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.assertEquals;

class PlaygroundCasesTest {
    @Test
    void allCartsUseTheCheaperItemOfEachDescendingPairRegardlessOfScanOrder() {
        for (int a = 0; a <= 3; a++) {
            for (int b = 0; b <= 3; b++) {
                var prices = PlaygroundCases.calculate(a, b, false);
                assertEquals(prices, PlaygroundCases.calculate(a, b, true));
                int original = 800 * a + 600 * b;
                int drinkDeals = a / 2;
                int biscuitDeals = (a + b) / 2 - drinkDeals;
                assertEquals(original, prices.get("regular"));
                assertEquals(original - drinkDeals * 400 - biscuitDeals * 300, prices.get("half"));
                assertEquals(original - drinkDeals * 700 - biscuitDeals * 500, prices.get("fixed"));
            }
        }
    }

    @Test
    void checkedInPricesAreCurrent() throws IOException {
        Path script = Path.of("../../playground/cases.js");
        assertEquals(PlaygroundCases.render(), Files.readString(script).replace("\r\n", "\n"),
                "促销样例已过期，请按 README 重新生成 cases.js");
    }
}
