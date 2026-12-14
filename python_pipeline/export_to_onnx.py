import json
import torch
import torch.nn as nn
import torch.nn.functional as F
import numpy as np
import onnxruntime as ort

from model_arch import ContentTwoTower

class UserTowerONNXWrapper(nn.Module):

    def __init__(self, original_model: ContentTwoTower):
        super().__init__()
        self.user_mlp = original_model.user_mlp

    def forward(self, user_profile: torch.Tensor, context: torch.Tensor) -> torch.Tensor:
        concat_u = torch.cat([user_profile, context], dim=1)
        u_vec = self.user_mlp(concat_u)
        return F.normalize(u_vec, p=2, dim=1)


if __name__ == "__main__":
    print("1. Читання конфігурації категорій з cat2idx.json")
    with open("cat2idx.json", "r", encoding="utf-8") as f:
        cat2idx = json.load(f)
    num_categories = len(cat2idx)

    print(f"2. Завантаження навчених ваг PyTorch (категорій: {num_categories})")
    device = torch.device("cpu")
    full_model = ContentTwoTower(num_categories=num_categories, num_efforts=3, embed_dim=64)
    full_model.load_state_dict(torch.load("geo_recsys_content_twotower.pth", map_location=device))
    full_model.eval()

    user_tower = UserTowerONNXWrapper(full_model)
    user_tower.eval()

    dummy_profile = F.normalize(torch.randn(1, 384, dtype=torch.float32), p=2, dim=1)
    dummy_context = torch.tensor([[1.0]], dtype=torch.float32)

    onnx_path = "user_tower.onnx"
    print(f"3. Експорт графа у '{onnx_path}'")
    torch.onnx.export(
        user_tower,
        (dummy_profile, dummy_context),
        onnx_path,
        export_params=True,
        opset_version=14,
        do_constant_folding=True,
        input_names=["user_profile", "context"],
        output_names=["user_vector"],
        dynamic_axes={
            "user_profile": {0: "batch_size"},
            "context": {0: "batch_size"},
            "user_vector": {0: "batch_size"}
        }
    )

    with torch.no_grad():
        torch_out = user_tower(dummy_profile, dummy_context).numpy()

    ort_session = ort.InferenceSession(onnx_path)
    ort_out = ort_session.run(
        None,
        {
            "user_profile": dummy_profile.numpy(),
            "context": dummy_context.numpy()
        }
    )[0]

    max_diff = np.max(np.abs(torch_out - ort_out))
    print(f"4. Максимальна похибка PyTorch vs ONNX: {max_diff:.8f}")
    print(f"Готово, граф збережено у '{onnx_path}'")