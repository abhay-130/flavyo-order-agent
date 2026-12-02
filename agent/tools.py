"""Validated menu, quote, and order tools for the Flavyo demo domain."""

from __future__ import annotations

import hashlib
import json
import uuid
from typing import Annotated, Any

from pydantic import BaseModel, ConfigDict, Field, StrictInt, StrictStr


class StrictInput(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True, strict=True)


class MenuInventoryInput(StrictInput):
    item_name: StrictStr | None = Field(default=None, min_length=1, max_length=80)
    category: StrictStr | None = Field(default=None, min_length=1, max_length=40)


class OrderLineInput(StrictInput):
    item_name: StrictStr = Field(min_length=1, max_length=80)
    quantity: Annotated[StrictInt, Field(ge=1, le=20)] = 1
    toppings: list[StrictStr] = Field(default_factory=list, max_length=3)
    base: StrictStr | None = Field(default=None, min_length=1, max_length=80)


class OrderQuoteInput(StrictInput):
    items: list[OrderLineInput] = Field(min_length=1, max_length=20)


class PlaceOrderInput(OrderQuoteInput):
    customer_name: StrictStr = Field(min_length=1, max_length=100)
    quote_id: StrictStr = Field(min_length=1, max_length=80)
    total: Annotated[float, Field(gt=0)]


MENU: dict[str, dict[str, Any]] = {
    "Madagascar Vanilla": {"category": "ice_cream", "price_cents": 450, "stock": 24},
    "Dark Chocolate": {"category": "ice_cream", "price_cents": 475, "stock": 18},
    "Strawberry Basil": {"category": "ice_cream", "price_cents": 500, "stock": 12},
    "Pistachio": {"category": "ice_cream", "price_cents": 550, "stock": 0},
    "Belgian Waffle": {"category": "waffle", "price_cents": 850, "stock": 15},
    "Waffle Cone": {"category": "base", "price_cents": 100, "stock": 30},
    "Brioche Toast": {"category": "base", "price_cents": 250, "stock": 10},
    "Salted Caramel": {"category": "topping", "price_cents": 100, "stock": 40},
    "Toasted Almond": {"category": "topping", "price_cents": 125, "stock": 16},
    "Chocolate Sauce": {"category": "topping", "price_cents": 75, "stock": 32},
    "Fresh Berries": {"category": "topping", "price_cents": 175, "stock": 8},
    "Citrus Curd": {"category": "topping", "price_cents": 125, "stock": 6},
    "Raspberry Ripple": {"category": "ice_cream", "price_cents": 500, "stock": 0},
}

_COMPATIBLE_TREAT_ITEMS = {"ice_cream", "waffle"}
_INCOMPATIBLE_TOPPING_PAIR = frozenset({"Citrus Curd", "Chocolate Sauce"})


def _available_items(category: str | None = None) -> list[str]:
    return [
        name
        for name, details in MENU.items()
        if details["stock"] > 0 and (category is None or details["category"] == category)
    ]


def _match_menu_item(name: str) -> str | None:
    lowered = name.casefold()
    return next((item for item in MENU if item.casefold() == lowered), None)


def check_menu_inventory(
    arguments: MenuInventoryInput | dict[str, Any],
) -> dict[str, Any]:
    """Check stock and offer valid alternatives for unknown or unavailable items."""
    data = arguments if isinstance(arguments, MenuInventoryInput) else MenuInventoryInput.model_validate(arguments)
    if data.category and data.category not in {details["category"] for details in MENU.values()}:
        return {
            "ok": False,
            "error": f"Unknown menu category '{data.category}'.",
            "available_categories": sorted({details["category"] for details in MENU.values()}),
        }

    if data.item_name:
        canonical_name = _match_menu_item(data.item_name)
        if canonical_name is None:
            return {
                "ok": False,
                "error": f"'{data.item_name}' is not on the Flavyo menu.",
                "action": "Choose an available menu item and retry.",
                "available_items": _available_items(data.category),
            }
        details = MENU[canonical_name]
        if data.category and details["category"] != data.category:
            return {
                "ok": False,
                "error": f"'{canonical_name}' is in category '{details['category']}', not '{data.category}'.",
                "action": "Retry with the item's category or choose an item from the requested category.",
                "available_items": _available_items(data.category),
            }
        if details["stock"] <= 0:
            return {
                "ok": False,
                "error": f"'{canonical_name}' is currently out of stock.",
                "action": "Choose an available alternative.",
                "available_items": _available_items(details["category"]),
            }
        return {"ok": True, "item": canonical_name, **details}

    return {
        "ok": True,
        "items": [
            {"item_name": item, **MENU[item]}
            for item in _available_items(data.category)
        ],
    }


