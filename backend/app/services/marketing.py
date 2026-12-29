"""Localized marketing copy generator: deterministic offline templates (6 languages) + optional LLM enhancement."""

from __future__ import annotations

from typing import Any

from sqlalchemy.orm import Session

from app.models import Country, Product
from app.services.llm import chat_json, llm_available, runtime_llm_config
from app.services.serializers import now_iso

LANGUAGES = {"en": "English", "zh": "简体中文", "es": "Español", "fr": "Français", "de": "Deutsch", "ar": "العربية"}
CHANNELS = {"marketplace": "Marketplace listing", "social": "Social media", "search": "Search ads", "email": "Email campaign"}
TONES = {"professional": "Professional", "friendly": "Friendly", "premium": "Premium"}
CHANNEL_LABEL = {
    "en": {"marketplace": "marketplace listing", "social": "social media", "search": "search ads", "email": "email campaign"},
    "zh": {"marketplace": "电商平台详情页", "social": "社交媒体", "search": "搜索广告", "email": "邮件营销"},
    "es": {"marketplace": "ficha de marketplace", "social": "redes sociales", "search": "anuncios de búsqueda", "email": "campaña de email"},
    "fr": {"marketplace": "fiche marketplace", "social": "réseaux sociaux", "search": "annonces search", "email": "campagne e-mail"},
    "de": {"marketplace": "Marktplatz-Listing", "social": "Social Media", "search": "Suchanzeigen", "email": "E-Mail-Kampagne"},
    "ar": {"marketplace": "صفحة المتجر الإلكتروني", "social": "وسائل التواصل الاجتماعي", "search": "إعلانات البحث", "email": "حملة بريد إلكتروني"},
}
TONE_ADJ = {
    "en": {"professional": "Reliable quality, clearly presented", "friendly": "Made for everyday life", "premium": "Elevated design for discerning buyers"},
    "zh": {"professional": "品质可靠，信息清晰", "friendly": "贴近日常生活的实用之选", "premium": "为品质买家打造的精致之选"},
    "es": {"professional": "Calidad fiable, presentada con claridad", "friendly": "Pensado para el día a día", "premium": "Diseño elevado para compradores exigentes"},
    "fr": {"professional": "Qualité fiable, présentée clairement", "friendly": "Pensé pour le quotidien", "premium": "Un design soigné pour les acheteurs exigeants"},
    "de": {"professional": "Zuverlässige Qualität, klar präsentiert", "friendly": "Für den Alltag gemacht", "premium": "Anspruchsvolles Design für anspruchsvolle Käufer"},
    "ar": {"professional": "جودة موثوقة وعرض واضح", "friendly": "مصمم للحياة اليومية", "premium": "تصميم راقٍ للمشترين المميزين"},
}

