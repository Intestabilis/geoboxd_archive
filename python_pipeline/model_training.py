import json
import random

import pandas as pd
import torch
import torch.nn.functional as F
import torch.optim as optim
from torch.utils.data import DataLoader, Dataset

from model_arch import ContentTwoTower

EFFORT2IDX = {"low": 0, "medium": 1, "high": 2}
BPR_TEMPERATURE = 0.08
BATCH_SIZE = 1024
EPOCHS = 20
LEARNING_RATE = 2e-3
WEIGHT_DECAY = 1e-4


def prepare_item_tensors(pois: pd.DataFrame, device: torch.device) -> dict:

    item2idx = {str(item_id): idx for idx, item_id in enumerate(pois.index.unique())}
    cat2idx = {cat: i for i, cat in enumerate(pois["primary_category"].unique())}
    num_items = len(item2idx)

    with open("item2idx.json", "w", encoding="utf-8") as f:
        json.dump(item2idx, f, ensure_ascii=False)
    with open("cat2idx.json", "w", encoding="utf-8") as f:
        json.dump(cat2idx, f, ensure_ascii=False)

    max_area_log = float(pois["area_log"].max()) if pois["area_log"].max() > 0 else 1.0

    item_nlp = torch.zeros((num_items, 384), dtype=torch.float32)
    item_num = torch.zeros((num_items, 3), dtype=torch.float32)
    item_cat = torch.zeros(num_items, dtype=torch.long)
    item_effort = torch.zeros(num_items, dtype=torch.long)

    item_idx_to_geohash: dict[int, str] = {}
    items_by_geohash: dict[str, list[int]] = {}
    items_by_cat: dict[int, list[int]] = {}
    low_pop_items: list[int] = []

    for item_id, idx in item2idx.items():
        row = pois.loc[item_id]
        item_nlp[idx] = torch.tensor(row["text_embedding"], dtype=torch.float32)

        pop = float(row["popularity_score"])
        area_norm = float(row.get("area_log", 0.0)) / max_area_log
        indoor = float(row.get("is_indoor", 0.0))
        item_num[idx] = torch.tensor([pop, area_norm, indoor], dtype=torch.float32)

        c_idx = cat2idx[row["primary_category"]]
        item_cat[idx] = c_idx
        items_by_cat.setdefault(c_idx, []).append(idx)
        item_effort[idx] = EFFORT2IDX.get(row.get("effort_level", "low"), 0)

        ghash = row.get("geo_hash", "unknown")
        items_by_geohash.setdefault(ghash, []).append(idx)
        item_idx_to_geohash[idx] = ghash

        if pop < 0.35:
            low_pop_items.append(idx)

    return {
        "item2idx": item2idx,
        "cat2idx": cat2idx,
        "item_nlp_cpu": item_nlp,
        "item_cat_cpu": item_cat,
        "item_idx_to_geohash": item_idx_to_geohash,
        "items_by_geohash": items_by_geohash,
        "items_by_cat": items_by_cat,
        "low_pop_items": low_pop_items,
        "item_features_device": {
            "nlp": item_nlp.to(device),
            "num": item_num.to(device),
            "cat": item_cat.to(device),
            "effort": item_effort.to(device),
        },
    }


def build_user_history_stats(
    pos_ints: pd.DataFrame, item2idx: dict[str, int], item_nlp: torch.Tensor
) -> dict:

    df = pos_ints.copy()
    df["poi_id"] = df["poi_id"].astype(str)
    df = df[df["poi_id"].isin(item2idx)].copy()
    df["item_idx"] = df["poi_id"].map(item2idx)
    df["weight"] = df["rating"].apply(lambda r: 1.5 if r == 5 else 1.0)

    user_hist_stats = {}
    for uid, group in df.groupby("user_id"):
        indices = group["item_idx"].tolist()
        weights = torch.tensor(group["weight"].tolist(), dtype=torch.float32).unsqueeze(1)
        weighted_sum = (item_nlp[indices] * weights).sum(dim=0)
        user_hist_stats[uid] = {
            "sum": weighted_sum,
            "weight_sum": weights.sum().item(),
            "pos_set": set(indices),
        }
    return user_hist_stats


