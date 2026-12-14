import geopandas as gpd
import pandas as pd
import numpy as np
import h3
import warnings
import json

warnings.filterwarnings('ignore', message='.*Geometry is in a geographic CRS.*')

REGIONS_GEOJSON_PATH = "ukraine-regions.geojson"
RAW_OSM_GEOJSON_PATH = "ukraine_pois_raw.geojson"

IGNORED_TAG_PREFIXES = (
    '@', 'addr:', 'building:', 'roof:', 'source', 'created_by',
    'fixme', 'note', 'ref', 'type', 'layer', 'level'
)

CATEGORY_UK_DESCRIPTIONS = {
    'museum': 'музей або виставковий простір із культурними та історичними експозиціями',
    'castle': 'історичний замок, палац, маєток або фортифікаційна споруда',
    'park': 'парк, сквер або ботанічний сад для прогулянок і відпочинку на природі',
    'nature_reserve': 'природний заповідник або заказник із мальовничими ландшафтами',
    'monument': 'історичний памʼятник, меморіал або скульптурна памʼятка',
    'place_of_worship': 'сакральна споруда, старовинний храм, собор, церква або монастир',
    'viewpoint': 'оглядовий майданчик із панорамним краєвидом',
    'theatre': 'театр або центр сценічного та драматичного мистецтва',
    'gallery': 'художня галерея або простір сучасного мистецтва',
    'ruins': 'історичні руїни, городище або археологічна памʼятка',
    'theme_park': 'парк розваг та активного дозвілля',
    'zoo': 'зоопарк, звіринець або акваріум',
    'arts_centre': 'мистецький та культурний центр',
    'cinema': 'кінотеатр',
    'attraction': 'цікава туристична локація та визначне місце'
}

print("1. Метадані та описові теги OSM")
with open(RAW_OSM_GEOJSON_PATH, "r", encoding="utf-8") as f:
    raw_geojson = json.load(f)

metrics = []
for idx, feature in enumerate(raw_geojson['features']):
    props = feature.get('properties', {})
    raw_id = feature.get('id') or props.get('id') or props.get('@id') or f"osm_{idx}"

    meaningful_tags = [
        k for k in props.keys()
        if not k.startswith(IGNORED_TAG_PREFIXES)
    ]

    bonus = 0
    if 'wikipedia' in props or 'wikidata' in props: bonus += 6
    if 'website' in props or 'contact:website' in props: bonus += 3
    if 'description' in props or 'description:uk' in props: bonus += 3
    if 'image' in props or 'wikimedia_commons' in props: bonus += 4
    if 'heritage' in props or 'heritage:operator' in props: bonus += 3
    if 'opening_hours' in props: bonus += 2

    extra_details = []
    for desc_key in ['description:uk', 'description', 'inscription']:
        if props.get(desc_key):
            extra_details.append(str(props[desc_key]).strip())
            break
    if props.get('architecture'):
        extra_details.append(f"архітектурний стиль: {props['architecture']}")
    if props.get('start_date'):
        extra_details.append(f"дата заснування/побудови: {props['start_date']}")
    if props.get('denomination') or props.get('religion'):
        rel = " ".join(filter(None, [props.get('religion'), props.get('denomination')]))
        extra_details.append(f"конфесія/традиція: {rel}")

    raw_image = props.get('image') or ''

    metrics.append({
        'raw_id': str(raw_id),
        'meaningful_tags_count': len(meaningful_tags),
        'richness_bonus': bonus,
        'osm_extra_text': ". ".join(extra_details),
        'osm_image': str(raw_image) if str(raw_image).startswith('http') else ''
    })

df_metrics = pd.DataFrame(metrics)

print("2. Геометрія та очищення")
gdf = gpd.read_file(RAW_OSM_GEOJSON_PATH)
gdf['raw_id'] = df_metrics['raw_id'].values
gdf['meaningful_tags_count'] = df_metrics['meaningful_tags_count'].values
gdf['richness_bonus'] = df_metrics['richness_bonus'].values
gdf['osm_extra_text'] = df_metrics['osm_extra_text'].values
gdf['osm_image'] = df_metrics['osm_image'].values

expected_tags = ['name', 'name:uk', 'name:en', 'wikipedia', 'wikidata', 'website',
                 'tourism', 'historic', 'amenity', 'leisure', 'building']
