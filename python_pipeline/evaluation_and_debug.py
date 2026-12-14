import torch
import torch.nn as nn
import torch.nn.functional as F
import pandas as pd
import numpy as np
import random
import math
import itertools
import json
from tqdm import tqdm


class ContentTwoTower(nn.Module):
    def __init__(self, num_categories, num_efforts=3, embed_dim=64):
        super().__init__()
        self.user_mlp = nn.Sequential(
            nn.Linear(384 + 1, 128),
            nn.LayerNorm(128),
            nn.GELU(),
            nn.Dropout(0.1),
            nn.Linear(128, embed_dim)
        )
        self.item_cat_embed = nn.Embedding(num_categories, 16)
        self.item_effort_embed = nn.Embedding(num_efforts, 8)
        self.nlp_compressor = nn.Sequential(
            nn.Linear(384, 96),
            nn.LayerNorm(96),
            nn.GELU()
        )
        self.item_mlp = nn.Sequential(
            nn.Linear(96 + 16 + 8 + 3, 128),
            nn.LayerNorm(128),
            nn.GELU(),
            nn.Dropout(0.1),
            nn.Linear(128, embed_dim)
        )

    def get_user_rep(self, profile, ctx):
        return F.normalize(self.user_mlp(torch.cat([profile, ctx], dim=1)), p=2, dim=1)

    def get_item_rep(self, idx, feats):
        concat = torch.cat([
            self.nlp_compressor(feats['nlp'][idx]),
            self.item_cat_embed(feats['cat'][idx]),
            self.item_effort_embed(feats['effort'][idx]),
            feats['num'][idx]
        ], dim=1)
        return F.normalize(self.item_mlp(concat), p=2, dim=1)


class RecSysEvaluator:
    def __init__(self):
        self.device = torch.device('cuda' if torch.cuda.is_available() else 'cpu')
        self.pois = pd.read_pickle("ukraine_recsys_with_embeddings.pkl")
        self.pois.index = self.pois.index.astype(str)

        with open("item2idx.json", "r", encoding="utf-8") as f:
            self.item2idx = json.load(f)
        with open("cat2idx.json", "r", encoding="utf-8") as f:
            self.cat2idx = json.load(f)

        self.idx2item = {v: str(k) for k, v in self.item2idx.items()}
        self.effort2idx = {'low': 0, 'medium': 1, 'high': 2}

        self.model = ContentTwoTower(
            num_categories=len(self.cat2idx),
            num_efforts=len(self.effort2idx)
        ).to(self.device)
        self.model.load_state_dict(
            torch.load("geo_recsys_content_twotower.pth", map_location=self.device)
        )
        self.model.eval()

        num_items = len(self.item2idx)
        max_area_log = float(self.pois['area_log'].max()) if self.pois['area_log'].max() > 0 else 1.0

        nlp = torch.zeros((num_items, 384), dtype=torch.float32)
        num = torch.zeros((num_items, 3), dtype=torch.float32)
        cat = torch.zeros(num_items, dtype=torch.long)
        effort = torch.zeros(num_items, dtype=torch.long)

        self.item_idx_to_geohash, self.geohash_to_items = {}, {}

        for i_id, idx in self.item2idx.items():
            row = self.pois.loc[str(i_id)]
            nlp[idx] = torch.tensor(row['text_embedding'], dtype=torch.float32)
            num[idx] = torch.tensor([
                float(row['popularity_score']),
                float(row.get('area_log', 0.0)) / max_area_log,
                float(row.get('is_indoor', 0.0))
            ], dtype=torch.float32)
            cat[idx] = self.cat2idx[row['primary_category']]
            effort[idx] = self.effort2idx.get(row.get('effort_level', 'low'), 0)

            gh = row.get('geo_hash', 'unknown')
            self.item_idx_to_geohash[idx] = gh
            self.geohash_to_items.setdefault(gh, []).append(idx)

        self.feats = {
            'nlp': nlp.to(self.device),
            'num': num.to(self.device),
            'cat': cat.to(self.device),
            'effort': effort.to(self.device)
        }

        with torch.no_grad():
            self.all_item_vectors = self.model.get_item_rep(
                torch.arange(num_items).to(self.device), self.feats
            )

    def build_profile_tensor(self, liked_poi_ids, weights=None):
        valid_indices = [self.item2idx[str(pid)] for pid in liked_poi_ids if str(pid) in self.item2idx]
        if not valid_indices:
            raise ValueError("Жодного валідного ID не знайдено у словнику item2idx.")

        vecs = self.feats['nlp'][torch.tensor(valid_indices, device=self.device)]
        if weights is not None and len(weights) == len(valid_indices):
            w = torch.tensor(weights, dtype=torch.float32, device=self.device).unsqueeze(1)
            prof = (vecs * w).sum(dim=0, keepdim=True) / w.sum()
        else:
            prof = vecs.mean(dim=0, keepdim=True)

        return F.normalize(prof, p=2, dim=1)

    def recommend_for_custom_user(self, liked_poi_ids, is_traveling=1.0, region_name=None, top_k=10):
        prof = self.build_profile_tensor(liked_poi_ids)
        ctx = torch.tensor([[float(is_traveling)]], dtype=torch.float32, device=self.device)

        with torch.no_grad():
            u_vec = self.model.get_user_rep(prof, ctx)
            scores = (u_vec @ self.all_item_vectors.T).squeeze().cpu().numpy()

        liked_set = set(str(x) for x in liked_poi_ids)
        ranked_indices = np.argsort(scores)[::-1]

        results = []
        for idx in ranked_indices:
            poi_id = self.idx2item[idx]
            if poi_id in liked_set:
                continue
            row = self.pois.loc[poi_id]
            if region_name and row.get('region_name') != region_name:
                continue

            results.append({
                'id': poi_id,
                'name': row['name'],
                'category': row['primary_category'],
                'region': row.get('region_name', ''),
                'popularity': round(float(row['popularity_score']), 3),
                'is_indoor': int(row['is_indoor']),
                'similarity': round(float(scores[idx]), 4)
            })
            if len(results) >= top_k:
                break

        return pd.DataFrame(results), scores


