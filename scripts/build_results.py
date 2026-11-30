"""Publish readable results from the retained Wikimedia daily archive."""
from datetime import date, timedelta
from html import escape
import json
from pathlib import Path
from statistics import mean
from urllib.parse import quote
from xml.etree import ElementTree as ET

BASE = "https://coolcode.ca/canadapulse/records/"
SOURCE = "https://doc.wikimedia.org/generated-data-platform/aqs/analytics-api/reference/page-views.html"


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def date_label(value):
    day = date.fromisoformat(value)
    return f'{day.strftime("%B")} {day.day}, {day.year}'


def write_page(directory, path, heading, description, body):
    canonical = BASE + path
    report_dir = directory / path
    report_dir.mkdir(exist_ok=True)
    root = "../../" if path else "../"
    reports = '<a href="../">Wikipedia reading reports</a> · ' if path else ""
    html = f"""<!doctype html>
<html lang="en-CA">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{escape(heading)} · CoolCode</title>
  <meta name="description" content="{escape(description)}">
  <link rel="canonical" href="{canonical}">
  <link rel="stylesheet" href="{root}style.css">
</head>
<body>
  <header class="top"><a href="https://coolcode.ca/">CoolCode</a><a href="{root}">Canada Pulse</a></header>
  <main id="main" class="reading-results">
    <h1>{escape(heading)}</h1>
    {body}
    <p>{reports}<a href="{root}">Explore Canada Pulse</a></p>
  </main>
</body>
</html>
"""
    (report_dir / "index.html").write_text(html, encoding="utf-8")
    return canonical


def read_month(archive, month):
    return read_json(archive / f"{month}.json")["days"]


def country_report(archive, months):
    dated = []
    for month in months:
        if not any(day["country"] for day in month["dates"]):
            continue
        for day in reversed(read_month(archive, month["month"])):
            articles = day.get("country", {}).get("articles", [])
            if articles:
                dated.append((day["date"], articles))
            if len(dated) == 7:
                break
        if len(dated) == 7:
            break
    if not dated:
        raise ValueError("Country ranking archive is empty")

    latest, articles = dated[0]
    description = f"Wikipedia articles read from Canada on {date_label(latest)}, with links to recent archived daily rankings."
    rows = []
    for article in articles[:10]:
        label = escape(article["title"])
        project = article["project"]
        url = f'https://{project}.org/wiki/{quote(article["title"].replace(" ", "_"), safe="")}'
        rows.append(f'<tr><td>{article["rank"]:,}</td><th scope="row"><a href="{escape(url)}">{label}</a></th>'
                    f'<td>{escape(project)}</td><td>{article["views_ceil"]:,}</td></tr>')

    recent = "".join(
        f'<li><a href="../../?date={day}&amp;view=country">{date_label(day)}</a> · {escape(entries[0]["title"])}</li>'
        for day, entries in dated
    )
    body = f"""
    <p>{description} Dates are UTC.</p>
    <section class="panel" aria-labelledby="ranking">
      <h2 id="ranking">Leading articles on {date_label(latest)}</h2>
      <p>{escape(articles[0]["title"])} leads the published article list for this date. Rank numbers come from Wikimedia and may have gaps after its privacy filtering and Canada Pulse’s exclusion of pages outside article content.</p>
      <div class="report-table" tabindex="0" role="region" aria-labelledby="ranking">
        <table><thead><tr><th scope="col">Source rank</th><th scope="col">Article</th><th scope="col">Project</th><th scope="col">View upper bound</th></tr></thead>
        <tbody>{"".join(rows)}</tbody></table>
      </div>
      <p><a href="../../?date={latest}&amp;view=country">Open the full saved ranking for {date_label(latest)}</a></p>
    </section>
    <section class="panel"><h2>Recent archived days</h2>
      <ul>{recent}</ul>
      <p>Each link opens the saved ranking in Canada Pulse. Wikipedia records page views, which can include repeat visits. The country-ranking values are rounded privacy-protected upper bounds.</p>
      <p><a href="../../data/history/{latest[:7]}.json">Download the latest month (JSON)</a> · <a href="{SOURCE}">Wikimedia Pageviews API</a></p>
    </section>"""
    return description, body