for col in expected_tags:
    if col not in gdf.columns:
        gdf[col] = np.nan

gdf['name'] = gdf['name:uk'].combine_first(gdf['name'])
gdf = gdf[gdf['name'].notna() & (gdf['name'].astype(str).str.strip() != '')].copy()

print("3. Розрахунок площі та центроїдів (EPSG:32635)")
gdf_metric = gdf.to_crs(epsg=32635)
gdf['area_sqm'] = gdf_metric.geometry.area
gdf['area_log'] = np.log1p(gdf['area_sqm'])
gdf['geometry'] = gdf_metric.geometry.centroid.to_crs(epsg=4326)

print("4. Маппінг до областей")
regions_gdf = gpd.read_file(REGIONS_GEOJSON_PATH).to_crs(epsg=4326)
region_name_col = 'name:uk' if 'name:uk' in regions_gdf.columns else (
    'name' if 'name' in regions_gdf.columns else 'NAME_1'
)
regions_sub = regions_gdf[[region_name_col, 'geometry']].rename(columns={region_name_col: 'region_name'})

gdf = gpd.sjoin(gdf, regions_sub, how='inner', predicate='within').drop(columns=['index_right'])
print(f"Залишилось об'єктів у межах областей України: {len(gdf)}")

print("5. Маппінг категорій")
def get_clean_category(row):
    name = str(row['name']).lower()
    if any(w in name for w in ['музей', 'museum', 'скансен']): return 'museum'
    if any(w in name for w in ['замок', 'фортеця', 'палац', 'цитадель', 'castle']): return 'castle'
    if any(w in name for w in ['церква', 'собор', 'храм', 'костел', 'монастир', 'лавр', 'синагога', 'мечеть']): return 'place_of_worship'
    if any(w in name for w in ['театр', 'філармонія', 'опера']): return 'theatre'
    if any(w in name for w in ['дендропарк', 'національний природний парк', 'заповідник', 'заказник']): return 'nature_reserve'
    if any(w in name for w in ['парк', 'сквер', 'ботанічний сад']): return 'park'
    if any(w in name for w in ['пам\'ятник', 'пам’ятник', 'монумент', 'меморіал']): return 'monument'

    if pd.notna(row['tourism']) and row['tourism'] not in ['yes', 'no']: return row['tourism']
    if pd.notna(row['historic']) and row['historic'] not in ['yes', 'no']: return row['historic']
    if pd.notna(row['amenity']): return row['amenity']
    if pd.notna(row['leisure']): return row['leisure']
    if pd.notna(row['building']) and row['building'] not in ['yes', 'historic', 'no']: return row['building']
    return 'attraction'

gdf['primary_category'] = gdf.apply(get_clean_category, axis=1)

categories_to_drop = [
    'hotel', 'guest_house', 'hostel', 'motel', 'camp_site', 'chalet', 'apartment',
    'information', 'boundary_stone', 'bus_stop', 'shop', 'restaurant', 'cafe', 'yes',
    'office', 'residential', 'commercial', 'retail', 'industrial', 'garage', 'picnic_site'
]
gdf = gdf[~gdf['primary_category'].isin(categories_to_drop)].copy()

category_mapping = {
    'church': 'place_of_worship', 'cathedral': 'place_of_worship', 'chapel': 'place_of_worship',
    'synagogue': 'place_of_worship', 'mosque': 'place_of_worship', 'temple': 'place_of_worship',
    'shrine': 'place_of_worship', 'monastery': 'place_of_worship', 'fort': 'castle',
    'manor': 'castle', 'palace': 'castle', 'archaeological_site': 'ruins',
    'memorial': 'monument', 'battlefield': 'monument', 'city_gate': 'monument',
    'tomb': 'monument', 'artwork': 'monument', 'aquarium': 'zoo',
    'water_park': 'theme_park', 'planetarium': 'museum', 'fountain': 'attraction', 'garden': 'park'
}
gdf['primary_category'] = gdf['primary_category'].replace(category_mapping)

cat_counts = gdf['primary_category'].value_counts()
rare_cats = cat_counts[cat_counts < 20].index
gdf.loc[gdf['primary_category'].isin(rare_cats), 'primary_category'] = 'attraction'

