#!/usr/bin/env python3
"""Look up series info on AniList (and MangaUpdates for volume counts AniList lacks) for a StoryGraph export.
No Claude, no API key.

Usage:
    python3 lookup_series.py "path/to/storygraph-export.csv" [series_info.json]

Only series names are sent, to AniList (https://graphql.anilist.co) and MangaUpdates (api.mangaupdates.com).
Drop the resulting JSON file onto the tracker with "Import series info".
"""
import csv, difflib, json, re, sys, time, unicodedata, urllib.request, urllib.error

API = "https://graphql.anilist.co"
QUERY = """
query ($search: String) {
  Page(perPage: 6) {
    media(search: $search, type: MANGA, sort: SEARCH_MATCH) {
      id siteUrl format status volumes description(asHtml: false)
      title { romaji english }
      synonyms
    }
  }
}"""
STATUS = {"FINISHED": "finished", "RELEASING": "ongoing", "HIATUS": "hiatus",
          "NOT_YET_RELEASED": "announced", "CANCELLED": "finished"}


def slug(s):
    s = unicodedata.normalize("NFKD", s.lower())
    s = "".join(c for c in s if not unicodedata.combining(c))
    s = s.replace("&", " and ")
    s = re.sub(r"[^a-z0-9]+", "-", s).strip("-")
    return s[:60] or "untitled"


def clean_name(s):
    return re.sub(r"^[\s,:;\-–—]+|[\s,:;\-–—]+$", "", s).strip()


def parse_title(title):
    """Same rules as the tracker page: returns a series name or None."""
    t = title.strip()
    m = re.search(r"\(([^()]+?)[,\s]*(?:#|vol(?:ume)?s?\.?\s*|book\s*)(\d+(?:\.\d+)?)(?:\s*[-–]\s*(\d+))?\)\s*$", t, re.I)
    if m and clean_name(m.group(1)):
        return clean_name(m.group(1))
    m = re.match(r"^(.*?)[\s,:\-–]*\b(?:vol(?:ume)?s?\.?|book)\s*(\d+(?:\.\d+)?)(?:\s*[-–&]\s*(\d+))?", t, re.I)
    if m and clean_name(m.group(1)):
        return clean_name(m.group(1))
    m = re.match(r"^(.*?)\s*#(\d+(?:\.\d+)?)(?:\s*[-–]\s*(\d+))?", t)
    if m and clean_name(m.group(1)):
        return clean_name(m.group(1))
    m = re.match(r"^(.{2,}?)\s+(\d{1,3})$", t)
    if m and clean_name(m.group(1)):
        return clean_name(m.group(1))
    return None


def series_names(path):
    names = {}
    with open(path, newline="", encoding="utf-8-sig") as f:
        for row in csv.DictReader(f):
            name = parse_title(row.get("Title", ""))
            if name:
                names.setdefault(slug(name), name)
    return names


def tidy(text):
    text = re.sub(r"<[^>]+>", " ", text or "")
    text = re.sub(r"\s+", " ", text).strip()
    if len(text) <= 280:
        return text
    cut = text[:280]
    stop = max(cut.rfind(". "), cut.rfind("! "), cut.rfind("? "))
    return (cut[: stop + 1] if stop > 120 else cut.rsplit(" ", 1)[0] + "…")


def norm(s):
    return re.sub(r"[^a-z0-9]+", " ", (s or "").lower()).strip()


def score(query, media):
    names = [media["title"].get("english"), media["title"].get("romaji")] + (media.get("synonyms") or [])
    return max((difflib.SequenceMatcher(None, norm(query), norm(n)).ratio() for n in names if n), default=0)


def search(name, tries=3):
    body = json.dumps({"query": QUERY, "variables": {"search": name}}).encode()
    req = urllib.request.Request(API, body, {"Content-Type": "application/json", "Accept": "application/json", "User-Agent": "manga-shelf-lookup/1.0"})
    for attempt in range(tries):
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.load(r)["data"]["Page"]["media"]
        except urllib.error.HTTPError as e:
            if e.code == 429:
                time.sleep(int(e.headers.get("Retry-After", "30")) + 1)
                continue
            raise
        except urllib.error.URLError:
            time.sleep(3)
    return []


