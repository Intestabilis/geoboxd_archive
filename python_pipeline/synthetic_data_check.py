import pandas as pd
import numpy as np
import matplotlib.pyplot as plt
import seaborn as sns

sns.set_theme(style="whitegrid")

print("1. Завантаження очищеного датасету та згенерованих взаємодій...")
interactions = pd.read_pickle("synthetic_interactions.pkl")
users = pd.read_pickle("synthetic_users.pkl")
pois = pd.read_pickle("ukraine_recsys_with_embeddings.pkl")
pois.index = pois.index.astype(str)
interactions['poi_id'] = interactions['poi_id'].astype(str)

# Зливаємо дані для аналізу
df = interactions.merge(
    pois[['primary_category', 'popularity_score', 'quality_tier', 'is_indoor', 'effort_level', 'region_name', 'name']],
    left_on='poi_id',
    right_index=True
)
df = df.merge(users[['user_id', 'persona', 'home_city']], on='user_id')

# ==========================================
# МЕТРИКА 0: Якість геоданих та NLP-збагачення
# ==========================================
print("\n--- 0. АУДИТ ДАТАСЕТУ ЛОКАЦІЙ (20k+ POIs) ---")
print(f"Усього унікальних локацій в Україні: {len(pois)}")
print(f"Кількість охоплених регіонів (областей): {pois['region_name'].nunique()}")
has_wiki = (pois['wikipedia'] != '') | (pois['wikidata'] != '')
print(f"Локацій із прив'язкою до Wiki/Wikidata: {has_wiki.sum()} ({has_wiki.mean():.1%})")
print(f"Локацій із реальним photo_url: {pois['has_photo'].sum()} ({pois['has_photo'].mean():.1%})")
print("\nТоп-5 областей за кількістю об'єктів:")
print(pois['region_name'].value_counts().head(5).to_string())
print("\nРозподіл за категоріями:")
print(pois['primary_category'].value_counts().to_string())

# ==========================================
# МЕТРИКА 1: Розрідженість матриці (Sparsity)
# ==========================================
num_users = users['user_id'].nunique()
num_items = len(pois)
total_interactions = len(interactions)
sparsity = 1.0 - (total_interactions / (num_users * num_items))

print(f"\n--- 1. БАЗОВА СТАТИСТИКА МАТРИЦІ ---")
print(f"Користувачів: {num_users} | Локацій: {num_items} | Візитів: {total_interactions}")
print(f"Розрідженість матриці (Sparsity): {sparsity:.4%} (Еталон для гео-туризму > 99.5%)")

# ==========================================
# МЕТРИКА 2: Power Law (Довгий хвіст популярності)
# ==========================================
print("\n--- 2. ПЕРЕВІРКА POWER LAW (LONG TAIL) ---")
poi_visit_counts = df['poi_id'].value_counts()
covered_items = len(poi_visit_counts)
top_10_pct = max(1, int(num_items * 0.10))
visits_in_top_10 = poi_visit_counts.iloc[:top_10_pct].sum()
pct_visits_top_10 = (visits_in_top_10 / total_interactions) * 100

print(f"Покриття каталогу (хоча б 1 візит): {covered_items} з {num_items} ({covered_items / num_items:.1%})")
print(f"Топ-10% локацій акумулюють {pct_visits_top_10:.1f}% усіх візитів.")

plt.figure(figsize=(10, 5))
plt.plot(poi_visit_counts.values, color='#2c3e50', linewidth=2)
plt.fill_between(range(len(poi_visit_counts)), poi_visit_counts.values, color='#34495e', alpha=0.3)
plt.title("Розподіл візитів по локаціях (Long Tail Distribution)", fontsize=14, pad=15)
plt.xlabel("Локації (відсортовані за частотою відвідувань)", fontsize=12)
plt.ylabel("Кількість візитів", fontsize=12)
plt.tight_layout()
plt.savefig("power_law_distribution.png", dpi=300)
print("Графік 'power_law_distribution.png' збережено.")

# ==========================================
# МЕТРИКА 3: Матриця Архетипів vs Категорії (Heatmap)
# ==========================================
print("\n--- 3. ВАЛІДАЦІЯ СЕМАНТИЧНИХ АРХЕТИПІВ (PERSONAS) ---")
persona_cat_matrix = df.pivot_table(
    index='persona', columns='primary_category', values='rating', aggfunc='mean'
)
print(persona_cat_matrix.round(2).to_string())

plt.figure(figsize=(13, 6))
sns.heatmap(
    persona_cat_matrix, annot=True, cmap="YlGnBu", center=3.5, fmt=".2f",
    cbar_kws={'label': 'Середній рейтинг'}, linewidths=0.5
)
plt.title("Середній рейтинг: Семантичний Архетип vs Категорія локації", fontsize=14, pad=15)
plt.ylabel("Архетип користувача", fontsize=12)
plt.xlabel("Категорія локації", fontsize=12)
plt.xticks(rotation=35, ha='right')
plt.tight_layout()
plt.savefig("persona_rating_heatmap.png", dpi=300)
print("Графік 'persona_rating_heatmap.png' збережено.")

# ==========================================
# МЕТРИКА 4: Ефект Подорожі (Location Shift)
# ==========================================
print("\n--- 4. КОНТЕКСТНИЙ ЗСУВ У ПОДОРОЖІ (LOCATION SHIFT) ---")
local_pop = df[df['is_traveling'] == False]['popularity_score'].mean()
travel_pop = df[df['is_traveling'] == True]['popularity_score'].mean()
local_tier1 = (df[df['is_traveling'] == False]['quality_tier'] == 1).mean()
travel_tier1 = (df[df['is_traveling'] == True]['quality_tier'] == 1).mean()

print(f"Середня популярність вдома (is_traveling=0):   {local_pop:.3f} (Tier 1: {local_tier1:.1%})")
print(f"Середня популярність у подорожі (is_traveling=1): {travel_pop:.3f} (Tier 1: {travel_tier1:.1%})")