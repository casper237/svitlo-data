# svitlo-data

Графік погодинних відключень для Київської області з сайту ДТЕК Київські регіональні електромережі.

Кожні 10 хвилин GitHub Actions відкриває сторінку dtek-krem.com.ua/ua/shutdowns у браузері, бере з неї графік усіх черг і кладе його у гілку `data`:

https://raw.githubusercontent.com/casper237/svitlo-data/data/kyiv-region.json

Формат: `fact` як на сайті ДТЕК (`fact.data[початок дня][GPV1.1][година 1..24]`, значення `yes`, `no`, `first`, `second`, `maybe`, `mfirst`, `msecond`), `checked` час перевірки.
