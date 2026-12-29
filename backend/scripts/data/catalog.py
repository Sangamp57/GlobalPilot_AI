"""Static catalog of tracked products (HS4), markets and data sources.

This catalog is the single reference used by the acquisition, preprocessing, seeding
and machine-learning scripts. Product and country names/descriptions are editorial
classifications written for GlobalPilot AI; values themselves always come from the
cited public data sources.
"""

from __future__ import annotations

# ---------------------------------------------------------------------------
# Data sources (registry seeded into the `data_sources` table)
# ---------------------------------------------------------------------------
SOURCES = [
    {
        "key": "comtrade",
        "name": "UN Comtrade — International Trade Statistics (public preview API)",
        "organization": "United Nations Statistics Division",
        "url": "https://comtradeapi.un.org/public/v1/preview",
        "license": "UN Comtrade terms of use (free public preview access; attribution required)",
        "description": "Annual imports by reporter country and HS4 product code (partner = World, flow = imports), 2015-2025.",
        "notes": "Public preview endpoint: one period per request, up to 500 records per response, rate limited. Raw responses cached under backend/data/raw/comtrade.",
    },
    {
        "key": "worldbank",
        "name": "World Bank World Development Indicators (API v2)",
        "organization": "World Bank Group",
        "url": "https://api.worldbank.org/v2",
        "license": "CC BY 4.0",
        "description": "Macroeconomic indicators: GDP, GDP per capita, GDP growth, population, inflation, trade openness, internet use, urbanisation, FDI, merchandise trade.",
        "notes": "Country series 2015-2025; latest available observation per indicator is used in scoring.",
    },
    {
        "key": "fx",
        "name": "Reference exchange rates — Frankfurter (ECB) + ExchangeRate-API open access",
        "organization": "Frankfurter / European Central Bank; ExchangeRate-API (open access endpoint)",
        "url": "https://api.frankfurter.app",
        "license": "ECB reference rates (public) / ExchangeRate-API open access terms",
        "description": "Daily reference exchange rates with USD base used for currency conversion in profitability, competitor and supplier analysis. Frankfurter (ECB) is the primary source; currencies not covered by the ECB are filled from ExchangeRate-API open access.",
        "notes": "Snapshot cached in the database so the platform works offline; rates are indicative, not transaction rates.",
    },
]

FX_CURRENCIES = [
    "USD", "CNY", "EUR", "GBP", "JPY", "AUD", "CAD", "BRL", "INR", "MXN",
    "KRW", "SAR", "PLN", "IDR", "SGD", "MYR", "THB", "TRY", "ZAR", "AED",
    "CHF", "SEK", "CZK", "NZD", "PHP", "VND", "NGN", "KES", "CLP", "COP", "PEN", "ARS",
]

