"""Deterministic bilingual (EN / AR) human-reviewed response generator."""
from __future__ import annotations

from typing import Any

from app.policy_engine import PolicyEvaluation


def generate_response_drafts(
    order: dict[str, Any],
    request_data: dict[str, Any],
    evaluation: PolicyEvaluation,
    policy: dict[str, Any],
) -> dict[str, str]:
    """Generate grounded English and Arabic response drafts requiring human approval."""
    customer = str(order.get("customer_name", "Customer")).strip()
    order_number = str(order.get("order_number", "")).strip()
    item_name = str(order.get("item_name", "your item")).strip()
    merchant = str(policy.get("merchant_name", "Our Store")).strip()
    currency = str(policy.get("currency", "EGP")).strip()
    window_days = int(policy.get("return_window_days", 14))
    bonus_pct = float(policy.get("exchange_bonus_percent", 10))

    fin = evaluation.financial_impact
    refund_amt = f"{fin['refund_exposure']:.0f} {currency}"
    exchange_amt = f"{fin['exchange_credit']:.0f} {currency}"
    restock_fee = fin["restocking_fee"]
    action = evaluation.recommended_action

    if action == "APPROVE_RETURN":
        fee_en = f" (after a {restock_fee:.0f} {currency} restocking fee)" if restock_fee > 0 else ""
        fee_ar = f" (بعد خصم رسوم إعادة التخزين {restock_fee:.0f} {currency})" if restock_fee > 0 else ""
        en = (
            f"Hello {customer},\n\n"
            f"Thank you for reaching out to {merchant}. Your return request for {item_name} "
            f"(Order #{order_number}) meets our {window_days}-day return policy.\n\n"
            f"Once the courier collects and inspects the item, we will process your refund of {refund_amt}{fee_en}, "
            f"or you can opt for an instant exchange credit of {exchange_amt} (+{bonus_pct:.0f}% bonus).\n\n"
            f"Please reply with your preferred pickup slot.\n"
            f"Best regards,\n{merchant} Returns Team"
        )
        ar = (
            f"أهلاً {customer}،\n\n"
            f"شكراً لتواصلك مع {merchant}. طلب الإرجاع الخاص بمنتج {item_name} "
            f"(طلب رقم #{order_number}) مطابق لسياسة الإرجاع خلال {window_days} يوماً.\n\n"
            f"بعد استلام المندوب للمنتج وفحصه، سيتم رد مبلغ {refund_amt}{fee_ar}، "
            f"أو يمكنك اختيار رصيد استبدال فوري بقيمة {exchange_amt} (بزيادة +{bonus_pct:.0f}%).\n\n"
            f"يرجى تأكيد الموعد المناسب للاستلام.\n"
            f"مع تحيات، فريق خدمة العملاء — {merchant}"
        )
    elif action == "OFFER_EXCHANGE":
        en = (
            f"Hello {customer},\n\n"
            f"We received your request for {item_name} (Order #{order_number}). "
            f"To get you the right fit faster, we can arrange an immediate size/variant exchange "
            f"with a +{bonus_pct:.0f}% store credit bonus (total {exchange_amt}) and priority courier pickup.\n\n"
            f"If you prefer a standard refund ({refund_amt}), just let us know and we will schedule the return.\n"
            f"Best regards,\n{merchant} Returns Team"
        )
        ar = (
            f"أهلاً {customer}،\n\n"
            f"استلمنا طلبك بخصوص {item_name} (طلب رقم #{order_number}). "
            f"لنوفر لك البديل المناسب بشكل أسرع، يمكننا ترتيب استبدال فوري مع رصيد إضافي +{bonus_pct:.0f}% "
            f"(إجمالي {exchange_amt}) وأولوية استلام من المندوب.\n\n"
            f"إذا كنت تفضل الاسترداد النقدي ({refund_amt})، يرجى إبلاغنا وسنقوم بجدولة الاستلام فوراً.\n"
            f"مع تحيات، فريق خدمة العملاء — {merchant}"
        )
    elif action == "REQUEST_EVIDENCE":
        en = (
            f"Hello {customer},\n\n"
            f"Thank you for contacting {merchant} regarding {item_name} (Order #{order_number}). "
            f"To complete our review of your request, please reply with clear photos showing the item "
            f"and its packaging/label so we can verify the condition right away.\n\n"
            f"As soon as we receive the photos, our team will confirm the next step.\n"
            f"Best regards,\n{merchant} Returns Team"
        )
        ar = (
            f"أهلاً {customer}،\n\n"
            f"شكراً لتواصلك مع {merchant} بخصوص {item_name} (طلب رقم #{order_number}). "
            f"لاستكمال مراجعة طلبك، يرجى إرسال صور واضحة للمنتج والتغليف حتى نتمكن من التحقق من الحالة فوراً.\n\n"
            f"بمجرد استلام الصور سنؤكد لك الخطوة التالية مباشرة.\n"
            f"مع تحيات، فريق خدمة العملاء — {merchant}"
        )
    elif action == "ESCALATE_HIGH_VALUE":
        en = (
            f"Hello {customer},\n\n"
            f"Thank you for reaching out to {merchant} about {item_name} (Order #{order_number}). "
            f"Because this is a high-value order ({fin['order_amount']:.0f} {currency}), a senior specialist "
            f"is reviewing your request to ensure white-glove handling.\n\n"
            f"We can also offer an immediate VIP exchange credit of {exchange_amt} (+{bonus_pct:.0f}%). "
            f"We will confirm pickup details shortly.\n"
            f"Best regards,\n{merchant} Returns Team"
        )
        ar = (
            f"أهلاً {customer}،\n\n"
            f"شكراً لتواصلك مع {merchant} بخصوص {item_name} (طلب رقم #{order_number}). "
            f"نظراً لقيمة الطلب المرتفعة ({fin['order_amount']:.0f} {currency})، يقوم مسؤول مختص بمراجعة طلبك الآن "
            f"لضمان أفضل خدمة.\n\n"
            f"يمكننا أيضاً توفير رصيد استبدال فوري بقيمة {exchange_amt} (+{bonus_pct:.0f}%). "
            f"سنتواصل معك لتأكيد التفاصيل قريباً.\n"
            f"مع تحيات، فريق خدمة العملاء — {merchant}"
        )
    elif action == "REVIEW_MERCHANT_POLICY":
        en = (
            f"Hello {customer},\n\n"
            f"We received your request for {item_name} (Order #{order_number}). "
            "Our team is reviewing the details and will confirm which options apply. "
            "If you have any additional information about the issue, please share it with us.\n\n"
            f"Best regards,\n{merchant} Returns Team"
        )
        ar = (
            f"أهلاً {customer}،\n\n"
            f"استلمنا طلبك بخصوص {item_name} (طلب رقم {order_number}). "
            "يراجع فريقنا تفاصيل الطلب لتحديد الخيارات المتاحة. "
            "إذا كانت لديك معلومات إضافية عن المشكلة، يرجى مشاركتها معنا.\n\n"
            f"مع تحيات فريق المرتجعات، {merchant}"
        )
    else:  # DECLINE_POLICY
        en = (
            f"Hello {customer},\n\n"
            f"Thank you for contacting {merchant} regarding {item_name} (Order #{order_number}). "
            f"After checking our return policy, this item is not eligible for a standard return: "
            f"{evaluation.summary_reason}\n\n"
            f"If there is a manufacturing defect or an exceptional circumstance, please reply with details "
            f"and our support team will be happy to take another look.\n"
            f"Best regards,\n{merchant} Returns Team"
        )
        ar = (
            f"أهلاً {customer}،\n\n"
            f"شكراً لتواصلك مع {merchant} بخصوص {item_name} (طلب رقم #{order_number}). "
            f"بعد مراجعة سياسة الإرجاع، نأسف لأن هذا الطلب غير مؤهل للإرجاع القياسي: "
            f"{evaluation.summary_reason}\n\n"
            f"في حال وجود عيب تصنيع أو ظرف استثنائي، يرجى الرد بالتفاصيل ليقوم فريقنا بمراجعة الحالة.\n"
            f"مع تحيات، فريق خدمة العملاء — {merchant}"
        )

    lang = str(request_data.get("preferred_language", "en")).lower()
    primary = ar if lang == "ar" else en
    return {
        "draft_en": en,
        "draft_ar": ar,
        "primary_draft": primary,
        "preferred_language": "ar" if lang == "ar" else "en",
    }
