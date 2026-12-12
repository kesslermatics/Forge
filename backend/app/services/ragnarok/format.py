"""German number formatting for the Spielprotokoll (decimal comma, thousands dot, real minus sign)."""
from __future__ import annotations

from datetime import date

MONTHS = ("Jan.", "Feb.", "März", "Apr.", "Mai", "Juni", "Juli", "Aug.", "Sep.", "Okt.", "Nov.", "Dez.")


def de(value: float | None, decimals: int = 0) -> str:
    """21.840 / −0,34 / 1,5. Whole numbers drop their decimals when ``decimals`` is 1 and the value is whole."""
    if value is None:
        return "–"
    text = f"{abs(value):,.{decimals}f}".replace(",", "X").replace(".", ",").replace("X", ".")
    return ("−" if value < 0 and round(abs(value), decimals) != 0 else "") + text


def num(value: float) -> str:
    """A counter: 4 or 4,5."""
    return de(value, 0) if abs(value - round(value)) < 1e-9 else de(value, 1)


def signed(value: float, decimals: int = 0) -> str:
    rounded = round(value, decimals)
    return ("+" if rounded > 0 else "±" if rounded == 0 else "") + de(value, decimals)


def pct(share: float, decimals: int = 1) -> str:
    return f"{de(share * 100, decimals)} %"


def short_day(day: date) -> str:
    return f"{day.day:02d}.{day.month:02d}."