# ---------------------------------------------------------------------------
# Products: 20 HS4 categories tracked through the pipeline
# ---------------------------------------------------------------------------
PRODUCTS = [
    {
        "hs_code": "8517", "name_en": "Telephones & Network Equipment", "name_zh": "电话机与网络通信设备",
        "category": "Electronics",
        "description_en": "Smartphones, feature phones, routers, modems and other telecommunication apparatus (HS 8517).",
        "description_zh": "智能手机、功能手机、路由器、调制解调器及其他通信设备（HS 8517）。",
        "unit": "USD", "keywords": ["phone", "smartphone", "router", "network", "telecom", "手机", "路由器", "通信设备"],
    },
    {
        "hs_code": "8471", "name_en": "Computers & Data Processing Units", "name_zh": "计算机与数据处理设备",
        "category": "Electronics",
        "description_en": "Laptops, desktops, servers and automatic data-processing machines and units (HS 8471).",
        "description_zh": "笔记本电脑、台式机、服务器及自动数据处理设备与部件（HS 8471）。",
        "unit": "USD", "keywords": ["laptop", "computer", "notebook", "server", "pc", "电脑", "笔记本", "服务器"],
    },
    {
        "hs_code": "8528", "name_en": "Monitors, Projectors & Televisions", "name_zh": "显示器、投影仪与电视机",
        "category": "Electronics",
        "description_en": "Monitors, projectors and reception apparatus for television, whether or not incorporating radio broadcast receivers (HS 8528).",
        "description_zh": "显示器、投影仪及电视接收设备（HS 8528）。",
        "unit": "USD", "keywords": ["monitor", "tv", "television", "projector", "display", "显示器", "电视", "投影仪"],
    },
    {
        "hs_code": "8518", "name_en": "Headphones, Speakers & Microphones", "name_zh": "耳机、音箱与麦克风",
        "category": "Electronics",
        "description_en": "Microphones, loudspeakers, headphones, earphones and audio-frequency amplifiers (HS 8518).",
        "description_zh": "麦克风、扬声器、耳机、耳塞及音频放大器（HS 8518）。",
        "unit": "USD", "keywords": ["headphones", "earbuds", "speaker", "microphone", "audio", "耳机", "音箱", "蓝牙耳机"],
    },
    {
        "hs_code": "8504", "name_en": "Chargers, Transformers & Power Converters", "name_zh": "充电器、变压器与电源转换器",
        "category": "Electronics",
        "description_en": "Electrical transformers, static converters (e.g. chargers, power banks) and inductors (HS 8504).",
        "description_zh": "变压器、静止式变流器（如充电器、移动电源）及电感器（HS 8504）。",
        "unit": "USD", "keywords": ["charger", "adapter", "power bank", "transformer", "inverter", "充电器", "移动电源", "变压器"],
    },
    {
        "hs_code": "8516", "name_en": "Electric Water Heaters, Hair Dryers & Home Appliances", "name_zh": "电热水器、吹风机与小家电",
        "category": "Home Appliances",
        "description_en": "Electric water heaters, space heaters, hair dryers and other electrothermic domestic appliances (HS 8516).",
        "description_zh": "电热水器、空间加热器、吹风机及其他家用电热器具（HS 8516）。",
        "unit": "USD", "keywords": ["hair dryer", "kettle", "appliance", "heater", "iron", "吹风机", "热水壶", "小家电"],
    },
    {
        "hs_code": "9503", "name_en": "Toys, Puzzles & Scale Models", "name_zh": "玩具、拼图与模型",
        "category": "Toys & Games",
        "description_en": "Tricycles, scooters, dolls, puzzles, construction toys and other toys and scale models (HS 9503).",
        "description_zh": "三轮车、滑板车、玩偶、拼图、积木及其他玩具与模型（HS 9503）。",
        "unit": "USD", "keywords": ["toy", "doll", "puzzle", "building blocks", "rc car", "玩具", "拼图", "积木"],
    },
    {
        "hs_code": "9506", "name_en": "Sports & Fitness Equipment", "name_zh": "运动与健身器材",
        "category": "Sports & Outdoor",
        "description_en": "Articles and equipment for general physical exercise, gymnastics, athletics, swimming and other sports (HS 9506).",
        "description_zh": "一般健身、体操、田径、游泳及其他体育运动用器材（HS 9506）。",
        "unit": "USD", "keywords": ["fitness", "yoga", "dumbbell", "gym", "sports", "健身", "瑜伽", "运动器材"],
    },
    {
        "hs_code": "9504", "name_en": "Video Game Consoles & Machines", "name_zh": "游戏机与游艺设备",
        "category": "Toys & Games",
        "description_en": "Video game consoles and machines, articles for arcade and parlour games, and parts (HS 9504).",
        "description_zh": "视频游戏机、街机及游乐设备与零件（HS 9504）。",
        "unit": "USD", "keywords": ["game console", "gaming", "arcade", "controller", "游戏机", "游戏手柄", "街机"],
    },
    {
        "hs_code": "6109", "name_en": "Knitted T-Shirts & Vests", "name_zh": "针织T恤与背心",
        "category": "Apparel",
        "description_en": "T-shirts, singlets and other vests, knitted or crocheted (HS 6109).",
        "description_zh": "针织或钩编的T恤衫、汗衫及其他背心（HS 6109）。",
        "unit": "USD", "keywords": ["t-shirt", "tee", "vest", "tank top", "apparel", "T恤", "背心", "服装"],
    },
    {
        "hs_code": "6110", "name_en": "Sweaters, Hoodies & Cardigans", "name_zh": "毛衣、卫衣与开衫",
        "category": "Apparel",
        "description_en": "Jerseys, pullovers, cardigans, waistcoats and similar articles, knitted or crocheted (HS 6110).",
        "description_zh": "针织或钩编的套头衫、开襟衫、马甲及类似品（HS 6110）。",
        "unit": "USD", "keywords": ["sweater", "hoodie", "cardigan", "pullover", "knitwear", "毛衣", "卫衣", "针织衫"],
    },
    {
        "hs_code": "6204", "name_en": "Women's Suits, Dresses & Trousers", "name_zh": "女式西装、连衣裙与长裤",
        "category": "Apparel",
        "description_en": "Women's or girls' suits, ensembles, dresses, skirts, trousers and similar woven garments (HS 6204).",
        "description_zh": "女式西装套装、连衣裙、裙子、长裤及类似机织服装（HS 6204）。",
        "unit": "USD", "keywords": ["dress", "women", "trousers", "skirt", "suit", "连衣裙", "女装", "裤子"],
    },
    {
        "hs_code": "6403", "name_en": "Leather Footwear", "name_zh": "皮革鞋靴",
        "category": "Footwear",
        "description_en": "Footwear with outer soles of rubber, plastics or leather and uppers of leather (HS 6403).",
        "description_zh": "橡胶、塑料或皮革外底，皮革鞋面的鞋靴（HS 6403）。",
        "unit": "USD", "keywords": ["shoes", "leather", "boots", "sneakers", "皮鞋", "靴子", "运动鞋"],
    },
    {
        "hs_code": "6404", "name_en": "Textile & Sports Footwear", "name_zh": "纺织面鞋与运动鞋",
        "category": "Footwear",
        "description_en": "Footwear with outer soles of rubber or plastics and uppers of textile materials (HS 6404).",
        "description_zh": "橡胶或塑料外底，纺织材料鞋面的鞋靴（HS 6404）。",
        "unit": "USD", "keywords": ["sneakers", "running shoes", "canvas shoes", "trainers", "运动鞋", "帆布鞋", "球鞋"],
    },
    {
        "hs_code": "4202", "name_en": "Bags, Luggage & Cases", "name_zh": "箱包与手袋",
        "category": "Accessories",
        "description_en": "Trunks, suitcases, handbags, backpacks and similar travel and personal carrying containers (HS 4202).",
        "description_zh": "行李箱、手提包、背包及类似旅行和个人携行容器（HS 4202）。",
        "unit": "USD", "keywords": ["bag", "handbag", "backpack", "luggage", "suitcase", "箱包", "背包", "手提包"],
    },
    {
        "hs_code": "9403", "name_en": "Furniture", "name_zh": "家具",
        "category": "Home & Living",
        "description_en": "Other furniture and parts thereof, including office, kitchen, bedroom and metal furniture (HS 9403).",
        "description_zh": "其他家具及其零件，包括办公、厨房、卧室及金属家具（HS 9403）。",
        "unit": "USD", "keywords": ["furniture", "chair", "desk", "sofa", "shelf", "家具", "椅子", "书桌"],
    },
    {
        "hs_code": "9405", "name_en": "Lamps & Lighting Fixtures", "name_zh": "灯具与照明装置",
        "category": "Home & Living",
        "description_en": "Lamps, lighting fittings, illuminated signs and parts thereof (HS 9405).",
        "description_zh": "灯具、照明装置、发光标志及其零件（HS 9405）。",
        "unit": "USD", "keywords": ["lamp", "led light", "lighting", "chandelier", "lamp", "灯具", "台灯", "LED灯"],
    },
    {
        "hs_code": "3304", "name_en": "Beauty & Skincare Preparations", "name_zh": "美容与护肤化妆品",
        "category": "Beauty",
        "description_en": "Beauty or make-up preparations and preparations for the care of the skin (HS 3304).",
        "description_zh": "美容或化妆用品及护肤用品（HS 3304）。",
        "unit": "USD", "keywords": ["skincare", "makeup", "cosmetics", "beauty", "serum", "护肤品", "化妆品", "美容"],
    },
    {
        "hs_code": "8712", "name_en": "Bicycles & E-Bike Frames", "name_zh": "自行车与电动自行车车架",
        "category": "Sports & Outdoor",
        "description_en": "Bicycles and other cycles (including delivery tricycles), not motorised (HS 8712).",
        "description_zh": "非机动的自行车及其他脚踏车（含载货三轮车）（HS 8712）。",
        "unit": "USD", "keywords": ["bicycle", "bike", "e-bike", "cycling", "cycle", "自行车", "电动自行车", "单车"],
    },
    {
        "hs_code": "3926", "name_en": "Household & Industrial Plastics Articles", "name_zh": "家居与工业塑料制品",
        "category": "Home & Living",
        "description_en": "Other articles of plastics: household goods, storage boxes, kitchenware and industrial plastic articles (HS 3926).",
        "description_zh": "其他塑料制品：家居用品、收纳盒、厨房用具及工业塑料制品（HS 3926）。",
        "unit": "USD", "keywords": ["plastic", "storage box", "household", "container", "塑料制品", "收纳盒", "家居用品"],
    },
]