# Per-language template bank. Placeholders: {product} {market} {category} {kw1} {kw2} {kw3} {feature} {adj} {channel} {desc}
T: dict[str, dict[str, Any]] = {
    "en": {
        "title": "{product} – {adj} | {category} for {market}",
        "bullets": [
            "{product} in the {category} category — built around {kw1}, {kw2} and {kw3}.",
            "Catalog summary: {desc}",
            "Key feature: {feature}",
            "A practical option for shoppers in {market} comparing {category} products online.",
            "Before publishing: confirm specifications, package contents, warranty and delivery times from verified supplier documents.",
        ],
        "desc": "Discover the {product} for {market}. This {category} item focuses on {kw1}, {kw2} and {kw3}. {adj}. Review the specifications and supplier documentation before ordering, and adapt this draft to your final product details.",
        "seo_static": ["buy online", "online shopping", "gift idea", "new arrival", "quality product", "home delivery"],
        "headlines": ["{product} — {adj}", "Shop {product} Online", "{product} for {market} Shoppers", "Explore {product} | {category}", "Your {product} Guide — {channel}"],
        "ad_descriptions": [
            "{product} for online shoppers in {market}. Compare specifications and order with confidence.",
            "Looking for {kw1}? Explore the {product} in the {category} range.",
            "{adj}. See the full {product} details and add it to your shortlist today.",
        ],
        "campaigns": [
            ("Search capture", "search", "Drive qualified traffic", "Run search ads on {kw1} and {kw2} terms, pointing to the {channel} with the {product} listing."),
            ("Category discovery", "social", "Build awareness", "Publish short demo clips showing {product} in real use for {market} shoppers, linking to the listing."),
            ("Remarketing reminder", "email", "Recover interested visitors", "Send a two-step email sequence highlighting {kw1} and answering common pre-purchase questions about {product}."),
        ],
        "hashtags": ["#{tag1}", "#{tag2}", "#{tag3}", "#{tag4}", "#onlineshopping", "#{market_tag}", "#{tag5}", "#{tag6}"],
        "notes": ["English copy generated from catalog facts and your selected features.", "No sales figures, rankings, certifications or prices are claimed — review before publishing."],
    },
    "zh": {
        "title": "【{market}专供】{product} – {adj} | {category}",
        "bullets": [
            "{product}属于{category}品类，围绕{kw1}、{kw2}、{kw3}等卖点打造。",
            "商品简介：{desc}",
            "核心卖点：{feature}",
            "适合在{market}电商平台选购{category}类商品的消费者。",
            "上架前请依据已核实的供应商文件确认规格、包装清单、保修和配送时效。",
        ],
        "desc": "{product}专为{market}市场打造。本款{category}产品聚焦{kw1}、{kw2}与{kw3}。{adj}。下单前请核对产品规格与供应商资料，并根据最终产品信息完善本段文案。",
        "seo_static": ["网购", "在线购物", "礼物推荐", "新品上架", "品质好物", "送货上门", "跨境好物"],
        "headlines": ["{product}｜{adj}", "在线选购{product}", "{market}买家关注的{product}", "探索{product}·{category}", "{product}选购指南·{channel}"],
        "ad_descriptions": [
            "{product}，面向{market}消费者的{category}之选。对比规格，放心下单。",
            "正在寻找{kw1}？了解{category}品类中的{product}。",
            "{adj}。查看{product}完整信息，加入你的选购清单。",
        ],
        "campaigns": [
            ("搜索词拦截", "search", "获取精准搜索流量", "围绕{kw1}、{kw2}等关键词投放搜索广告，落地页使用{channel}形式的{product}详情页。"),
            ("品类种草", "social", "提升品牌认知", "在社交平台发布{product}的真实使用短视频，面向{market}用户并引导至商品页。"),
            ("购物车召回", "email", "挽回犹豫买家", "发送两步邮件：第一步突出{kw1}卖点，第二步解答关于{product}的常见购买疑问。"),
        ],
        "hashtags": ["#{tag1}", "#{tag2}", "#{tag3}", "#{tag4}", "#好物推荐", "#{market_tag}", "#{tag5}", "#{tag6}"],
        "notes": ["中文文案根据产品目录信息与所选卖点自动生成。", "文案不包含销量、排名、认证或价格承诺，发布前请人工审核。"],
    },
    "es": {
        "title": "{product} – {adj} | {category} para {market}",
        "bullets": [
            "{product} de la categoría {category}, centrado en {kw1}, {kw2} y {kw3}.",
            "Resumen del catálogo: {desc}",
            "Característica destacada: {feature}",
            "Una opción práctica para compradores de {market} que comparan productos de {category} en línea.",
            "Antes de publicar: confirme especificaciones, contenido del paquete, garantía y plazos de entrega con documentos verificados del proveedor.",
        ],
        "desc": "Descubra {product} para {market}. Este artículo de {category} se centra en {kw1}, {kw2} y {kw3}. {adj}. Revise las especificaciones y la documentación del proveedor antes de comprar y adapte este borrador a los datos finales del producto.",
        "seo_static": ["comprar en línea", "compras online", "idea de regalo", "novedad", "producto de calidad", "entrega a domicilio"],
        "headlines": ["{product} — {adj}", "Compre {product} en línea", "{product} para compradores de {market}", "Descubra {product} | {category}", "Guía de {product} — {channel}"],
        "ad_descriptions": [
            "{product} para compradores en línea de {market}. Compare especificaciones y compre con confianza.",
            "¿Busca {kw1}? Conozca {product} dentro de la gama de {category}.",
            "{adj}. Consulte todos los detalles de {product} y añádalo a su lista hoy.",
        ],
        "campaigns": [
            ("Captación en búsqueda", "search", "Atraer tráfico cualificado", "Anuncios de búsqueda para términos como {kw1} y {kw2} que dirijan a la ficha de {product} en {channel}."),
            ("Descubrimiento de categoría", "social", "Generar notoriedad", "Publique vídeos breves de {product} en uso real para compradores de {market} con enlace a la ficha."),
            ("Recordatorio de remarketing", "email", "Recuperar visitantes interesados", "Secuencia de dos correos que destaque {kw1} y responda preguntas frecuentes sobre {product}."),
        ],
        "hashtags": ["#{tag1}", "#{tag2}", "#{tag3}", "#{tag4}", "#comprasonline", "#{market_tag}", "#{tag5}", "#{tag6}"],
        "notes": ["Texto en español generado a partir de los datos del catálogo y las características seleccionadas.", "No se afirman ventas, rankings, certificaciones ni precios: revise antes de publicar."],
    },
    "fr": {
        "title": "{product} – {adj} | {category} pour {market}",
        "bullets": [
            "{product} de la catégorie {category}, axé sur {kw1}, {kw2} et {kw3}.",
            "Résumé du catalogue : {desc}",
            "Caractéristique clé : {feature}",
            "Une option pratique pour les acheteurs de {market} qui comparent des produits {category} en ligne.",
            "Avant publication : vérifiez les spécifications, le contenu du colis, la garantie et les délais de livraison à partir de documents fournisseurs vérifiés.",
        ],
        "desc": "Découvrez {product} pour {market}. Cet article de la catégorie {category} met l'accent sur {kw1}, {kw2} et {kw3}. {adj}. Vérifiez les spécifications et la documentation fournisseur avant de commander, puis adaptez ce brouillon à vos informations produit définitives.",
        "seo_static": ["acheter en ligne", "achats en ligne", "idée cadeau", "nouveauté", "produit de qualité", "livraison à domicile"],
        "headlines": ["{product} — {adj}", "Achetez {product} en ligne", "{product} pour les acheteurs de {market}", "Découvrir {product} | {category}", "Guide {product} — {channel}"],
        "ad_descriptions": [
            "{product} pour les acheteurs en ligne de {market}. Comparez les spécifications et commandez sereinement.",
            "Vous cherchez {kw1} ? Découvrez {product} dans la gamme {category}.",
            "{adj}. Consultez tous les détails de {product} et ajoutez-le à votre sélection dès aujourd'hui.",
        ],
        "campaigns": [
            ("Captation search", "search", "Attirer un trafic qualifié", "Diffusez des annonces search sur les termes {kw1} et {kw2} vers la fiche {product} au format {channel}."),
            ("Découverte de catégorie", "social", "Développer la notoriété", "Publiez de courtes vidéos de {product} en situation réelle pour les acheteurs de {market}, avec un lien vers la fiche."),
            ("Relance remarketing", "email", "Récupérer les visiteurs intéressés", "Séquence de deux e-mails mettant en avant {kw1} et répondant aux questions fréquentes sur {product}."),
        ],
        "hashtags": ["#{tag1}", "#{tag2}", "#{tag3}", "#{tag4}", "#achatenligne", "#{market_tag}", "#{tag5}", "#{tag6}"],
        "notes": ["Texte français généré à partir des données du catalogue et des caractéristiques sélectionnées.", "Aucune vente, aucun classement, aucune certification ni prix n'est affirmé — à relire avant publication."],
    },
    "de": {
        "title": "{product} – {adj} | {category} für {market}",
        "bullets": [
            "{product} aus der Kategorie {category} – mit Fokus auf {kw1}, {kw2} und {kw3}.",
            "Katalogzusammenfassung: {desc}",
            "Wichtigstes Merkmal: {feature}",
            "Eine praktische Option für Käufer in {market}, die {category}-Produkte online vergleichen.",
            "Vor der Veröffentlichung: Spezifikationen, Lieferumfang, Garantie und Lieferzeiten anhand verifizierter Lieferantendokumente bestätigen.",
        ],
        "desc": "Entdecken Sie {product} für {market}. Dieser Artikel aus der Kategorie {category} setzt auf {kw1}, {kw2} und {kw3}. {adj}. Prüfen Sie vor der Bestellung die Spezifikationen und Lieferantenunterlagen und passen Sie diesen Entwurf an Ihre finalen Produktdaten an.",
        "seo_static": ["online kaufen", "online shopping", "geschenkidee", "neuheit", "qualitätsprodukt", "lieferung nach hause"],
        "headlines": ["{product} — {adj}", "{product} online kaufen", "{product} für Käufer in {market}", "{product} entdecken | {category}", "Ihr {product}-Ratgeber — {channel}"],
        "ad_descriptions": [
            "{product} für Online-Käufer in {market}. Vergleichen Sie Spezifikationen und bestellen Sie mit Vertrauen.",
            "Sie suchen {kw1}? Entdecken Sie {product} aus dem Sortiment {category}.",
            "{adj}. Alle Details zu {product} ansehen und heute auf die Merkliste setzen.",
        ],
        "campaigns": [
            ("Suchintention bedienen", "search", "Qualifizierten Traffic gewinnen", "Suchanzeigen auf Begriffe wie {kw1} und {kw2} schalten, die auf das {product}-Listing im Format {channel} führen."),
            ("Kategorie-Entdeckung", "social", "Bekanntheit aufbauen", "Kurze Anwendungsvideos von {product} für Käufer in {market} veröffentlichen und auf das Listing verlinken."),
            ("Remarketing-Erinnerung", "email", "Interessierte Besucher zurückgewinnen", "Zweistufige E-Mail-Sequenz, die {kw1} hervorhebt und häufige Fragen zu {product} beantwortet."),
        ],
        "hashtags": ["#{tag1}", "#{tag2}", "#{tag3}", "#{tag4}", "#onlinekaufen", "#{market_tag}", "#{tag5}", "#{tag6}"],
        "notes": ["Deutscher Text aus Katalogdaten und den ausgewählten Merkmalen generiert.", "Es werden keine Verkaufszahlen, Rankings, Zertifizierungen oder Preise behauptet — vor Veröffentlichung prüfen."],
    },
    "ar": {
        "title": "{product} – {adj} | {category} لسوق {market}",
        "bullets": [
            "{product} من فئة {category} ويركز على {kw1} و{kw2} و{kw3}.",
            "ملخص الكتالوج: {desc}",
            "أبرز ميزة: {feature}",
            "خيار عملي للمتسوقين في {market} الذين يقارنون منتجات {category} عبر الإنترنت.",
            "قبل النشر: تأكد من المواصفات ومحتويات العبوة والضمان ومواعيد التسليم من مستندات المورد الموثقة.",
        ],
        "desc": "اكتشف {product} لسوق {market}. يركز هذا المنتج من فئة {category} على {kw1} و{kw2} و{kw3}. {adj}. راجع المواصفات ومستندات المورد قبل الطلب، وعدّل هذه المسودة وفق بيانات المنتج النهائية.",
        "seo_static": ["الشراء عبر الإنترنت", "التسوق الإلكتروني", "فكرة هدية", "وصل حديثاً", "منتج عالي الجودة", "توصيل للمنزل"],
        "headlines": ["{product} — {adj}", "تسوق {product} عبر الإنترنت", "{product} للمتسوقين في {market}", "اكتشف {product} | {category}", "دليلك لـ {product} — {channel}"],
        "ad_descriptions": [
            "{product} للمتسوقين عبر الإنترنت في {market}. قارن المواصفات واطلب بثقة.",
            "هل تبحث عن {kw1}؟ تعرّف على {product} ضمن مجموعة {category}.",
            "{adj}. اطّلع على تفاصيل {product} الكاملة وأضفه إلى قائمتك اليوم.",
        ],
        "campaigns": [
            ("استهداف البحث", "search", "جذب زيارات مؤهلة", "أطلق إعلانات بحث على كلمات مثل {kw1} و{kw2} مع توجيهها إلى صفحة {product} بصيغة {channel}."),
            ("اكتشاف الفئة", "social", "بناء الوعي بالعلامة", "انشر مقاطع قصيرة تُظهر {product} أثناء الاستخدام الحقيقي لمتسوقي {market} مع رابط المنتج."),
            ("تذكير إعادة الاستهداف", "email", "استعادة الزوار المهتمين", "أرسل سلسلة من رسالتين بريديتين تسلطان الضوء على {kw1} وتجيبان عن الأسئلة الشائعة حول {product}."),
        ],
        "hashtags": ["#{tag1}", "#{tag2}", "#{tag3}", "#{tag4}", "#التسوق_الالكتروني", "#{market_tag}", "#{tag5}", "#{tag6}"],
        "notes": ["نص عربي مُولَّد من بيانات الكتالوج والمزايا المختارة.", "لا يتضمن النص أي ادعاءات بمبيعات أو ترتيب أو شهادات أو أسعار — يُرجى المراجعة قبل النشر.", "تنسيق النص من اليمين إلى اليسار (RTL)."],
    },
}
# Arabic bullets use fully localized labels instead of the English catalog sentence where possible.
COMMON_DISCLAIMER = (
    "Draft marketing copy generated from GlobalPilot AI catalog data and your selected features. "
    "It contains no sales, ranking, certification, price or performance claims — review and adapt it before publishing."
)