print("6. Геохешинг та дедуплікація")
gdf['geo_hash'] = gdf.geometry.apply(lambda geom: h3.latlng_to_cell(geom.y, geom.x, 7))

def assign_quality_tier(row):
    if pd.notna(row['wikipedia']) or pd.notna(row['wikidata']): return 1
    if row['primary_category'] in ['museum', 'theatre', 'gallery', 'castle', 'theme_park', 'viewpoint', 'zoo', 'nature_reserve']: return 2
    if row['area_sqm'] > 150 or row['richness_bonus'] >= 3: return 3
    return 4

gdf['quality_tier'] = gdf.apply(assign_quality_tier, axis=1)
curated_gdf = gdf[gdf['quality_tier'] <= 3].copy()

curated_gdf['name_norm'] = curated_gdf['name'].astype(str).str.lower().str.strip()
curated_gdf = (
    curated_gdf
    .sort_values(by=['quality_tier', 'richness_bonus', 'area_sqm'], ascending=[True, False, False])
    .drop_duplicates(subset=['name_norm', 'geo_hash'], keep='first')
    .drop(columns=['name_norm'])
    .reset_index(drop=True)
)

curated_gdf['id'] = [f"poi_{i}" for i in range(len(curated_gdf))]

print("7. Створення фічей та семантичного тексту")
def assign_effort_level(cat):
    if cat in ['museum', 'theme_park', 'zoo', 'castle', 'nature_reserve', 'ruins']: return 'high'
    if cat in ['gallery', 'park', 'place_of_worship', 'theatre', 'cinema', 'arts_centre']: return 'medium'
    return 'low'

curated_gdf['effort_level'] = curated_gdf['primary_category'].apply(assign_effort_level)
curated_gdf['is_indoor'] = curated_gdf['primary_category'].apply(
    lambda x: 1 if x in ['museum', 'gallery', 'theatre', 'cinema', 'place_of_worship', 'arts_centre'] else 0
)

raw_pop = np.log1p(curated_gdf['meaningful_tags_count']) * 2.0 + curated_gdf['richness_bonus'] * 1.5 + np.clip(curated_gdf['area_log'] * 0.3, 0, 3)
curated_gdf['osm_base_score'] = raw_pop
curated_gdf['popularity_score'] = ((raw_pop - raw_pop.min()) / (raw_pop.max() - raw_pop.min() + 1e-6)) ** 1.5

def build_rich_fallback_text(row):
    cat_desc = CATEGORY_UK_DESCRIPTIONS.get(row['primary_category'], 'туристична локація')
    indoor_str = "у приміщенні" if row['is_indoor'] == 1 else "просто неба"
    effort_map = {'low': 'короткого огляду', 'medium': 'прогулянки середньої тривалості', 'high': 'тривалого занурення та екскурсії'}
    effort_str = effort_map.get(row['effort_level'], 'відвідування')

    parts = [f"{row['name']} — це {cat_desc}, що знаходиться у регіоні {row['region_name']}."]
    if row['osm_extra_text']:
        parts.append(f"{row['osm_extra_text']}.")
    parts.append(f"Локація розташована {indoor_str} та підходить для {effort_str}.")
    return " ".join(parts)

curated_gdf['ml_text'] = curated_gdf.apply(build_rich_fallback_text, axis=1)
curated_gdf['photo_url'] = curated_gdf['osm_image']
curated_gdf['has_photo'] = curated_gdf['photo_url'].apply(lambda x: bool(x))

final_cols = [
    'id', 'raw_id', 'name', 'region_name', 'primary_category', 'quality_tier',
    'osm_base_score', 'popularity_score', 'area_log', 'effort_level', 'is_indoor',
    'geo_hash', 'wikipedia', 'wikidata', 'ml_text', 'photo_url', 'has_photo', 'geometry'
]

final_gdf = curated_gdf[final_cols].copy()
for col in final_gdf.columns:
    # if final_gdf[col].dtype == 'object' and col != 'geometry':
    if col != 'geometry' and pd.api.types.is_string_dtype(final_gdf[col]):
        final_gdf[col] = final_gdf[col].fillna('').astype(str)

final_gdf = final_gdf.set_geometry('geometry').set_index('id')
final_gdf.to_pickle("ukraine_recsys_final.pkl")
print(f"Збережено {len(final_gdf)} чистих об'єктів з областями")