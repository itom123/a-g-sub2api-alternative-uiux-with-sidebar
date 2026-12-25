#!/usr/bin/env python3
"""Compare the live price feed with the providers' own pricing pages.

Billing reads the feed, so a wrong feed entry reaches bills within ten minutes.
This check fails when the two differ, when a page can no longer be read, or when
the holiday list in the billing code is out of date.
"""
import datetime
import html
import json
import pathlib
import re
import sys
import time
import urllib.error
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parents[2]
BILLING = ROOT / "backend/internal/service/billing_service.go"
FEED = "https://raw.githubusercontent.com/Wei-Shaw/model-price-repo/main/model_prices_and_context_window.json"
ANTHROPIC = "https://platform.claude.com/docs/en/about-claude/pricing.md"
OPENAI = "https://developers.openai.com/api/docs/pricing.md"
DEEPSEEK = "https://api-docs.deepseek.com/quick_start/pricing"
TYPESAFE = "https://typesafe.ai/pricing"
HOLIDAYS = "https://raw.githubusercontent.com/NateScarlet/holiday-cn/master/%d.json"

problems = []


def fetch(url):
    """Download a page. A busy server gets more tries; a refusal or a missing page does not."""
    for wait in (5, 15, 45, 90, None):
        try:
            request = urllib.request.Request(url, headers={"User-Agent": "price-check/1.0"})
            with urllib.request.urlopen(request, timeout=60) as response:
                return response.read().decode("utf-8")
        except urllib.error.HTTPError as error:
            if wait is None or (error.code < 500 and error.code != 429):
                raise
        except OSError:
            if wait is None:
                raise
        time.sleep(wait)


def plain(page):
    page = re.sub(r"<(script|style)\b.*?</\1>|<sup>.*?</sup>", "", page, flags=re.S)
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", page)))


def dollars(cell):
    found = re.search(r"\$([0-9]+(?:\.[0-9]+)?)", cell)
    return float(found.group(1)) if found else None


def table_rows(lines):
    for line in lines:
        if line.startswith("|") and not line.startswith("| ---") and not line.startswith("|---"):
            yield [cell.strip() for cell in line.strip().strip("|").split("|")]


def compare(feed, model, field, official):
    """official is dollars per million tokens, as the page prints it."""
    listed = feed[model].get(field)
    if listed is None:
        problems.append(f"{model}: the feed has no {field}; the page says ${official}")
    elif abs(listed * 1e6 - official) > 1e-9:
        problems.append(f"{model} {field}: feed ${listed * 1e6:g}, page ${official:g}")


def anthropic(feed):
    page = fetch(ANTHROPIC)
    section = page.split("## Model pricing", 1)[1].split("\n## ", 1)[0]
    fields = ["input_cost_per_token", "cache_creation_input_token_cost",
              "cache_creation_input_token_cost_above_1hr", "cache_read_input_token_cost", "output_cost_per_token"]
    checked, absent = set(), set()
    for cells in table_rows(section.splitlines()):
        name = re.match(r"(Claude [A-Za-z]+ [0-9]+(?:\.[0-9]+)?)", cells[0])
        if not name or len(cells) != 6:
            continue
        model = re.sub(r"[ .]", "-", name.group(1).lower())
        over = re.search(r"over ([0-9]+),000 tokens", cells[0])
        suffix = f"_above_{over.group(1)}k_tokens" if over else ""
        if model not in feed:
            absent.add(model)
            continue
        for field, cell in zip(fields, cells[1:]):
            official = dollars(cell)
            if official is not None:
                compare(feed, model, field + suffix, official)
        checked.add(model)
    return checked, absent


def openai(feed):
    page = fetch(OPENAI)
    section = page.split("### Standard pricing data", 1)[1]
    section = re.split(r"\n(?:###|<a id=)", section, maxsplit=1)[0]
    columns = {
        "input": "input_cost_per_token", "output": "output_cost_per_token",
        "cached input": "cache_read_input_token_cost", "30m write": "cache_creation_input_token_cost",
        "12h write": "cache_creation_input_token_cost_above_12hr",
    }
    header, checked, absent = [], set(), set()
    for cells in table_rows(section.splitlines()):
        if cells[0] == "Model":
            header = []
            for title in cells[1:]:
                long = title.startswith("Long context ")
                key = columns.get(re.sub(r"^(Short|Long) context ", "", title).lower())
                header.append(key and key + ("_above_272k_tokens" if long else ""))
            continue
        model = cells[0].split(" (")[0]
        if model not in feed:
            absent.add(model)
            continue
        for field, cell in zip(header, cells[1:]):
            official = dollars(cell)
            if field and official is not None:
                compare(feed, model, field, official)
        checked.add(model)
    return checked, absent


