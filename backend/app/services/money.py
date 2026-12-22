from decimal import ROUND_HALF_UP, Decimal

CENT = Decimal("0.01")


def q2(value) -> Decimal:
    """Round to cents, half up. All money maths in ShopPilot is Decimal, never float."""
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)