def evaluate_global_metrics(engine, sample_size=500):
    print("\n========================================================")
    print("1. КІЛЬКІСНА ОЦІНКА ( ЗАГАЛЬНИЙ ТА ВНУТРІШНЬОКАТЕГОРІЙНИЙ ТЕСТ )")
    print("========================================================")
    interactions = pd.read_pickle("synthetic_interactions.pkl")
    interactions['poi_id'] = interactions['poi_id'].astype(str)
    pos = interactions[interactions['rating'] >= 4].copy()

    user_histories = pos.groupby('user_id')[['poi_id', 'is_traveling']].apply(
        lambda g: list(zip(g['poi_id'], g['is_traveling']))
    ).to_dict()

    eligible_users = [u for u, h in user_histories.items() if len(h) >= 5]
    test_users = random.sample(eligible_users, min(sample_size, len(eligible_users)))

    # Групуємо всі об'єкти за категоріями для жорсткого Intra-Category тесту
    cat_to_items = {}
    for pid, row in engine.pois.iterrows():
        cat_to_items.setdefault(row['primary_category'], []).append(str(pid))

    hits_mixed, ndcg_mixed = 0, 0.0
    hits_same_cat, ndcg_same_cat = 0, 0.0
    full_catalog_hits_100 = 0
    serendipity_list, spatial_div_list = [], []

    for uid in tqdm(test_users, desc="Оцінка Leave-One-Out"):
        hist = user_histories[uid]
        target_id, target_is_trav = hist[-1]
        known_ids = [p for p, _ in hist[:-1] if p in engine.item2idx]
        if target_id not in engine.item2idx or not known_ids:
            continue

        target_idx = engine.item2idx[target_id]
        target_cat = engine.pois.loc[target_id, 'primary_category']
        known_set = set(known_ids)

        prof = engine.build_profile_tensor(known_ids)
        ctx = torch.tensor([[float(target_is_trav)]], dtype=torch.float32, device=engine.device)

        with torch.no_grad():
            u_vec = engine.model.get_user_rep(prof, ctx)
            all_scores = (u_vec @ engine.all_item_vectors.T).squeeze().cpu().numpy()

        # 1. Тест А: Класичний змішаний пул (1 позитивний + 99 випадкових/локальних)
        all_ids = list(engine.item2idx.keys())
        negs_mixed = random.sample([x for x in all_ids if x not in known_set and x != target_id], 99)
        scores_mixed = [all_scores[engine.item2idx[p]] for p in ([target_id] + negs_mixed)]
        rank_mixed = int(np.where(np.argsort(scores_mixed)[::-1] == 0)[0][0])
        if rank_mixed < 10:
            hits_mixed += 1
            ndcg_mixed += 1.0 / math.log2(rank_mixed + 2)

        # 2. Тест Б (ЖОРСТКИЙ): 1 позитивний + 99 негативів ТІЄЇ Ж САМОЇ КАТЕГОРІЇ
        same_cat_pool = [x for x in cat_to_items.get(target_cat, []) if x not in known_set and x != target_id]
        if len(same_cat_pool) >= 99:
            negs_same_cat = random.sample(same_cat_pool, 99)
        else:
            negs_same_cat = same_cat_pool + random.sample(negs_mixed, 99 - len(same_cat_pool))

        scores_same_cat = [all_scores[engine.item2idx[p]] for p in ([target_id] + negs_same_cat)]
        rank_same_cat = int(np.where(np.argsort(scores_same_cat)[::-1] == 0)[0][0])
        if rank_same_cat < 10:
            hits_same_cat += 1
            ndcg_same_cat += 1.0 / math.log2(rank_same_cat + 2)

        # 3. Тест В: Чесний ранг серед УСІХ 20 000 об'єктів України
        masked_scores = all_scores.copy()
        for k_id in known_ids:
            masked_scores[engine.item2idx[k_id]] = -999.0
        global_rank = int(np.where(np.argsort(masked_scores)[::-1] == target_idx)[0][0])
        if global_rank < 100:
            full_catalog_hits_100 += 1

        top10_indices = np.argsort(masked_scores)[::-1][:10]
        serendipity_list.append(
            np.mean([1.0 - float(engine.pois.loc[engine.idx2item[idx], 'popularity_score']) for idx in top10_indices])
        )
        locs = [
            (engine.pois.loc[engine.idx2item[idx], 'geometry'].y, engine.pois.loc[engine.idx2item[idx], 'geometry'].x)
            for idx in top10_indices
        ]
        dists = [
            6371.0 * 2 * np.arctan2(
                np.sqrt(
                    np.sin(np.radians(l2[0] - l1[0]) / 2) ** 2
                    + np.cos(np.radians(l1[0])) * np.cos(np.radians(l2[0])) * np.sin(np.radians(l2[1] - l1[1]) / 2) ** 2
                ),
                np.sqrt(1 - (
                    np.sin(np.radians(l2[0] - l1[0]) / 2) ** 2
                    + np.cos(np.radians(l1[0])) * np.cos(np.radians(l2[0])) * np.sin(np.radians(l2[1] - l1[1]) / 2) ** 2
                ))
            )
            for l1, l2 in itertools.combinations(locs, 2)
        ]
        spatial_div_list.append(np.mean(dists) if dists else 0.0)

    n = len(test_users)
    print(f"\n[A] Стандартний тест (1 vs 99 різних категорій):")
    print(f"    • Hit Rate @ 10: {hits_mixed / n:.4f} ({hits_mixed / n:.1%}) | NDCG @ 10: {ndcg_mixed / n:.4f}")
    print(f"\n[B] ЖОРСТКИЙ семантичний тест (1 vs 99 ТІЄЇ Ж КАТЕГОРІЇ):")
    print(f"    • Intra-Category HR @ 10: {hits_same_cat / n:.4f} ({hits_same_cat / n:.1%}) | NDCG @ 10: {ndcg_same_cat / n:.4f}")
    print(f"    (Випадкове вгадування всередині категорії = 10.0%)")
    print(f"\n[C] Пошук голки в копиці сіна (Повний каталог ~{len(engine.item2idx)} локацій):")
    print(f"    • Recall @ 100 (Топ-0.5% каталогу): {full_catalog_hits_100 / n:.4f} ({full_catalog_hits_100 / n:.1%})")
    print(f"    • Serendipity: {np.mean(serendipity_list):.4f} | Spatial Div: {np.mean(spatial_div_list):.2f} км")


