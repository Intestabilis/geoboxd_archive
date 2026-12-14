import geopandas as gpd
import pandas as pd

print("1. Завантаження PKL файлу...")
# Завантажуємо збережений датасет з векторами
gdf = pd.read_pickle("ukraine_recsys_with_embeddings.pkl")

# Гарантуємо, що це GeoDataFrame із правильною системою координат
gdf = gpd.GeoDataFrame(gdf, geometry='geometry')
gdf.set_crs(epsg=4326, inplace=True)

print("2. Підготовка типів даних для GeoJSON...")
# Формат GeoJSON не може зберігати масиви Python (наші 384 числа).
# Перетворюємо масив ембедингів на текстовий рядок (string)
if 'text_embedding' in gdf.columns:
    gdf['text_embedding'] = gdf['text_embedding'].apply(lambda x: str(x))

# Страховка: перетворюємо всі інші нетипові об'єкти на рядки, щоб уникнути помилок серіалізації
for col in gdf.columns:
    if gdf[col].dtype == 'object' and col != 'geometry':
        gdf[col] = gdf[col].fillna('').astype(str)

print("3. Експорт у GeoJSON...")
output_filename = "ukraine_recsys_with_embeddings.geojson"
gdf.to_file(output_filename, driver="GeoJSON")

print(f"Готово! Файл успішно збережено як {output_filename}")