SYSTEM_PROMPT = (
    "You are a bilingual cross-border e-commerce copywriter. You write localized product listings strictly from the facts provided. "
    "Never invent specifications, certifications, awards, prices, discounts, sales figures, rankings, reviews or performance claims. "
    "If information is not provided, omit it or write a neutral phrase. Return ONLY a JSON object."
)


def _tpl(text: str, values: dict[str, str]) -> str:
    try:
        return text.format(**values)
    except Exception:
        return text


def _safe_tags(keywords: list[str], product: Product) -> list[str]:
    tags = []
    for kw in list(keywords) + [product.category, product.name_en]:
        t = "".join(ch for ch in str(kw).lower() if ch.isalnum())
        if t and t not in tags:
            tags.append(t)
        if len(tags) >= 6:
            break
    while len(tags) < 6:
        tags.append("product")
    return tags


def _loc_names(language: str, product: Product, market: Country) -> tuple[str, str, str]:
    if language == "zh":
        return product.name_zh, market.name_zh, product.description_zh
    return product.name_en, market.name_en, product.description_en


def build_offline_listing(product: Product, market: Country, language: str, channel: str, tone: str, features: list[str]) -> dict[str, Any]:
    lang = language if language in T else "en"
    bank = T[lang]
    pname, mname, desc = _loc_names(lang, product, market)
    keywords = [k for k in (product.keywords or []) if k][:4] or [product.category, "product"]
    kws = (keywords + [product.category, product.name_en, product.category])[:3]
    feat = features[0] if features else (keywords[0] if keywords else product.category)
    adj = TONE_ADJ[lang][tone]
    values = {
        "product": pname, "market": mname, "category": product.category, "desc": desc, "adj": adj,
        "kw1": kws[0], "kw2": kws[1] if len(kws) > 1 else kws[0], "kw3": kws[2] if len(kws) > 2 else kws[0],
        "feature": feat, "channel": CHANNEL_LABEL[lang][channel],
    }
    tags = _safe_tags(keywords, product)
    market_tag = "".join(ch for ch in market.name_en.lower() if ch.isalnum())
    tag_values = {**values, **{f"tag{i + 1}": tags[i] for i in range(6)}, "market_tag": market_tag}

    title = _tpl(bank["title"], values)
    bullet_tpls = bank["bullets"]
    bullets: list[str] = []
    # feature bullets come first (user-provided features, then catalog-derived)
    for i, b in enumerate(bullet_tpls):
        if i == 2 and features:
            for f in features[:3]:
                bullets.append(_tpl(b, {**values, "feature": f}))
            continue
        bullets.append(_tpl(b, values))
    bullets = bullets[:6]

    seo: list[str] = []
    for cand in [pname, f"{pname} {mname}", *keywords, product.category, f"{product.category} {mname}", *bank["seo_static"]]:
        c = str(cand).strip()
        if c and c.lower() not in {s.lower() for s in seo}:
            seo.append(c)
    seo = seo[:14]

    headlines = [_tpl(h, values) for h in bank["headlines"]]
    ad_desc = [_tpl(a, values) for a in bank["ad_descriptions"]]
    campaigns = [
        {"name": _tpl(c[0], values), "channel": c[1], "objective": _tpl(c[2], values), "concept": _tpl(c[3], values)}
        for c in bank["campaigns"]
    ]
    hashtags = [_tpl(h, tag_values) for h in bank["hashtags"]]

    return {
        "title": title,
        "bullet_points": bullets,
        "description": _tpl(bank["desc"], values),
        "seo_keywords": seo,
        "ad_headlines": headlines,
        "ad_descriptions": ad_desc,
        "campaign_ideas": campaigns,
        "hashtags": hashtags,
        "local_notes": list(bank["notes"]) + (
            ["Non-English product and market names are taken from the English catalog entries; adapt proper nouns to local usage before publishing."]
            if lang not in ("en", "zh") else []
        ),
    }