# ---------------------------------------------------------------------------
# Markets: 40 economies; two Comtrade batches keep each preview response <= 500 rows
# ---------------------------------------------------------------------------
def _c(code, iso2, m49, name_en, name_zh, region, income, capital, lat, lon):
    return {
        "code": code, "iso2": iso2, "comtrade_code": m49, "name_en": name_en, "name_zh": name_zh,
        "region": region, "income_level": income, "capital": capital, "latitude": lat, "longitude": lon,
    }


MARKETS = [
    # ---- Batch A: 18 major markets (18 x 20 = 360 rows per request) ----
    _c("USA", "US", 842, "United States", "美国", "North America", "High income", "Washington, D.C.", 38.8951, -77.0364),
    _c("CHN", "CN", 156, "China", "中国", "East Asia & Pacific", "Upper middle income", "Beijing", 39.9042, 116.4074),
    _c("DEU", "DE", 276, "Germany", "德国", "Europe & Central Asia", "High income", "Berlin", 52.5200, 13.4050),
    _c("JPN", "JP", 392, "Japan", "日本", "East Asia & Pacific", "High income", "Tokyo", 35.6762, 139.6503),
    _c("GBR", "GB", 826, "United Kingdom", "英国", "Europe & Central Asia", "High income", "London", 51.5074, -0.1278),
    _c("FRA", "FR", 251, "France", "法国", "Europe & Central Asia", "High income", "Paris", 48.8566, 2.3522),
    _c("CAN", "CA", 124, "Canada", "加拿大", "North America", "High income", "Ottawa", 45.4215, -75.6972),
    _c("AUS", "AU", 36, "Australia", "澳大利亚", "East Asia & Pacific", "High income", "Canberra", -35.2809, 149.1300),
    _c("BRA", "BR", 76, "Brazil", "巴西", "Latin America & Caribbean", "Upper middle income", "Brasilia", -15.7939, -47.8828),
    _c("IND", "IN", 699, "India", "印度", "South Asia", "Lower middle income", "New Delhi", 28.6139, 77.2090),
    _c("MEX", "MX", 484, "Mexico", "墨西哥", "Latin America & Caribbean", "Upper middle income", "Mexico City", 19.4326, -99.1332),
    _c("NLD", "NL", 528, "Netherlands", "荷兰", "Europe & Central Asia", "High income", "Amsterdam", 52.3676, 4.9041),
    _c("ESP", "ES", 724, "Spain", "西班牙", "Europe & Central Asia", "High income", "Madrid", 40.4168, -3.7038),
    _c("ITA", "IT", 380, "Italy", "意大利", "Europe & Central Asia", "High income", "Rome", 41.9028, 12.4964),
    _c("KOR", "KR", 410, "South Korea", "韩国", "East Asia & Pacific", "High income", "Seoul", 37.5665, 126.9780),
    _c("SAU", "SA", 682, "Saudi Arabia", "沙特阿拉伯", "Middle East & North Africa", "High income", "Riyadh", 24.7136, 46.6753),
    _c("POL", "PL", 616, "Poland", "波兰", "Europe & Central Asia", "High income", "Warsaw", 52.2297, 21.0122),
    _c("IDN", "ID", 360, "Indonesia", "印度尼西亚", "East Asia & Pacific", "Upper middle income", "Jakarta", -6.2088, 106.8456),
    # ---- Batch B: 22 additional markets (22 x 20 = 440 rows per request) ----
    _c("SGP", "SG", 702, "Singapore", "新加坡", "East Asia & Pacific", "High income", "Singapore", 1.3521, 103.8198),
    _c("MYS", "MY", 458, "Malaysia", "马来西亚", "East Asia & Pacific", "Upper middle income", "Kuala Lumpur", 3.1390, 101.6869),
    _c("VNM", "VN", 704, "Vietnam", "越南", "East Asia & Pacific", "Lower middle income", "Hanoi", 21.0278, 105.8342),
    _c("PHL", "PH", 608, "Philippines", "菲律宾", "East Asia & Pacific", "Lower middle income", "Manila", 14.5995, 120.9842),
    _c("THA", "TH", 764, "Thailand", "泰国", "East Asia & Pacific", "Upper middle income", "Bangkok", 13.7563, 100.5018),
    _c("TUR", "TR", 792, "Turkey", "土耳其", "Europe & Central Asia", "Upper middle income", "Ankara", 39.9334, 32.8597),
    _c("ZAF", "ZA", 710, "South Africa", "南非", "Sub-Saharan Africa", "Upper middle income", "Pretoria", -25.7479, 28.2293),
    _c("ARE", "AE", 784, "United Arab Emirates", "阿联酋", "Middle East & North Africa", "High income", "Abu Dhabi", 24.4539, 54.3773),
    _c("CHL", "CL", 152, "Chile", "智利", "Latin America & Caribbean", "High income", "Santiago", -33.4489, -70.6693),
    _c("COL", "CO", 170, "Colombia", "哥伦比亚", "Latin America & Caribbean", "Upper middle income", "Bogota", 4.7110, -74.0721),
    _c("PER", "PE", 604, "Peru", "秘鲁", "Latin America & Caribbean", "Upper middle income", "Lima", -12.0464, -77.0428),
    _c("KEN", "KE", 404, "Kenya", "肯尼亚", "Sub-Saharan Africa", "Lower middle income", "Nairobi", -1.2921, 36.8219),
    _c("NGA", "NG", 566, "Nigeria", "尼日利亚", "Sub-Saharan Africa", "Lower middle income", "Abuja", 9.0765, 7.3986),
    _c("ARG", "AR", 32, "Argentina", "阿根廷", "Latin America & Caribbean", "Upper middle income", "Buenos Aires", -34.6037, -58.3816),
    _c("CZE", "CZ", 203, "Czechia", "捷克", "Europe & Central Asia", "High income", "Prague", 50.0755, 14.4378),
    _c("PRT", "PT", 620, "Portugal", "葡萄牙", "Europe & Central Asia", "High income", "Lisbon", 38.7223, -9.1393),
    _c("SWE", "SE", 752, "Sweden", "瑞典", "Europe & Central Asia", "High income", "Stockholm", 59.3293, 18.0686),
    _c("BEL", "BE", 56, "Belgium", "比利时", "Europe & Central Asia", "High income", "Brussels", 50.8503, 4.3517),
    _c("CHE", "CH", 757, "Switzerland", "瑞士", "Europe & Central Asia", "High income", "Bern", 46.9480, 7.4474),
    _c("AUT", "AT", 40, "Austria", "奥地利", "Europe & Central Asia", "High income", "Vienna", 48.2082, 16.3738),
    _c("IRL", "IE", 372, "Ireland", "爱尔兰", "Europe & Central Asia", "High income", "Dublin", 53.3498, -6.2603),
    _c("NZL", "NZ", 554, "New Zealand", "新西兰", "East Asia & Pacific", "High income", "Wellington", -41.2866, 174.7756),
]

