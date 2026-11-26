"""Shared Overture Places iteration so hex counts and the places list always agree."""

from typing import Any, Dict, Iterator, List, Optional
from config import MIN_POI_CONFIDENCE


def _col(batch: Any, name: str) -> List[Any]:
    return batch.column(name).to_pylist() if name in batch.schema.names else [None] * len(batch)


def iter_places(batch: Any) -> Iterator[Dict[str, Any]]:
    """Yield places that are not permanently closed and meet MIN_POI_CONFIDENCE."""
    ids = _col(batch, "id")
    basics = _col(batch, "basic_category")
    taxs = _col(batch, "taxonomy")
    names = _col(batch, "names")
    confs = _col(batch, "confidence")
    stats = _col(batch, "operating_status")
    phones = _col(batch, "phones")
    webs = _col(batch, "websites")
    addrs = _col(batch, "addresses")

    bbox = batch.column("bbox")
    lons = (bbox.field("xmin").to_numpy() + bbox.field("xmax").to_numpy()) / 2.0
    lats = (bbox.field("ymin").to_numpy() + bbox.field("ymax").to_numpy()) / 2.0

    for i in range(len(batch)):
        if stats[i] == "permanently_closed":
            continue
        conf = confs[i]
        if conf is not None and float(conf) < MIN_POI_CONFIDENCE:
            continue

        name_obj = names[i]
        raw_name = name_obj.get("primary") if isinstance(name_obj, dict) else None
        clean_name: Optional[str] = raw_name.strip() if isinstance(raw_name, str) else None

        phone_list = phones[i]
        web_list = webs[i]
        addr_list = addrs[i]

        phone = str(phone_list[0]).strip() if isinstance(phone_list, list) and len(phone_list) > 0 and phone_list[0] else None
        website = str(web_list[0]).strip() if isinstance(web_list, list) and len(web_list) > 0 and web_list[0] else None
        first_addr = addr_list[0] if isinstance(addr_list, list) and len(addr_list) > 0 else None
        address = (
            str(first_addr.get("freeform")).strip()
            if isinstance(first_addr, dict) and first_addr.get("freeform")
            else None
        )

        yield {
            "id": ids[i],
            "lat": float(lats[i]),
            "lon": float(lons[i]),
            "basic_category": basics[i],
            "taxonomy": taxs[i],
            "name": clean_name,
            "confidence": float(conf) if conf is not None else None,
            "operating_status": stats[i],
            "phone": phone,
            "website": website,
            "address": address,
        }