def generate_marketing(
    db: Session,
    product: Product,
    market: Country,
    *,
    language: str = "en",
    channel: str = "marketplace",
    tone: str = "professional",
    features: list[str] | None = None,
    use_llm: Any = "auto",
) -> dict[str, Any]:
    lang = language if language in LANGUAGES else "en"
    channel = channel if channel in CHANNELS else "marketplace"
    tone = tone if tone in TONES else "professional"
    feats = [str(f).strip()[:160] for f in (features or []) if str(f).strip()][:6]
    listing = build_offline_listing(product, market, lang, channel, tone, feats)
    mode = "offline"
    model: str | None = None
    disclaimer = COMMON_DISCLAIMER
    sources = [
        {
            "name": "GlobalPilot AI product catalog",
            "url": "",
            "detail": f"Product facts: {product.name_en} (HS {product.hs_code}, category {product.category}). Market: {market.name_en} ({market.code}).",
        }
    ]

    llm_result = None
    if llm_available(db, use_llm):
        cfg = runtime_llm_config(db)
        facts = {
            "language": LANGUAGES[lang],
            "market": {"name_en": market.name_en, "name_zh": market.name_zh, "code": market.code},
            "product": {
                "name_en": product.name_en, "name_zh": product.name_zh, "category": product.category,
                "description_en": product.description_en, "description_zh": product.description_zh,
                "keywords": list(product.keywords or []),
            },
            "selected_features": feats,
            "channel": CHANNELS[channel],
            "tone": TONES[tone],
            "offline_draft": listing,
        }
        user_prompt = (
            "Create a localized marketing listing for the product below. Use ONLY the provided facts and selected features. "
            "Do not invent specifications, certifications, awards, prices, sales, rankings or performance claims. "
            "Write all output in the requested language. Keep the same JSON schema as 'offline_draft' with keys: "
            "title (string), bullet_points (5-6 strings), description (string, 2-4 sentences), seo_keywords (10-15 strings), "
            "ad_headlines (5 strings), ad_descriptions (3 strings), campaign_ideas (3 objects with name, channel, objective, concept), "
            "hashtags (6-8 strings), local_notes (array of strings).\n\nFACTS:\n"
            + str(facts)
        )
        llm_result = chat_json(db, kind="marketing", system_prompt=SYSTEM_PROMPT, user_prompt=user_prompt, use_llm=use_llm)
        if llm_result is not None:
            data = llm_result["data"]
            llm_listing = _sanitize_listing(data, listing)
            listing = llm_listing
            mode = "llm"
            model = llm_result["model"]
            sources.append({"name": f"LLM enhancement ({model})", "url": "", "detail": f"Listing enhanced by the configured LLM; cached={'yes' if llm_result['cached'] else 'no'}."})
        else:
            disclaimer += " The configured LLM was unavailable or returned an invalid response, so deterministic offline templates were used."

    return {
        "product": {"id": product.id, "hs_code": product.hs_code, "name_en": product.name_en, "name_zh": product.name_zh, "category": product.category},
        "market": {"code": market.code, "name_en": market.name_en, "name_zh": market.name_zh},
        "language": lang,
        "language_label": LANGUAGES[lang],
        "channel": channel,
        "tone": tone,
        "mode": mode,
        "model": model,
        "listing": listing,
        "local_notes": list(listing.get("local_notes") or []) if mode == "offline" else list(T[lang]["notes"]) + ["Copy enhanced by the configured LLM from the same catalog facts; review before publishing."],
        "sources": sources,
        "disclaimer": disclaimer,
        "generated_at": now_iso(),
    }


