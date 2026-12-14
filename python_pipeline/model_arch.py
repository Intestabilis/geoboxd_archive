import torch
import torch.nn as nn
import torch.nn.functional as F


class ContentTwoTower(nn.Module):

    def __init__(
        self,
        num_categories: int,
        num_efforts: int = 3,
        nlp_dim: int = 384,
        embed_dim: int = 64,
        cat_dropout: float = 0.3,
    ) -> None:
        super().__init__()
        self.cat_dropout = cat_dropout

        self.user_mlp = nn.Sequential(
            nn.Linear(nlp_dim + 1, 128),
            nn.LayerNorm(128),
            nn.GELU(),
            nn.Dropout(0.1),
            nn.Linear(128, embed_dim),
        )

        self.item_cat_embed = nn.Embedding(num_categories, 16)
        self.item_effort_embed = nn.Embedding(num_efforts, 8)
        self.nlp_compressor = nn.Sequential(
            nn.Linear(nlp_dim, 96),
            nn.LayerNorm(96),
            nn.GELU(),
        )
        # 96 (NLP) + 16 (Category) + 8 (Effort) + 3 (Popularity, Area, IsIndoor) = 123
        self.item_mlp = nn.Sequential(
            nn.Linear(96 + 16 + 8 + 3, 128),
            nn.LayerNorm(128),
            nn.GELU(),
            nn.Dropout(0.1),
            nn.Linear(128, embed_dim),
        )

    def get_user_rep(
        self, profile: torch.Tensor, ctx: torch.Tensor
    ) -> torch.Tensor:
        return F.normalize(self.user_mlp(torch.cat([profile, ctx], dim=1)), p=2, dim=1)

    def get_item_rep(
        self, idx: torch.Tensor, feats: dict[str, torch.Tensor]
    ) -> torch.Tensor:
        cat_emb = F.dropout(
            self.item_cat_embed(feats["cat"][idx]),
            p=self.cat_dropout,
            training=self.training,
        )
        concat = torch.cat(
            [
                self.nlp_compressor(feats["nlp"][idx]),
                cat_emb,
                self.item_effort_embed(feats["effort"][idx]),
                feats["num"][idx],
            ],
            dim=1,
        )
        return F.normalize(self.item_mlp(concat), p=2, dim=1)

    def forward(
        self,
        prof: torch.Tensor,
        ctx: torch.Tensor,
        pos: torch.Tensor,
        neg: torch.Tensor,
        feats: dict[str, torch.Tensor],
    ) -> tuple[torch.Tensor, torch.Tensor, torch.Tensor]:
        u = self.get_user_rep(prof, ctx)
        p = self.get_item_rep(pos, feats)
        n = self.get_item_rep(neg, feats)
        return u, p, n