MU_STATE = {"ongoing": "ongoing", "complete": "finished", "hiatus": "hiatus", "cancelled": "finished"}


def mu_request(url, payload=None, tries=3):
    data = json.dumps(payload).encode() if payload is not None else None
    headers = {"Accept": "application/json", "User-Agent": "manga-shelf-lookup/1.0"}
    if data:
        headers["Content-Type"] = "application/json"
    for attempt in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, data, headers), timeout=30) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code == 429:
                time.sleep(10)
                continue
            return None
        except urllib.error.URLError:
            time.sleep(3)
    return None


def mu_lookup(name):
    """MangaUpdates often lists 'N Volumes (Ongoing)' where AniList has no count. Returns a dict or None."""
    found = mu_request("https://api.mangaupdates.com/v1/series/search", {"search": name, "perpage": 5})
    recs = [r["record"] for r in (found or {}).get("results", [])]
    if not recs:
        return None
    best = max(recs, key=lambda r: difflib.SequenceMatcher(None, norm(name), norm(r.get("title"))).ratio())
    s = difflib.SequenceMatcher(None, norm(name), norm(best.get("title"))).ratio()
    time.sleep(1.0)
    detail = mu_request(f"https://api.mangaupdates.com/v1/series/{best['series_id']}")
    if not detail:
        return None
    m = re.match(r"\s*(\d+)\s+Volumes?\s*\((Ongoing|Complete|Hiatus|Cancelled)\)", detail.get("status") or "", re.I)
    return {"title": detail.get("title") or best.get("title"), "url": detail.get("url") or best.get("url"), "score": s,
            "volumes": int(m.group(1)) if m else None, "state": MU_STATE.get(m.group(2).lower(), "") if m else "",
            "desc": tidy(detail.get("description"))}


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    names = series_names(sys.argv[1])
    out_path = sys.argv[2] if len(sys.argv) > 2 else "series_info.json"
    print(f"{len(names)} series found in the export.\n")
    results = []
    for i, (key, name) in enumerate(sorted(names.items(), key=lambda kv: kv[1].lower()), 1):
        media = search(name)
        time.sleep(1.0)  # stay well inside AniList's rate limit
        best = max(media, key=lambda m: score(name, m)) if media else None
        s = score(name, best) if best else 0
        entry = None
        if best:
            conf = "high" if s >= 0.85 else "medium" if s >= 0.6 else "low"
            entry = {
                "key": key, "name": name, "matched": best["title"].get("english") or best["title"].get("romaji") or "",
                "url": best["siteUrl"], "status": STATUS.get(best.get("status"), ""), "orig": best.get("volumes"),
                "desc": tidy(best.get("description")), "conf": conf,
            }
        note = ""
        if not entry or not entry["orig"]:
            mu = mu_lookup(name)
            time.sleep(1.0)
            if mu and mu["score"] >= 0.6:
                mconf = "high" if mu["score"] >= 0.85 else "medium"
                src = {"title": "MangaUpdates", "url": mu["url"]} if mu["url"] else None
                if entry is None:
                    entry = {"key": key, "name": name, "matched": mu["title"], "url": "", "status": mu["state"],
                             "orig": mu["volumes"], "desc": mu["desc"], "conf": mconf}
                else:
                    entry["orig"] = mu["volumes"] or entry["orig"]
                    entry["status"] = entry["status"] or mu["state"]
                    entry["desc"] = entry["desc"] or mu["desc"]
                entry["sources"] = [src] if src else []
                note = f" +MangaUpdates ({mu['volumes'] or '?'} vols)"
        if not entry:
            print(f"[{i:>2}] {name}: no match")
            continue
        results.append(entry)
        print(f"[{i:>2}] {name}  ->  {entry['matched']}  ({entry['conf']}, {entry['status'] or '?'}, {entry['orig'] or '?'} vols){note}")
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump({"source": "AniList", "series": results}, f, ensure_ascii=False, indent=1)
    print(f"\nWrote {len(results)} series to {out_path}. Check any marked low or medium, then import it in the tracker.")


if __name__ == "__main__":
    main()