def deepseek(feed):
    page = plain(fetch(DEEPSEEK))
    # The billing code takes these two sentences as given.
    for rule in ("Off-peak rates are half of the peak rates",
                 "Peak hours are 01:00 - 04:00 and 06:00 - 10:00 UTC, Monday through Friday, "
                 "excluding Chinese public holidays"):
        if rule not in page:
            problems.append(f"DeepSeek: the page no longer says '{rule}'")
    models = re.search(r"MODEL (deepseek-[a-z0-9-]+?) ?(?:\(\d\) )?(deepseek-[a-z0-9-]+)", page).groups()
    checked = set()
    for label, field in (("CACHE HIT\\)", "cache_read_input_token_cost"),
                         ("CACHE MISS\\)", "input_cost_per_token"),
                         ("OUTPUT TOKENS", "output_cost_per_token")):
        row = re.search(label + r" OFF-PEAK \$([\d.]+) \$([\d.]+) PEAK \$([\d.]+) \$([\d.]+)", page)
        for index, model in enumerate(models):
            off_peak, peak = float(row.group(1 + index)), float(row.group(3 + index))
            if abs(off_peak * 2 - peak) > 1e-9:
                problems.append(f"{model} {field}: off-peak ${off_peak:g} is not half of peak ${peak:g}")
            if model not in feed:
                problems.append(f"{model}: DeepSeek sells it and the feed does not list it")
                continue
            compare(feed, model, field, peak)
            checked.add(model)
    return checked, set()


def typesafe(feed):
    page = plain(fetch(TYPESAFE))
    official = float(re.search(r"Jev costs \$([\d.]+) per million input tokens", page).group(1))
    if "Output tokens are free" not in page:
        problems.append("TypeSafe: the page no longer says that output tokens are free")
    if "jev-latest" in feed:
        compare(feed, "jev-latest", "input_cost_per_token", official)
    else:
        # The feed does not list Jev, so the billing code carries its price.
        code = float(re.search(r"jevPricing := &ModelPricing\{\s*InputPricePerToken:\s*([\d.]+) / 1_000_000",
                               BILLING.read_text(encoding="utf-8")).group(1))
        if abs(code - official) > 1e-9:
            problems.append(f"jev-latest: billing code ${code:g}, page ${official:g}")
    return {"jev-latest"}, set()


def holidays(today):
    block = BILLING.read_text(encoding="utf-8").split("var chinaPublicHolidays", 1)[1].split("\n}\n", 1)[0]
    ours = set()
    for first, last in re.findall(r'\{"(\d{4}-\d\d-\d\d)", "(\d{4}-\d\d-\d\d)"\}', block):
        day = datetime.date.fromisoformat(first)
        while day <= datetime.date.fromisoformat(last):
            ours.add(day)
            day += datetime.timedelta(days=1)
    for year in (today.year, today.year + 1):
        try:
            announced = json.loads(fetch(HOLIDAYS % year))["days"]
        except urllib.error.HTTPError as error:
            if error.code != 404:  # 404: that year is not announced yet
                raise
            announced = []
        off = {datetime.date.fromisoformat(d["date"]) for d in announced if d["isOffDay"]}
        # Only weekdays change a price.
        wanted = {d for d in off if d >= today and d.weekday() < 5}
        have = {d for d in ours if d.year == year and d >= today and d.weekday() < 5}
        if off and wanted != have:
            problems.append(f"holidays {year}: missing {sorted(map(str, wanted - have))}, "
                            f"extra {sorted(map(str, have - wanted))}")
    if today.month == 12 and not any(d.year == today.year + 1 for d in ours):
        problems.append(f"holidays {today.year + 1}: add them to chinaPublicHolidays")


def main():
    try:
        feed = json.loads(fetch(FEED))
    except Exception as error:  # noqa: BLE001
        print(f"::error::could not download the price feed ({type(error).__name__}: {error})")
        return 1
    # A page that changed shape must fail the check, not pass it with nothing read.
    for vendor, read, least in (("Anthropic", anthropic, 6), ("OpenAI", openai, 6),
                                ("DeepSeek", deepseek, 2), ("TypeSafe", typesafe, 1)):
        try:
            checked, absent = read(feed)
        except Exception as error:  # noqa: BLE001 - every vendor gets its turn
            problems.append(f"{vendor}: could not read the page ({type(error).__name__}: {error})")
            continue
        print(f"{vendor}: {len(checked)} models compared: {', '.join(sorted(checked))}")
        if absent:
            print(f"{vendor}: on the page, not in the feed: {', '.join(sorted(absent))}")
        if len(checked) < least:
            problems.append(f"{vendor}: only {len(checked)} models could be read from the page")
    try:
        holidays(datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=8))).date())
    except Exception as error:  # noqa: BLE001
        problems.append(f"holidays: could not check ({type(error).__name__}: {error})")

    for problem in problems:
        print(f"::error::{problem}")
    print("Prices agree." if not problems else f"{len(problems)} problem(s).")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