class ContentProductionDataset(Dataset):

    def __init__(self, df: pd.DataFrame, user_hist_stats: dict, item_ctx: dict) -> None:
        self.item2idx = item_ctx["item2idx"]
        self.num_items = len(self.item2idx)
        self.item_nlp = item_ctx["item_nlp_cpu"]
        self.item_cat = item_ctx["item_cat_cpu"]
        self.item_idx_to_geohash = item_ctx["item_idx_to_geohash"]
        self.items_by_geohash = item_ctx["items_by_geohash"]
        self.items_by_cat = item_ctx["items_by_cat"]
        self.low_pop_items = item_ctx["low_pop_items"]
        self.user_hist_stats = user_hist_stats

        valid_df = df[
            df["user_id"].isin(user_hist_stats) & df["poi_id"].astype(str).isin(self.item2idx)
        ].copy()
        self.data = valid_df.to_dict("records")

    def __len__(self) -> int:
        return len(self.data)

    def _sample_hard_negative(
        self, pos_item: int, pos_cat: int, is_trav: float, prof: torch.Tensor, pos_set: set[int]
    ) -> int:
        r = random.random()
        neg_item = None

        if r < 0.35:
            same_cat_cands = self.items_by_cat.get(pos_cat, [])
            if len(same_cat_cands) > 10:
                sample_cands = random.sample(same_cat_cands, min(15, len(same_cat_cands)))
                sample_cands = [c for c in sample_cands if c not in pos_set and c != pos_item]
                if sample_cands:
                    cand_sims = torch.mv(self.item_nlp[sample_cands], prof)
                    neg_item = sample_cands[int(torch.argmin(cand_sims).item())]

        elif is_trav == 1.0 and r < 0.60 and self.low_pop_items:
            neg_item = random.choice(self.low_pop_items)

        elif r < 0.80:
            local_cands = self.items_by_geohash.get(
                self.item_idx_to_geohash.get(pos_item, "unknown"), []
            )
            diff_cat_cands = [
                c for c in local_cands
                if self.item_cat[c].item() != pos_cat and c not in pos_set
            ]
            if diff_cat_cands:
                neg_item = random.choice(diff_cat_cands)

        while neg_item is None or neg_item in pos_set or neg_item == pos_item:
            neg_item = random.randint(0, self.num_items - 1)
        return neg_item

    def __getitem__(self, idx: int):
        row = self.data[idx]
        uid = row["user_id"]
        pos_item = self.item2idx[str(row["poi_id"])]
        is_trav = float(row["is_traveling"])
        pos_cat = self.item_cat[pos_item].item()

        stats = self.user_hist_stats[uid]
        item_w = 1.5 if row["rating"] == 5 else (1.0 if row["rating"] == 4 else 0.0)

        rem_weight = stats["weight_sum"] - item_w
        if rem_weight > 0.1:
            prof = (stats["sum"] - self.item_nlp[pos_item] * item_w) / rem_weight
            prof = F.normalize(prof, p=2, dim=0)
        else:
            prof = F.normalize(stats["sum"], p=2, dim=0)

        neg_item = self._sample_hard_negative(pos_item, pos_cat, is_trav, prof, stats["pos_set"])

        return (
            prof,
            torch.tensor([is_trav], dtype=torch.float32),
            torch.tensor(pos_item, dtype=torch.long),
            torch.tensor(neg_item, dtype=torch.long),
        )


def export_item_embeddings(
    model: ContentTwoTower, pois: pd.DataFrame, item_ctx: dict, device: torch.device
) -> None:
    item2idx = item_ctx["item2idx"]
    model.eval()
    with torch.no_grad():
        all_item_vecs = (
            model.get_item_rep(torch.arange(len(item2idx), device=device), item_ctx["item_features_device"])
            .cpu()
            .numpy()
        )

    vec_strings = {
        item_id: "[" + ",".join(str(round(float(v), 5)) for v in all_item_vecs[idx]) + "]"
        for item_id, idx in item2idx.items()
    }

    pd.DataFrame(
        [{"id": item_id, "embedding": vec_str} for item_id, vec_str in vec_strings.items()]
    ).to_csv("pgvector_items_export.csv", index=False)

    export_gdf = pois.drop(columns=["text_embedding", "osm_base_score"], errors="ignore").copy()
    export_gdf["id"] = export_gdf.index.astype(str)
    export_gdf["embedding"] = export_gdf["id"].map(vec_strings)
    export_gdf.reset_index(drop=True).to_file("pois_for_backend.geojson", driver="GeoJSON")


def main() -> None:
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    print(f"Device: {device}")

    interactions = pd.read_pickle("synthetic_interactions.pkl")
    pois = pd.read_pickle("ukraine_recsys_with_embeddings.pkl")
    pois.index = pois.index.astype(str)

    item_ctx = prepare_item_tensors(pois, device)
    pos_ints = interactions[interactions["rating"] >= 4]
    user_hist_stats = build_user_history_stats(pos_ints, item_ctx["item2idx"], item_ctx["item_nlp_cpu"])

    train_dataset = ContentProductionDataset(pos_ints, user_hist_stats, item_ctx)
    train_loader = DataLoader(train_dataset, batch_size=BATCH_SIZE, shuffle=True)

    model = ContentTwoTower(
        num_categories=len(item_ctx["cat2idx"]),
        num_efforts=len(EFFORT2IDX),
    ).to(device)
    optimizer = optim.AdamW(model.parameters(), lr=LEARNING_RATE, weight_decay=WEIGHT_DECAY)

    print("Навчання індуктивної двовежової моделі ContentTwoTower")
    for epoch in range(EPOCHS):
        model.train()
        total_loss = 0.0
        for prof, ctx, pos, neg in train_loader:
            optimizer.zero_grad()
            u, p, n = model(
                prof.to(device),
                ctx.to(device),
                pos.to(device),
                neg.to(device),
                item_ctx["item_features_device"],
            )
            pos_scores = (u * p).sum(dim=1)
            neg_scores = (u * n).sum(dim=1)
            loss = -F.logsigmoid((pos_scores - neg_scores) / BPR_TEMPERATURE).mean()
            loss.backward()
            optimizer.step()
            total_loss += loss.item()

        print(f"Epoch {epoch + 1:02d} | Loss: {total_loss / len(train_loader):.4f}")

    torch.save(model.state_dict(), "geo_recsys_content_twotower.pth")
    export_item_embeddings(model, pois, item_ctx, device)
    print("Ваги моделі та файли експорту збережено")


if __name__ == "__main__":
    main()