def _sanitize_listing(data: dict[str, Any], fallback: dict[str, Any]) -> dict[str, Any]:
    def _str_list(value: Any, max_items: int) -> list[str]:
        if not isinstance(value, list):
            return []
        return [str(x).strip()[:600] for x in value if str(x).strip()][:max_items]

    out = dict(fallback)
    if isinstance(data.get("title"), str) and data["title"].strip():
        out["title"] = data["title"].strip()[:300]
    if isinstance(data.get("description"), str) and data["description"].strip():
        out["description"] = data["description"].strip()[:2000]
    for key, limit in (("bullet_points", 6), ("seo_keywords", 15), ("ad_headlines", 6), ("ad_descriptions", 4), ("hashtags", 8)):
        vals = _str_list(data.get(key), limit)
        if vals:
            out[key] = vals
    ideas = data.get("campaign_ideas")
    if isinstance(ideas, list):
        cleaned = []
        for idea in ideas[:4]:
            if isinstance(idea, dict) and idea.get("name"):
                cleaned.append(
                    {
                        "name": str(idea.get("name", ""))[:160],
                        "channel": str(idea.get("channel", "search"))[:40],
                        "objective": str(idea.get("objective", ""))[:300],
                        "concept": str(idea.get("concept", ""))[:800],
                    }
                )
        if cleaned:
            out["campaign_ideas"] = cleaned
    return out
