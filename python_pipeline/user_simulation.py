import pandas as pd
import numpy as np
import random
from datetime import datetime, timedelta
from sentence_transformers import SentenceTransformer
import torch

print("1. Завантаження датасету")
gdf = pd.read_pickle("ukraine_recsys_with_embeddings.pkl")
gdf['lat'] = gdf.geometry.y
gdf['lon'] = gdf.geometry.x

NUM_USERS = 10000
CHAOS_FACTOR = 0.10
MIN_INTERACTIONS_PER_USER = 12
MAX_INTERACTIONS_PER_USER = 45

HOME_CITIES = {
    'Kyiv': {'lat': 50.45, 'lon': 30.52},
    'Lviv': {'lat': 49.84, 'lon': 24.03},
    'Odesa': {'lat': 46.48, 'lon': 30.73},
    'Dnipro': {'lat': 48.46, 'lon': 35.04},
    'Kharkiv': {'lat': 50.00, 'lon': 36.23},
    'Rivne': {'lat': 50.62, 'lon': 26.25},
    'Ivano-Frankivsk': {'lat': 48.92, 'lon': 24.71},
    'Vinnytsia': {'lat': 49.23, 'lon': 28.47},
    'Chernivtsi': {'lat': 48.29, 'lon': 25.93}
}

# Багаті архетипи, що мають текстовий семантичний якір (для SBERT), категорійні ваги та контекстні вподобання
PERSONA_CONFIGS = {
    'Fortress_And_History_Explorer': {
        'prompt': "середньовічний замок, старовинна фортеця, оборонні мури, палац, історичні руїни, археологічна пам'ятка, козацька історія",
        'cats': {'castle': 5.0, 'ruins': 4.5, 'museum': 3.5, 'monument': 2.5},
        'pref_indoor': 0.3
    },
    'Sacred_And_Architecture_Admirer': {
        'prompt': "старовинний собор, дерев'яна церква, монастир, костел, барокова та готична сакральна архітектура, духовна святиня",
        'cats': {'place_of_worship': 5.0, 'castle': 3.0, 'monument': 2.5, 'museum': 2.5},
        'pref_indoor': 0.6
    },
    'Nature_And_Panorama_Seeker': {
        'prompt': "мальовничий природний заповідник, національний парк, ботанічний сад, гірський оглядовий майданчик, панорамний краєвид просто неба",
        'cats': {'nature_reserve': 5.0, 'viewpoint': 5.0, 'park': 4.5, 'zoo': 3.0, 'museum': 0.4},
        'pref_indoor': 0.05
    },
    'Urban_Art_And_Stage_Lover': {
        'prompt': "художня галерея, сучасне мистецтво, драматичний та оперний театр, філармонія, культурний центр, виставкова зала у приміщенні",
        'cats': {'theatre': 5.0, 'gallery': 5.0, 'arts_centre': 4.5, 'museum': 4.0, 'cinema': 3.0, 'park': 0.8},
        'pref_indoor': 0.95
    },
    'Family_And_Active_Leisure': {
        'prompt': "парк розваг, зоопарк, акваріум, міський парк для активного сімейного відпочинку, популярні туристичні атракції",
        'cats': {'theme_park': 5.0, 'zoo': 5.0, 'park': 3.5, 'attraction': 3.5, 'viewpoint': 3.0},
        'pref_indoor': 0.2
    }
}

print("2. Кодування семантичних векторів архетипів через SBERT...")
device = 'cuda' if torch.cuda.is_available() else 'cpu'
sbert = SentenceTransformer('paraphrase-multilingual-MiniLM-L12-v2', device=device)

persona_names = list(PERSONA_CONFIGS.keys())
persona_Vectors = {
    p: sbert.encode(PERSONA_CONFIGS[p]['prompt'], normalize_embeddings=True)
    for p in persona_names
}

poi_matrix = np.vstack(gdf['text_embedding'].values)  # [N_items, 384]

users = []
for uid in range(NUM_USERS):
    city_name = random.choice(list(HOME_CITIES.keys()))
    primary_p = random.choice(persona_names)
    secondary_p = random.choice(persona_names)
    users.append({
        'user_id': uid,
        'home_city': city_name,
        'home_lat': HOME_CITIES[city_name]['lat'],
        'home_lon': HOME_CITIES[city_name]['lon'],
        'persona': primary_p,
        'secondary_persona': secondary_p
    })
users_df = pd.DataFrame(users)