COMTRADE_BATCH_A = [m["comtrade_code"] for m in MARKETS[:18]]
COMTRADE_BATCH_B = [m["comtrade_code"] for m in MARKETS[18:]]

YEARS = list(range(2015, 2026))

# ---------------------------------------------------------------------------
# World Bank indicators
# ---------------------------------------------------------------------------
INDICATORS = {
    "NY.GDP.MKTP.CD": "GDP (current US$)",
    "NY.GDP.PCAP.CD": "GDP per capita (current US$)",
    "NY.GDP.MKTP.KD.ZG": "GDP growth (annual %)",
    "SP.POP.TOTL": "Population, total",
    "FP.CPI.TOTL.ZG": "Inflation, consumer prices (annual %)",
    "NE.IMP.GNFS.ZS": "Imports of goods and services (% of GDP)",
    "NE.EXP.GNFS.ZS": "Exports of goods and services (% of GDP)",
    "IT.NET.USER.ZS": "Individuals using the Internet (% of population)",
    "SP.URB.TOTL.IN.ZS": "Urban population (% of total population)",
    "TG.VAL.TOTL.GD.ZS": "Trade (% of GDP)",
    "BX.KLT.DINV.WD.GD.ZS": "Foreign direct investment, net inflows (% of GDP)",
    "TM.VAL.MRCH.CD.WT": "Merchandise imports (current US$)",
    "TX.VAL.MRCH.CD.WT": "Merchandise exports (current US$)",
}


def product_by_hs(hs_code: str) -> dict | None:
    for p in PRODUCTS:
        if p["hs_code"] == hs_code:
            return p
    return None


def market_by_code(code: str) -> dict | None:
    for m in MARKETS:
        if m["code"] == code.upper():
            return m
    return None