def run_custom_user_benchmarks(engine):
    print("\n========================================================")
    print("2. СТРЕС-ТЕСТ КАСТОМНИХ ВУЗЬКОТЕМАТИЧНИХ ПРОФІЛІВ")
    print("========================================================")

    def pick_thematic_pois(category, regex_pattern, limit=6):
        sub = engine.pois[engine.pois['primary_category'] == category].copy()
        # Беремо об'єкти середньої популярності (0.25 .. 0.80), щоб модель не виїжджала на топ-1 популярності!
        sub_mid = sub[(sub['popularity_score'] >= 0.25) & (sub['popularity_score'] <= 0.80)]
        if len(sub_mid) >= limit * 2:
            sub = sub_mid

        mask = (
            sub['name'].str.contains(regex_pattern, case=False, na=False) |
            sub['ml_text'].str.contains(regex_pattern, case=False, na=False)
        )
        matched = sub[mask]
        if len(matched) >= limit:
            return matched.sample(limit, random_state=42).index.tolist()
        return sub.sample(min(limit, len(sub)), random_state=42).index.tolist()

    custom_profiles = [
        {
            "name": "Фанат авіації, космосу та технічних музеїв (вузька тема всередині museum)",
            "cat": "museum",
            "seed_ids": pick_thematic_pois("museum", "авіац|космонавт|залізнич|техні|транспорт|політех", limit=6),
            "theme_regex": "авіац|космонавт|залізнич|техні|транспорт|політех|наук"
        },
        {
            "name": "Дослідник середньовічних оборонних замків і башт (всередині castle)",
            "cat": "castle",
            "seed_ids": pick_thematic_pois("castle", "оборон|фортец|башт|мури|середньовіч", limit=6),
            "theme_regex": "оборон|фортец|замок|цитадел"
        },
        {
            "name": "Любитель дендропарків та ботанічних садів (всередині park)",
            "cat": "park",
            "seed_ids": pick_thematic_pois("park", "ботаніч|дендро|флор|дерев|рослин", limit=6),
            "theme_regex": "ботаніч|дендро|сад|парк"
        },
        {
            "name": "Шанувальник дерев'яної та козацької сакральної архітектури",
            "cat": "place_of_worship",
            "seed_ids": pick_thematic_pois("place_of_worship", "дерев'ян|деревян|козацьк|гуцул|бойків", limit=6),
            "theme_regex": "дерев'ян|козацьк|церкв|храм"
        }
    ]

    for profile in custom_profiles:
        seeds = profile["seed_ids"]
        if len(seeds) < 3:
            continue

        input_ids = seeds[:-1]
        holdout_id = seeds[-1]
        target_cat = profile["cat"]

        input_names = [f"{engine.pois.loc[i, 'name']} (pop={engine.pois.loc[i, 'popularity_score']:.2f})" for i in input_ids]
        holdout_row = engine.pois.loc[holdout_id]

        recs_local, scores_local = engine.recommend_for_custom_user(input_ids, is_traveling=0.0, top_k=10)
        recs_travel, scores_travel = engine.recommend_for_custom_user(input_ids, is_traveling=1.0, top_k=10)

        # Жорсткий тест: ранг прихованого об'єкта серед 99 ІНШИХ ОБ'ЄКТІВ ТІЄЇ Ж КАТЕГОРІЇ
        same_cat_candidates = [
            str(k) for k, r in engine.pois[engine.pois['primary_category'] == target_cat].iterrows()
            if str(k) not in seeds
        ]
        neg_same_cat = random.sample(same_cat_candidates, min(99, len(same_cat_candidates)))
        eval_same_cat = [holdout_id] + neg_same_cat
        eval_scores = [scores_local[engine.item2idx[k]] for k in eval_same_cat]
        intra_cat_rank = int(np.where(np.argsort(eval_scores)[::-1] == 0)[0][0]) + 1

        # Глобальний ранг серед усіх 20 000 локацій
        global_rank = int(np.where(np.argsort(scores_local)[::-1] == engine.item2idx[holdout_id])[0][0]) + 1

        print(f"\n--------------------------------------------------------")
        print(f"👤 Профіль: {profile['name']}")
        print(f"📌 Вхідні оцінені об'єкти ({len(input_ids)} шт.): {', '.join(input_names)}")
        print(f"🎯 Прихований об'єкт: {holdout_row['name']} (pop={holdout_row['popularity_score']:.2f})")
        print(f"   • Ранг серед 100 об'єктів ТІЄЇ Ж КАТЕГОРІЇ ({target_cat}): #{intra_cat_rank} із {len(eval_same_cat)}")
        print(f"   • Абсолютний ранг серед усіх {len(engine.item2idx)} локацій України: #{global_rank}")
        print(f"🚀 Зсув популярності (is_traveling 0.0 -> 1.0): {recs_local['popularity'].mean():.3f} -> {recs_travel['popularity'].mean():.3f}")
        print("\nТоп-5 рекомендованих локацій (is_traveling=0.0, акцент на чисту семантику):")
        print(recs_local[['name', 'category', 'region', 'popularity', 'similarity']].head(5).to_string(index=False))


if __name__ == "__main__":
    evaluator = RecSysEvaluator()
    evaluate_global_metrics(evaluator, sample_size=500)
    run_custom_user_benchmarks(evaluator)