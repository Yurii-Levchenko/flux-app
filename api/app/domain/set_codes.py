"""Короткий код сету для плитки, коли в джерела немає ні логотипа, ні фото (як у Pokémon: MEP, MEE). Чиста логіка."""

import re

# «OP01: Romance Dawn», «EB05: …», «OP14-EB04: …», «ST-31 …» — код на початку назви.
_LEADING_CODE = re.compile(r"^([A-Z]{1,4}-?\d{1,3}(?:-[A-Z]{1,4}\d{1,3})?)\b")
_SMALL_WORDS = {"of", "the", "on", "in", "and", "a", "an", "to", "for", "vol", "vol."}
# Виробники спортивних карток: у коді вони нічого не розрізняють (майже всі релізи — Panini або Topps).
SPORTS_MAKERS = {"panini", "topps", "upper", "deck", "bowman", "leaf", "donruss"}
MAX_WORDS_LEN = 12
MAX_INITIALS = 4


def set_code(name: str, drop: set[str] | frozenset[str] = frozenset()) -> str:
    """OP01: Romance Dawn → OP01; Adventure on Kami's Island → AKI; Panini Prizm WNBA → PRIZM WNBA (drop=виробники)."""
    name = name.strip()
    if m := _LEADING_CODE.match(name):
        return m.group(1)
    words = [w for w in re.split(r"[\s:/]+", name) if w and w.lower() not in drop]
    if drop:  # спорт: назва лінійки словами — так її впізнають колекціонери
        if not words:
            return name[:MAX_WORDS_LEN].upper()
        joined = " ".join(words[:2]).upper()
        return joined if len(joined) <= MAX_WORDS_LEN else words[0].upper()[:MAX_WORDS_LEN]
    initials = "".join(w[0] for w in words if w.lower() not in _SMALL_WORDS and w[0].isalnum())
    return (initials or name[:MAX_INITIALS]).upper()[:MAX_INITIALS]