def anniversary_report(archive, months, title, month, day, occasion, context, related):
    observations = {}
    for entry in months:
        year = int(entry["month"][:4])
        event = date(year, month, day)
        window = {event - timedelta(days=offset) for offset in range(8)}
        if entry["month"] not in {value.isoformat()[:7] for value in window}:
            continue
        for record in read_month(archive, entry["month"]):
            value = date.fromisoformat(record["date"])
            if value in window:
                for topic in record["topics"]:
                    if topic["title"] == title and topic["project"] == "en.wikipedia":
                        observations[value] = topic["views"]

    comparisons = []
    for event, views in sorted(observations.items(), reverse=True):
        if (event.month, event.day) != (month, day):
            continue
        previous = [observations.get(event - timedelta(days=offset)) for offset in range(1, 8)]
        if None not in previous:
            comparisons.append((event, views, mean(previous)))
    if not comparisons:
        raise ValueError(f"No complete anniversary windows for {title}")

    peak, views, baseline = max(comparisons, key=lambda row: row[1])
    description = f"Compare worldwide views of Wikipedia’s {title} article on {occasion} with the preceding seven days."
    topic = quote(title, safe="")
    rows = "".join(
        f'<tr><th scope="row"><a href="../../?date={event}&amp;view=topics&amp;topic={topic}">{date_label(event.isoformat())}</a></th>'
        f'<td>{views:,}</td><td>{baseline:,.1f}</td></tr>'
        for event, views, baseline in comparisons
    )
    excerpt = f"The highest {occasion} count in these comparisons was <strong>{views:,} views</strong> in {peak.year}, against a preceding seven-day average of {baseline:,.1f}."
    article = f'https://en.wikipedia.org/wiki/{quote(title.replace(" ", "_"), safe="")}'
    body = f"""
    <p>{description} {context}</p>
    <section class="panel" aria-labelledby="comparison">
      <h2 id="comparison">Pageviews on {escape(occasion)} by year</h2>
      <p>{excerpt}</p>
      <div class="report-table" tabindex="0" role="region" aria-labelledby="comparison">
        <table><thead><tr><th scope="col">Date (UTC)</th><th scope="col">Views on the day</th><th scope="col">Prior seven-day daily average</th></tr></thead>
        <tbody>{rows}</tbody></table>
      </div>
      <p>Each year needs all eight observations. These are worldwide views classified as user traffic for one English-language article. The figures count page visits and cannot identify individual readers or their reasons for visiting.</p>
      <p><a href="{escape(article)}">Read the Wikipedia article</a> · <a href="../../data/history/manifest.json">Browse the archive manifest</a> · <a href="{SOURCE}">Wikimedia Pageviews API</a></p>
    </section>
    <section class="panel"><h2>Explore related records</h2><p>{related}</p></section>"""
    return description, body


def place_comparisons(snapshot, selections):
    end = date.fromisoformat(snapshot['report_date'])
    days = [(end - timedelta(days=offset)).isoformat() for offset in range(14)]
    selected = set(map(tuple, selections))
    compared = []
    for topic in snapshot['topics']:
        key = topic['project'], topic['title']
        if key not in selected:
            continue
        counts = {row['date']: row['views'] for row in topic['history']}
        if any(counts.get(day) is None for day in days):
            continue
        newest = sum(counts[day] for day in days[:7])
        prior = sum(counts[day] for day in days[7:])
        compared.append((*key, newest, prior))
    compared.sort(key=lambda item: (item[3] - item[2], item[1], item[0]))
    return days, compared