def calculate_distance_km(lat1, lon1, lat2, lon2):
    R = 6371.0
    dlat = np.radians(lat2 - lat1)
    dlon = np.radians(lon2 - lon1)
    a = np.sin(dlat / 2) ** 2 + np.cos(np.radians(lat1)) * np.cos(np.radians(lat2)) * np.sin(dlon / 2) ** 2
    return R * 2 * np.arctan2(np.sqrt(a), np.sqrt(1 - a))

print("3. Генерація семантично-обґрунтованих візитів...")
interactions = []
poi_ids = gdf.index.to_numpy()
poi_cats = gdf['primary_category'].to_numpy()
poi_pops = gdf['popularity_score'].to_numpy(dtype=np.float32)
poi_indoors = gdf['is_indoor'].to_numpy(dtype=np.float32)
poi_lats = gdf['lat'].to_numpy(dtype=np.float32)
poi_lons = gdf['lon'].to_numpy(dtype=np.float32)

# Попередньо рахуємо косинусну схожість усіх локацій до кожної персони
persona_sim_lookup = {
    p: np.clip(poi_matrix @ persona_Vectors[p], 0.0, 1.0)
    for p in persona_names
}

for _, user in users_df.iterrows():
    num_visits = random.randint(MIN_INTERACTIONS_PER_USER, MAX_INTERACTIONS_PER_USER)
    distances = calculate_distance_km(user['home_lat'], user['home_lon'], poi_lats, poi_lons)

    p1, p2 = user['persona'], user['secondary_persona']
    # Індивідуальна семантична близькість користувача до кожної локації (80% основна персона + 20% додаткова)
    sem_sim = 0.8 * persona_sim_lookup[p1] + 0.2 * persona_sim_lookup[p2]

    cat_prefs = PERSONA_CONFIGS[p1]['cats']
    cat_mult = np.array([cat_prefs.get(c, 1.0) for c in poi_cats], dtype=np.float32)

    pref_indoor = PERSONA_CONFIGS[p1]['pref_indoor']
    indoor_compat = 1.0 - 0.4 * np.abs(poi_indoors - pref_indoor)

    # Базова привабливість = Семантика (SBERT) * Категорія * Формат (Indoor/Outdoor)
    affinity = (np.exp(sem_sim * 3.0) * cat_mult * indoor_compat)

    local_visits_count = int(num_visits * random.uniform(0.55, 0.85))
    travel_visits_count = num_visits - local_visits_count

    def sample_visits(mask, count, is_traveling):
        cand_indices = np.where(mask)[0]
        if len(cand_indices) == 0 or count <= 0:
            return

        # У подорожі (is_traveling=True) популярність має значно більшу вагу (туристи їдуть до головних пам'яток)
        pop_exponent = 2.8 if is_traveling else 1.1
        weights = affinity[cand_indices] * (poi_pops[cand_indices] ** pop_exponent)

        chaos_count = int(count * CHAOS_FACTOR)
        logic_count = min(count - chaos_count, len(cand_indices))

        probs = weights / weights.sum()
        chosen_idx = list(np.random.choice(cand_indices, size=logic_count, replace=False, p=probs))

        if chaos_count > 0 and len(cand_indices) > logic_count:
            rem = list(set(cand_indices) - set(chosen_idx))
            chosen_idx.extend(np.random.choice(rem, size=min(chaos_count, len(rem)), replace=False))

        for c_idx in chosen_idx:
            # Рейтинг залежить і від семантичного збігу, і від категорії, і від якості самої локації
            score_signal = 1.8 + (sem_sim[c_idx] * 2.2) + (np.log1p(cat_mult[c_idx]) * 0.7) + (poi_pops[c_idx] * 0.9)
            rating = int(np.clip(round(score_signal + np.random.normal(0, 0.55)), 1, 5))

            interactions.append({
                'user_id': user['user_id'],
                'poi_id': poi_ids[c_idx],
                'rating': rating,
                'is_traveling': is_traveling,
                'timestamp': datetime.now() - timedelta(days=random.randint(1, 700))
            })

    sample_visits(distances <= 50.0, local_visits_count, False)
    sample_visits(distances > 100.0, travel_visits_count, True)

interactions_df = pd.DataFrame(interactions).sort_values('timestamp').reset_index(drop=True)
users_df.to_pickle("synthetic_users.pkl")
interactions_df.to_pickle("synthetic_interactions.pkl")
print(f"Готово! Згенеровано {len(interactions_df)} семантичних взаємодій.")