import pandas as pd
import numpy as np
import requests
import time
import re
import urllib.parse
import torch
from collections import defaultdict
from tqdm import tqdm
from sentence_transformers import SentenceTransformer

HEADERS = {'User-Agent': 'GeoLetterboxdApp/2.0 (MasterThesisProject; contact@kpi.ua)'}

session = requests.Session()
session.headers.update(HEADERS)


def clean_wiki_text(text):
    if not text or not isinstance(text, str):
        return ""
    text = re.sub(r'\[.*?\]', '', text)
    return re.sub(r'\s+', ' ', text).strip()


def commons_filename_to_url(filename: str) -> str:
    if not filename or not isinstance(filename, str):
        return ""
    clean_name = filename.replace(" ", "_")
    encoded = urllib.parse.quote(clean_name)
    return f"https://commons.wikimedia.org/wiki/Special:FilePath/{encoded}?width=800"


def batch_fetch_wikidata(wikidata_ids):
    results = {}
    unique_ids = list({
        str(wid).strip()
        for wid in wikidata_ids
        if pd.notna(wid) and str(wid).strip().startswith('Q')
    })

    for i in tqdm(range(0, len(unique_ids), 50), desc="1/2 Батч-запити до Wikidata"):
        batch = unique_ids[i:i + 50]
        try:
            res = session.get(
                "https://www.wikidata.org/w/api.php",
                params={
                    "action": "wbgetentities",
                    "ids": "|".join(batch),
                    "props": "sitelinks|descriptions|claims",
                    "languages": "uk|en",
                    "format": "json"
                },
                timeout=10
            )
            if res.status_code == 200:
                entities = res.json().get("entities", {})
                for wid, data in entities.items():
                    sitelinks = data.get("sitelinks", {})
                    descriptions = data.get("descriptions", {})
                    claims = data.get("claims", {})

                    uk_title = sitelinks.get("ukwiki", {}).get("title", "")
                    desc = (
                        descriptions.get("uk", {}).get("value")
                        or descriptions.get("en", {}).get("value")
                        or ""
                    )
                    sitelinks_count = len(sitelinks)

                    image_url = ""
                    if "P18" in claims:
                        try:
                            img_name = claims["P18"][0]["mainsnak"]["datavalue"]["value"]
                            image_url = commons_filename_to_url(img_name)
                        except Exception:
                            pass

                    results[wid] = {
                        "uk_title": uk_title,
                        "desc": desc,
                        "sitelinks_count": sitelinks_count,
                        "image_url": image_url
                    }
        except Exception as e:
            print(f"Помилка батчу Wikidata: {e}")
        time.sleep(0.05)
    return results


def batch_fetch_wikipedia(lang_to_titles):
    wiki_results = {}
    BATCH_SIZE = 10

    for lang, titles_set in lang_to_titles.items():
        if not re.match(r'^[a-z\-]{2,10}$', lang):
            continue

        unique_titles = list(titles_set)
        api_url = f"https://{lang}.wikipedia.org/w/api.php"

        for i in tqdm(
            range(0, len(unique_titles), BATCH_SIZE),
            desc=f"2/2 Батч-запити до Wikipedia ({lang}, {len(unique_titles)} ст.)"
        ):
            batch = unique_titles[i:i + BATCH_SIZE]

            for attempt in range(3):
                try:
                    res = session.post(
                        api_url,
                        data={
                            "action": "query",
                            "prop": "extracts|pageimages",
                            "exintro": 1,
                            "explaintext": 1,
                            "exlimit": "max",
                            "piprop": "original",
                            "pilimit": "max",
                            "redirects": 1,
                            "titles": "|".join(batch),
                            "format": "json"
                        },
                        timeout=25
                    )
                    if res.status_code == 200:
                        query_data = res.json().get("query", {})

                        norm_map = {n["from"]: n["to"] for n in query_data.get("normalized", [])}
                        red_map = {r["from"]: r["to"] for r in query_data.get("redirects", [])}

                        pages = query_data.get("pages", {})
                        canonical_to_data = {}
                        for pid, pinfo in pages.items():
                            if str(pid) != "-1":
                                c_title = pinfo.get("title", "")
                                extract = clean_wiki_text(pinfo.get("extract", ""))
                                img = pinfo.get("original", {}).get("source", "")
                                canonical_to_data[c_title] = (extract, img)

                        for orig_title in batch:
                            step1 = norm_map.get(orig_title, orig_title)
                            final_title = red_map.get(step1, step1)
                            if final_title in canonical_to_data:
                                wiki_results[(lang, orig_title)] = canonical_to_data[final_title]
                        break
                except Exception as e:
                    if attempt == 2:
                        print(f"\nПропущено батч Wikipedia ({lang}) після 3 спроб: {e}")
                    else:
                        time.sleep(2.0 * (attempt + 1))
            time.sleep(0.05)

    return wiki_results