def place_report(snapshot, selections):
    days, compared = place_comparisons(snapshot, selections)
    description = 'Which Canadian place articles gained Wikipedia readers’ attention? Compare two complete weeks of worldwide user pageviews for selected English and French articles.'
    rows = []
    for project, title, newest, prior in compared:
        change = newest - prior
        percent = f'{100 * change / prior:+.1f}%' if prior else 'No prior views'
        href = '../../?date=' + days[0] + '&amp;view=topics&amp;topic=' + quote(title, safe='')
        rows.append(f'<tr><th scope="row"><a href="{href}">{escape(title)}</a></th>'
                    f'<td>{escape(project.split(".")[0].upper())}</td><td>{newest:,}</td>'
                    f'<td>{prior:,}</td><td>{change:+,}</td><td>{percent}</td></tr>')
    coverage = f'{len(compared)} of {len(selections)} selected articles have all 14 daily observations.'
    body = f'''<p>{description}</p><section class="panel" aria-labelledby="weeks">
      <h2 id="weeks">Week ending {date_label(days[0])}</h2>
      <p>{coverage} The latest week runs from {date_label(days[6])} through {date_label(days[0])} UTC.
      The comparison week runs from {date_label(days[13])} through {date_label(days[7])} UTC.</p>
      <div class="report-table" tabindex="0" role="region" aria-labelledby="weeks"><table>
      <thead><tr><th scope="col">Place article</th><th scope="col">Wikipedia language</th>
      <th scope="col">Latest week</th><th scope="col">Prior week</th><th scope="col">View change</th><th scope="col">Percentage change</th></tr></thead>
      <tbody>{''.join(rows)}</tbody></table></div>
      <p>The table is ordered by the largest increase in views. People anywhere can read these articles repeatedly.
      A trend measures interest in an article and does not measure visitor numbers at the place.</p>
      <p><a href="../../data/snapshot.json">Download source observations (JSON)</a> · <a href="{SOURCE}">Wikimedia Pageviews API methodology</a></p>
      </section><section class="panel"><h2>Explore the places</h2><p><a href="/namesforget/">Look up Canadian place names</a> ·
      <a href="/halifaxtimelens/">Historical maps of Halifax</a> · <a href="/streetnamesakes/">Montréal street name origins</a></p></section>'''
    return description, body


def build_results(output: Path):
    archive = output / "data/history"
    months = read_json(archive / "manifest.json")["months"]
    directory = output / "records"
    directory.mkdir()
    reports = [
        ("canadian-place-pageviews/", "Trending Canadian place articles on Wikipedia",
         place_report(read_json(output / "data/snapshot.json"), read_json(output / "place-articles.json"))),
        ("canada-wikipedia-articles/", "Most-read Wikipedia articles in Canada", country_report(archive, months)),
        ("halifax-explosion/", "Halifax Explosion Wikipedia pageviews by year", anniversary_report(
            archive, months, "Halifax Explosion", 12, 6, "December 6",
            "December 6 is the anniversary of the 1917 explosion.",
            '<a href="/field-notes/halifax-explosion-centenary-readership/">Field Note on the centenary and its archival records</a> · '
            '<a href="/halifaxtimelens/">Compare historical Halifax maps and aerial photos</a> · '
            '<a href="/forgottenplaces/local-history/">Explore Canadian historic places</a>',
        )),
        ("canada-day/", "Canada Day pageviews for Wikipedia’s Canada article", anniversary_report(
            archive, months, "Canada", 7, 1, "July 1", "",
            '<a href="/holidayclock/">Look up Canadian public holidays</a>',
        )),
    ]
    description = "Read daily Wikipedia rankings from Canada and compare worldwide interest in Canadian topics using saved Wikimedia pageview data."
    listing = "".join(
        f'<li><a href="{path}">{escape(title)}</a><p>{escape(content[0])}</p></li>'
        for path, title, content in reports
    )
    urls = [write_page(
        directory, "", "Wikipedia reading trends in Canada", description,
        f'<p>{description}</p><ul>{listing}</ul>',
    )]
    urls.extend(write_page(directory, path, title, *content) for path, title, content in reports)
    sitemap = ET.Element("urlset", xmlns="http://www.sitemaps.org/schemas/sitemap/0.9")
    for url in urls:
        ET.SubElement(ET.SubElement(sitemap, "url"), "loc").text = url
    ET.ElementTree(sitemap).write(output / "sitemap.xml", encoding="utf-8", xml_declaration=True)