def _validate_order_items(items: list[OrderLineInput]) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    normalized: list[dict[str, Any]] = []
    errors: list[dict[str, Any]] = []

    for index, line in enumerate(items):
        product = _match_menu_item(line.item_name)
        if product is None or MENU[product]["stock"] <= 0:
            errors.append(
                {
                    "item_index": index,
                    "field": "item_name",
                    "error": f"'{line.item_name}' is not available.",
                    "available_items": _available_items(),
                }
            )
            continue
        if MENU[product]["category"] not in _COMPATIBLE_TREAT_ITEMS:
            errors.append(
                {
                    "item_index": index,
                    "field": "item_name",
                    "error": f"'{product}' cannot be ordered as a dessert item.",
                    "available_items": _available_items("ice_cream") + _available_items("waffle"),
                }
            )
            continue

        base_name = line.base or ("Waffle Cone" if MENU[product]["category"] == "ice_cream" else None)
        canonical_base = _match_menu_item(base_name) if base_name else None
        if base_name and (
            canonical_base is None
            or MENU[canonical_base]["category"] != "base"
            or MENU[canonical_base]["stock"] <= 0
        ):
            errors.append(
                {
                    "item_index": index,
                    "field": "base",
                    "error": f"'{base_name}' is not an available base.",
                    "available_items": _available_items("base"),
                }
            )
            continue

        canonical_toppings: list[str] = []
        invalid_topping = False
        for topping in line.toppings:
            canonical = _match_menu_item(topping)
            if (
                canonical is None
                or MENU[canonical]["category"] != "topping"
                or MENU[canonical]["stock"] <= 0
            ):
                errors.append(
                    {
                        "item_index": index,
                        "field": "toppings",
                        "error": f"'{topping}' is not an available topping.",
                        "available_items": _available_items("topping"),
                    }
                )
                invalid_topping = True
                break
            canonical_toppings.append(canonical)
        if invalid_topping:
            continue

        if len(set(canonical_toppings)) != len(canonical_toppings):
            errors.append(
                {
                    "item_index": index,
                    "field": "toppings",
                    "error": "A topping can only be selected once per dessert.",
                    "action": "Remove duplicate toppings.",
                }
            )
            continue
        if _INCOMPATIBLE_TOPPING_PAIR.issubset(canonical_toppings):
            errors.append(
                {
                    "item_index": index,
                    "field": "toppings",
                    "error": "Citrus Curd and Chocolate Sauce are not a compatible topping combination.",
                    "action": "Choose either Citrus Curd or Chocolate Sauce.",
                    "available_items": _available_items("topping"),
                }
            )
            continue

        normalized.append(
            {
                "item_name": product,
                "quantity": line.quantity,
                "toppings": canonical_toppings,
                "base": canonical_base,
            }
        )
    return normalized, errors


def _calculate_cents(items: list[dict[str, Any]]) -> tuple[int, int, int]:
    subtotal = 0
    for line in items:
        quantity = line["quantity"]
        subtotal += MENU[line["item_name"]]["price_cents"] * quantity
        if line["base"]:
            subtotal += MENU[line["base"]]["price_cents"] * quantity
        subtotal += sum(MENU[topping]["price_cents"] for topping in line["toppings"]) * quantity
    discount = subtotal // 10 if subtotal >= 2500 else 0
    return subtotal, discount, subtotal - discount


def _quote_id(items: list[dict[str, Any]], total_cents: int) -> str:
    payload = json.dumps(
        {"items": items, "total_cents": total_cents},
        sort_keys=True,
        separators=(",", ":"),
    ).encode()
    return hashlib.sha256(payload).hexdigest()[:20]


def calculate_order_quote(
    arguments: OrderQuoteInput | dict[str, Any],
) -> dict[str, Any]:
    """Validate a custom dessert order and calculate pricing and eligible discounts."""
    data = arguments if isinstance(arguments, OrderQuoteInput) else OrderQuoteInput.model_validate(arguments)
    normalized, errors = _validate_order_items(data.items)
    if errors:
        return {
            "ok": False,
            "error": "The order needs changes before it can be quoted.",
            "issues": errors,
        }
    subtotal_cents, discount_cents, total_cents = _calculate_cents(normalized)
    return {
        "ok": True,
        "quote_id": _quote_id(normalized, total_cents),
        "items": normalized,
        "subtotal": round(subtotal_cents / 100, 2),
        "discount": round(discount_cents / 100, 2),
        "total": round(total_cents / 100, 2),
        "currency": "USD",
        "discount_reason": "10% artisan-order discount" if discount_cents else None,
    }


def place_confirmed_order(
    arguments: PlaceOrderInput | dict[str, Any],
) -> dict[str, Any]:
    """Record a locally simulated confirmed order after the runtime's approval gate."""
    data = arguments if isinstance(arguments, PlaceOrderInput) else PlaceOrderInput.model_validate(arguments)
    normalized, errors = _validate_order_items(data.items)
    if errors:
        return {"ok": False, "error": "The quoted order is no longer valid.", "issues": errors}
    _, _, total_cents = _calculate_cents(normalized)
    expected_quote_id = _quote_id(normalized, total_cents)
    if data.quote_id != expected_quote_id or round(data.total * 100) != total_cents:
        return {
            "ok": False,
            "error": "The quote does not match the order details.",
            "action": "Recalculate the quote before requesting approval.",
        }
    return {
        "ok": True,
        "order_id": f"FLV-{uuid.uuid4().hex[:10].upper()}",
        "customer_name": data.customer_name,
        "quote_id": data.quote_id,
        "total": round(total_cents / 100, 2),
        "status": "accepted",
        "message": "Order accepted by the local demo adapter; no payment was charged.",
    }