print("1. Завантаження датасету та очищення від NaN")

gdf = pd.read_pickle("ukraine_recsys_final.pkl")

str_cols = ['name', 'region_name', 'primary_category', 'wikipedia', 'wikidata', 'ml_text', 'photo_url']
for col in str_cols:
    if col in gdf.columns:
        gdf[col] = gdf[col].fillna('').astype(str).replace({'nan': '', 'None': '', '<NA>': ''})

wd_dict = batch_fetch_wikidata(gdf['wikidata'].tolist())

lang_to_titles = defaultdict(set)
row_wiki_targets = []

for _, row in gdf.iterrows():
    wiki_tag = str(row.get('wikipedia', '')).strip()
    wd_id = str(row.get('wikidata', '')).strip()
    wd_info = wd_dict.get(wd_id, {})

    target_lang, target_title = ('uk', None)
    if wiki_tag:
        if ':' in wiki_tag:
            parts = wiki_tag.split(':', 1)
            target_lang, target_title = parts[0].strip().lower(), parts[1].strip()
        else:
            target_lang, target_title = ('uk', wiki_tag)
    elif wd_info.get('uk_title'):
        target_lang, target_title = ('uk', wd_info['uk_title'])

    if target_title:
        lang_to_titles[target_lang].add(target_title)
        row_wiki_targets.append((target_lang, target_title))
    else:
        row_wiki_targets.append((None, None))

wiki_dict = batch_fetch_wikipedia(lang_to_titles)

print("2. Створення полів description, ml_text та photo_url")

updated_ml_texts = []
ui_descriptions = []
updated_photos = []
wiki_authority_scores = []

for idx, (_, row) in enumerate(gdf.iterrows()):
    wd_id = str(row.get('wikidata', '')).strip()
    base_ml_text = str(row.get('ml_text', '')).strip()
    wd_info = wd_dict.get(wd_id, {})

    existing_photo = str(row.get('photo_url', '')).strip()
    photo = existing_photo if existing_photo.startswith('http') else wd_info.get('image_url', '')
    sitelinks_count = wd_info.get('sitelinks_count', 0)

    t_lang, t_title = row_wiki_targets[idx]
    wiki_extract, wiki_img = ("", "")
    if t_title and (t_lang, t_title) in wiki_dict:
        extract_cand, wiki_img = wiki_dict[(t_lang, t_title)]
        if len(extract_cand) > 40:
            wiki_extract = extract_cand
        if not photo and wiki_img:
            photo = wiki_img

    if wiki_extract:
        ui_desc = wiki_extract
        final_ml_text = f"{base_ml_text} Історична та культурна довідка: {wiki_extract}"
    elif wd_info.get('desc'):
        clean_wd_desc = wd_info['desc'].strip()
        ui_desc = clean_wd_desc[0].upper() + clean_wd_desc[1:] + "."
        final_ml_text = f"{row['name']} — {clean_wd_desc}. {base_ml_text}"
    else:
        ui_desc = base_ml_text
        final_ml_text = base_ml_text

    text_len_bonus = min(len(wiki_extract) / 500.0, 3.0) if wiki_extract else 0.0
    wiki_score = np.log1p(sitelinks_count) * 4.0 + text_len_bonus

    ui_descriptions.append(ui_desc)
    updated_ml_texts.append(final_ml_text)
    updated_photos.append(photo)
    wiki_authority_scores.append(wiki_score)

gdf['description'] = ui_descriptions
gdf['ml_text'] = updated_ml_texts
gdf['photo_url'] = updated_photos
gdf['has_photo'] = [bool(p) for p in updated_photos]

print("3. Обрахунок popularity_score")
combined_pop = gdf['osm_base_score'] + np.array(wiki_authority_scores) + gdf['has_photo'].astype(float) * 2.0
pop_norm = (combined_pop - combined_pop.min()) / (combined_pop.max() - combined_pop.min() + 1e-6)
gdf['popularity_score'] = np.clip(0.05 + 0.95 * (pop_norm ** 1.25), 0.05, 1.0).round(4)

print("4. Створення L2-нормалізованих Sentence-BERT ембедингів")
device = 'cuda' if torch.cuda.is_available() else 'cpu'
model = SentenceTransformer('paraphrase-multilingual-MiniLM-L12-v2', device=device)

embeddings = model.encode(
    gdf['ml_text'].tolist(),
    batch_size=64,
    show_progress_bar=True,
    convert_to_numpy=True,
    normalize_embeddings=True
)
gdf['text_embedding'] = [emb.tolist() for emb in embeddings]

gdf.to_pickle("ukraine_recsys_with_embeddings.pkl")
print("Датасет з полями description, ml_text, photo_url та NLP-векторами збережено.")